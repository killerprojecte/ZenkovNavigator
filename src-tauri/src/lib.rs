#[cfg(desktop)]
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[cfg(desktop)]
#[tauri::command]
// Win32 WebView2 creation can deadlock in a synchronous IPC handler.
async fn open_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("route-overlay") {
        window.show().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(
        &app,
        "route-overlay",
        WebviewUrl::App("index.html".into()),
    )
    .title("Zenkov · 路线小窗")
    .inner_size(410.0, 410.0)
    .min_inner_size(330.0, 300.0)
    .always_on_top(true)
    .build()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

#[cfg(desktop)]
#[tauri::command]
async fn close_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("route-overlay") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default();
    #[cfg(desktop)]
    let app = app
        .invoke_handler(tauri::generate_handler![open_overlay, close_overlay])
        .on_window_event(|window, event| {
            // No tray/background process: the auxiliary window must not keep the app alive.
            if matches!(event, WindowEvent::Destroyed) {
                match window.label() {
                    "main" => window.app_handle().exit(0),
                    "route-overlay" => {
                        let _ = window.emit("zenkov-overlay-closed", ());
                    }
                    _ => {}
                }
            }
        });
    app.run(tauri::generate_context!()).expect("run Zenkov Navigator");
}
