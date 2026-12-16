#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env,
};

struct Setup<'a> {
    env: Env,
    faucet: FaucetClient<'a>,
    open: Address,
    gated: Address,
}

/// A faucet serving one open token and one permissioned (AUTH_REQUIRED) token.
fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let faucet_id = env.register(Faucet, (admin.clone(), 720u32));
    let faucet = FaucetClient::new(&env, &faucet_id);

    let open = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let gated = env.register_stellar_asset_contract_v2(Address::generate(&env));
    gated.issuer().set_flag(IssuerFlags::RequiredFlag);
    gated.issuer().set_flag(IssuerFlags::RevocableFlag);
    for t in [&open, &gated] {
        StellarAssetClient::new(&env, &t.address()).set_admin(&faucet_id);
    }
    faucet.set_drip(&open.address(), &1_000);
    faucet.set_drip(&gated.address(), &50);
    Setup {
        env,
        faucet,
        open: open.address(),
        gated: gated.address(),
    }
}

fn ce(e: FaucetError) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(e as u32)
}

#[test]
fn claim_mints_each_drip_and_authorizes_permissioned_holders() {
    let s = setup();
    let user = Address::generate(&s.env);
    let gated = StellarAssetClient::new(&s.env, &s.gated);
    assert!(!gated.authorized(&user));

    s.faucet
        .claim(&user, &vec![&s.env, s.open.clone(), s.gated.clone()]);

    assert_eq!(TokenClient::new(&s.env, &s.open).balance(&user), 1_000);
    assert_eq!(TokenClient::new(&s.env, &s.gated).balance(&user), 50);
    assert!(gated.authorized(&user));
}

#[test]
fn claim_requires_the_recipient_to_sign() {
    let s = setup();
    let user = Address::generate(&s.env);
    s.faucet.claim(&user, &vec![&s.env, s.open.clone()]);
    let auths = s.env.auths();
    assert_eq!(auths[0].0, user);
}

#[test]
fn cooldown_blocks_repeat_claims_until_it_expires() {
    let s = setup();
    let user = Address::generate(&s.env);
    let tokens = vec![&s.env, s.open.clone()];
    s.faucet.claim(&user, &tokens);
    assert!(!s.faucet.can_claim(&user, &s.open));
    assert_eq!(
        s.faucet.try_claim(&user, &tokens),
        Err(Ok(ce(FaucetError::CoolingDown)))
    );
    // Another token, or another user, is unaffected.
    assert!(s.faucet.can_claim(&user, &s.gated));
    s.faucet.claim(&Address::generate(&s.env), &tokens);

    // Past the cooldown the temporary entry has expired.
    let seq = s.env.ledger().sequence();
    s.env.ledger().set_sequence_number(seq + 721);
    assert!(s.faucet.can_claim(&user, &s.open));
    s.faucet.claim(&user, &tokens);
    assert_eq!(TokenClient::new(&s.env, &s.open).balance(&user), 2_000);
}

#[test]
fn unknown_tokens_and_bad_drips_are_rejected() {
    let s = setup();
    let user = Address::generate(&s.env);
    let other = s
        .env
        .register_stellar_asset_contract_v2(Address::generate(&s.env))
        .address();
    assert_eq!(
        s.faucet.try_claim(&user, &vec![&s.env, other.clone()]),
        Err(Ok(ce(FaucetError::UnknownToken)))
    );
    assert_eq!(
        s.faucet.try_set_drip(&other, &0),
        Err(Ok(ce(FaucetError::InvalidAmount)))
    );
}

#[test]
fn release_hands_the_token_back() {
    let s = setup();
    let issuer = Address::generate(&s.env);
    s.faucet.release_token(&s.open, &issuer);
    assert_eq!(StellarAssetClient::new(&s.env, &s.open).admin(), issuer);
    assert_eq!(s.faucet.drip(&s.open), None);
}
