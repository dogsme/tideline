# Tideline

Play the market like weather. Tideline deals you five tokens you did not pick,
you call flood or ebb (long or short) on each, spread ten conviction points,
and a 60 to 180 second round settles against live prices while a tide event
that was fixed at deal time reshapes the scoring halfway through.

Built for Solana Blitz v11 (MagicBlock), theme Play the Market, running
15 to 22 December 2026.

## Play it

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

No build step, no wallet needed for a round. Prices come from the CoinGecko
public API at load and refresh during the round. If CoinGecko does not
answer, the page says so instead of inventing numbers.

Pages:

- `index.html` - chart room, live pool table, why MagicBlock
- `app.html` - the playable round, logbook, network status
- `how.html` - rules, scoring maths, tide events, fairness notes
- `docs.html` - architecture, integration status, endpoints, deploy steps

## MagicBlock integration, honestly

The deal is the trust boundary, so the deal is what goes onchain.

- `programs/tideline/src/lib.rs` is an Anchor program written against the
  official MagicBlock VRF SDK (`ephemeral-vrf-sdk`). `request_deal` CPIs into
  the VRF program; `callback_deal` only accepts the VRF program identity as
  signer, which exists only after the oracle proof verifies onchain, and
  derives five distinct tokens plus the tide event from the verified bytes.
  `submit_picks` validates direction, conviction and budget onchain.
  `settle_round` records the score.
- The session PDA is shaped for delegation to a MagicBlock Ephemeral Rollup
  during the round. Inside the rollup the same VRF flow uses the delegated
  oracle queue (`DEFAULT_EPHEMERAL_QUEUE`) instead of the base-layer queue.
- `assets/magicblock.js` holds the documented devnet endpoints, oracle queue
  addresses and ER validator identities, runs read-only health and slot
  probes against Solana devnet and the MagicBlock ER endpoint from the
  browser, and offers optional Phantom connect for identity only.

Status as of 12 December 2026: **the program compiles but is not deployed.**
`anchor build` passes (anchor-lang 1.2.2, ephemeral-vrf-sdk 0.18.2; the
0.3.0 version in the upstream README is yanked on crates.io) and produces
`target/deploy/tideline.so` plus the IDL. The reserved program id is
`4BJ52svN9QuDarygZSc2hH67hctU6mpy5ssXQg4BS9vA`, with the program keypair
kept local and gitignored. Deploy needs devnet SOL for rent; the faucet
airdrop was rate limited on 12 December 2026, so deployment is the first
job once a funded devnet wallet exists.
No transaction has been sent and the site never simulates one. Until the
devnet deploy lands, the browser deals a local preview hand: a seed is
generated, its SHA-256 hash is shown before picks, and the hand plus tide
event derive from that seed. The page labels this on screen. Deploy steps
are listed on the docs page and in SUBMISSION.md.

One known limit, stated rather than hidden: the score is computed by the
client from CoinGecko prices, so `settle_round` records a client-reported
score. Fine for points-only solo play, not fine for stakes. An onchain price
check is the first hardening step before any competitive mode.

## Rules in short

- Pool of fourteen tokens, hand of five distinct tokens.
- Flood is long, ebb is short. Every card needs a call.
- Ten conviction points across the hand, one to four per card.
- Card points = price move in basis points x direction x conviction.
- One tide event per round, fixed at deal time, revealed halfway:
  flood tide (longs double), ebb tide (shorts double), crosscurrent
  (best card double, worst wiped), slack water (conviction ignored),
  spring tide (whole hand x1.5).

## Repo layout

```text
index.html  app.html  how.html  docs.html
assets/style.css        nautical chart design system
assets/app.js           game client, CoinGecko prices, scoring
assets/magicblock.js    MagicBlock endpoints, probes, wallet connect
programs/tideline/      Anchor program, MagicBlock VRF deal
Anchor.toml  Cargo.toml
SUBMISSION.md           Blitz v11 registration and submission plan
DEMO-SCRIPT.md          demo video voiceover script and shot list
```

## Build the program

```sh
anchor keys sync
anchor build
anchor deploy --provider.cluster devnet
```

Devnet only. This game never needs mainnet and never wagers anything.

## Sources

- MagicBlock Build: https://build.magicblock.app/
- MagicBlock docs: https://docs.magicblock.gg/
- VRF technical details: https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/introduction/technical-details
- solana-vrf: https://github.com/magicblock-labs/solana-vrf
- CoinGecko API: https://www.coingecko.com/en/api
