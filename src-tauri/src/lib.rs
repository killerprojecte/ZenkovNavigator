#[cfg(desktop)]
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(desktop)]
#[tauri::command]
fn open_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("route-overlay") {
        window.show().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(
        &app,
        "route-overlay",
        WebviewUrl::App("index.html?overlay=1".into()),
    )
    .title("Zenkov · 路线小窗")
    .inner_size(380.0, 355.0)
    .min_inner_size(305.0, 190.0)
    .always_on_top(true)
    .decorations(false)
    .build()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

#[cfg(desktop)]
#[tauri::command]
fn close_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("route-overlay") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default();
    #[cfg(desktop)]
    let app = app.invoke_handler(tauri::generate_handler![open_overlay, close_overlay]);
    app.run(tauri::generate_context!()).expect("run Zenkov Navigator");
}
