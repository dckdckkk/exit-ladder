# Exit Ladder

**Sell a thin Solana token without crashing its price.**

Exit Ladder reads a token's real on-chain liquidity and volume from the CoinGecko API, shows what selling everything at once would cost you, and turns the sale into a ladder of smaller sells at the hours the market is busiest. Each sell is re-checked against a live Jupiter quote and signed in your own wallet.

Built from scratch for the Long Tail hackathon (CoinGecko API × Superteam Earn), December 2026. Track: Trading & Financial Markets.

- Live app: _add the Vercel link here_
- Demo video: _add the video link here_

## The problem

On long-tail Solana tokens, a single market sell can move the price 5–30%. Most wallets show a price-impact number at the last second, but nothing helps you plan the exit: how much you can sell at once, when, and what waiting costs. People either dump and lose a big part of what they hold, or freeze and hold too long.

## What it does

1. **Pick a token.** Connect Phantom or Solflare, paste any wallet (read-only), paste a token address, or press one of the demo buttons (JUP, POPCAT, FWOG: deep, shallow and very thin liquidity).
2. **Set your limits.** How much to sell, the most price impact you'll accept per sell, how many hours you have, and whether you want USDC or SOL.
3. **Get the plan.**
   - Sell-everything-now vs the ladder, side by side, and how many dollars the ladder keeps in your pocket.
   - A chart of how price impact grows with sell size, with your limit, one tranche and the whole amount marked.
   - A timeline of your sells next to the market's usual volume for each hour.
   - The cost of waiting: how much the price usually moves while the ladder runs.
   - Red flags: thin liquidity, more than a day's volume, unlocked liquidity, active mint or freeze authority, concentrated holders, a young pool, no recent trades.
   - "How we calculated this", with the source of every number.
4. **Run it.** For each tranche: check the live Jupiter quote (live impact vs our estimate), then sign and sell in your wallet. Progress is saved in your browser, every sell links to Solscan, and you can turn on a browser reminder for the next one.

Exit Ladder never holds your keys and never signs anything for you.

## How Coingecko API is used

All market data comes from the CoinGecko onchain (GeckoTerminal) endpoints, on the `solana` network, called server-side so the API key never reaches the browser.

| Endpoint | What we use it for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Every pool for the token: reserve, 24h volume, buy/sell volume, transactions, locked liquidity, pool age. Pools with no trades in 24h are ignored. |
| `GET /onchain/networks/solana/pools/{address}` (with `include_composition`, `include_volume_breakdown`) | Token-side liquidity of a pool, used for the price-impact model. |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/hour` | Seven days of hourly candles for the main pool: the hour-of-day volume profile (when to sell) and hourly volatility (the cost of waiting). |
| `GET /onchain/simple/networks/solana/token_price/{addresses}` | The current USD price. |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Symbol, name, image, decimals and price for every token in a wallet. |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Mint and freeze authority, top-10 holder share, GeckoTerminal score: the red flags. |

The plan engine (`src/lib/plan/engine.ts`) turns that data into the plan:

- **Price impact** uses a constant-product model on the combined token-side liquidity of active pools: `impact = Δ / (L + Δ)`.
- **Tranche size** is the smaller of what keeps impact under your limit and 10% of the average hourly sell volume, so the plan never dominates the market.
- **Timing** puts the first sell now and the rest in the busiest hours of the last seven days, at least 15 minutes apart.
- **Waiting risk** is one standard deviation of hourly log returns, scaled by the square root of how long each tranche waits.

Responses are cached in memory (prices and pools 60s, candles and token info 10 min), 429s are retried with backoff, and the app works without a key on the public API, just more slowly. "Data by CoinGecko API" is shown on every screen.

## How Solana is used

- **Wallets:** Solana Wallet Adapter with Wallet Standard, so Phantom, Solflare and other wallets connect with no extra setup.
- **Balances:** `getParsedTokenAccountsByOwner` on a Solana RPC for both the Token and Token-2022 programs, merged per mint.
- **Swaps:** Jupiter Swap API v2. `/order` gives a live quote (and, with your wallet as taker, an unsigned transaction); your wallet signs it; `/execute` sends it. The live price impact is shown next to our estimate before you sign.
- **Proof:** every completed sell links to its transaction on Solscan.

## Run it locally

Requires Node 20.9 or newer.

```bash
npm install
cp .env.example .env.local   # all keys are optional
npm run dev
```

Open http://localhost:3000.

| Variable | Needed? | What it does |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Optional | CoinGecko Pro key. Without it the public API is used, with lower rate limits. |
| `JUPITER_API_KEY` | Optional | Jupiter key from the developer portal. Without it Jupiter's keyless tier is used (about one request every two seconds). |
| `SOLANA_RPC_URL` | Optional | Your own RPC (for example Helius). Defaults to the public mainnet RPC. |

On Vercel, add the same variables under Project → Settings → Environment Variables. Never commit them.

## Checks

```bash
npm test                        # plan engine and unit tests (vitest)
npm run typecheck
npm run lint
npm run build
npm run check:secrets           # scans tracked files for API keys
npm run check:secrets:history   # scans the whole git history
npm run smoke                   # calls the live APIs once and prints a summary
```

## Project layout

```
src/lib/coingecko.ts      CoinGecko client (server only)
src/lib/solana.ts         RPC balance reads (server only)
src/lib/jupiter.ts        Jupiter quote and execute (server only)
src/lib/plan/engine.ts    The exit plan: impact, tranches, timing, waiting risk, red flags
src/app/api/*             plan, holdings, quote, execute, pools, pool, ohlcv, token-info
src/components/plan/*     The app: token picker, sell panel, results, charts, tranche runner
```

## Limits

- The impact model is an estimate. Concentrated-liquidity pools can behave differently, which is why every sell is checked against a live quote first.
- Estimates exclude swap and network fees.
- Reminders only fire while the tab is open.

## Disclaimer

Exit Ladder is a planning tool, not financial advice. You decide whether and when to sell, and you sign every transaction yourself.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
