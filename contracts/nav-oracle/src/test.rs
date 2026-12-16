#![cfg(test)]
extern crate std;

use super::*;
use crate::math::{DAY, YEAR};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, AuthorizedFunction, Ledger},
    Address, Env, IntoVal,
};

const ONE: i128 = 100_000_000_000_000; // 1.00 at 14 decimals
const HOUR: u64 = 3_600;
// Friday 2026-12-11 21:00 UTC: a typical end-of-day NAV strike.
const FRIDAY: u64 = 1_797_022_800;

struct Setup<'a> {
    env: Env,
    client: NavOracleClient<'a>,
    admin: Address,
    publisher: Address,
    fund: Address,
    usdc: Address,
}

fn params(publisher: &Address) -> NavParams {
    NavParams {
        publisher: publisher.clone(),
        max_jump_bps: 50, // 0.5%
        max_apy_bps: 1_000,
        grace_secs: 26 * HOUR,
        stale_haircut_bps_per_day: 50,
        max_carry_secs: 4 * DAY,
    }
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(FRIDAY);
    let admin = Address::generate(&env);
    let publisher = Address::generate(&env);
    let fund = Address::generate(&env);
    let usdc = Address::generate(&env);
    let id = env.register(NavOracle, (admin.clone(),));
    let client = NavOracleClient::new(&env, &id);
    client.set_nav_feed(&fund, &params(&publisher));
    client.set_fixed_feed(&usdc, &ONE);
    Setup {
        env,
        client,
        admin,
        publisher,
        fund,
        usdc,
    }
}

/// The host error a contract error surfaces as through a `try_` client call.
fn ce(e: OracleError) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(e as u32)
}

fn at(env: &Env, t: u64) {
    env.ledger().set_timestamp(t);
}

fn fund(s: &Setup) -> Asset {
    Asset::Stellar(s.fund.clone())
}

// ---------- SEP-40 surface ----------

#[test]
fn sep40_metadata() {
    let s = setup();
    assert_eq!(s.client.decimals(), 14);
    assert_eq!(s.client.base(), Asset::Other(symbol_short!("USD")));
    assert_eq!(s.client.resolution(), 86_400);
    let assets = s.client.assets();
    assert_eq!(assets.len(), 2);
    assert!(assets.contains(Asset::Stellar(s.fund.clone())));
    assert!(assets.contains(Asset::Stellar(s.usdc.clone())));
}

#[test]
fn unknown_and_other_assets_return_none() {
    let s = setup();
    let stranger = Address::generate(&s.env);
    assert_eq!(s.client.lastprice(&Asset::Stellar(stranger)), None);
    assert_eq!(
        s.client.lastprice(&Asset::Other(symbol_short!("EUR"))),
        None
    );
}

#[test]
fn fixed_feed_is_always_fresh() {
    let s = setup();
    at(&s.env, FRIDAY + 30 * DAY);
    let p = s.client.lastprice(&Asset::Stellar(s.usdc.clone())).unwrap();
    assert_eq!(p.price, ONE);
    assert_eq!(p.timestamp, FRIDAY + 30 * DAY);
}

#[test]
fn nav_feed_without_print_has_no_price() {
    let s = setup();
    assert_eq!(s.client.lastprice(&fund(&s)), None);
    assert_eq!(s.client.quote(&s.fund).status, FeedStatus::NoData);
}

// ---------- carrying the price between prints ----------

#[test]
fn fresh_print_returns_nav_stamped_now() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    at(&s.env, FRIDAY + HOUR);
    let p = s.client.lastprice(&fund(&s)).unwrap();
    assert_eq!(p.price, ONE);
    // Stamped with the ledger time, so Blend's 24h check passes.
    assert_eq!(p.timestamp, FRIDAY + HOUR);
}

#[test]
fn nav_accrues_at_declared_rate() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &500, &FRIDAY); // 5% a year
    at(&s.env, FRIDAY + YEAR / 2);
    // Past max carry, so ask the math directly.
    let q = math::quote_nav(
        &params(&s.publisher),
        &s.client.latest_nav(&s.fund).unwrap(),
        FRIDAY + DAY,
        false,
    );
    assert_eq!(q.accrued, ONE + ONE * 500 / 10_000 / 365);
    assert_eq!(q.status, FeedStatus::Fresh);
}

