//! Looks for a new version when the app opens and once a day, and installs it only when the person accepts.

use crate::{notices, texts, App};
use lastro_core::host::desktop::{checks, update, Update as Do};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Runs until the app ends.
pub fn keep(app: &AppHandle) {
    let mut last: Option<Instant> = None;
    loop {
        if checks(last.map(|l| l.elapsed())) {
            last = Some(Instant::now());
            // No network, or a release whose installer is still being built: it looks again tomorrow.
            let found = tauri::async_runtime::block_on(look(app)).unwrap_or_else(|e| {
                eprintln!("no update: {e}");
                None
            });
            if let Some(u) = found.filter(|_| update(true, None, false) == Do::Ask) {
                let (app_, body) = (app.clone(), texts::say("Click to install it.", "Clique para instalar."));
                notices::show(app, &texts::say(&format!("Lastro {} is available", u.version), &format!("O Lastro {} está disponível", u.version)), &body, move || ask(&app_, &u));
            }
        }
        std::thread::sleep(Duration::from_secs(600));
    }
}

async fn look(app: &AppHandle) -> Result<Option<Update>, Error> {
    let app_ = app.clone();
    // Installing ends this process without the usual exit.
    app.updater_builder().on_before_exit(move || app_.state::<App>().quit()).build()?.check().await
}

fn ask(app: &AppHandle, u: &Update) {
    let question = texts::say(&format!("Install Lastro {} now? The app closes and opens again.", u.version), &format!("Instalar o Lastro {} agora? O app fecha e abre de novo.", u.version));
    let buttons = MessageDialogButtons::OkCancelCustom(texts::say("Install", "Instalar"), texts::say("Not now", "Agora não"));
    let yes = app.dialog().message(question).title("Lastro").buttons(buttons).blocking_show();
    if update(true, Some(yes), true) != Do::Install {
        return;
    }
    let got = tauri::async_runtime::block_on(u.download(|_, _| {}, || {}));
    let failed = match got {
        Ok(bytes) => u.install(bytes).err().map(|e| e.to_string()),
        Err(e) if unsigned(&e) && update(true, Some(yes), false) == Do::Refuse => Some(texts::say("its signature does not match, so it was refused", "a assinatura não confere, então ela foi recusada")),
        Err(e) => Some(e.to_string()),
    };
    if let Some(why) = failed {
        let said = texts::say(&format!("The update was not installed: {why}. Lastro stays on this version."), &format!("A atualização não foi instalada: {why}. O Lastro continua nesta versão."));
        app.dialog().message(said).title("Lastro").kind(MessageDialogKind::Error).blocking_show();
    }
}

/// The download is complete, but it is not what the release's key signed.
fn unsigned(e: &Error) -> bool {
    matches!(e, Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_))
}
