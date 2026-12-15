//! Pure pricing math, kept free of storage so it can be tested on its own.

use crate::types::{FeedStatus, NavParams, NavRecord, Quote};

pub const BPS: i128 = 10_000;
pub const DAY: u64 = 86_400;
pub const YEAR: u64 = 365 * DAY;

/// NAV grown by the declared accrual rate over `age` seconds (simple interest, rounded down).
pub fn accrue(nav: i128, apy_bps: u32, age: u64) -> i128 {
    let growth = nav
        .checked_mul(apy_bps as i128)
        .and_then(|v| v.checked_mul(age as i128))
        .expect("accrual overflow")
        / (BPS * YEAR as i128);
    nav + growth
}

/// Staleness haircut in basis points, rounded up so a stale price is never overvalued.
pub fn haircut_bps(params: &NavParams, age: u64) -> u32 {
    if age <= params.grace_secs {
        return 0;
    }
    let over = (age - params.grace_secs) as u128;
    let per_day = params.stale_haircut_bps_per_day as u128;
    let hc = (over * per_day).div_ceil(DAY as u128);
    hc.min(BPS as u128) as u32
}

/// Price a NAV record at ledger time `now`.
pub fn quote_nav(params: &NavParams, rec: &NavRecord, now: u64, paused: bool) -> Quote {
    let age = now.saturating_sub(rec.nav_time);
    let accrued = accrue(rec.nav, rec.apy_bps, age);
    let haircut = haircut_bps(params, age);

    let status = if paused {
        FeedStatus::Paused
    } else if age > params.max_carry_secs || haircut as i128 >= BPS {
        FeedStatus::Expired
    } else if haircut > 0 {
        FeedStatus::Carried
    } else {
        FeedStatus::Fresh
    };

    let price = match status {
        FeedStatus::Fresh | FeedStatus::Carried => accrued * (BPS - haircut as i128) / BPS,
        _ => 0,
    };

    Quote {
        status,
        price,
        nav: rec.nav,
        accrued,
        haircut_bps: haircut,
        age_secs: age,
        nav_time: rec.nav_time,
    }
}

/// True when `new` is within `max_jump_bps` of `reference`.
pub fn within_jump(reference: i128, new: i128, max_jump_bps: u32) -> bool {
    let diff = (new - reference).abs();
    // diff / reference <= max_jump_bps / BPS, without division
    diff.checked_mul(BPS).expect("jump overflow")
        <= reference
            .checked_mul(max_jump_bps as i128)
            .expect("jump overflow")
}
