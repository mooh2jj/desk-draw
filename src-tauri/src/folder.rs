//! Windows 폴더 선택 창.

use std::path::{Path, PathBuf};

use windows::{
    core::{Result, HSTRING},
    Win32::{
        Foundation::{ERROR_CANCELLED, HWND},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
        },
        UI::Shell::{
            FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName,
            FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
        },
    },
};

/// 취소하면 `None`. 창이 닫힐 때까지 막히므로 메인 스레드에서 부르지 않는다.
pub fn pick(owner: isize, initial: PathBuf) -> std::result::Result<Option<PathBuf>, String> {
    // 폴더 창에는 STA가 필요하므로 COM 상태를 알 수 없는 스레드 풀 대신 새 스레드를 쓴다.
    std::thread::spawn(move || unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).ok()?;
        let result = show(HWND(owner as *mut _), &initial);
        CoUninitialize();
        result
    })
    .join()
    .map_err(|_| "폴더 선택 창을 열지 못했습니다".to_string())?
    .map_err(|e| format!("폴더 선택 창을 열지 못했습니다: {}", e.message()))
}

unsafe fn show(owner: HWND, initial: &Path) -> Result<Option<PathBuf>> {
    let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
    dialog.SetOptions(dialog.GetOptions()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;
    dialog.SetTitle(&HSTRING::from("사진을 저장할 폴더 선택"))?;
    if let Ok(item) =
        SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(initial), None)
    {
        let _ = dialog.SetFolder(&item);
    }
    match dialog.Show(Some(owner)) {
        Err(e) if e.code() == ERROR_CANCELLED.to_hresult() => return Ok(None),
        other => other?,
    }
    let name = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
    let path = name.to_hstring();
    CoTaskMemFree(Some(name.0 as *const _));
    Ok(Some(PathBuf::from(path.to_os_string())))
}
