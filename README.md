# Token Radar — radar-2

A token launch radar for make.fun's `token-radar-01` bounty. It reads the sealed
DefiLlama snapshot, ranks every rankable pre-token protocol by an implied value the
snapshot itself calibrates, and hands in a dashboard with the board, a detail view
for every protocol, and a farm plan for each one.

## The model (radar-2)

Implied value follows only from the snapshot's own figures:

```
implied = round(tvl_usd × ratio(category) × growthMult × maturity × chainsMult)
```

- **ratio(category)** — the median market-cap-to-TVL ratio of the live-token
  protocols in this same snapshot, winsorized to [0.001, 5], shrunk toward the
  global median (prior of 4 protocols), clamped to [0.05, 1.2]. A category with
  fewer than 3 live protocols takes the global median. No protocol name is
  special-cased, and no ratio is fixed by hand.
- **growthMult** = 1 + clamp(change_7d, −80, 150) / 100 × 0.6
- **maturity** rises from 0.55 at listing to 1.00 at 2.5 years with no token, then
  decays 8% a year past 3 years, floored at 0.6.
- **chainsMult** = 1 + 0.02 × min(chains − 1, 8).

The board covers all 40 watchlist protocols plus every other rankable pre-token
protocol below the $50M floor (178 rows in all). Live-token protocols are set
aside with their market caps shown — they are the calibration, not the ranking.

## Farm plans

Seven steps, eight for multi-chain protocols, generated from the protocol's own
category, chains, TVL and age: a main action per category, a second different
action, a weekly qualifying action, a points-page check, a hold window, a
second-chain repeat where it applies, and an unwind discipline. Every step
carries what it costs and how long it takes.

## Run it

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22, standard library only. Two runs write identical bytes.

## Files

- `main.ts` — the entrypoint: reads the snapshot, writes `board.json`, `data.js`,
  copies `dashboard/` and `screenshots/`, writes `dossier.json`.
- `lib/model.ts` — the radar-2 model, the farm-plan derivation, the snapshot parser.
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit.
- `dashboard/` — the static page (index.html, app.css, app.js), no network.
- `screenshots/` — the board, a protocol detail view, a filtered view, rendered
  from the dashboard in a headless browser.

## Language

A protocol "records no token", never that it "has none": DefiLlama's record is
not proof. Implied value is this radar's own claim, never a price, and never a
prediction that a token is issued or when.
