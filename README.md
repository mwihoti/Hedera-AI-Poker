# Hedera-AI-Poker

Hedera AI Poker is an enterprise-agent demo for the Hedera AI Bounty Week 2: **Enterprise Agent + Plugin** track. It is a playable Texas Holdem table where a human joins with a Hedera testnet account, buys in with HBAR, plays against Llama-powered AI opponents, and confirms every HBAR movement through a human-in-the-loop modal.

The app uses Hedera Agent Kit v4, a third-party Pyth plugin, and a custom poker plugin. It demonstrates tokenization, payments, plugin extensibility, AI table explanation, and real testnet transactions.

## x402 / Paid Agent Mode

The app also includes a paid-execution agent flow for the MCP/x402-style bounty track.

`GET /agent/paid-report/:gameId` returns HTTP `402 Payment Required` with a `PAYMENT-REQUIRED` header containing base64 payment requirements. The requirements describe a paid premium poker analytics report.

The browser uses the HBAR execution path:

1. User clicks **Pay 0.1 HBAR Report**.
2. `POST /agent/paid-report/:gameId/pay` queues a pending HBAR payment.
3. The user confirms the payment in the UI.
4. `POST /tx/confirm` calls `TRANSFER_HBAR_TOOL`.
5. Only after the HBAR transfer succeeds, the premium Llama report executes.
6. The paid report is returned in the same confirmation response.

This creates a tightly coupled payment-execution flow: no payment means no premium agent output.

## What It Does

- Creates a `POKER CHIPS` HTS fungible token when a new game starts.
- Lets a player buy into the table with `0.5 HBAR`.
- Uses Pyth to show the live HBAR/USD buy-in value.
- Deals Texas Holdem hands through a custom `pokerPlugin`.
- Uses Llama for AI opponents, player advice, and table explanation.
- Requires explicit confirmation before any HBAR transfer.
- Pays the winner from the pot account after showdown.
- Offers a paid premium Llama report that executes only after a 0.1 HBAR payment.

## Bounty Requirements

| Requirement | Implementation |
| --- | --- |
| Public GitHub repository | This repo |
| Built with Hedera Agent Kit | `@hashgraph/hedera-agent-kit` + `HederaLangchainToolkit` |
| Two non-query Hedera tools | `CREATE_FUNGIBLE_TOKEN_TOOL`, `TRANSFER_HBAR_TOOL` |
| Commercial transaction | 0.5 HBAR buy-in and winner payout |
| Paid execution flow | 0.1 HBAR premium report payment triggers Llama execution |
| Third-party plugin | `hak-pyth-plugin` for HBAR/USD |
| Custom plugin | `pokerPlugin` for deal/evaluate tools |
| Human-in-the-loop safety | pending transaction modal + `/tx/confirm` |
| Demo URL or X video | See demo section |
| AI Studio feedback | See feedback section |

## Hedera Tools Used

`CREATE_FUNGIBLE_TOKEN_TOOL` from `coreTokenPlugin` is called by `POST /game/new` to mint `POKER CHIPS` as an HTS fungible display/score token with a `1,000,000` supply.

`TRANSFER_HBAR_TOOL` from `coreAccountPlugin` is called only after `POST /tx/confirm`. It is used for both player buy-ins and winner payouts. HBAR is used for transfers because HTS token transfers require recipient token association, while HBAR keeps the demo runnable from fresh testnet accounts.

## Third-Party Plugin

`hak-pyth-plugin` is registered as `pythPlugin` in the toolkit configuration.

`GET /table/:id/price` calls the plugin's latest-price tool for `HBAR/USD` and returns:

```json
{
  "hbarUsd": 0.0949,
  "buyInHbar": 0.5,
  "buyInUsd": 0.05,
  "display": "Buy in: 0.5 HBAR ≈ $0.05"
}
```

## Custom Plugin

`pokerPlugin` registers three custom tools:

- `deal_hand`: shuffles a 52-card deck and deals two hole cards per player.
- `deal_community`: deals the flop, turn, and river from the remaining deck.
- `evaluate_winner`: evaluates Holdem hand rankings from high card through royal flush and returns the winning player.

## Llama Intelligence

The table includes three Llama-powered opponents:

- **Alex**: aggressive, raises often, bluffs.
- **Sam**: tight, folds weak hands, bets strong holdings.
- **River**: tricky, slowplays and bluffs unpredictably.

The frontend also includes:

- **Explain Table**: Llama explains the phase, pot, every visible hand, poker basics, and who currently looks strongest.
- **Ask Llama**: Llama recommends the human player's next move.

If `LLAMA_CLOUD_API_KEY` is not configured, the game falls back to deterministic local decisions so the demo remains playable.

## Human-In-The-Loop Safety

No route moves HBAR directly except `POST /tx/confirm`.

`POST /game/:id/join` returns a pending transaction:

```json
{
  "from": "0.0.player",
  "to": "0.0.pot",
  "amountHbar": 0.5,
  "purpose": "buy-in"
}
```

The frontend shows a confirmation modal before calling `/tx/confirm`. Winner payouts use the same pending transaction flow. This makes it impossible for the agent to drain funds without explicit user approval.

## Setup

```bash
npm install
cp .env.example .env
```

Fill `.env`:

