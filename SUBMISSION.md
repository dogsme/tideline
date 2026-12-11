# Tideline - Solana Blitz v11 submission plan

Prepared 12 December 2026. Nothing in this file has been submitted,
registered or posted yet. Every external step below needs Icharu to do it
or approve it on the day.

## Verified event facts (checked 12 Dec 2026)

- Event: Solana Blitz v11 by MagicBlock, theme Play the Market.
- Window: Tuesday 15 December to Tuesday 22 December 2026.
- Prize pool: 1000 USDC total. 500 first, 250 second, 150 third, plus
  100 Wizardio's Choice.
- Solo builders and small teams. One week to ship an MVP.
- Projects must integrate MagicBlock, for example Ephemeral Rollups,
  Private Ephemeral Rollups or VRF.
- Registration runs through a Luma event linked from MagicBlock's X account
  and the MagicBlock Build platform. Submissions go through the official
  Build dashboard at https://build.magicblock.app/
- As of the check on 12 December, build.magicblock.app still said
  "Next edition soon" and "No open events to submit to right now", and no
  exact Luma link or deadline hour for v11 was published in the sources
  checked. Do not assume a deadline hour. Confirm it on the dashboard and
  the Luma page on 15 December and write it here.

Sources checked: build.magicblock.app (fetched live), MagicBlock X posts
via search results announcing "Solana Blitz v11 hackathon starts Tuesday,
Dec 15" with the Play the Market theme, and event listings repeating the
15 to 22 December window and the 500/250/150 plus 100 split.

## Registration steps for 15 December

1. Open https://build.magicblock.app/ and check whether the v11 edition is
   open. Follow the register link to the Luma event. If the dashboard is
   still closed, check the MagicBlock X account for the Luma link instead.
2. Register on Luma with name Icharu and the usual email. Solo builder.
3. Join the builders Telegram linked from the Luma or Build page, since
   past editions coordinate there.
4. On the Build dashboard, complete the builder profile if asked, and note
   the exact submission deadline hour and timezone in this file.
5. Screenshot the registration confirmation and keep it with the project.

No registration fee is expected based on past editions, but confirm on the
Luma page before paying anything. If a fee appears, stop and decide first.

## Blitz week build order

1. Fund a devnet wallet from the Solana faucet (devnet SOL only). Tried
   12 December 2026: airdrop rate limited, balance stayed 0. Retry on
   15 December or use the web faucet. Program rent for the current
   158 KB binary is roughly 1.2 devnet SOL, so request 2.
2. `anchor build` already passes and the program id is synced
   (`4BJ52svN9QuDarygZSc2hH67hctU6mpy5ssXQg4BS9vA`, keypair local and
   gitignored). Run `anchor deploy --provider.cluster devnet` with the
   funded wallet configured in Anchor.toml.
3. Wire `assets/magicblock.js` programId and the deal button to
   `request_deal`; read the hand from the session account after the VRF
   callback. Keep the local preview deal as a labelled fallback.
4. Delegate the session account to the Ephemeral Rollup for the round,
   switch to the ephemeral VRF queue in-round, commit and undelegate at
   settlement.
5. Play one full round on devnet, save the transaction signatures, and
   update the docs page status table with links. Only then claim the
   integration as live in the submission text.
6. Record the demo video from DEMO-SCRIPT.md, upload to the dogsme builds
   channel, and paste the link into the submission.

## Submission package checklist

- [ ] Live demo URL (GitHub Pages)
- [ ] Public repo URL with README
- [ ] Demo video link, under three minutes
- [ ] One-paragraph pitch (draft below)
- [ ] MagicBlock integration note: VRF deal plus Ephemeral Rollup session,
      with devnet transaction signatures once deployed
- [ ] Team: solo, Icharu
- [ ] Submitted through the Build dashboard before the confirmed deadline

## Pitch draft

Tideline is a market draft game. You are dealt five tokens you did not
choose, call long or short on each, stake conviction, and settle against
live prices over a short round while a hidden tide event reshapes scoring
halfway through. The deal and the event come from one MagicBlock VRF
callback, so nobody can stack the hand, and the session delegates to an
Ephemeral Rollup so the round runs at game speed. Remove MagicBlock and
the fair deal is just a promise.

## Honesty rules for the submission text

- Claim the VRF integration as live only with devnet signatures to link.
- If the deploy slips, submit with the local preview deal clearly labelled
  and the program source in the repo. Do not dress it up.
- No invented player counts, traction or revenue. Points only, no wagering.
