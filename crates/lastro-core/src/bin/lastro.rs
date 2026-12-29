//! `lastro`: the command line (see `lastro_core::host::cli`). `lastro engine [tools|install|solve]` is the engine alone,
//! for the SDKs (see `lastro_core::host::engine`).

use std::process::ExitCode;

fn main() -> ExitCode {
    // Room for the deepest recursion LSL allows (`lsl::MAX_DEPTH`).
    let work = std::thread::Builder::new().stack_size(256 << 20).spawn(run).expect("a thread");
    ExitCode::from(work.join().unwrap_or(2) as u8)
}

fn run() -> i32 {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("engine") => lastro_core::host::engine::main(args.get(1).map(String::as_str)),
        _ => lastro_core::host::cli::main(&args),
    }
}