```bash
HEDERA_ACCOUNT_ID=0.0.xxxxxxx
HEDERA_KEY_TYPE=ECDSA
HEDERA_PRIVATE_KEY=...
POT_ACCOUNT_ID=0.0.xxxxxxx
POT_KEY_TYPE=ED25519
POT_PRIVATE_KEY=...
LLAMA_CLOUD_API_KEY=...
LLAMA_CLOUD_BASE_URL=https://api.llama.com/compat/v1
LLAMA_CLOUD_MODEL=Llama-3.3-70B-Instruct
PORT=3001
BLOCKY402_FACILITATOR_URL=https://api.testnet.blocky402.com/v1
HEDERA_NETWORK=testnet          # testnet (default) | previewnet | mainnet (also needs ALLOW_MAINNET=true)
DATABASE_PATH=data/poker.sqlite # games and transactions survive restarts
```

Requires Node 22.13 or newer (uses the built-in `node:sqlite`). See `.env.example` for every option.

Run:

```bash
npm run dev
```

Open:

```text
http://localhost:3001
```

Get free Hedera testnet accounts and HBAR from https://portal.hedera.com.

## How To Play

1. Click **Create Game + POKER Token**.
2. Click **Get HBAR/USD** to show the Pyth price.
3. Enter the player Hedera account ID.
4. Click **Join Table**.
5. Confirm the pending 0.5 HBAR buy-in.
6. Use **Explain Table** to understand the cards and game state.
7. Use **Ask Llama** for a suggested move.
8. Play through preflop, flop, turn, and river.
9. Click **Pay 0.1 HBAR Report** to trigger the paid agent flow.
10. Confirm the winner payout when the hand ends.

## API Quick Start

`POST /game/new` returns a secret `playerToken` **once** (the server stores only its hash). Every route that reads or changes a game must send it as the `x-player-token` header; requests without it get `401`.

```bash
# Create a game; keep gameId and playerToken from the response
curl -X POST http://localhost:3001/game/new

export T="x-player-token: <playerToken>"
curl http://localhost:3001/table/<gameId>/price
curl -H "$T" http://localhost:3001/table/<gameId>
curl -H "$T" http://localhost:3001/table/<gameId>/explain
curl -H "$T" http://localhost:3001/table/<gameId>/advice
curl -i http://localhost:3001/agent/paid-report/<gameId>
curl -X POST http://localhost:3001/agent/paid-report/<gameId>/pay \
  -H "$T" -H 'content-type: application/json' \
  -d '{"playerAccountId":"0.0.xxxxxxx"}'
curl -X POST http://localhost:3001/game/<gameId>/join \
  -H "$T" -H 'content-type: application/json' \
  -d '{"playerAccountId":"0.0.xxxxxxx"}'
curl -X POST http://localhost:3001/tx/confirm \
  -H "$T" -H 'content-type: application/json' \
  -d '{"txId":"<pendingTxId>"}'
curl -X POST http://localhost:3001/game/<gameId>/action \
  -H "$T" -H 'content-type: application/json' \
  -d '{"playerId":"human","action":"raise","amount":25}'
```

## Tests

```bash
npm run typecheck
npm test
```

Tests run offline (no Hedera credentials needed): hand evaluation, shuffle, authentication, rate limiting, error statuses, persistence across a simulated restart, and the HTTP layer.

Required Agent Kit feedback issue:

https://github.com/hashgraph/hedera-agent-kit-js/issues/new?template=agent_kit_feedback.yml

## Security And Production Readiness

This started as a hackathon demo. The `hardening` work closed the following gaps:

| Area | What changed |
| --- | --- |
| Shuffle | `crypto.randomInt` instead of `Math.random`, which is predictable |
| Double payment | `/tx/confirm` claims a transaction before transferring, so concurrent calls cannot pay twice |
| Crash safety | An in-flight transfer is saved to disk before HBAR moves; after a crash it is parked as `needs-review` and never retried automatically |
| Unfunded payouts | Winner payout is capped at HBAR actually deposited by buy-ins (play-chip bets never moved HBAR) |
| Hidden cards | Opponent hole cards stay hidden until showdown, in API responses **and** in LLM prompts |
| Access control | Per-game secret token (hash stored) required on every route that reads or changes a game |
| Abuse limits | Per-IP rate limits, tight on `/game/new` (token creation costs HBAR) and LLM/HBAR endpoints; bounded game count |
| Web hardening | Same-origin CORS by default, 10 kB body limit, CSP and security headers, model text escaped in the UI |
| Errors | Correct 4xx/5xx statuses; internals hidden when `NODE_ENV=production` |
| State | SQLite persistence (`node:sqlite`), restored on boot |
| Network | `HEDERA_NETWORK` setting; mainnet refused unless `ALLOW_MAINNET=true` |

### Not production-ready yet

These are real blockers for mainnet and real users, and are **not** done:

- **Wallet signing.** The server signs transfers with operator and pot keys from `.env`; a player cannot sign with their own wallet, and the demo only works when the "player" account is the operator. Real users need wallet signing (e.g. HashPack via WalletConnect): the server builds a transfer, the wallet signs, the server submits.
- **Custody of the pot.** One server-held key controls the prize pot. Use a smart-contract escrow or a multi-signature account, and keep keys in a secrets manager or HSM.
- **Provably fair dealing.** The shuffle is now secure but not verifiable by players. Use commit-reveal or a verifiable randomness source.
- **Fixed table.** One human against three hardcoded AI players; no real multi-player lobby.
- **Ties** in `evaluate_winner` go to the first player instead of splitting the pot.
- **Single instance.** In-memory limiter and SQLite snapshots assume one process.
- **Legal.** Real-money poker (HBAR buy-ins and payouts) is regulated gambling in most jurisdictions. Get legal advice on licensing and geo-restrictions before any mainnet launch.
- **Audit.** No external security review has been done.

## Notes

Do not commit `.env`. Testnet private keys are for local demos only.
