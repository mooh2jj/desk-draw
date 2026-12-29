//! 설정과 판서 내용을 로컬 JSON 파일로 보관한다.

use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub shortcut: String,
    pub keep_visible: bool,
    /// 사진 저장 폴더. 없으면 `사진\DeskDraw`
    pub save_dir: Option<PathBuf>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            shortcut: "Alt+KeyD".into(),
            keep_visible: true,
            save_dir: None,
        }
    }
}

fn file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(name))
}

/// 빠른 연속 저장 시 임시 파일 충돌을 막기 위해 쓰기를 직렬화한다.
fn write(app: &AppHandle, name: &str, content: &str) -> Result<(), String> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    let _guard = LOCK.get_or_init(|| Mutex::new(())).lock().unwrap();
    let path = file(app, name)?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

pub fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    let truncated: String = trimmed.chars().take(40).collect();
    if truncated.is_empty() {
        "board".into()
    } else {
        truncated
    }
}

pub fn load_settings(app: &AppHandle) -> Settings {
    file(app, "settings.json")
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    write(app, "settings.json", &json)
}

pub fn load_boards(app: &AppHandle) -> Option<String> {
    let path = file(app, "boards.json").ok()?;
    let json = fs::read_to_string(&path).ok()?;
    if serde_json::from_str::<serde_json::Value>(&json).is_ok() {
        return Some(json);
    }
    // 손상된 파일은 덮어쓰지 않고 따로 남겨 둔다.
    let _ = fs::rename(&path, path.with_extension("broken.json"));
    None
}

pub fn save_boards(app: &AppHandle, json: &str) -> Result<(), String> {
    write(app, "boards.json", json)
}
