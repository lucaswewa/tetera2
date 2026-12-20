//! The tetera2 desktop app: the web app's desktop build in a Tauri 2 window, with the core as
//! its sidecar (ADR-0004). The page asks for the core with the `core_endpoint` command, then
//! talks to it over HTTP and WebSockets, as the browser build talks to a remote core.

// A release build is a windowed app, without a console of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod sidecar;

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use sidecar::{Endpoint, Next, Restarts, Sidecar, Source};
use tauri::{Manager, RunEvent};

/// How long `core_endpoint` waits for the core before it answers with why there is none.
const ANSWER_WITHIN: Duration = Duration::from_secs(45);

/// How often the shell looks at whether its sidecar has exited.
const WATCH_EVERY: Duration = Duration::from_millis(100);

/// Where the core stands, once it is known.
enum Core {
    Ready(Endpoint),
    Failed(String),
}

/// The sidecar the app started, and whether the app is stopping it.
#[derive(Default)]
struct Slot {
    sidecar: Option<Sidecar>,
    /// Set as the app exits: no sidecar is kept, or started again, after it.
    stopping: bool,
}

/// The core's state, shared between the thread that starts and watches it and the page's
/// commands. While a sidecar is started, or started again, there is none, and `core_endpoint`
/// waits.
#[derive(Default, Clone)]
struct CoreState {
    inner: Arc<(Mutex<Option<Core>>, Condvar)>,
    slot: Arc<Mutex<Slot>>,
}

impl CoreState {
    fn settle(&self, core: Option<Core>) {
        let (lock, ready) = &*self.inner;
        *lock.lock().unwrap_or_else(|e| e.into_inner()) = core;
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

    fn slot(&self) -> MutexGuard<'_, Slot> {
        self.slot.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Finds the core and, for a binary, starts and watches it, off the main thread.
    fn start(&self) {
        let state = self.clone();
        std::thread::spawn(move || {
            let env: HashMap<String, String> = std::env::vars().collect();
            let exe_dir = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(ToOwned::to_owned))
                .unwrap_or_default();
            match sidecar::find(&env, &exe_dir) {
                Some(Source::Running(endpoint)) => state.settle(Some(Core::Ready(endpoint))),
                Some(Source::Binary(bin)) => state.supervise(&bin),
                None => state.settle(Some(Core::Failed(format!(
                    "no core: set TETERA2_CORE_URL or TETERA2_CORE_BIN, run `cargo xtask dev`, \
                     or put {} beside the app",
                    sidecar::SERVER
                )))),
            }
        });
    }

    /// Starts the sidecar, then watches it: it's started again each time it exits asking for
    /// it, as often as [`Restarts`] allows. Otherwise it's left stopped, and `core_endpoint`
    /// says why.
    fn supervise(&self, bin: &Path) {
        let mut restarts = Restarts::default();
        loop {
            let (sidecar, endpoint) = match Sidecar::start(bin) {
                Ok(started) => started,
                Err(why) => return self.settle(Some(Core::Failed(why))),
            };
            {
                let mut slot = self.slot();
                if slot.stopping {
                    return;
                }
                slot.sidecar = Some(sidecar);
            }
            self.settle(Some(Core::Ready(endpoint)));
            let code = match self.watch() {
                Ok(Some(code)) => code,
                // The app stopped it.
                Ok(None) => return,
                Err(why) => return self.settle(Some(Core::Failed(why))),
            };
            match restarts.after_exit(code, Instant::now()) {
                Next::Restart(why) => {
                    eprintln!("tetera2-desktop: {why}");
                    self.settle(None);
                }
                Next::Stop(why) => {
                    eprintln!("tetera2-desktop: {why}");
                    return self.settle(Some(Core::Failed(why)));
                }
            }
        }
    }

    /// Waits for the sidecar to exit, and gives its exit code; `None` once the app has taken it
    /// to stop it.
    fn watch(&self) -> Result<Option<Option<i32>>, String> {
        loop {
            {
                let mut slot = self.slot();
                let Some(sidecar) = slot.sidecar.as_mut() else {
                    return Ok(None);
                };
                if let Some(code) = sidecar.exited()? {
                    slot.sidecar = None;
                    return Ok(Some(code));
                }
            }
            std::thread::sleep(WATCH_EVERY);
        }
    }

    /// Stops the sidecar the app started, and keeps it from being started again.
    fn stop(&self) {
        let sidecar = {
            let mut slot = self.slot();
            slot.stopping = true;
            slot.sidecar.take()
        };
        drop(sidecar);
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
