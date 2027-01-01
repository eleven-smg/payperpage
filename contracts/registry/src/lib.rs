#![no_std]
//! PayPerPage receipt registry: an optional on-chain audit log for settled
//! pay-per-page payments. Publishers can anchor a receipt (payer, payee,
//! amount, article slug, settlement tx hash) so readers and agents can verify
//! the purchase independently of the facilitator's JSON store.

use soroban_sdk::{contract, contractimpl, contracttype, Address, BytesN, Env, String};

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Count,
    Receipt(u32),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub payer: Address,
    pub pay_to: Address,
    pub amount: i128,
    pub slug: String,
    pub tx_hash: BytesN<32>,
    pub ledger: u32,
}

#[contract]
pub struct PayPerPageRegistry;

#[contractimpl]
impl PayPerPageRegistry {
    /// Record a settled payment. The payer authorizes the write so a
    /// publisher cannot invent receipts in someone else's name.
    pub fn record(
        env: Env,
        payer: Address,
        pay_to: Address,
        amount: i128,
        slug: String,
        tx_hash: BytesN<32>,
    ) -> u32 {
        payer.require_auth();
        let id: u32 = env
            .storage()
            .instance()
            .get(&DataKey::Count)
            .unwrap_or(0u32)
            + 1;
        let receipt = Receipt {
            payer,
            pay_to,
            amount,
            slug,
            tx_hash,
            ledger: env.ledger().sequence(),
        };
        env.storage().persistent().set(&DataKey::Receipt(id), &receipt);
        env.storage().instance().set(&DataKey::Count, &id);
        id
    }

    /// Number of receipts anchored on-chain.
    pub fn count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&DataKey::Count)
            .unwrap_or(0u32)
    }

    /// Fetch a receipt by its 1-based id.
    pub fn get(env: Env, id: u32) -> Option<Receipt> {
        env.storage().persistent().get(&DataKey::Receipt(id))
    }
}
