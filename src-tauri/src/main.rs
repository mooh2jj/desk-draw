#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod capture;
mod folder;
mod overlay;
mod store;

use std::{path::PathBuf, sync::Mutex};

use serde::Serialize;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use overlay::Overlay;
use store::Settings;

struct AppSettings(Mutex<Settings>);

/// 단축키 등록에 실패했을 때 프런트엔드 시작 후 보여줄 메시지.
struct StartupWarning(Mutex<Option<String>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InitPayload {
    settings: Settings,
    default_save_dir: PathBuf,
    annotate: bool,
    monitor: String,
    boards: Option<String>,
    warning: Option<String>,
    quiet: bool,
}

fn is_autostarted() -> bool {
    std::env::args().any(|a| a == "--autostart")
}

#[tauri::command]
fn init(
    app: AppHandle,
    settings: State<AppSettings>,
    overlay: State<Overlay>,
    warning: State<StartupWarning>,
) -> InitPayload {
    InitPayload {
        settings: settings.0.lock().unwrap().clone(),
        default_save_dir: default_image_dir(&app).unwrap_or_default(),
        annotate: overlay.is_annotating(),
        monitor: overlay.monitor(),
        boards: store::load_boards(&app),
        warning: warning.0.lock().unwrap().take(),
        quiet: is_autostarted(),
    }
}

#[tauri::command]
fn exit_annotate(app: AppHandle) {
    overlay::set_annotate(&app, false, true);
}

#[tauri::command]
fn quit_ready(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn save_boards(app: AppHandle, json: String) -> Result<(), String> {
    store::save_boards(&app, &json)
}

#[tauri::command]
fn set_shortcut(
    app: AppHandle,
    settings: State<AppSettings>,
    shortcut: String,
) -> Result<(), String> {
    let next: Shortcut = shortcut
        .parse()
        .map_err(|_| "지원하지 않는 단축키입니다".to_string())?;
    let mut current = settings.0.lock().unwrap();
    if current.shortcut == shortcut && app.global_shortcut().is_registered(next) {
        return Ok(());
    }
    // 새 키가 등록된 뒤에만 기존 키를 해제해서, 실패해도 단축키가 사라지지 않게 한다.
    register_shortcut(&app, next)?;
    if let Ok(old) = current.shortcut.parse::<Shortcut>() {
        if old != next {
            let _ = app.global_shortcut().unregister(old);
        }
    }
    current.shortcut = shortcut;
    store::save_settings(&app, &current)
}

fn default_image_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let pictures = app.path().picture_dir().map_err(|e| e.to_string())?;
    Ok(pictures.join("DeskDraw"))
}

/// 사진을 저장할 폴더. 없으면 만든다.
fn image_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let custom = app.state::<AppSettings>().0.lock().unwrap().save_dir.clone();
    let dir = match custom {
        Some(dir) => dir,
        None => default_image_dir(app)?,
    };
    std::fs::create_dir_all(&dir).map_err(|e| {
        format!("저장 폴더({})를 쓸 수 없습니다. 설정에서 바꿔 주세요. {e}", dir.display())
    })?;
    Ok(dir)
}

fn set_save_dir(app: &AppHandle, dir: Option<PathBuf>) -> Result<(), String> {
    let state = app.state::<AppSettings>();
    let mut current = state.0.lock().unwrap();
    let next = Settings {
        save_dir: dir,
        ..current.clone()
    };
    store::save_settings(app, &next)?;
    *current = next;
    Ok(())
}

/// 폴더를 고르게 하고, 실제로 쓸 수 있는 폴더일 때만 설정에 저장한다.
#[tauri::command(async)]
fn choose_save_dir(app: AppHandle) -> Result<Option<PathBuf>, String> {
    // 이전 폴더가 사라졌어도 새 폴더는 고를 수 있어야 한다.
    let initial = image_dir(&app).or_else(|_| default_image_dir(&app))?;
    let picked = folder::pick(overlay::owner(&app), initial);
    overlay::sync_enabled(&app);
    let Some(dir) = picked? else {
        return Ok(None);
    };
    let probe = dir.join(format!(".deskdraw-{}.tmp", capture::timestamp()));
    std::fs::File::create_new(&probe)
        .map_err(|e| format!("이 폴더에는 저장할 수 없습니다: {e}"))?;
    let _ = std::fs::remove_file(&probe);
    set_save_dir(&app, Some(dir.clone()))?;
    Ok(Some(dir))
}

#[tauri::command]
fn reset_save_dir(app: AppHandle) -> Result<(), String> {
    set_save_dir(&app, None)
}

#[tauri::command]
fn open_save_dir(app: AppHandle) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(image_dir(&app)?)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// 프런트엔드가 만든 투명 배경 PNG를 클립보드로 복사한다.
#[tauri::command]
fn copy_png(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("잘못된 이미지 데이터입니다".into());
    };
    let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map_err(|e| e.to_string())?
        .into_rgba8();
    capture::copy_to_clipboard(img)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| "board".into())
}

