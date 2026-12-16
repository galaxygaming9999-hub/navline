#![no_std]
//! Navline NAV oracle.
//!
//! A SEP-40 price feed for tokenized funds. The fund issuer signs a NAV once per business day;
//! between prints the oracle accrues it at the declared rate, applies a growing haircut once
//! the print is older than the grace period, and stops quoting after `max_carry_secs`.
//! Blend pools can use it as their oracle directly.
//!
//! The same feed type prices any asset whose market closes: a stock or metal is a feed with a
//! zero accrual rate whose relayer publishes during trading hours, so over nights, weekends and
//! holidays the last price is carried with a haircut instead of going stale.

mod math;
mod types;

#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, panic_with_error, symbol_short, Address,
    BytesN, ContractExecutable, Env, Vec,
};

/// Prices carry 14 decimals, the same as Reflector.
pub const DECIMALS: u32 = 14;
/// Number of past prints kept per asset for `prices` and `price`.
pub const HISTORY_LEN: u32 = 30;
/// A print may be stamped at most this far ahead of the ledger clock.
pub const MAX_CLOCK_SKEW: u64 = 60;

const INSTANCE_BUMP: u32 = 60 * 17_280; // ~60 days of ledgers
const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - 17_280;
const PERSISTENT_BUMP: u32 = 120 * 17_280;
const PERSISTENT_THRESHOLD: u32 = PERSISTENT_BUMP - 17_280;

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    Assets,
    Feed(Address),
    Latest(Address),
    History(Address),
}

