//! Direct click on the replay UI while the game shows its own cursor (task 12-04-replay-direct-click).
//!
//! The passive overlay is click-through as a whole (`WS_EX_TRANSPARENT`). While the game holds the foreground with a
//! visible cursor, the page registers the boxes of the UI that takes the mouse (`set_overlay_hit_regions`); the mouse
//! hook then clears `WS_EX_TRANSPARENT` while the cursor is over one of them, and only that bit: `WS_EX_NOACTIVATE`
//! stays, so a click reaches the page without taking the foreground or the keyboard from the game. A button pressed
//! over a region keeps the mouse until it is released (a drag leaving the bar). Interactive mode (a panel holding the
//! foreground) overrides all of this.
#![cfg_attr(not(windows), allow(dead_code))]

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::Mutex;

/// Overlay CSS px, as the page measures its boxes.
#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Overlay client px (physical), right and bottom exclusive.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PixelRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl PixelRect {
    fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
}

/// More boxes than the replay UI ever shows at once are dropped.
const MAX_REGIONS: usize = 32;

static REGIONS: Mutex<Vec<PixelRect>> = Mutex::new(Vec::new());
static HAS_REGIONS: AtomicBool = AtomicBool::new(false);
/// The game holds the foreground and shows its cursor (sampled by the foreground thread).
static CURSOR_FREE: AtomicBool = AtomicBool::new(false);
/// A panel holds the foreground and the whole overlay takes the mouse.
static INTERACTIVE: AtomicBool = AtomicBool::new(false);
/// The overlay takes the mouse over a region now (`WS_EX_TRANSPARENT` cleared while passive).
static OVER: AtomicBool = AtomicBool::new(false);
/// A button went down while the overlay took the mouse and is not released yet.
static HELD: AtomicBool = AtomicBool::new(false);
static OVERLAY_HWND: AtomicIsize = AtomicIsize::new(0);

/// CSS px boxes to client px: finite, at least a pixel, at most `MAX_REGIONS`. Edges are rounded separately so
/// adjacent boxes stay adjacent.
pub fn to_pixels(rects: &[HitRect], scale: f64) -> Vec<PixelRect> {
    if !scale.is_finite() || scale <= 0.0 {
        return Vec::new();
    }
    rects
        .iter()
        .filter(|rect| [rect.x, rect.y, rect.w, rect.h].iter().all(|value| value.is_finite()) && rect.w > 0.0 && rect.h > 0.0)
        .map(|rect| PixelRect {
            left: (rect.x * scale).round() as i32,
            top: (rect.y * scale).round() as i32,
            right: ((rect.x + rect.w) * scale).round() as i32,
            bottom: ((rect.y + rect.h) * scale).round() as i32,
        })
        .filter(|rect| rect.right > rect.left && rect.bottom > rect.top)
        .take(MAX_REGIONS)
        .collect()
}

/// Whether the overlay takes the mouse: only while armed (regions registered, the game's cursor free, not
/// interactive), over a region or with a button still down from a press it took.
pub fn takes_pointer(armed: bool, in_region: bool, held: bool) -> bool {
    armed && (in_region || held)
}

pub fn armed() -> bool {
    HAS_REGIONS.load(Ordering::SeqCst) && CURSOR_FREE.load(Ordering::SeqCst) && !INTERACTIVE.load(Ordering::SeqCst)
}

/// Stores the page's boxes; returns whether the list changed.
pub fn set_regions(regions: Vec<PixelRect>) -> bool {
    let Ok(mut current) = REGIONS.lock() else {
        return false;
    };
    if *current == regions {
        return false;
    }
    HAS_REGIONS.store(!regions.is_empty(), Ordering::SeqCst);
    *current = regions;
    true
}

pub fn has_regions() -> bool {
    HAS_REGIONS.load(Ordering::SeqCst)
}

/// Returns whether the value changed.
pub fn set_cursor_free(free: bool) -> bool {
    CURSOR_FREE.swap(free, Ordering::SeqCst) != free
}

pub fn set_interactive(interactive: bool) {
    INTERACTIVE.store(interactive, Ordering::SeqCst);
}

pub fn set_overlay_hwnd(hwnd: isize) {
    OVERLAY_HWND.store(hwnd, Ordering::SeqCst);
}

/// The passive overlay keeps `WS_EX_TRANSPARENT` off (the cursor is over a region).
pub fn over() -> bool {
    OVER.load(Ordering::SeqCst)
}

/// A mouse button event's effect on `HELD`, before the decision for that event.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Button {
    None,
    Down,
    Up,
}

/// One mouse event (the hook) or a re-check (`client` the cursor in overlay client px, `None` when unknown).
/// Returns `Some(over)` when the overlay must switch.
pub fn evaluate(client: Option<(i32, i32)>, button: Button) -> Option<bool> {
    let armed = armed();
    let in_region = armed
        && client.is_some_and(|(x, y)| {
            // The hook must not wait: a box list being replaced keeps the last decision.
            match REGIONS.try_lock() {
                Ok(regions) => regions.iter().any(|rect| rect.contains(x, y)),
                Err(_) => OVER.load(Ordering::SeqCst),
            }
        });
    let was_over = OVER.load(Ordering::SeqCst);
    match button {
        Button::Down if was_over => HELD.store(true, Ordering::SeqCst),
        _ => {}
    }
    let over = takes_pointer(armed, in_region, HELD.load(Ordering::SeqCst));
    if button == Button::Up {
        // The release itself still goes where the press went (the decision above); the next event decides anew.
        HELD.store(false, Ordering::SeqCst);
    }
    if !armed {
        HELD.store(false, Ordering::SeqCst);
    }
    (OVER.swap(over, Ordering::SeqCst) != over).then_some(over)
}

