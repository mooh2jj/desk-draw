//! 화면 캡처(GDI)와 이미지 클립보드 복사.

use std::{borrow::Cow, ffi::c_void};

use image::RgbaImage;
use windows::Win32::{Foundation::RECT, Graphics::Gdi::*, System::SystemInformation::GetLocalTime};

pub fn capture_rect(rect: RECT) -> Result<RgbaImage, String> {
    let (w, h) = (rect.right - rect.left, rect.bottom - rect.top);
    if w <= 0 || h <= 0 {
        return Err("캡처할 화면을 찾지 못했습니다".into());
    }
    let mut pixels = vec![0u8; w as usize * h as usize * 4];
    let ok = unsafe {
        let screen = GetDC(None);
        let dc = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(dc, bitmap.into());
        let copied = BitBlt(
            dc,
            0,
            0,
            w,
            h,
            Some(screen),
            rect.left,
            rect.top,
            SRCCOPY | CAPTUREBLT,
        )
        .is_ok();
        SelectObject(dc, old);

        let mut info = BITMAPINFO::default();
        info.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // 위에서 아래로
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let lines = GetDIBits(
            dc,
            bitmap,
            0,
            h as u32,
            Some(pixels.as_mut_ptr() as *mut c_void),
            &mut info,
            DIB_RGB_COLORS,
        );
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(dc);
        ReleaseDC(None, screen);
        copied && lines == h
    };
    if !ok {
        return Err("화면을 캡처하지 못했습니다".into());
    }
    for px in pixels.chunks_exact_mut(4) {
        px.swap(0, 2);
        px[3] = 255;
    }
    RgbaImage::from_raw(w as u32, h as u32, pixels).ok_or_else(|| "이미지 변환 실패".into())
}

pub fn copy_to_clipboard(img: RgbaImage) -> Result<(), String> {
    let (width, height) = (img.width() as usize, img.height() as usize);
    arboard::Clipboard::new()
        .and_then(|mut c| {
            c.set_image(arboard::ImageData {
                width,
                height,
                bytes: Cow::Owned(img.into_raw()),
            })
        })
        .map_err(|e| format!("클립보드 복사 실패: {e}"))
}

pub fn timestamp() -> String {
    let t = unsafe { GetLocalTime() };
    format!(
        "{:04}{:02}{:02}_{:02}{:02}{:02}_{:03}",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond, t.wMilliseconds
    )
}