// ----- events -----

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavPublished {
    #[topic]
    pub asset: Address,
    pub nav: i128,
    pub apy_bps: u32,
    pub nav_time: u64,
    pub forced: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedSet {
    #[topic]
    pub asset: Address,
    pub kind: FeedKind,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedPaused {
    #[topic]
    pub asset: Address,
    pub paused: bool,
    pub by: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedRemoved {
    #[topic]
    pub asset: Address,
}

#[contract]
pub struct NavOracle;

#[contractimpl]
impl NavOracle {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::Assets, &Vec::<Address>::new(&env));
    }

    // ===================== SEP-40 =====================

    /// The quote asset: US dollars.
    pub fn base(_env: Env) -> Asset {
        Asset::Other(symbol_short!("USD"))
    }

    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    /// NAV is printed about once a day.
    pub fn resolution(_env: Env) -> u32 {
        math::DAY as u32
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        let mut out = Vec::new(&env);
        for a in Self::asset_list(&env).iter() {
            out.push_back(Asset::Stellar(a));
        }
        out
    }

    /// The price to use now: accrued, haircut if stale, and stamped with the current ledger
    /// time. Returns `None` when the feed is paused, expired or has no print.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let Asset::Stellar(addr) = asset else {
            return None;
        };
        let q = Self::try_quote(&env, &addr)?;
        match q.status {
            FeedStatus::Fresh | FeedStatus::Carried => Some(PriceData {
                price: q.price,
                timestamp: env.ledger().timestamp(),
            }),
            _ => None,
        }
    }

    /// The raw NAV print struck exactly at `timestamp`, if there is one in history.
    pub fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData> {
        let Asset::Stellar(addr) = asset else {
            return None;
        };
        Self::history(&env, &addr)
            .iter()
            .find(|p| p.timestamp == timestamp)
    }

    /// Up to `records` raw NAV prints, newest first.
    pub fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>> {
        let Asset::Stellar(addr) = asset else {
            return None;
        };
        let hist = Self::history(&env, &addr);
        if hist.is_empty() {
            return None;
        }
        let mut out = Vec::new(&env);
        let n = hist.len();
        for i in 0..records.min(n) {
            out.push_back(hist.get_unchecked(n - 1 - i));
        }
        Some(out)
    }

    // ===================== Navline views =====================

    /// Full breakdown of the current price for `asset`.
    pub fn quote(env: Env, asset: Address) -> Quote {
        Self::try_quote(&env, &asset)
            .unwrap_or_else(|| panic_with_error!(&env, OracleError::UnknownAsset))
    }

    pub fn feed(env: Env, asset: Address) -> Option<Feed> {
        env.storage().persistent().get(&DataKey::Feed(asset))
    }

    pub fn latest_nav(env: Env, asset: Address) -> Option<NavRecord> {
        env.storage().persistent().get(&DataKey::Latest(asset))
    }

    pub fn admin(env: Env) -> Address {
        Self::get_admin(&env)
    }

    // ===================== publishing =====================

    /// Publish a NAV print. Only the feed's publisher may call this.
    pub fn publish(env: Env, asset: Address, nav: i128, apy_bps: u32, nav_time: u64) {
        let params = Self::nav_params(&env, &asset);
        params.publisher.require_auth();
        Self::write_nav(&env, &asset, &params, nav, apy_bps, nav_time, false);
    }

    /// Publish several prints in one call, for a relayer that serves many feeds. `publisher`
    /// signs once and must be the publisher of every feed in the batch. Each print goes
    /// through the same checks as `publish`; if any fails, the whole batch is rejected.
    pub fn publish_batch(env: Env, publisher: Address, prints: Vec<Print>) {
        publisher.require_auth();
        for p in prints.iter() {
            let params = Self::nav_params(&env, &p.asset);
            if params.publisher != publisher {
                panic_with_error!(&env, OracleError::Unauthorized);
            }
            Self::write_nav(&env, &p.asset, &params, p.nav, p.apy_bps, p.nav_time, false);
        }
    }

    /// Publish a print that the jump guard would reject, for example after a real NAV event.
    /// Only the admin may call this. All other checks still apply.
    pub fn force_publish(env: Env, asset: Address, nav: i128, apy_bps: u32, nav_time: u64) {
        Self::get_admin(&env).require_auth();
        let params = Self::nav_params(&env, &asset);
        Self::write_nav(&env, &asset, &params, nav, apy_bps, nav_time, true);
    }

    /// Pause or resume a feed. The admin or, for NAV feeds, the publisher may call this.
    pub fn set_paused(env: Env, caller: Address, asset: Address, paused: bool) {
        caller.require_auth();
        let mut feed = Self::get_feed(&env, &asset);
        let is_admin = caller == Self::get_admin(&env);
        let is_publisher = matches!(&feed.kind, FeedKind::Nav(p) if p.publisher == caller);
        if !is_admin && !is_publisher {
            panic_with_error!(&env, OracleError::Unauthorized);
        }
        feed.paused = paused;
        Self::put_feed(&env, &asset, &feed);
        FeedPaused {
            asset,
            paused,
            by: caller,
        }
        .publish(&env);
    }

    // ===================== admin =====================

    /// Add or replace a pegged feed.
    pub fn set_fixed_feed(env: Env, asset: Address, price: i128) {
        Self::get_admin(&env).require_auth();
        if price <= 0 {
            panic_with_error!(&env, OracleError::InvalidPrice);
        }
        Self::set_feed(&env, &asset, FeedKind::Fixed(price));
    }

    /// Add a NAV feed or change its risk settings. Existing prints are kept.
    pub fn set_nav_feed(env: Env, asset: Address, params: NavParams) {
        Self::get_admin(&env).require_auth();
        if params.max_jump_bps == 0
            || params.max_jump_bps as i128 > math::BPS
            || params.max_carry_secs == 0
            || params.grace_secs > params.max_carry_secs
        {
            panic_with_error!(&env, OracleError::InvalidParams);
        }
        Self::set_feed(&env, &asset, FeedKind::Nav(params));
    }

    pub fn remove_feed(env: Env, asset: Address) {
        Self::get_admin(&env).require_auth();
        Self::get_feed(&env, &asset);
        let store = env.storage().persistent();
        store.remove(&DataKey::Feed(asset.clone()));
        store.remove(&DataKey::Latest(asset.clone()));
        store.remove(&DataKey::History(asset.clone()));
        let mut list = Self::asset_list(&env);
        if let Some(i) = list.first_index_of(&asset) {
            list.remove(i);
        }
        env.storage().instance().set(&DataKey::Assets, &list);
        FeedRemoved { asset }.publish(&env);
    }

    /// Hand the admin role to `new_admin`. Both accounts must sign.
    pub fn set_admin(env: Env, new_admin: Address) {
        Self::get_admin(&env).require_auth();
        new_admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &new_admin);
    }

    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        Self::get_admin(&env).require_auth();
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(wasm_hash));
    }
}

// ===================== internals =====================

impl NavOracle {
    fn bump_instance(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
    }

    fn bump_persistent(env: &Env, key: &DataKey) {
        env.storage()
            .persistent()
            .extend_ttl(key, PERSISTENT_THRESHOLD, PERSISTENT_BUMP);
    }

