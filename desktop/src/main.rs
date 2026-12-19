//! The tetera2 desktop app: the web app's desktop build in a Tauri 2 window, with the core as
//! its sidecar (ADR-0004). The page asks for the core with the `core_endpoint` command, then
//! talks to it over HTTP and WebSockets, as the browser build talks to a remote core.

// A release build is a windowed app, without a console of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod sidecar;

use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use sidecar::{Endpoint, Sidecar, Source};
use tauri::{Manager, RunEvent};

/// How long `core_endpoint` waits for the core before it answers with why there is none.
const ANSWER_WITHIN: Duration = Duration::from_secs(45);

/// Where the core stands, once it is known.
enum Core {
    Ready(Endpoint),
    Failed(String),
}

/// The core's state, shared between the thread that starts it and the page's commands.
#[derive(Default, Clone)]
struct CoreState {
    inner: Arc<(Mutex<Option<Core>>, Condvar)>,
    sidecar: Arc<Mutex<Option<Sidecar>>>,
}

impl CoreState {
    fn settle(&self, core: Core) {
        let (lock, ready) = &*self.inner;
        *lock.lock().unwrap_or_else(|e| e.into_inner()) = Some(core);
        ready.notify_all();
    }

    fn wait(&self) -> Result<Endpoint, String> {
        let (lock, ready) = &*self.inner;
        let guard = lock.lock().unwrap_or_else(|e| e.into_inner());
        let (guard, _) = ready
            .wait_timeout_while(guard, ANSWER_WITHIN, |core| core.is_none())
            .unwrap_or_else(|e| e.into_inner());
        match &*guard {
            Some(Core::Ready(endpoint)) => Ok(endpoint.clone()),
            Some(Core::Failed(why)) => Err(why.clone()),
            None => Err(format!("the core wasn't ready within {ANSWER_WITHIN:?}")),
        }
    }

    /// Finds the core and, for a binary, starts it, off the main thread.
    fn start(&self) {
        let state = self.clone();
        std::thread::spawn(move || {
            let env: HashMap<String, String> = std::env::vars().collect();
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(ToOwned::to_owned))
                .unwrap_or_default();
            let core = match sidecar::find(&env, &exe_dir) {
                Some(Source::Running(endpoint)) => Core::Ready(endpoint),
                Some(Source::Binary(bin)) => match Sidecar::start(&bin) {
                    Ok((sidecar, endpoint)) => {
                        *state.sidecar.lock().unwrap_or_else(|e| e.into_inner()) = Some(sidecar);
                        Core::Ready(endpoint)
                    }
                    Err(why) => Core::Failed(why),
                },
                None => Core::Failed(format!(
                    "no core: set TETERA2_CORE_URL or TETERA2_CORE_BIN, run `cargo xtask dev`, \
                     or put {} beside the app",
                    sidecar::SERVER
                )),
            };
            state.settle(core);
        });
    }

    /// Stops a sidecar the app started.
    fn stop(&self) {
        drop(
            self.sidecar
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .take(),
        );
    }
}

/// Where the core is, and the token to reach it with: the page's one command.
#[tauri::command]
async fn core_endpoint(state: tauri::State<'_, CoreState>) -> Result<Endpoint, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.wait())
        .await
        .map_err(|e| format!("waiting for the core failed: {e}"))?
}

fn main() {
    let core = CoreState::default();
    core.start();
    let app = tauri::Builder::default()
        .manage(core)
        .invoke_handler(tauri::generate_handler![core_endpoint])
        .build(tauri::generate_context!())
        .expect("the Tauri app couldn't be built");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            app.state::<CoreState>().stop();
        }
    });
}
