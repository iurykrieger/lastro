//! Lastro's desktop app: a window on the repository's review server, which stays in the tray. It has no review screens
//! of its own, only the pages for when there is no server to show (`ui/`). What it decides is in `lastro_core::host::desktop`.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod notices;
mod server;
mod texts;
mod updates;

use auto_launch::{AutoLaunchBuilder, WindowsEnableMode};
use lastro_core::host::desktop::{self, Window};
use lastro_core::host::{env, text, ui};
use lastro_core::js::sha256_hex;
use serde_json::{json, Value as J};
use server::Ask;
use std::path::PathBuf;
use std::process::{Child, ChildStdout, Command};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Mutex, MutexGuard};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

/// Quits the app that runs, as the tray's item does: for scripts and tests.
const QUIT: &str = "--quit";

pub struct App {
    pub settings: PathBuf,
    pub port: u16,
    pub marked: AtomicBool,
    asks: Sender<Ask>,
    /// The app's own page: what it shows while there is no server to show.
    page: Mutex<J>,
    /// Where in the review app the window was, to go back there when the server does.
    was_at: Mutex<Option<Url>>,
    server: Mutex<Running>,
}

/// The server the app started, if it did.
#[derive(Default)]
struct Running {
    child: Option<Child>,
    quitting: bool,
}

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl App {
    pub fn base(&self) -> String {
        format!("http://127.0.0.1:{}/", self.port)
    }

    pub fn run_server(&self, mut c: Command) -> Result<ChildStdout, String> {
        let mut s = locked(&self.server);
        if s.quitting {
            return Err("the app is quitting".into());
        }
        let mut child = c.spawn().map_err(|e| e.to_string())?;
        let out = child.stdout.take().ok_or("no output")?;
        s.child = Some(child);
        Ok(out)
    }

    /// Whether the server the app started ended; None when it started none. One that ended is forgotten.
    pub fn server_ended(&self) -> Option<bool> {
        let mut s = locked(&self.server);
        let ended = !matches!(s.child.as_mut()?.try_wait(), Ok(None));
        if ended {
            s.child = None;
        }
        Some(ended)
    }

    /// Stops the server the app started, and no other.
    pub fn stop_server(&self) {
        if let Some(mut c) = locked(&self.server).child.take_if(|_| desktop::stops_on_quit(true)) {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    pub fn quit(&self) {
        locked(&self.server).quitting = true;
        self.stop_server();
    }

    pub fn forget_page(&self) {
        *locked(&self.was_at) = None;
    }

    fn is_review(&self, url: &Url) -> bool {
        url.as_str().starts_with(&self.base())
    }
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn is_own_page(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

/// Shows one of the app's own pages, `{page, ...}`, in place of the review app.
pub fn show_page(app: &AppHandle, page: J) {
    let (state, Some(w)) = (app.state::<App>(), main_window(app)) else { return };
    *locked(&state.page) = page.clone();
    match w.url() {
        Ok(at) if !is_own_page(&at) => {
            if state.is_review(&at) {
                *locked(&state.was_at) = Some(at);
            }
            let own = if cfg!(windows) { "http://tauri.localhost/" } else { "tauri://localhost/" };
            let _ = w.navigate(own.parse().expect("an address"));
        }
        _ => drop(app.emit("page", page)),
    }
}

/// Shows the review app where the window was, or its home.
pub fn show_review(app: &AppHandle) {
    let (state, Some(w)) = (app.state::<App>(), main_window(app)) else { return };
    let at = locked(&state.was_at).take().or_else(|| state.base().parse().ok());
    if let Some(at) = at {
        let _ = w.navigate(at);
    }
}

/// The address the person is looking at; empty when the window is not in sight.
pub fn screen(app: &AppHandle) -> String {
    main_window(app).filter(|w| w.is_focused().unwrap_or(false)).and_then(|w| w.url().ok()).map(String::from).unwrap_or_default()
}

/// Brings the window to the front on a page of the review app.
pub fn open_at(app: &AppHandle, url: &str) {
    if let (Some(w), Ok(url)) = (main_window(app), url.parse::<Url>()) {
        if app.state::<App>().is_review(&url) {
            let _ = w.navigate(url);
        }
        on(app, "open-again");
    }
}

/// An event of the window or the tray, carried out as the rule says.
fn on(app: &AppHandle, event: &str) {
    let Ok(does) = desktop::window(event) else { return };
    if does == Window::Quit {
        // Also while the app still starts, with no window yet.
        return app.exit(0);
    }
    let Some(w) = main_window(app) else { return };
    match does {
        Window::Hide => drop(w.hide()),
        Window::Show => {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
        Window::Quit => {}
    }
}

/// An address outside the review server: the default browser's, or of the program LASTRO_DESKTOP_BROWSER names.
fn open_outside(url: &Url) {
    if !["http", "https", "mailto"].contains(&url.scheme()) {
        return;
    }
    let opened = match env("LASTRO_DESKTOP_BROWSER") {
        Some(program) => lastro_core::host::program(program).arg(url.as_str()).spawn().map(drop),
        None => open::that_detached(url.as_str()),
    };
    if let Err(e) = opened {
        eprintln!("cannot open {url}: {e}");
    }
}

/// Asks for the repository's folder and keeps it, or says why not.
fn pick(app: &AppHandle) {
    let state = app.state::<App>();
    let Some(folder) = app.dialog().file().blocking_pick_folder().and_then(|f| f.into_path().ok()) else { return };
    let said = |why: &str| texts::refused(&text(&folder), why);
    let refused = match desktop::choose(&state.settings, &folder) {
        Ok(Ok(())) => {
            let _ = state.asks.send(Ask::Changed);
            return on(app, "menu-open");
        }
        Ok(Err(why)) => said(why),
        Err(e) => e,
    };
    if desktop::chosen(&desktop::settings(&state.settings)).is_none() {
        show_page(app, json!({ "page": "choose", "refused": refused }));
    } else {
        app.dialog().message(refused).title("Lastro").kind(MessageDialogKind::Error).blocking_show();
    }
}

#[tauri::command]
fn page(state: tauri::State<'_, App>) -> J {
    locked(&state.page).clone()
}

#[tauri::command]
fn retry(state: tauri::State<'_, App>) {
    let _ = state.asks.send(Ask::Again);
}

#[tauri::command(async)]
fn choose(app: AppHandle) {
    pick(&app);
}

/// Registers the app to start with Windows the first time, and whenever the person changes it.
fn start_with_windows(app: &AppHandle, on: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut auto = AutoLaunchBuilder::new();
    // For this user alone: left to itself, an elevated app registers for everyone on the machine.
    auto.set_app_name(&app.package_info().name).set_app_path(&text(&exe)).set_args(&[desktop::HIDDEN]).set_windows_enable_mode(WindowsEnableMode::CurrentUser);
    let auto = auto.build().map_err(|e| e.to_string())?;
    if on { auto.enable() } else { auto.disable() }.map_err(|e| e.to_string())?;
    desktop::keep(&app.state::<App>().settings, "startWithWindows", on.into())
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, en: &str, pt: &str| MenuItem::with_id(app, id, texts::say(en, pt), true, None::<&str>);
    let starts = desktop::starts_with_windows(&desktop::settings(&app.state::<App>().settings));
    let startup = CheckMenuItem::with_id(app, "startup", texts::say("Start with Windows", "Iniciar com o Windows"), true, starts, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&item("open", "Open", "Abrir")?, &item("change", "Change repository", "Trocar repositório")?, &startup, &PredefinedMenuItem::separator(app)?, &item("quit", "Quit", "Sair")?],
    )?;
    let mut t = TrayIconBuilder::with_id("main").tooltip("Lastro").menu(&menu).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        t = t.icon(icon.clone());
    }
    t.on_tray_icon_event(|t, e| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
            on(t.app_handle(), "tray-click");
        }
    })
    .on_menu_event(move |app, e| match e.id().as_ref() {
        "open" => on(app, "menu-open"),
        "quit" => on(app, "quit"),
        "change" => {
            let app = app.clone();
            std::thread::spawn(move || pick(&app));
        }
        "startup" => {
            let want = !desktop::starts_with_windows(&desktop::settings(&app.state::<App>().settings));
            if let Err(e) = start_with_windows(app, want) {
                eprintln!("starting with Windows did not change: {e}");
            }
            let _ = startup.set_checked(desktop::starts_with_windows(&desktop::settings(&app.state::<App>().settings)));
        }
        _ => {}
    })
    .build(app)?;
    Ok(())
}

fn window(app: &AppHandle, folder: Option<PathBuf>) -> tauri::Result<()> {
    let (here, popup) = (app.clone(), app.clone());
    let mut w = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Lastro")
        .inner_size(1280.0, 860.0)
        .min_inner_size(480.0, 400.0)
        .visible(desktop::opens_window(&std::env::args().collect::<Vec<_>>()))
        .on_navigation(move |url| {
            let inside = is_own_page(url) || url.as_str() == "about:blank" || here.state::<App>().is_review(url);
            if !inside {
                open_outside(url);
            }
            inside
        })
        .on_new_window(move |url, _| {
            if popup.state::<App>().is_review(&url) {
                main_window(&popup).map(|w| w.navigate(url));
            } else {
                open_outside(&url);
            }
            NewWindowResponse::Deny
        });
    if let Some(folder) = folder {
        w = w.data_directory(folder.join("webview"));
        // For the tests to drive the window. WebView2 reads no such arguments from the environment in an elevated app.
        if let Some(port) = env("LASTRO_DESKTOP_DEBUG_PORT").and_then(|p| p.parse::<u16>().ok()) {
            w = w.additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"));
        }
    }
    w.build()?;
    Ok(())
}

fn main() {
    let (asks, asked) = channel();
    // LASTRO_DESKTOP_DIR keeps everything of the app in another folder, and is another app to Windows: for tests.
    let other = env("LASTRO_DESKTOP_DIR").map(PathBuf::from);
    let mut context = tauri::generate_context!();
    if let Some(dir) = &other {
        context.config_mut().identifier = format!("dev.lastro.desktop.{}", &sha256_hex(text(dir))[..12]);
    }
    let app = tauri::Builder::default()
        // First, so a second start ends here and only tells this one.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| on(app, if args.iter().any(|a| a == QUIT) { "quit" } else { "open-again" })))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![page, retry, choose])
        .on_window_event(|w, e| {
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                on(w.app_handle(), "close");
            }
        })
        .setup(move |app| {
            let settings = other.clone().map_or_else(|| app.path().app_config_dir(), Ok)?.join("settings.json");
            let first = desktop::settings(&settings)["startWithWindows"].is_null();
            app.manage(App {
                settings,
                port: ui::hub_port(),
                marked: AtomicBool::new(false),
                asks,
                page: Mutex::new(json!({ "page": "looking" })),
                was_at: Mutex::default(),
                server: Mutex::default(),
            });
            let handle = app.handle();
            if std::env::args().any(|a| a == QUIT) {
                // Nothing was running.
                handle.exit(0);
                return Ok(());
            }
            if first {
                let on = desktop::starts_with_windows(&json!({}));
                start_with_windows(handle, on).unwrap_or_else(|e| eprintln!("not registered to start with Windows: {e}"));
            }
            tray(handle)?;
            window(handle, other)?;
            let (keeper, updater) = (handle.clone(), handle.clone());
            std::thread::spawn(move || server::keep(&keeper, &asked));
            std::thread::spawn(move || updates::keep(&updater));
            Ok(())
        })
        .build(context)
        .expect("the app starts");
    app.run(|app, e| {
        if let RunEvent::Exit = e {
            app.state::<App>().quit();
        }
    });
}
