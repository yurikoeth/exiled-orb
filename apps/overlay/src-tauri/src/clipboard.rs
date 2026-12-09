use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// Checks if clipboard text looks like a PoE item
fn is_poe_item(text: &str) -> bool {
    text.contains("Item Class:") || (text.contains("Rarity:") && text.contains("--------"))
}

/// The game windows' titles ("Path of Exile", "Path of Exile 2").
fn is_poe_window_title(title: &str) -> bool {
    let t = title.trim();
    t == "Path of Exile" || t == "Path of Exile 2"
}

/// Title of the window that currently has focus (empty when unknown).
fn foreground_window_title() -> String {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 256];
        let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if n <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..n as usize])
    }
}

/// Read clipboard text using raw Win32 API (more reliable than arboard)
fn read_clipboard_win32() -> Option<String> {
    use std::ptr;

    unsafe {
        // OpenClipboard with NULL owner — retries on failure
        let mut opened = false;
        for _ in 0..3 {
            if OpenClipboard(ptr::null_mut()) != 0 {
                opened = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        if !opened {
            return None;
        }

        let handle = GetClipboardData(CF_UNICODETEXT);
        if handle.is_null() {
            CloseClipboard();
            return None;
        }

        let ptr = GlobalLock(handle) as *const u16;
        if ptr.is_null() {
            CloseClipboard();
            return None;
        }

        // Find null terminator
        let mut len = 0;
        while *ptr.add(len) != 0 {
            len += 1;
        }

        let slice = std::slice::from_raw_parts(ptr, len);
        let text = String::from_utf16_lossy(slice);

        GlobalUnlock(handle);
        CloseClipboard();

        Some(text)
    }
}

const CF_UNICODETEXT: u32 = 13;

extern "system" {
    fn OpenClipboard(hwnd: *mut std::ffi::c_void) -> i32;
    fn CloseClipboard() -> i32;
    fn GetClipboardData(format: u32) -> *mut std::ffi::c_void;
    fn GlobalLock(hmem: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    fn GlobalUnlock(hmem: *mut std::ffi::c_void) -> i32;
    fn GetClipboardSequenceNumber() -> u32;
    fn GetForegroundWindow() -> *mut std::ffi::c_void;
    fn GetWindowTextW(hwnd: *mut std::ffi::c_void, text: *mut u16, max: i32) -> i32;
}

/// Watches for item copies made IN THE GAME and emits "clipboard-item".
///
/// GGG policy (developer docs, clarified for 3.30): the clipboard may only be
/// read once per manual key press, with the user aware of it. So the watcher
/// only polls the clipboard SEQUENCE NUMBER (no read), and reads the text only
/// when the sequence changed while a Path of Exile window had focus — i.e.
/// right after the player's own Ctrl+C in the game. Copies made in any other
/// app are never read.
///
/// Change detection uses the Windows clipboard SEQUENCE NUMBER, not the text
/// content: every copy bumps the sequence, so Ctrl+C-ing the SAME item again
/// (check price → dismiss → re-copy to re-check) re-emits. Content comparison
/// silently swallowed that — the panel never reappeared. The sequence also
/// means whatever is already on the clipboard at app launch is NOT emitted;
/// only copies made while the app is running trigger.
pub fn start_clipboard_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        eprintln!("[ExiledOrb] Clipboard watcher started (Win32 API, sequence-number)");

        // GetClipboardSequenceNumber needs no open clipboard and never blocks.
        let mut last_seq = unsafe { GetClipboardSequenceNumber() };

        loop {
            // Cheap: no clipboard access, just a counter.
            std::thread::sleep(Duration::from_millis(100));

            let seq = unsafe { GetClipboardSequenceNumber() };
            if seq == last_seq {
                continue;
            }
            last_seq = seq;

            // Only a copy made while the game was focused is read.
            if !is_poe_window_title(&foreground_window_title()) {
                continue;
            }

            let text = match read_clipboard_win32() {
                Some(t) if !t.is_empty() => t,
                _ => continue,
            };

            if is_poe_item(&text) {
                eprintln!(
                    "[ExiledOrb] Clipboard: detected PoE item ({} chars, seq {})",
                    text.len(),
                    seq
                );
                match app.emit("clipboard-item", text) {
                    Ok(_) => eprintln!("[ExiledOrb] Clipboard: event emitted OK"),
                    Err(e) => eprintln!("[ExiledOrb] Clipboard: emit failed: {}", e),
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{is_poe_item, is_poe_window_title};

    #[test]
    fn only_the_game_windows_count() {
        assert!(is_poe_window_title("Path of Exile"));
        assert!(is_poe_window_title("Path of Exile 2"));
        assert!(!is_poe_window_title(
            "Path of Exile 2 - Trade - Google Chrome"
        ));
        assert!(!is_poe_window_title("ExiledOrb"));
        assert!(!is_poe_window_title(""));
    }

    #[test]
    fn item_class_header_is_an_item() {
        assert!(is_poe_item("Item Class: Rings\nRarity: Rare\nDoom Loop"));
    }

    #[test]
    fn rarity_needs_the_section_separator() {
        assert!(is_poe_item(
            "Rarity: Unique\nHeadhunter\n--------\nLeather Belt"
        ));
        assert!(!is_poe_item("Rarity: Unique\nHeadhunter"));
    }

    #[test]
    fn ordinary_text_is_not_an_item() {
        assert!(!is_poe_item(""));
        assert!(!is_poe_item("https://poe.ninja"));
        assert!(!is_poe_item("the rarity of this drop is amazing --------"));
    }
}
