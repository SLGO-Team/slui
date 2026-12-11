//! The screen area the overlay covers (task 12-11-game-aspect-ratio).
//!
//! The overlay covers the game window's client area. A game drawn at another aspect than its window (16:9 in
//! full-screen window mode on a 16:10 laptop) is letterboxed inside the window by Unity, and nothing outside the
//! game process can see that, so the player declares the aspect in the settings and the overlay keeps to the
//! largest centred rectangle of it.

use std::sync::atomic::{AtomicU32, Ordering};

/// The declared aspect as `width << 16 | height`; 0 fills the whole client area.
static GAME_ASPECT: AtomicU32 = AtomicU32::new(0);

/// `aspect` is `[width, height]`, or `null` to fill the game window. The overlay follows within one tick of the
/// foreground loop.
#[tauri::command]
pub fn set_game_aspect(aspect: Option<(u16, u16)>) {
    let packed = match aspect {
        Some((width, height)) if width > 0 && height > 0 => u32::from(width) << 16 | u32::from(height),
        _ => 0,
    };
    if GAME_ASPECT.swap(packed, Ordering::SeqCst) != packed {
        diag!("SLGO: game aspect set to {}", describe(packed));
    }
}

fn describe(packed: u32) -> String {
    match unpack(packed) {
        Some((width, height)) => format!("{width}:{height}"),
        None => "the whole window".into(),
    }
}

fn unpack(packed: u32) -> Option<(u16, u16)> {
    let (width, height) = ((packed >> 16) as u16, packed as u16);
    (width > 0 && height > 0).then_some((width, height))
}

pub fn game_aspect() -> Option<(u16, u16)> {
    unpack(GAME_ASPECT.load(Ordering::SeqCst))
}

/// A screen rectangle: left, top, width, height.
pub type Area = (i32, i32, i32, i32);

/// The largest `aspect` rectangle centred in `area`; the whole area without an aspect. Bars split evenly, the odd
/// pixel going to the right or bottom one.
pub fn fit(area: Area, aspect: Option<(u16, u16)>) -> Area {
    let (left, top, width, height) = area;
    let Some((aspect_width, aspect_height)) = aspect else {
        return area;
    };
    let (aspect_width, aspect_height) = (i64::from(aspect_width), i64::from(aspect_height));
    let (area_width, area_height) = (i64::from(width), i64::from(height));
    let (fit_width, fit_height) = if area_width * aspect_height > area_height * aspect_width {
        (area_height * aspect_width / aspect_height, area_height)
    } else {
        (area_width, area_width * aspect_height / aspect_width)
    };
    // Both fit inside the area, so they fit in i32.
    let (fit_width, fit_height) = (fit_width as i32, fit_height as i32);
    (left + (width - fit_width) / 2, top + (height - fit_height) / 2, fit_width, fit_height)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_aspect_fills_the_area() {
        assert_eq!(fit((10, 20, 2560, 1600), None), (10, 20, 2560, 1600));
    }

    #[test]
    fn wide_aspect_on_a_taller_screen_letterboxes() {
        assert_eq!(fit((0, 0, 2560, 1600), Some((16, 9))), (0, 80, 2560, 1440));
        assert_eq!(fit((0, 0, 1920, 1200), Some((16, 9))), (0, 60, 1920, 1080));
    }

    #[test]
    fn narrow_aspect_on_a_wider_screen_pillarboxes() {
        assert_eq!(fit((0, 0, 1920, 1080), Some((4, 3))), (240, 0, 1440, 1080));
    }

    #[test]
    fn matching_aspect_fills_the_area() {
        assert_eq!(fit((-1920, 0, 1920, 1080), Some((16, 9))), (-1920, 0, 1920, 1080));
        assert_eq!(fit((0, 0, 2560, 1600), Some((16, 10))), (0, 0, 2560, 1600));
    }

    #[test]
    fn odd_margins_stay_centred() {
        // 1366x768 is not exactly 16:9 (768 * 16 / 9 = 1365.33): the spare column stays uncovered.
        assert_eq!(fit((0, 0, 1366, 768), Some((16, 9))), (0, 0, 1365, 768));
        assert_eq!(fit((0, 0, 1367, 768), Some((16, 9))), (1, 0, 1365, 768));
        assert_eq!(fit((0, 0, 1000, 1001), Some((1, 1))), (0, 0, 1000, 1000));
    }

    #[test]
    fn packing_round_trips() {
        set_game_aspect(Some((16, 9)));
        assert_eq!(game_aspect(), Some((16, 9)));
        set_game_aspect(Some((0, 9)));
        assert_eq!(game_aspect(), None);
        set_game_aspect(None);
        assert_eq!(game_aspect(), None);
    }
}
