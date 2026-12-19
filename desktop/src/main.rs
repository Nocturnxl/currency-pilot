#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod feed;
use tauri::Manager;

#[tauri::command]
async fn hour(app: tauri::AppHandle, start: u64) -> Result<serde_json::Value, String> {
    let path = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || feed::fetch(&path, start))
        .await
        .map_err(|_| "Exchange worker failed.")?
}
#[tauri::command]
fn finish_check(app: tauri::AppHandle, passed: bool) {
    if std::env::args().any(|s| s == "--check-ui" || s == "--check-online") {
        app.exit(if passed { 0 } else { 3 })
    }
}
fn main() {
    let offline = std::env::args().any(|s| s == "--check-ui");
    let online = std::env::args().any(|s| s == "--check-online");
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![hour, finish_check])
        .setup(move |app| {
            let window = app.get_webview_window("main").unwrap();
            if online || offline {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(90));
                    handle.exit(4)
                });
                let app_web = window.clone();
                std::thread::spawn(move || {
                    for _ in 0..80 {
                        std::thread::sleep(std::time::Duration::from_millis(400));
                        let _ = app_web.eval(format!("window.pilotTest?.({online})"));
                    }
                });
            } else {
                window.show()?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("WebView2 startup");
}