#[test]
fn weekend_is_carried_with_growing_haircut() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);

    // Saturday evening: 24h old, still inside grace.
    at(&s.env, FRIDAY + 24 * HOUR);
    let q = s.client.quote(&s.fund);
    assert_eq!(q.status, FeedStatus::Fresh);
    assert_eq!(q.price, ONE);

    // Sunday evening: 48h old, 22h past grace -> ceil(22/24 * 50) = 46 bps.
    at(&s.env, FRIDAY + 48 * HOUR);
    let q = s.client.quote(&s.fund);
    assert_eq!(q.status, FeedStatus::Carried);
    assert_eq!(q.haircut_bps, 46);
    assert_eq!(q.price, ONE * (10_000 - 46) / 10_000);
    // Blend still gets a price it accepts.
    let p = s.client.lastprice(&fund(&s)).unwrap();
    assert_eq!(p.timestamp, FRIDAY + 48 * HOUR);
    assert_eq!(p.price, q.price);
}

#[test]
fn feed_expires_after_max_carry() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    at(&s.env, FRIDAY + 4 * DAY);
    assert!(s.client.lastprice(&fund(&s)).is_some());
    at(&s.env, FRIDAY + 4 * DAY + 1);
    assert_eq!(s.client.lastprice(&fund(&s)), None);
    assert_eq!(s.client.quote(&s.fund).status, FeedStatus::Expired);
}

#[test]
fn monday_print_restores_full_value() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    let monday = FRIDAY + 3 * DAY;
    at(&s.env, monday + 60);
    s.client
        .publish(&s.fund, &(ONE + ONE / 10_000), &0, &monday);
    let q = s.client.quote(&s.fund);
    assert_eq!(q.status, FeedStatus::Fresh);
    assert_eq!(q.price, ONE + ONE / 10_000);
}

// ---------- publishing guards ----------

#[test]
fn publish_requires_publisher_auth() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    let (who, inv) = &auths[0];
    assert_eq!(who, &s.publisher);
    assert_eq!(
        inv.function,
        AuthorizedFunction::Contract((
            s.client.address.clone(),
            symbol_short!("publish"),
            (s.fund.clone(), ONE, 0u32, FRIDAY).into_val(&s.env),
        ))
    );
}

#[test]
fn jump_guard_rejects_big_moves_and_admin_can_force() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    at(&s.env, FRIDAY + DAY);
    let crash = ONE * 98 / 100; // -2%
    assert_eq!(
        s.client.try_publish(&s.fund, &crash, &0, &(FRIDAY + DAY)),
        Err(Ok(ce(OracleError::JumpTooLarge)))
    );
    // A move inside 0.5% is fine.
    s.client
        .publish(&s.fund, &(ONE * 9_960 / 10_000), &0, &(FRIDAY + DAY));
    // The admin can force through a real NAV event.
    at(&s.env, FRIDAY + 2 * DAY);
    s.client
        .force_publish(&s.fund, &crash, &0, &(FRIDAY + 2 * DAY));
    let (who, _) = &s.env.auths()[0];
    assert_eq!(who, &s.admin);
    assert_eq!(s.client.latest_nav(&s.fund).unwrap().nav, crash);
}

#[test]
fn jump_guard_compares_against_accrued_value() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &1_000, &FRIDAY); // 10% a year
    let later = FRIDAY + 3 * DAY;
    at(&s.env, later);
    // Expected NAV has grown ~8.2 bps; a print at the old NAV is still within 50 bps.
    s.client.publish(&s.fund, &ONE, &1_000, &later);
}

#[test]
fn rejects_bad_prints() {
    let s = setup();
    at(&s.env, FRIDAY + HOUR);
    assert_eq!(
        s.client.try_publish(&s.fund, &0, &0, &FRIDAY),
        Err(Ok(ce(OracleError::InvalidPrice)))
    );
    assert_eq!(
        s.client.try_publish(&s.fund, &ONE, &1_001, &FRIDAY),
        Err(Ok(ce(OracleError::ApyTooHigh)))
    );
    assert_eq!(
        s.client
            .try_publish(&s.fund, &ONE, &0, &(FRIDAY + 2 * HOUR)),
        Err(Ok(ce(OracleError::FutureTimestamp)))
    );
    assert_eq!(
        s.client.try_publish(&s.fund, &ONE, &0, &(FRIDAY - 5 * DAY)),
        Err(Ok(ce(OracleError::TooOld)))
    );
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    assert_eq!(
        s.client.try_publish(&s.fund, &ONE, &0, &FRIDAY),
        Err(Ok(ce(OracleError::OutOfOrder)))
    );
    assert_eq!(
        s.client.try_publish(&s.usdc, &ONE, &0, &(FRIDAY + 1)),
        Err(Ok(ce(OracleError::NotNavFeed)))
    );
}

