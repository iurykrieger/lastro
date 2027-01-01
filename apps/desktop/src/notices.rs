//! Tells of the reviews that wait: a Windows notice, and the mark on the tray's icon.

use crate::{open_at, screen, texts, App};
use lastro_core::host::{desktop, drive};
use serde_json::{json, Value as J};
use std::time::Duration;
use tauri::image::Image;
use tauri::{AppHandle, Manager};

/// Reads what waits in every open proposal and tells what is new.
///
/// The server answers `GET /api/waiting` with `[{slug, name, intents, decisions, url}]`, the url from its root. That
/// summary comes with the list of open proposals (`propostas-abertas-em-um-so-lugar`); a server without it tells nothing.
pub fn look(app: &AppHandle) {
    let state = app.state::<App>();
    let said = drive::request("GET", &format!("{}api/waiting", state.base()), &J::Null, None, Duration::from_secs(10));
    let Some(waiting) = said.ok().filter(|(status, _)| *status == 200).and_then(|(_, body)| serde_json::from_str::<Vec<J>>(&body).ok()) else {
        return;
    };
    let before = desktop::settings(&state.settings)["seen"].clone();
    let after = desktop::notices(&before, &waiting, &screen(app));
    if after["seen"] != before {
        // Not kept (a full disk): the person may be told twice.
        let _ = desktop::keep(&state.settings, "seen", after["seen"].clone());
    }
    mark(app, after["marked"] == json!(true));
    for n in after["notices"].as_array().into_iter().flatten() {
        let of = |k: &str| n[k].as_u64().unwrap_or(0);
        let (app_, url) = (app.clone(), format!("{}{}", state.base(), n["url"].as_str().unwrap_or("")));
        show(app, n["name"].as_str().unwrap_or(""), &texts::waiting(of("intents"), of("decisions")), move || open_at(&app_, &url));
    }
}

/// The tray's icon, with a red dot while something waits.
fn mark(app: &AppHandle, marked: bool) {
    let (Some(tray), Some(icon)) = (app.tray_by_id("main"), app.default_window_icon()) else { return };
    if app.state::<App>().marked.swap(marked, std::sync::atomic::Ordering::SeqCst) == marked {
        return;
    }
    let (w, h) = (icon.width(), icon.height());
    let rgba = if marked { dotted(icon.rgba(), w, h) } else { icon.rgba().to_vec() };
    let _ = tray.set_icon(Some(Image::new_owned(rgba, w, h)));
    let _ = tray.set_tooltip(Some(if marked { texts::say("Lastro: something waits for you", "Lastro: há algo esperando por você") } else { "Lastro".into() }));
}

/// The icon with a red dot, ringed in white, at the top right.
fn dotted(rgba: &[u8], w: u32, h: u32) -> Vec<u8> {
    let (mut out, r) = (rgba.to_vec(), w as f32 * 0.26);
    let (cx, cy) = (w as f32 - r, r);
    for (i, px) in out.chunks_exact_mut(4).enumerate().take((w * h) as usize) {
        let (x, y) = ((i as u32 % w) as f32 + 0.5, (i as u32 / w) as f32 + 0.5);
        let d = (x - cx).hypot(y - cy);
        if d <= r {
            px.copy_from_slice(if d <= r * 0.75 { &[201, 42, 42, 255] } else { &[255, 255, 255, 255] });
        }
    }
    out
}

/// Shows a Windows notice; `click` runs when the person clicks it.
pub fn show(app: &AppHandle, title: &str, body: &str, click: impl Fn() + Send + Clone + 'static) {
    #[cfg(windows)]
    {
        use tauri_winrt_notification::Toast;
        // Windows shows notices only of programs the Start menu knows, which the installer sees to. Not installed, it
        // borrows the name of PowerShell.
        let installed = std::env::current_exe().is_ok_and(|p| p.with_file_name("uninstall.exe").exists());
        let id = if installed { app.config().identifier.clone() } else { Toast::POWERSHELL_APP_ID.into() };
        let toast = Toast::new(&id).title(title).text1(body).on_activated(move |_| {
            let click = click.clone();
            std::thread::spawn(click);
            Ok(())
        });
        if let Err(e) = toast.show() {
            eprintln!("no notice: {e}");
        }
    }
    #[cfg(not(windows))]
    let _ = (app, title, body, click);
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_dot_is_at_the_top_right_alone() {
        let out = super::dotted(&[9; 32 * 32 * 4], 32, 32);
        let at = |x: usize, y: usize| out[(y * 32 + x) * 4];
        assert_eq!((at(24, 8), at(0, 0), at(24, 31), at(4, 8)), (201, 9, 9, 9));
    }
}