    fn get_admin(env: &Env) -> Address {
        Self::bump_instance(env);
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    fn asset_list(env: &Env) -> Vec<Address> {
        env.storage()
            .instance()
            .get(&DataKey::Assets)
            .unwrap_or_else(|| Vec::new(env))
    }

    fn get_feed(env: &Env, asset: &Address) -> Feed {
        env.storage()
            .persistent()
            .get(&DataKey::Feed(asset.clone()))
            .unwrap_or_else(|| panic_with_error!(env, OracleError::UnknownAsset))
    }

    fn put_feed(env: &Env, asset: &Address, feed: &Feed) {
        let key = DataKey::Feed(asset.clone());
        env.storage().persistent().set(&key, feed);
        Self::bump_persistent(env, &key);
    }

    fn set_feed(env: &Env, asset: &Address, kind: FeedKind) {
        let paused = env
            .storage()
            .persistent()
            .get::<_, Feed>(&DataKey::Feed(asset.clone()))
            .map(|f| f.paused)
            .unwrap_or(false);
        Self::put_feed(
            env,
            asset,
            &Feed {
                kind: kind.clone(),
                paused,
            },
        );
        let mut list = Self::asset_list(env);
        if !list.contains(asset) {
            list.push_back(asset.clone());
            env.storage().instance().set(&DataKey::Assets, &list);
        }
        Self::bump_instance(env);
        FeedSet {
            asset: asset.clone(),
            kind,
        }
        .publish(env);
    }

    fn nav_params(env: &Env, asset: &Address) -> NavParams {
        match Self::get_feed(env, asset).kind {
            FeedKind::Nav(p) => p,
            FeedKind::Fixed(_) => panic_with_error!(env, OracleError::NotNavFeed),
        }
    }

    fn history(env: &Env, asset: &Address) -> Vec<PriceData> {
        env.storage()
            .persistent()
            .get(&DataKey::History(asset.clone()))
            .unwrap_or_else(|| Vec::new(env))
    }

    fn try_quote(env: &Env, asset: &Address) -> Option<Quote> {
        let feed: Feed = env
            .storage()
            .persistent()
            .get(&DataKey::Feed(asset.clone()))?;
        let now = env.ledger().timestamp();
        Some(match feed.kind {
            FeedKind::Fixed(price) => Quote {
                status: if feed.paused {
                    FeedStatus::Paused
                } else {
                    FeedStatus::Fresh
                },
                price: if feed.paused { 0 } else { price },
                nav: price,
                accrued: price,
                haircut_bps: 0,
                age_secs: 0,
                nav_time: now,
            },
            FeedKind::Nav(params) => {
                match env
                    .storage()
                    .persistent()
                    .get::<_, NavRecord>(&DataKey::Latest(asset.clone()))
                {
                    Some(rec) => math::quote_nav(&params, &rec, now, feed.paused),
                    None => Quote {
                        status: FeedStatus::NoData,
                        price: 0,
                        nav: 0,
                        accrued: 0,
                        haircut_bps: 0,
                        age_secs: 0,
                        nav_time: 0,
                    },
                }
            }
        })
    }

    fn write_nav(
        env: &Env,
        asset: &Address,
        params: &NavParams,
        nav: i128,
        apy_bps: u32,
        nav_time: u64,
        forced: bool,
    ) {
        let now = env.ledger().timestamp();
        if nav <= 0 {
            panic_with_error!(env, OracleError::InvalidPrice);
        }
        if apy_bps > params.max_apy_bps {
            panic_with_error!(env, OracleError::ApyTooHigh);
        }
        if nav_time > now + MAX_CLOCK_SKEW {
            panic_with_error!(env, OracleError::FutureTimestamp);
        }
        if now.saturating_sub(nav_time) > params.max_carry_secs {
            panic_with_error!(env, OracleError::TooOld);
        }

        let latest_key = DataKey::Latest(asset.clone());
        if let Some(prev) = env.storage().persistent().get::<_, NavRecord>(&latest_key) {
            if nav_time <= prev.nav_time {
                panic_with_error!(env, OracleError::OutOfOrder);
            }
            // Compare against what the previous print should have grown to by `nav_time`.
            let expected = math::accrue(prev.nav, prev.apy_bps, nav_time - prev.nav_time);
            if !forced && !math::within_jump(expected, nav, params.max_jump_bps) {
                panic_with_error!(env, OracleError::JumpTooLarge);
            }
        }

        let rec = NavRecord {
            nav,
            apy_bps,
            nav_time,
            published_at: now,
        };
        env.storage().persistent().set(&latest_key, &rec);
        Self::bump_persistent(env, &latest_key);

        let hist_key = DataKey::History(asset.clone());
        let mut hist = Self::history(env, asset);
        hist.push_back(PriceData {
            price: nav,
            timestamp: nav_time,
        });
        while hist.len() > HISTORY_LEN {
            hist.pop_front();
        }
        env.storage().persistent().set(&hist_key, &hist);
        Self::bump_persistent(env, &hist_key);
        Self::bump_persistent(env, &DataKey::Feed(asset.clone()));
        Self::bump_instance(env);

        NavPublished {
            asset: asset.clone(),
            nav,
            apy_bps,
            nav_time,
            forced,
        }
        .publish(env);
    }
}
