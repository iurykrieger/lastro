//! The share of pixels changed between two screenshots. Reads what WebDriver and Appium screenshots use: 8-bit,
//! non-interlaced PNG in grayscale, RGB, palette, grayscale with alpha and RGBA. Every pixel is compared as RGBA.

use crate::pipeline::Fail;
use std::io::Read;

struct Image {
    width: usize,
    height: usize,
    rgba: Vec<[u8; 4]>,
}

fn decode(b: &[u8]) -> Fail<Image> {
    let cut = || "the PNG is cut short".to_string();
    let word = |at: usize| b.get(at..at + 4).map(|x| u32::from_be_bytes([x[0], x[1], x[2], x[3]]) as usize).ok_or_else(cut);
    if !b.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        return Err("not a PNG".into());
    }
    let (mut head, mut palette, mut alphas, mut packed): (&[u8], &[u8], &[u8], Vec<u8>) = (&[], &[], &[], vec![]);
    let (mut width, mut height, mut at) = (0, 0, 8);
    while at < b.len() {
        let len = word(at)?;
        let data = b.get(at + 8..at + 8 + len).ok_or_else(cut)?;
        match &b[at + 4..at + 8] {
            b"IHDR" => (head, width, height) = (data, word(at + 8)?, word(at + 12)?),
            b"PLTE" => palette = data,
            b"tRNS" => alphas = data,
            b"IDAT" => packed.extend(data),
            b"IEND" => break,
            _ => {}
        }
        at += 12 + len;
    }
    let [_, _, _, _, _, _, _, _, depth, color, _, _, interlace, ..] = *head else { return Err(cut()) };
    if depth != 8 || interlace != 0 {
        return Err(format!("unsupported PNG: bit depth {depth}, interlace {interlace}"));
    }
    let channels = match color {
        0 | 3 => 1,
        2 => 3,
        4 => 2,
        6 => 4,
        _ => return Err(format!("unsupported PNG color type {color}")),
    };
    let stride = width * channels;
    let (mut raw, size) = (vec![], (stride + 1) * height);
    flate2::read::ZlibDecoder::new(packed.as_slice()).take(size as u64).read_to_end(&mut raw).map_err(|e| format!("bad PNG data: {e}"))?;
    if raw.len() < size {
        return Err(cut());
    }
    let mut px = vec![0u8; stride * height];
    for y in 0..height {
        let line = &raw[y * (stride + 1)..(y + 1) * (stride + 1)];
        for x in 0..stride {
            let near = |dx: usize, dy: usize| if x >= dx && y >= dy { px[(y - dy) * stride + x - dx] } else { 0 };
            let (a, up, c) = (near(channels, 0), near(0, 1), near(channels, 1));
            let add = match line[0] {
                0 => 0,
                1 => a,
                2 => up,
                3 => ((u16::from(a) + u16::from(up)) / 2) as u8,
                4 => {
                    let p = i16::from(a) + i16::from(up) - i16::from(c);
                    let [pa, pb, pc] = [a, up, c].map(|v| (p - i16::from(v)).abs());
                    if pa <= pb && pa <= pc {
                        a
                    } else if pb <= pc {
                        up
                    } else {
                        c
                    }
                }
                f => return Err(format!("bad PNG filter {f}")),
            };
            px[y * stride + x] = line[x + 1].wrapping_add(add);
        }
    }
    let pixel = |s: &[u8]| match color {
        0 => [s[0], s[0], s[0], 255],
        2 => [s[0], s[1], s[2], 255],
        3 => {
            let k = usize::from(s[0]);
            let of = |n: usize| palette.get(k * 3 + n).copied().unwrap_or(0);
            [of(0), of(1), of(2), alphas.get(k).copied().unwrap_or(255)]
        }
        4 => [s[0], s[0], s[0], s[1]],
        _ => [s[0], s[1], s[2], s[3]],
    };
    Ok(Image { width, height, rgba: px.chunks_exact(channels).map(pixel).collect() })
}

/// The share of pixels that differ, from 0 to 1. Images of different sizes differ entirely.
pub fn pixel_share(a: &[u8], b: &[u8]) -> Fail<f64> {
    let (x, y) = (decode(a)?, decode(b)?);
    if (x.width, x.height) != (y.width, y.height) {
        return Ok(1.0);
    }
    let changed = x.rgba.iter().zip(&y.rgba).filter(|(p, q)| p != q).count();
    Ok(if x.rgba.is_empty() { 0.0 } else { changed as f64 / x.rgba.len() as f64 })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::io::Write;

    /// An RGB image, each row with its own filter.
    pub fn png(width: usize, rows: &[(u8, Vec<u8>)]) -> Vec<u8> {
        let mut out = vec![137, 80, 78, 71, 13, 10, 26, 10];
        let mut chunk = |name: &[u8], data: &[u8]| {
            out.extend((data.len() as u32).to_be_bytes());
            out.extend(name);
            out.extend(data);
            out.extend([0; 4]); // the checksum is not read
        };
        let head = [(width as u32).to_be_bytes(), (rows.len() as u32).to_be_bytes()].concat();
        chunk(b"IHDR", &[head, vec![8, 2, 0, 0, 0]].concat());
        let mut z = flate2::write::ZlibEncoder::new(vec![], flate2::Compression::default());
        rows.iter().for_each(|(f, d)| z.write_all(&[vec![*f], d.clone()].concat()).unwrap());
        chunk(b"IDAT", &z.finish().unwrap());
        chunk(b"IEND", &[]);
        out
    }

    #[test]
    fn filters_give_the_same_pixels() {
        let plain = png(2, &[(0, vec![10, 20, 30, 11, 22, 33]), (0, vec![10, 20, 30, 11, 22, 33])]);
        let other = png(2, &[(1, vec![10, 20, 30, 1, 2, 3]), (2, vec![0; 6])]);
        let paeth = png(2, &[(4, vec![10, 20, 30, 1, 2, 3]), (4, vec![0, 0, 0, 0, 0, 1])]);
        assert_eq!(pixel_share(&plain, &other), Ok(0.0));
        assert_eq!(pixel_share(&plain, &paeth), Ok(0.25));
        assert_eq!(pixel_share(&plain, &png(1, &[(0, vec![0; 3])])), Ok(1.0));
        assert!(pixel_share(&plain, b"x").is_err() && pixel_share(&plain, &plain[..45]).is_err());
    }
}
