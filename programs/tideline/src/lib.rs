// Tideline - Solana Blitz v11 (Play the Market).
//
// The deal is the trust boundary of this game, so the deal is what goes
// onchain. One MagicBlock VRF request produces both the five-token hand and
// the tide event; the VRF program verifies the oracle proof onchain before
// invoking `callback_deal`, and the callback only accepts the VRF program
// identity as signer. The session account is shaped for delegation to a
// MagicBlock Ephemeral Rollup during the round (switch the oracle queue to
// DEFAULT_EPHEMERAL_QUEUE when delegated; the request flow is unchanged).
//
// STATUS: written against ephemeral-vrf-sdk 0.3.0 per the official
// solana-vrf README. Not deployed yet - the program id below is a
// placeholder and `anchor keys sync` must replace it before deploy.
// Nothing in this repo claims a live deployment or a sent transaction.

use anchor_lang::prelude::*;
use ephemeral_vrf_sdk::anchor::vrf;
use ephemeral_vrf_sdk::instructions::{create_request_randomness_ix, RequestRandomnessParams};
use ephemeral_vrf_sdk::types::SerializableAccountMeta;

declare_id!("4BJ52svN9QuDarygZSc2hH67hctU6mpy5ssXQg4BS9vA");

pub const POOL_SIZE: u8 = 14; // tokens in the dealing pool, mirrors the web client
pub const HAND_SIZE: usize = 5;
pub const EVENT_COUNT: u8 = 5; // flood, ebb, crosscurrent, slack, spring
pub const CONVICTION_BUDGET: u8 = 10;

#[program]
pub mod tideline {
    use super::*;

    /// Create a fresh session for the player. One session per player PDA.
    pub fn init_session(ctx: Context<InitSession>) -> Result<()> {
        let session = &mut ctx.accounts.session;
        session.player = ctx.accounts.player.key();
        session.state = SessionState::Idle;
        session.hand = [0; HAND_SIZE];
        session.event = 0;
        session.directions = [0; HAND_SIZE];
        session.convictions = [0; HAND_SIZE];
        session.score_bps = 0;
        session.round = 0;
        session.bump = ctx.bumps.session;
        Ok(())
    }

