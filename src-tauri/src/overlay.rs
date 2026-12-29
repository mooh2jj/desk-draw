//! 투명 최상단 오버레이 창의 모드 전환 (클릭 투과 <-> 판서).

use std::{
    sync::{
        atomic::{AtomicBool, AtomicIsize, AtomicUsize, Ordering},
        Mutex,
    },
    time::Duration,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    core::w,
    Win32::{
        Foundation::{HANDLE, HWND, POINT, RECT},
        Graphics::Gdi::{
            GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITORINFOEXW,
            MONITOR_DEFAULTTOPRIMARY,
        },
        UI::{
            Input::KeyboardAndMouse::EnableWindow,
            WindowsAndMessaging::*,
        },
    },
};

pub struct Overlay {
    hwnd: isize,
    annotating: AtomicBool,
    /// 판서를 시작할 때마다 증가한다. 이전 판서의 감시 스레드를 구분한다.
    session: AtomicUsize,
    /// 판서 시작 직전에 활성 상태였던 창. 종료할 때 포커스를 돌려준다.
    previous: AtomicIsize,
    placement: Mutex<(String, RECT)>,
}

impl Overlay {
    pub fn is_annotating(&self) -> bool {
        self.annotating.load(Ordering::SeqCst)
    }
    pub fn monitor(&self) -> String {
        self.placement.lock().unwrap().0.clone()
    }
    pub fn rect(&self) -> RECT {
        self.placement.lock().unwrap().1
    }
    fn hwnd(&self) -> HWND {
        HWND(self.hwnd as *mut _)
    }
}

#[derive(Clone, Serialize)]
struct ModeEvent {
    annotate: bool,
    monitor: String,
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let window = app.get_webview_window("main").expect("main window");
    let hwnd = window.hwnd()?.0 as isize;
    app.manage(Overlay {
        hwnd,
        annotating: AtomicBool::new(false),
        session: AtomicUsize::new(0),
        previous: AtomicIsize::new(0),
        placement: Mutex::new(Default::default()),
    });

    let overlay = app.state::<Overlay>();
    unsafe {
        // 화면 전체를 덮어도 셸이 "전체 화면 앱"으로 취급해 작업 표시줄을 내리지 않게 한다.
        let _ = SetPropW(overlay.hwnd(), w!("NonRudeHWND"), Some(HANDLE(1 as *mut _)));
    }
    move_to_cursor_monitor(&overlay);
    apply_style(&overlay, false);
    unsafe {
        let _ = ShowWindow(overlay.hwnd(), SW_SHOWNOACTIVATE);
    }
    Ok(())
}

pub fn toggle(app: &AppHandle) {
    let on = !app.state::<Overlay>().is_annotating();
    set_annotate(app, on, true);
}

/// `restore_focus`: 투과 모드로 돌아갈 때 이전 창에 포커스를 돌려줄지 여부.
pub fn set_annotate(app: &AppHandle, on: bool, restore_focus: bool) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let overlay = handle.state::<Overlay>();
        if overlay.annotating.swap(on, Ordering::SeqCst) == on {
            return;
        }
        if on {
            let foreground = unsafe { GetForegroundWindow() };
            overlay
                .previous
                .store(foreground.0 as isize, Ordering::SeqCst);
            move_to_cursor_monitor(&overlay);
            apply_style(&overlay, true);
            unsafe {
                let _ = SetForegroundWindow(overlay.hwnd());
            }
            if let Some(window) = handle.get_webview_window("main") {
                let _ = window.set_focus();
            }
            let session = overlay.session.fetch_add(1, Ordering::SeqCst) + 1;
            watch_foreground(handle.clone(), session);
        } else {
            if restore_focus {
                return_focus(&overlay);
            }
            apply_style(&overlay, false);
        }
        let _ = handle.emit(
            "mode",
            ModeEvent {
                annotate: on,
                monitor: overlay.monitor(),
            },
        );
    });
}

/// 폴더 선택 창의 부모로 쓸 창 핸들.
pub fn owner(app: &AppHandle) -> isize {
    app.state::<Overlay>().hwnd
}

/// 모달 창은 닫힐 때 부모 창을 활성화하므로, 그사이 투과 모드로 바뀌었다면 다시 비활성화한다.
pub fn sync_enabled(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let overlay = handle.state::<Overlay>();
        unsafe {
            let _ = EnableWindow(overlay.hwnd(), overlay.is_annotating());
        }
    });
}

fn return_focus(overlay: &Overlay) {
    let previous = HWND(overlay.previous.load(Ordering::SeqCst) as *mut _);
    unsafe {
        let usable = !previous.is_invalid()
            && previous != overlay.hwnd()
            && IsWindow(Some(previous)).as_bool()
            && IsWindowVisible(previous).as_bool();
        let target = if usable { previous } else { GetShellWindow() };
        let _ = SetForegroundWindow(target);
    }
}

fn apply_style(overlay: &Overlay, annotate: bool) {
    let hwnd = overlay.hwnd();
    let passive = (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE).0 as isize;
    unsafe {
        let mut style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        style |= (WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST).0 as isize;
        style &= !(WS_EX_APPWINDOW.0 as isize);
        if annotate {
            style &= !passive;
        } else {
            style |= passive;
        }
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style);
        // 최상단 창이라, 다른 앱이 닫힐 때 Windows가 포커스를 넘기지 않도록 투과 중에는 비활성화한다.
        let _ = EnableWindow(hwnd, annotate);
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }
}

fn move_to_cursor_monitor(overlay: &Overlay) {
    let mut info = MONITORINFOEXW::default();
    info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    unsafe {
        let mut cursor = POINT::default();
        let _ = GetCursorPos(&mut cursor);
        let monitor = MonitorFromPoint(cursor, MONITOR_DEFAULTTOPRIMARY);
        if !GetMonitorInfoW(monitor, &mut info as *mut _ as *mut MONITORINFO).as_bool() {
            return;
        }
        let r = info.monitorInfo.rcMonitor;
        // DPI가 다른 모니터로 옮기면 WM_DPICHANGED 처리 중 크기가 바뀌므로 한 번 더 맞춘다.
        for _ in 0..2 {
            let _ = SetWindowPos(
                overlay.hwnd(),
                Some(HWND_TOPMOST),
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                SWP_NOACTIVATE,
            );
        }
        let len = info.szDevice.iter().position(|&c| c == 0).unwrap_or(32);
        *overlay.placement.lock().unwrap() = (String::from_utf16_lossy(&info.szDevice[..len]), r);
    }
}

/// 다른 프로그램이 포커스를 가져가면(Alt+Tab 등) 입력이 잠기지 않도록 자동으로 투과 모드로 돌아간다.
///
/// 포커스 이벤트는 상대 창이 응답하지 않으면 늦거나 오지 않으므로 활성 창을 직접 확인한다.
/// 판서 모드인 동안에만 돌아서 유휴 상태에는 비용이 없다.
fn watch_foreground(app: AppHandle, session: usize) {
    std::thread::spawn(move || {
        let mut had_focus = false;
        loop {
            std::thread::sleep(Duration::from_millis(100));
            let overlay = app.state::<Overlay>();
            if !overlay.is_annotating() || overlay.session.load(Ordering::SeqCst) != session {
                return;
            }
            let mut pid = 0;
            unsafe {
                GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
            }
            if pid == std::process::id() {
                had_focus = true;
            } else if had_focus && pid != 0 {
                set_annotate(&app, false, false);
                return;
            }
        }
    });
}
