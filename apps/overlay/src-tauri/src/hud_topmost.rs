//! Keep the HUD above Path of Exile in Windowed Fullscreen.
//!
//! Borderless game windows can be topmost themselves, and among topmost
//! windows the one activated last wins, so each time the game takes focus it
//! covers the HUD. The HUD is never activated (it must not steal focus), so it
//! never wins that race on its own.
//!
//! Fix: an event hook on foreground changes (no polling). When a Path of
//! Exile window becomes the foreground window and the HUD is visible, re-pin
//! the HUD to the top of the topmost band without activating it. The hook
//! thread sleeps in GetMessage between events, so it costs nothing at idle.
//!
//! Exclusive fullscreen can't be fixed here: nothing draws over it.

use std::sync::atomic::{AtomicIsize, Ordering};
use tauri::{AppHandle, Manager};

/// HUD window handle, read by the hook callback (which has no context pointer).
static HUD_HWND: AtomicIsize = AtomicIsize::new(0);

fn hud_hwnd(app: &AppHandle) -> Option<isize> {
    let hud = app.get_webview_window("hud")?;
    #[cfg(windows)]
    {
        hud.hwnd().ok().map(|h| h.0 as isize)
    }
    #[cfg(not(windows))]
    {
        let _ = hud;
        None
    }
}

/// Put the HUD back on top of every topmost window (no activation, no move).
pub fn raise_hud(app: &AppHandle) {
    if let Some(h) = hud_hwnd(app) {
        HUD_HWND.store(h, Ordering::Relaxed);
        imp::raise(h);
    }
}

/// Start the foreground hook. Call once from setup.
pub fn start(app: &AppHandle) {
    if let Some(h) = hud_hwnd(app) {
        HUD_HWND.store(h, Ordering::Relaxed);
    }
    imp::start_hook();
}

/// Frontend hook: re-pin after it shows the HUD itself.
#[tauri::command]
pub fn raise_hud_window(app: AppHandle) {
    raise_hud(&app);
}

#[cfg(windows)]
mod imp {
    use super::HUD_HWND;
    use std::ffi::c_void;
    use std::sync::atomic::Ordering;

    type Hwnd = *mut c_void;
    type WinEventProc = unsafe extern "system" fn(Hwnd, u32, Hwnd, i32, i32, u32, u32);

    #[repr(C)]
    struct Msg {
        hwnd: Hwnd,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        pt: [i32; 2],
        l_private: u32,
    }

    const HWND_TOPMOST: isize = -1;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_NOOWNERZORDER: u32 = 0x0200;
    const EVENT_SYSTEM_FOREGROUND: u32 = 0x0003;
    const WINEVENT_OUTOFCONTEXT: u32 = 0x0000;
    const WINEVENT_SKIPOWNPROCESS: u32 = 0x0002;
    const OBJID_WINDOW: i32 = 0;

    #[link(name = "user32")]
    extern "system" {
        fn SetWindowPos(
            hwnd: Hwnd,
            after: Hwnd,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            flags: u32,
        ) -> i32;
        fn IsWindowVisible(hwnd: Hwnd) -> i32;
        fn GetWindowTextW(hwnd: Hwnd, text: *mut u16, max: i32) -> i32;
        fn SetWinEventHook(
            min: u32,
            max: u32,
            module: *mut c_void,
            proc_: Option<WinEventProc>,
            pid: u32,
            tid: u32,
            flags: u32,
        ) -> *mut c_void;
        fn GetMessageW(msg: *mut Msg, hwnd: Hwnd, min: u32, max: u32) -> i32;
        fn TranslateMessage(msg: *const Msg) -> i32;
        fn DispatchMessageW(msg: *const Msg) -> isize;
    }

    pub fn raise(hud: isize) {
        unsafe {
            SetWindowPos(
                hud as Hwnd,
                HWND_TOPMOST as Hwnd,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
            );
        }
    }

    fn visible(hwnd: isize) -> bool {
        unsafe { IsWindowVisible(hwnd as Hwnd) != 0 }
    }

    fn is_poe(hwnd: Hwnd) -> bool {
        let mut buf = [0u16; 64];
        let n = unsafe { GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if n <= 0 {
            return false;
        }
        let title = String::from_utf16_lossy(&buf[..n as usize]);
        let t = title.trim();
        t == "Path of Exile" || t == "Path of Exile 2"
    }

    unsafe extern "system" fn on_foreground(
        _hook: Hwnd,
        _event: u32,
        hwnd: Hwnd,
        id_object: i32,
        _child: i32,
        _thread: u32,
        _time: u32,
    ) {
        if id_object != OBJID_WINDOW || hwnd.is_null() {
            return;
        }
        let hud = HUD_HWND.load(Ordering::Relaxed);
        if hud == 0 || !visible(hud) || !is_poe(hwnd) {
            return;
        }
        raise(hud);
        // The game may finish its own z-order shuffle just after activation;
        // one late re-pin covers that without polling.
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(250));
            if visible(hud) {
                raise(hud);
            }
        });
    }

    pub fn start_hook() {
        std::thread::Builder::new()
            .name("hud-topmost".into())
            .spawn(|| unsafe {
                let hook = SetWinEventHook(
                    EVENT_SYSTEM_FOREGROUND,
                    EVENT_SYSTEM_FOREGROUND,
                    std::ptr::null_mut(),
                    Some(on_foreground),
                    0,
                    0,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                );
                if hook.is_null() {
                    eprintln!("[ExiledOrb] HUD topmost hook failed to install");
                    return;
                }
                // Out-of-context hooks deliver through this thread's queue.
                let mut msg: Msg = std::mem::zeroed();
                while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            })
            .ok();
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn raise(_hud: isize) {}
    pub fn start_hook() {}
}