    /// Ask MagicBlock VRF for randomness. The hand and tide event are dealt
    /// in `callback_deal`, never here, so the caller cannot influence them.
    pub fn request_deal(ctx: Context<RequestDeal>, client_seed: u8) -> Result<()> {
        let session = &mut ctx.accounts.session;
        require!(
            session.state == SessionState::Idle || session.state == SessionState::Settled,
            TidelineError::RoundInProgress
        );
        session.state = SessionState::Dealing;
        session.round += 1;

        let ix = create_request_randomness_ix(RequestRandomnessParams {
            payer: ctx.accounts.payer.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: ID,
            callback_discriminator: instruction::CallbackDeal::DISCRIMINATOR.to_vec(),
            caller_seed: [client_seed; 32],
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: session.key(),
                is_signer: false,
                is_writable: true,
            }]),
            ..Default::default()
        });
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
        Ok(())
    }

    /// VRF callback. Only reachable with the VRF program identity as signer,
    /// which the VRF program produces only after verifying the proof.
    /// Derives five distinct pool indices (partial Fisher-Yates over the
    /// random bytes) and one tide event from the same randomness.
    pub fn callback_deal(ctx: Context<CallbackDeal>, randomness: [u8; 32]) -> Result<()> {
        let session = &mut ctx.accounts.session;
        require!(
            session.state == SessionState::Dealing,
            TidelineError::NotDealing
        );

        let mut pool: [u8; POOL_SIZE as usize] = [0; POOL_SIZE as usize];
        for (i, slot) in pool.iter_mut().enumerate() {
            *slot = i as u8;
        }
        for i in 0..HAND_SIZE {
            let span = (POOL_SIZE as usize) - i;
            let j = i + (randomness[i] as usize % span);
            pool.swap(i, j);
        }
        session.hand.copy_from_slice(&pool[..HAND_SIZE]);
        session.event = randomness[HAND_SIZE] % EVENT_COUNT;
        session.directions = [0; HAND_SIZE];
        session.convictions = [0; HAND_SIZE];
        session.score_bps = 0;
        session.state = SessionState::Picking;
        msg!(
            "Tideline deal round {} hand {:?} event {}",
            session.round,
            session.hand,
            session.event
        );
        Ok(())
    }

    /// Lock in flood (+1) or ebb (-1) per card plus conviction 1..=4,
    /// total conviction within budget. Mirrors the web client rules.
    pub fn submit_picks(
        ctx: Context<SubmitPicks>,
        directions: [i8; HAND_SIZE],
        convictions: [u8; HAND_SIZE],
    ) -> Result<()> {
        let session = &mut ctx.accounts.session;
        require!(
            session.state == SessionState::Picking,
            TidelineError::NotPicking
        );
        let mut spent: u16 = 0;
        for i in 0..HAND_SIZE {
            require!(
                directions[i] == 1 || directions[i] == -1,
                TidelineError::BadDirection
            );
            require!(
                (1..=4).contains(&convictions[i]),
                TidelineError::BadConviction
            );
            spent += convictions[i] as u16;
        }
        require!(
            spent <= CONVICTION_BUDGET as u16,
            TidelineError::OverBudget
        );
        session.directions = directions;
        session.convictions = convictions;
        session.state = SessionState::Sailing;
        Ok(())
    }

    /// Record the settled score. Price moves are computed by the client from
    /// the public price API in this MVP; a price-oracle check inside the
    /// program is the next hardening step and is tracked in the docs.
    pub fn settle_round(ctx: Context<SettleRound>, score_bps: i64) -> Result<()> {
        let session = &mut ctx.accounts.session;
        require!(
            session.state == SessionState::Sailing,
            TidelineError::NotSailing
        );
        session.score_bps = score_bps;
        session.state = SessionState::Settled;
        msg!(
            "Tideline settle round {} score {} bps",
            session.round,
            score_bps
        );
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum SessionState {
    Idle,
    Dealing,
    Picking,
    Sailing,
    Settled,
}

#[account]
pub struct Session {
    pub player: Pubkey,
    pub state: SessionState,
    pub hand: [u8; HAND_SIZE],
    pub event: u8,
    pub directions: [i8; HAND_SIZE],
    pub convictions: [u8; HAND_SIZE],
    pub score_bps: i64,
    pub round: u32,
    pub bump: u8,
}

impl Session {
    // 8 discriminator + fields, padded generously.
    pub const SPACE: usize = 8 + 32 + 1 + HAND_SIZE + 1 + HAND_SIZE + HAND_SIZE + 8 + 4 + 1 + 32;
}

#[derive(Accounts)]
pub struct InitSession<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(
        init,
        payer = player,
        space = Session::SPACE,
        seeds = [b"session", player.key().as_ref()],
        bump
    )]
    pub session: Account<'info, Session>,
    pub system_program: Program<'info, System>,
}

#[vrf]
#[derive(Accounts)]
pub struct RequestDeal<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [b"session", payer.key().as_ref()],
        bump = session.bump,
        constraint = session.player == payer.key()
    )]
    pub session: Account<'info, Session>,
    /// CHECK: MagicBlock VRF oracle queue. Base-layer queue on Solana;
    /// use DEFAULT_EPHEMERAL_QUEUE when the session is delegated to an ER.
    #[account(mut, address = ephemeral_vrf_sdk::consts::DEFAULT_QUEUE)]
    pub oracle_queue: AccountInfo<'info>,
}

#[derive(Accounts)]
pub struct CallbackDeal<'info> {
    #[account(address = ephemeral_vrf_sdk::consts::VRF_PROGRAM_IDENTITY)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut)]
    pub session: Account<'info, Session>,
}

#[derive(Accounts)]
pub struct SubmitPicks<'info> {
    pub player: Signer<'info>,
    #[account(
        mut,
        seeds = [b"session", player.key().as_ref()],
        bump = session.bump,
        constraint = session.player == player.key()
    )]
    pub session: Account<'info, Session>,
}

#[derive(Accounts)]
pub struct SettleRound<'info> {
    pub player: Signer<'info>,
    #[account(
        mut,
        seeds = [b"session", player.key().as_ref()],
        bump = session.bump,
        constraint = session.player == player.key()
    )]
    pub session: Account<'info, Session>,
}

#[error_code]
pub enum TidelineError {
    #[msg("A round is already in progress")]
    RoundInProgress,
    #[msg("Session is not waiting for a VRF deal")]
    NotDealing,
    #[msg("Session is not in the picking phase")]
    NotPicking,
    #[msg("Session is not sailing")]
    NotSailing,
    #[msg("Direction must be +1 (flood) or -1 (ebb)")]
    BadDirection,
    #[msg("Conviction must be between 1 and 4")]
    BadConviction,
    #[msg("Conviction budget exceeded")]
    OverBudget,
}