#[test]
fn rejects_bad_params() {
    let s = setup();
    let mut p = params(&s.publisher);
    p.max_jump_bps = 0;
    assert_eq!(
        s.client.try_set_nav_feed(&s.fund, &p),
        Err(Ok(ce(OracleError::InvalidParams)))
    );
    let mut p = params(&s.publisher);
    p.grace_secs = p.max_carry_secs + 1;
    assert_eq!(
        s.client.try_set_nav_feed(&s.fund, &p),
        Err(Ok(ce(OracleError::InvalidParams)))
    );
}

// ---------- pause ----------

#[test]
fn publisher_or_admin_can_pause_others_cannot() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    s.client.set_paused(&s.publisher, &s.fund, &true);
    assert_eq!(s.client.lastprice(&fund(&s)), None);
    assert_eq!(s.client.quote(&s.fund).status, FeedStatus::Paused);

    s.client.set_paused(&s.admin, &s.fund, &false);
    assert!(s.client.lastprice(&fund(&s)).is_some());

    let stranger = Address::generate(&s.env);
    assert_eq!(
        s.client.try_set_paused(&stranger, &s.fund, &true),
        Err(Ok(ce(OracleError::Unauthorized)))
    );
}

#[test]
fn pause_survives_param_update() {
    let s = setup();
    s.client.set_paused(&s.admin, &s.fund, &true);
    s.client.set_nav_feed(&s.fund, &params(&s.publisher));
    assert!(s.client.feed(&s.fund).unwrap().paused);
}

// ---------- history ----------

#[test]
fn history_is_newest_first_and_bounded() {
    let s = setup();
    for i in 0..35u64 {
        let t = FRIDAY + i * DAY;
        at(&s.env, t);
        s.client.publish(&s.fund, &(ONE + i as i128), &0, &t);
    }
    let hist = s.client.prices(&fund(&s), &100).unwrap();
    assert_eq!(hist.len(), HISTORY_LEN);
    assert_eq!(hist.get(0).unwrap().price, ONE + 34);
    assert_eq!(hist.get(29).unwrap().price, ONE + 5);

    let one = s.client.price(&fund(&s), &(FRIDAY + 10 * DAY)).unwrap();
    assert_eq!(one.price, ONE + 10);
    assert_eq!(s.client.price(&fund(&s), &FRIDAY), None); // aged out
}

// ---------- admin ----------

#[test]
fn remove_feed_clears_everything() {
    let s = setup();
    s.client.publish(&s.fund, &ONE, &0, &FRIDAY);
    s.client.remove_feed(&s.fund);
    assert_eq!(s.client.lastprice(&fund(&s)), None);
    assert_eq!(s.client.latest_nav(&s.fund), None);
    assert_eq!(s.client.assets().len(), 1);
}

#[test]
fn admin_handover_needs_both_signatures() {
    let s = setup();
    let next = Address::generate(&s.env);
    s.client.set_admin(&next);
    let signers: std::vec::Vec<Address> = s.env.auths().iter().map(|(a, _)| a.clone()).collect();
    assert!(signers.contains(&s.admin));
    assert!(signers.contains(&next));
    assert_eq!(s.client.admin(), next);
}

// ---------- math ----------

#[test]
fn haircut_rounds_up_and_caps() {
    let p = params(&Address::generate(&Env::default()));
    assert_eq!(math::haircut_bps(&p, p.grace_secs), 0);
    assert_eq!(math::haircut_bps(&p, p.grace_secs + 1), 1);
    assert_eq!(math::haircut_bps(&p, p.grace_secs + DAY), 50);
    let mut harsh = p.clone();
    harsh.stale_haircut_bps_per_day = 20_000;
    assert_eq!(math::haircut_bps(&harsh, harsh.grace_secs + DAY), 10_000);
}

#[test]
fn within_jump_is_symmetric() {
    assert!(math::within_jump(ONE, ONE * 10_050 / 10_000, 50));
    assert!(math::within_jump(ONE, ONE * 9_950 / 10_000, 50));
    assert!(!math::within_jump(ONE, ONE * 10_051 / 10_000, 50));
    assert!(!math::within_jump(ONE, ONE * 9_949 / 10_000, 50));
}

// ---------- market feeds and batch publishing ----------

