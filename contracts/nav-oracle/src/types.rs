use soroban_sdk::{contracterror, contracttype, Address, Symbol};

/// SEP-40 asset identifier. Field layout matches the SEP-40 spec so Blend can call this oracle.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

/// SEP-40 price record.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// Risk settings for a NAV-priced fund token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavParams {
    /// The issuer's account that signs NAV prints.
    pub publisher: Address,
    /// Largest move a normal print may make against the carried price, in basis points.
    pub max_jump_bps: u32,
    /// Highest annual accrual rate a print may declare, in basis points.
    pub max_apy_bps: u32,
    /// Seconds after `nav_time` during which no staleness haircut applies.
    pub grace_secs: u64,
    /// Haircut added per day once the grace period has passed, in basis points.
    pub stale_haircut_bps_per_day: u32,
    /// Seconds after `nav_time` beyond which the feed returns no price at all.
    pub max_carry_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FeedKind {
    /// A pegged asset, for example USDC at 1.00.
    Fixed(i128),
    /// A fund token priced by the NAV its issuer publishes.
    Nav(NavParams),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Feed {
    pub kind: FeedKind,
    pub paused: bool,
}

/// One NAV print, as signed by the publisher.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavRecord {
    /// NAV per share, 14 decimals.
    pub nav: i128,
    /// Declared annual accrual rate until the next print, in basis points.
    pub apy_bps: u32,
    /// The time the NAV is struck at, as reported by the issuer (unix seconds).
    pub nav_time: u64,
    /// Ledger time the print landed on chain.
    pub published_at: u64,
}

/// One print in a `publish_batch` call.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Print {
    pub asset: Address,
    /// Price per unit, 14 decimals.
    pub nav: i128,
    pub apy_bps: u32,
    pub nav_time: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum FeedStatus {
    /// Within the grace period: full value.
    Fresh = 0,
    /// Past the grace period: a haircut is applied.
    Carried = 1,
    /// Past `max_carry_secs`: no price is returned.
    Expired = 2,
    /// Paused by the admin or the publisher: no price is returned.
    Paused = 3,
    /// A NAV feed with no print yet.
    NoData = 4,
}

/// Full breakdown of how the current price was reached, for apps and auditors.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Quote {
    pub status: FeedStatus,
    /// The price `lastprice` returns now, or 0 when it returns none.
    pub price: i128,
    /// The last printed NAV (or the fixed price).
    pub nav: i128,
    /// NAV after accrual, before any haircut.
    pub accrued: i128,
    pub haircut_bps: u32,
    pub age_secs: u64,
    pub nav_time: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum OracleError {
    UnknownAsset = 1,
    NotNavFeed = 2,
    InvalidPrice = 3,
    InvalidParams = 4,
    /// `nav_time` is not newer than the previous print.
    OutOfOrder = 5,
    /// `nav_time` is ahead of the ledger clock.
    FutureTimestamp = 6,
    /// The print moves more than `max_jump_bps` from the carried price.
    JumpTooLarge = 7,
    ApyTooHigh = 8,
    Unauthorized = 9,
    /// The print is already older than `max_carry_secs`.
    TooOld = 10,
}