#[cfg(windows)]
pub fn client_point(screen_x: i32, screen_y: i32) -> Option<(i32, i32)> {
    use windows_sys::Win32::{Foundation::RECT, UI::WindowsAndMessaging::GetWindowRect};

    let hwnd = OVERLAY_HWND.load(Ordering::SeqCst);
    if hwnd == 0 {
        return None;
    }
    // The overlay is borderless without a shadow frame: its client area is its window rect.
    let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
    (unsafe { GetWindowRect(hwnd as _, &mut rect) } != 0).then_some((screen_x - rect.left, screen_y - rect.top))
}

/// The cursor now, in overlay client px.
#[cfg(windows)]
pub fn cursor_client_point() -> Option<(i32, i32)> {
    use windows_sys::Win32::{Foundation::POINT, UI::WindowsAndMessaging::GetCursorPos};

    let mut point = POINT { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut point) } == 0 {
        return None;
    }
    client_point(point.x, point.y)
}

/// The game's cursor as Windows has it: `CURSOR_SHOWING` and a cursor handle (a game hides its cursor with
/// `ShowCursor(FALSE)` or `SetCursor(NULL)`, each clearing one), and the clip rect for the diagnostics.
#[cfg(windows)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct CursorSample {
    pub showing: bool,
    pub handle: bool,
    pub clip: (i32, i32, i32, i32),
}

#[cfg(windows)]
impl CursorSample {
    pub fn read() -> Option<Self> {
        use windows_sys::Win32::{
            Foundation::RECT,
            UI::WindowsAndMessaging::{GetClipCursor, GetCursorInfo, CURSORINFO, CURSOR_SHOWING},
        };

        let mut info: CURSORINFO = unsafe { std::mem::zeroed() };
        info.cbSize = std::mem::size_of::<CURSORINFO>() as u32;
        if unsafe { GetCursorInfo(&mut info) } == 0 {
            return None;
        }
        let mut clip = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        unsafe { GetClipCursor(&mut clip) };
        Some(Self {
            showing: info.flags & CURSOR_SHOWING != 0,
            handle: !info.hCursor.is_null(),
            clip: (clip.left, clip.top, clip.right, clip.bottom),
        })
    }

    pub fn visible(&self) -> bool {
        self.showing && self.handle
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn to_pixels_scales_rounds_and_drops_unusable_boxes() {
        let rects = [
            HitRect { x: 10.2, y: 20.0, w: 100.0, h: 30.0 },
            HitRect { x: f64::NAN, y: 0.0, w: 10.0, h: 10.0 },
            HitRect { x: 0.0, y: 0.0, w: 0.0, h: 10.0 },
            HitRect { x: 0.0, y: 0.0, w: 0.1, h: 0.1 },
        ];
        assert_eq!(to_pixels(&rects, 1.5), vec![PixelRect { left: 15, top: 30, right: 165, bottom: 75 }]);
        assert!(to_pixels(&rects, 0.0).is_empty());
        let many = vec![HitRect { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }; MAX_REGIONS + 3];
        assert_eq!(to_pixels(&many, 1.0).len(), MAX_REGIONS);
    }

    #[test]
    fn contains_is_right_and_bottom_exclusive() {
        let rect = PixelRect { left: 0, top: 0, right: 10, bottom: 10 };
        assert!(rect.contains(0, 0) && rect.contains(9, 9));
        assert!(!rect.contains(10, 5) && !rect.contains(5, 10) && !rect.contains(-1, 0));
    }

    #[test]
    fn takes_pointer_only_while_armed() {
        assert!(takes_pointer(true, true, false));
        assert!(takes_pointer(true, false, true), "a held press keeps the mouse past the box");
        assert!(!takes_pointer(true, false, false));
        assert!(!takes_pointer(false, true, true), "a locked cursor or interactive mode overrides a held press");
    }

    // One test drives the shared statics, so the steps run in order.
    #[test]
    fn evaluate_follows_regions_cursor_and_held_button() {
        set_interactive(false);
        set_cursor_free(true);
        set_regions(vec![PixelRect { left: 0, top: 0, right: 100, bottom: 50 }]);
        let _ = evaluate(None, Button::None);
        assert_eq!(evaluate(Some((10, 10)), Button::None), Some(true), "entering a box");
        assert_eq!(evaluate(Some((20, 10)), Button::None), None, "moving inside");
        assert_eq!(evaluate(Some((20, 10)), Button::Down), None, "pressing inside");
        assert_eq!(evaluate(Some((500, 500)), Button::None), None, "dragging out keeps it");
        assert_eq!(evaluate(Some((500, 500)), Button::Up), None, "the release still goes to the overlay");
        assert_eq!(evaluate(Some((500, 500)), Button::None), Some(false), "then the game has it back");
        assert_eq!(evaluate(Some((500, 500)), Button::Down), None, "a press outside");
        assert_eq!(evaluate(Some((10, 10)), Button::None), Some(true), "entering with the game's button down");
        let _ = evaluate(Some((10, 10)), Button::Up);
        set_cursor_free(false);
        assert_eq!(evaluate(Some((10, 10)), Button::None), Some(false), "a locked cursor");
        set_cursor_free(true);
        assert_eq!(evaluate(Some((10, 10)), Button::None), Some(true));
        set_interactive(true);
        assert_eq!(evaluate(Some((10, 10)), Button::None), Some(false), "interactive mode");
        set_interactive(false);
        set_regions(Vec::new());
        assert_eq!(evaluate(Some((10, 10)), Button::None), None, "no boxes");
        set_cursor_free(false);
    }
}