/// 프런트엔드가 합성한 화이트보드 PNG를 저장하고 클립보드에도 복사한다.
#[tauri::command]
fn save_png(app: AppHandle, request: tauri::ipc::Request) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("잘못된 이미지 데이터입니다".into());
    };
    let raw_name = request
        .headers()
        .get("x-board-name")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .unwrap_or_else(|| "board".into());
    let name = store::sanitize_filename(&raw_name);
    let img = image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map_err(|e| e.to_string())?
        .into_rgba8();
    let dir = image_dir(&app)?;
    let path = dir.join(format!("DeskDraw_{}_{}.png", name, capture::timestamp()));
    img.save(&path).map_err(|e| e.to_string())?;
    capture::copy_to_clipboard(img)?;
    Ok(path.display().to_string())
}

/// 스포이드용 화면 픽셀: 너비와 높이(u32 LE) 다음에 RGBA.
#[tauri::command(async)]
fn screen_pixels(overlay: State<Overlay>) -> Result<tauri::ipc::Response, String> {
    let img = capture::capture_rect(overlay.rect())?;
    let mut bytes = Vec::with_capacity(8 + img.as_raw().len());
    bytes.extend_from_slice(&img.width().to_le_bytes());
    bytes.extend_from_slice(&img.height().to_le_bytes());
    bytes.extend_from_slice(img.as_raw());
    Ok(tauri::ipc::Response::new(bytes))
}

/// 배경 화면과 판서를 함께 저장하고 클립보드에도 복사한다.
#[tauri::command(async)]
fn capture_screen(app: AppHandle, overlay: State<Overlay>) -> Result<String, String> {
    let img = capture::capture_rect(overlay.rect())?;
    let dir = image_dir(&app)?;
    let path = dir.join(format!("DeskDraw_{}.png", capture::timestamp()));
    img.save(&path).map_err(|e| e.to_string())?;
    capture::copy_to_clipboard(img)?;
    Ok(path.display().to_string())
}

fn register_shortcut(app: &AppHandle, shortcut: Shortcut) -> Result<(), String> {
    app.global_shortcut()
        .on_shortcut(shortcut, |app, _, event| {
            if event.state() == ShortcutState::Pressed {
                overlay::toggle(app);
            }
        })
        .map_err(|_| "다른 프로그램이 이미 사용 중인 단축키입니다".to_string())
}

fn build_tray(app: &AppHandle, keep_visible: bool) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "판서 시작 / 종료", true, None::<&str>)?;
    let keep = CheckMenuItem::with_id(
        app,
        "keep",
        "투과 모드에서 판서 유지",
        true,
        keep_visible,
        None::<&str>,
    )?;
    let auto = CheckMenuItem::with_id(
        app,
        "autostart",
        "Windows 시작 시 자동 실행",
        true,
        app.autolaunch().is_enabled().unwrap_or(false),
        None::<&str>,
    )?;
    let settings = MenuItem::with_id(app, "settings", "설정…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &toggle,
            &PredefinedMenuItem::separator(app)?,
            &keep,
            &auto,
            &settings,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().expect("bundled icon").clone())
        .tooltip("DeskDraw")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                overlay::toggle(tray.app_handle());
            }
        })
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "toggle" => overlay::toggle(app),
            "keep" => {
                let on = keep.is_checked().unwrap_or(true);
                let state = app.state::<AppSettings>();
                let mut settings = state.0.lock().unwrap();
                settings.keep_visible = on;
                let _ = store::save_settings(app, &settings);
                let _ = app.emit("keep-visible", on);
            }
            "autostart" => {
                let launcher = app.autolaunch();
                let _ = if auto.is_checked().unwrap_or(false) {
                    launcher.enable()
                } else {
                    launcher.disable()
                };
                // 등록이 실패했을 수 있으므로 실제 상태를 다시 반영한다.
                let _ = auto.set_checked(launcher.is_enabled().unwrap_or(false));
            }
            "settings" => {
                overlay::set_annotate(app, true, false);
                let _ = app.emit("open-settings", ());
            }
            "quit" => {
                let _ = app.emit("flush-save", ());
                let handle = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(500));
                    handle.exit(0);
                });
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            overlay::set_annotate(app, true, false);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .invoke_handler(tauri::generate_handler![
            init,
            exit_annotate,
            quit_ready,
            save_boards,
            set_shortcut,
            choose_save_dir,
            reset_save_dir,
            open_save_dir,
            copy_png,
            save_png,
            capture_screen,
            screen_pixels
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let settings = store::load_settings(&handle);

            let registered = settings
                .shortcut
                .parse::<Shortcut>()
                .map_err(|_| "단축키 설정을 읽을 수 없습니다".to_string())
                .and_then(|s| register_shortcut(&handle, s));
            let warning = registered
                .err()
                .map(|e| format!("{e}. 트레이 메뉴의 설정에서 단축키를 바꿔 주세요."));

            build_tray(&handle, settings.keep_visible)?;
            app.manage(StartupWarning(Mutex::new(warning)));
            app.manage(AppSettings(Mutex::new(settings)));
            overlay::setup(&handle)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run DeskDraw");
}
