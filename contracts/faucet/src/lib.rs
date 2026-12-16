#![no_std]
//! Navline test-token faucet.
//!
//! Testnet only. The faucet is the admin of each mock token's Stellar Asset Contract, so it can
//! mint a fixed drip to anyone who asks, at most once per cooldown per token. For permissioned
//! tokens (issuer flag `AUTH_REQUIRED`, like real fund shares) it also authorizes the holder's
//! trustline first, standing in for the issuer's onboarding desk. No key is needed to use it.

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    BytesN, ContractExecutable, Env, Vec,
};

const INSTANCE_BUMP: u32 = 60 * 17_280; // ~60 days of ledgers
const INSTANCE_THRESHOLD: u32 = INSTANCE_BUMP - 17_280;

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Admin,
    /// Ledgers between two claims of the same token by the same account.
    Cooldown,
    /// Amount minted per claim, by token.
    Drip(Address),
    /// Present while a (user, token) pair is cooling down. Temporary storage.
    Claimed(Address, Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum FaucetError {
    /// The token is not served by this faucet.
    UnknownToken = 1,
    /// This account claimed this token too recently.
    CoolingDown = 2,
    InvalidAmount = 3,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claimed {
    #[topic]
    pub to: Address,
    #[topic]
    pub token: Address,
    pub amount: i128,
}

/// The parts of the Stellar Asset Contract admin interface the faucet uses.
mod sac {
    use soroban_sdk::{contractclient, Address, Env};

    #[allow(dead_code)]
    #[contractclient(name = "SacAdminClient")]
    pub trait SacAdmin {
        fn mint(env: Env, to: Address, amount: i128);
        fn set_authorized(env: Env, id: Address, authorize: bool);
        fn authorized(env: Env, id: Address) -> bool;
        fn set_admin(env: Env, new_admin: Address);
    }
}

#[contract]
pub struct Faucet;

#[contractimpl]
impl Faucet {
    pub fn __constructor(env: Env, admin: Address, cooldown_ledgers: u32) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::Cooldown, &cooldown_ledgers);
    }

    /// Mint the drip of each token in `tokens` to `to`. `to` must sign and must already have a
    /// trustline for each token.
    pub fn claim(env: Env, to: Address, tokens: Vec<Address>) {
        to.require_auth();
        let cooldown: u32 = env.storage().instance().get(&DataKey::Cooldown).unwrap();
        for t in tokens.iter() {
            let amount: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::Drip(t.clone()))
                .unwrap_or_else(|| panic_with_error!(&env, FaucetError::UnknownToken));
            let key = DataKey::Claimed(to.clone(), t.clone());
            if env.storage().temporary().has(&key) {
                panic_with_error!(&env, FaucetError::CoolingDown);
            }
            if cooldown > 0 {
                env.storage().temporary().set(&key, &true);
                env.storage()
                    .temporary()
                    .extend_ttl(&key, cooldown, cooldown);
            }
            let sac = sac::SacAdminClient::new(&env, &t);
            if !sac.authorized(&to) {
                sac.set_authorized(&to, &true);
            }
            sac.mint(&to, &amount);
            Claimed {
                to: to.clone(),
                token: t.clone(),
                amount,
            }
            .publish(&env);
        }
        Self::bump(&env);
    }

    /// True when `to` may claim `token` now.
    pub fn can_claim(env: Env, to: Address, token: Address) -> bool {
        !env.storage().temporary().has(&DataKey::Claimed(to, token))
    }

    pub fn drip(env: Env, token: Address) -> Option<i128> {
        env.storage().persistent().get(&DataKey::Drip(token))
    }

    // ----- admin -----

    /// Serve `token`, minting `amount` per claim. The faucet must be the token's SAC admin.
    pub fn set_drip(env: Env, token: Address, amount: i128) {
        Self::admin(&env).require_auth();
        if amount <= 0 {
            panic_with_error!(&env, FaucetError::InvalidAmount);
        }
        let key = DataKey::Drip(token);
        env.storage().persistent().set(&key, &amount);
        env.storage()
            .persistent()
            .extend_ttl(&key, INSTANCE_THRESHOLD, INSTANCE_BUMP);
        Self::bump(&env);
    }

    pub fn set_cooldown(env: Env, cooldown_ledgers: u32) {
        Self::admin(&env).require_auth();
        env.storage()
            .instance()
            .set(&DataKey::Cooldown, &cooldown_ledgers);
    }

    /// Hand a token's SAC admin role back (or on) to `new_admin`.
    pub fn release_token(env: Env, token: Address, new_admin: Address) {
        Self::admin(&env).require_auth();
        sac::SacAdminClient::new(&env, &token).set_admin(&new_admin);
        env.storage().persistent().remove(&DataKey::Drip(token));
    }

    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        Self::admin(&env).require_auth();
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(wasm_hash));
    }
}

impl Faucet {
    fn admin(env: &Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    fn bump(env: &Env) {
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_THRESHOLD, INSTANCE_BUMP);
    }
}