/// A stock-style feed: no accrual, wide jump band, overnight grace and a steeper haircut.
fn stock_params(publisher: &Address) -> NavParams {
    NavParams {
        publisher: publisher.clone(),
        max_jump_bps: 1_500,
        max_apy_bps: 0,
        grace_secs: 20 * HOUR,
        stale_haircut_bps_per_day: 200,
        max_carry_secs: 4 * DAY,
    }
}

#[test]
fn batch_publishes_every_print() {
    let s = setup();
    let stock = Address::generate(&s.env);
    s.client.set_nav_feed(&stock, &stock_params(&s.publisher));
    let prints = soroban_sdk::vec![
        &s.env,
        Print {
            asset: s.fund.clone(),
            nav: ONE,
            apy_bps: 420,
            nav_time: FRIDAY
        },
        Print {
            asset: stock.clone(),
            nav: 366 * ONE,
            apy_bps: 0,
            nav_time: FRIDAY
        },
    ];
    s.client.publish_batch(&s.publisher, &prints);
    assert_eq!(
        s.env.auths()[0].1.function,
        AuthorizedFunction::Contract((
            s.client.address.clone(),
            soroban_sdk::Symbol::new(&s.env, "publish_batch"),
            (s.publisher.clone(), prints.clone()).into_val(&s.env),
        ))
    );
    assert_eq!(s.client.latest_nav(&s.fund).unwrap().nav, ONE);
    assert_eq!(s.client.latest_nav(&stock).unwrap().nav, 366 * ONE);
}

#[test]
fn batch_rejects_feeds_of_another_publisher() {
    let s = setup();
    let other = Address::generate(&s.env);
    let stock = Address::generate(&s.env);
    s.client.set_nav_feed(&stock, &stock_params(&other));
    let prints = soroban_sdk::vec![
        &s.env,
        Print {
            asset: s.fund.clone(),
            nav: ONE,
            apy_bps: 0,
            nav_time: FRIDAY
        },
        Print {
            asset: stock.clone(),
            nav: ONE,
            apy_bps: 0,
            nav_time: FRIDAY
        },
    ];
    assert_eq!(
        s.client.try_publish_batch(&s.publisher, &prints),
        Err(Ok(ce(OracleError::Unauthorized)))
    );
    // Nothing from the batch landed.
    assert_eq!(s.client.latest_nav(&s.fund), None);
}

#[test]
fn batch_applies_the_jump_guard() {
    let s = setup();
    let stock = Address::generate(&s.env);
    s.client.set_nav_feed(&stock, &stock_params(&s.publisher));
    let one = |nav, t| {
        soroban_sdk::vec![
            &s.env,
            Print {
                asset: stock.clone(),
                nav,
                apy_bps: 0,
                nav_time: t
            }
        ]
    };
    s.client
        .publish_batch(&s.publisher, &one(100 * ONE, FRIDAY));
    at(&s.env, FRIDAY + HOUR);
    assert_eq!(
        s.client
            .try_publish_batch(&s.publisher, &one(120 * ONE, FRIDAY + HOUR)),
        Err(Ok(ce(OracleError::JumpTooLarge)))
    );
    s.client
        .publish_batch(&s.publisher, &one(114 * ONE, FRIDAY + HOUR));
}

#[test]
fn stock_feed_carries_friday_close_through_the_weekend() {
    let s = setup();
    let stock = Address::generate(&s.env);
    s.client.set_nav_feed(&stock, &stock_params(&s.publisher));
    // Friday 21:00 UTC close at $100.
    s.client.publish(&stock, &(100 * ONE), &0, &FRIDAY);
    let asset = Asset::Stellar(stock.clone());

    // Overnight (Saturday 12:00, 15h later): within grace, full price.
    at(&s.env, FRIDAY + 15 * HOUR);
    assert_eq!(s.client.lastprice(&asset).unwrap().price, 100 * ONE);

    // Monday 14:30 UTC open, 65.5h after the close: 45.5h past grace at 2%/day = 380 bps.
    let monday = FRIDAY + 65 * HOUR + 1_800;
    at(&s.env, monday);
    let q = s.client.quote(&stock);
    assert_eq!(q.status, FeedStatus::Carried);
    assert_eq!(q.haircut_bps, 380);
    let p = s.client.lastprice(&asset).unwrap();
    assert_eq!(p.price, 100 * ONE * 9_620 / 10_000);
    assert_eq!(p.timestamp, monday);
}
