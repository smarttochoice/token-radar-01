// Token Radar's model, version radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// other rankable pre-token protocol below the floor: the early rows the radar exists to find. A
// protocol is pre-token when its index entry records no token (no market cap, no CoinGecko id, no
// symbol); the snapshot's live-token protocols are kept apart and shown as the market's own values,
// never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures. The flat 0.25 of TVL a house model
// would fix by hand is replaced by a ratio the snapshot itself calibrates: for every category, the
// median market-cap-to-TVL ratio of the live-token protocols in this same snapshot, winsorized,
// shrunk toward the global median and clamped, so a category with one live protocol cannot set its
// own price. Then:
//
//   ratio      = category FDV/TVL ratio (live protocols in this snapshot; the global median when
//                the category has fewer than 3 live protocols)
//   growth     = clamp(change_7d, -80, 150) per cent
//   growthMult = 1 + (growth / 100) x 0.6
//   maturity   = (0.55 + 0.45 x min(age_years / 2.5, 1)) x decay(age_years)
//                decay = 1 up to 3 years, then 0.92 a year, floored at 0.6: a protocol proves
//                itself over its first two or three years with no token, and a record much longer
//                than that says the launch may never come.
//   chainsMult = 1 + 0.02 x min(chains - 1, 8)
//   implied    = max(1, round(tvl_usd x ratio x growthMult x maturity x chainsMult))
//
// No protocol name is ever special-cased: the same function scores every row, and the calibration
// comes from the live half of the snapshot, not from a hand-kept list.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the page recomputes them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_peak_years: number;
  decay_start_years: number;
  decay_per_year: number;
  decay_floor: number;
  chains_step: number;
  chains_max_extra: number;
  ratio_min: number;
  ratio_max: number;
  ratio_min_category: number;
  ratio_shrink: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.6,
  growth_floor: -80,
  growth_cap: 150,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_peak_years: 2.5,
  decay_start_years: 3,
  decay_per_year: 0.08,
  decay_floor: 0.6,
  chains_step: 0.02,
  chains_max_extra: 8,
  ratio_min: 0.05,
  ratio_max: 1.2,
  ratio_min_category: 3,
  ratio_shrink: 4,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's calibrated ratio: its shrunk median, its raw median, its live sample. */
export interface RatioRow {
  ratio: number;
  median: number;
  n: number;
}

/** The calibration: the global median ratio and one row per category with enough live protocols. */
export interface Calibration {
  global: number;
  ratios: Record<string, RatioRow>;
  live_count: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    ratio: number;
    ratio_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chains_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  ratio: number;
  ratio_n: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chains_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the calibration and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: Calibration;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list, lower middle on an even count. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * The FDV/TVL calibration, read off the snapshot's live-token protocols: each live protocol's
 * market-cap-to-TVL ratio, winsorized to [0.001, 5] so one outlier cannot set a category, then the
 * median per category, shrunk toward the global median with a prior of `ratio_shrink` protocols,
 * and clamped to [ratio_min, ratio_max]. A category with fewer than `ratio_min_category` live
 * protocols, or a protocol with no category, takes the global median.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX',
  );
  const winsor = (r: number): number => clamp(r, 0.001, 5);
  const global = clamp(median(live.map((p) => winsor(p.mcap_usd! / p.tvl_usd))), model.ratio_min, model.ratio_max);
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(winsor(p.mcap_usd! / p.tvl_usd));
    byCategory.set(key, list);
  }
  const ratios: Record<string, RatioRow> = {};
  for (const [category, list] of [...byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (list.length < model.ratio_min_category) continue;
    const med = median(list);
    const shrunk = (list.length * med + model.ratio_shrink * global) / (list.length + model.ratio_shrink);
    ratios[category] = { ratio: round4(clamp(shrunk, model.ratio_min, model.ratio_max)), median: round4(med), n: list.length };
  }
  return { global: round4(global), ratios, live_count: live.length };
}

/** The category's calibrated ratio: its own row, else the global median. */
export function ratioFor(category: string | null, calibration: Calibration): { ratio: number; n: number } {
  if (category !== null) {
    const row = calibration.ratios[category];
    if (row !== undefined) return { ratio: row.ratio, n: row.n };
  }
  return { ratio: calibration.global, n: 0 };
}

/** The multipliers and the implied value one protocol gets under `model` and `calibration`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  calibration: Calibration,
): { implied: number; ratio: number; ratioN: number; growthPct: number; growthMult: number; maturityMult: number; chainsMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const years = (age ?? model.unknown_age_days) / 365;
  const rise = model.maturity_floor + model.maturity_range * Math.min(years / model.maturity_peak_years, 1);
  const decay = years > model.decay_start_years ? Math.max(model.decay_floor, 1 - model.decay_per_year * (years - model.decay_start_years)) : 1;
  const maturityMult = rise * decay;
  const chainsMult = 1 + model.chains_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chains_max_extra);
  const { ratio, n } = ratioFor(protocol.category, calibration);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * ratio * growthMult * maturityMult * chainsMult));
  return { implied, ratio, ratioN: n, growthPct, growthMult, maturityMult, chainsMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** The house watchlist's own exclusion: wrapped, staked or bridged products of a token that trades. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_START = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_START.test(p.name)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** What one transaction costs on a chain, in dollars: the chain's own fee level, not a guess per protocol. */
const GAS: Record<string, string> = {
  Ethereum: '$8',
  Bitcoin: '$3',
  Solana: '$0.05',
  Sui: '$0.05',
  Aptos: '$0.05',
  Sei: '$0.05',
  Near: '$0.05',
  TON: '$0.10',
  Base: '$0.20',
  Arbitrum: '$0.30',
  Optimism: '$0.30',
  Polygon: '$0.20',
  'zkSync Era': '$0.30',
  Linea: '$0.20',
  Scroll: '$0.20',
  Blast: '$0.20',
  Binance: '$0.30',
  Op_Bnb: '$0.30',
  Avalanche: '$0.50',
  Tron: '$1',
  Fantom: '$0.30',
  Cronos: '$0.30',
  Cosmos: '$0.10',
  Osmosis: '$0.10',
  Injective: '$0.10',
  Celestia: '$0.10',
  'Hyperliquid L1': '$0.20',
  Berachain: '$0.30',
  Monad: '$0.20',
  Starknet: '$0.30',
  Mantle: '$0.20',
  Mode: '$0.20',
  'World Chain': '$0.20',
  Unichain: '$0.20',
};

export function gasFor(chain: string): string {
  return GAS[chain] ?? '$2';
}

/** Whether the category's lower-cased name contains any of these words. */
function has(category: string, ...words: string[]): boolean {
  return words.some((w) => category.includes(w));
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = ` ${(p.category ?? '').toLowerCase()} `;
  const n = p.name;
  if (has(c, 'lend', 'cdp', 'collateral')) return `Supply $${capital} of USDC to ${n} on ${chain} and keep the position open.`;
  if (has(c, 'dex', 'liquidity manager', 'leveraged farm')) return `Provide $${capital} of liquidity to ${n}'s main pool on ${chain} and keep the position open.`;
  if (has(c, 'bridge')) return `Bridge $${capital} of USDC to ${chain} through ${n} and use the bridged funds in its app.`;
  if (has(c, 'liquid staking', 'staking pool', 'restak')) return `Stake $${capital} of the chain's staking asset through ${n} and keep the receipt token.`;
  if (has(c, 'perpetual', 'derivative', 'options', 'synthetic')) return `Deposit $${capital} of USDC as margin on ${n} and open one small hedged position.`;
  if (has(c, 'prediction')) return `Fund $${capital} and place one market position on ${n}.`;
  if (has(c, 'risk curator', 'capital allocator', 'curator')) return `Deposit $${capital} into a ${n} vault on ${chain} and keep the shares.`;
  if (has(c, 'rwa', 'stablecoin', 'algo-stable')) return `Mint or buy $${capital} of the yield asset through ${n} on ${chain} and hold it.`;
  if (has(c, 'insurance')) return `Buy $${capital} of cover from ${n} on ${chain} and keep the policy active.`;
  if (has(c, 'yield')) return `Deposit $${capital} into ${n}'s top vault on ${chain} and let the yield compound.`;
  if (has(c, 'launchpad')) return `Commit $${capital} to ${n}'s next launch pool on ${chain}.`;
  if (has(c, 'chain')) return `Bridge $${capital} of USDC to ${chain} through ${n}'s official bridge and use it in the chain's core app.`;
  if (has(c, 'nft marketplace')) return `Buy one floor NFT on ${n} on ${chain} for about $${capital} and hold it.`;
  if (has(c, 'payment', 'card issuer')) return `Spend $${capital} through ${n} on ${chain} and keep the receipts.`;
  if (has(c, 'governance')) return `Lock $${capital} in ${n}'s governance on ${chain} and vote once.`;
  if (has(c, 'index')) return `Buy $${capital} of the index token on ${n} and hold it.`;
  if (has(c, 'farm')) return `Deposit $${capital} into ${n}'s main farm on ${chain}.`;
  if (has(c, 'basis trading')) return `Deposit $${capital} into ${n}'s basis vault on ${chain}.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} and keep the position open.`;
}

/** The second, different action: a farm that only ever deposits once looks like one deposit. */
function secondFor(p: SnapshotProtocol): string {
  const c = ` ${(p.category ?? '').toLowerCase()} `;
  if (has(c, 'lend', 'cdp', 'collateral')) return 'Borrow $25 of USDC against the supply and repay it a week later, so both sides of the book carry your wallet.';
  if (has(c, 'dex', 'liquidity manager', 'leveraged farm')) return 'Swap $25 through the pool in the other direction, then add the proceeds back as liquidity.';
  if (has(c, 'bridge')) return 'Bridge $25 back the other way, so the route records activity in both directions.';
  if (has(c, 'liquid staking', 'staking pool', 'restak')) return 'Delegate a second $25 stake to a different validator or operator.';
  if (has(c, 'perpetual', 'derivative', 'options', 'synthetic')) return 'Close the hedge and open a second small position the following week.';
  if (has(c, 'prediction')) return 'Settle the first market and open a second position on a different outcome.';
  if (has(c, 'risk curator', 'capital allocator', 'curator')) return 'Deposit $25 into a second vault from the same curator.';
  if (has(c, 'rwa', 'stablecoin', 'algo-stable')) return 'Hold through one distribution, then claim the yield it pays.';
  if (has(c, 'insurance')) return 'Open a second, smaller cover on a different pool.';
  if (has(c, 'yield')) return 'Move $25 into a second vault strategy.';
  if (has(c, 'launchpad')) return 'Join a second sale or stake round.';
  if (has(c, 'chain')) return 'Use a second core app on the chain with $25.';
  return 'Make a second, different action with $25 — a swap, a deposit or a vote.';
}

/** The weekly qualifying action, in the category's own verbs. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = ` ${(p.category ?? '').toLowerCase()} `;
  if (has(c, 'lend', 'cdp', 'collateral')) return 'a supply top-up, a borrow or a repayment';
  if (has(c, 'dex', 'liquidity manager', 'leveraged farm')) return 'a swap or a liquidity top-up';
  if (has(c, 'bridge')) return 'a bridge in either direction';
  if (has(c, 'liquid staking', 'staking pool', 'restak')) return 'a stake top-up or a reward claim';
  if (has(c, 'perpetual', 'derivative', 'options', 'synthetic')) return 'a small trade or a margin top-up';
  if (has(c, 'prediction')) return 'a new market position';
  if (has(c, 'risk curator', 'capital allocator', 'curator', 'yield')) return 'a vault top-up or a rebalance';
  if (has(c, 'rwa', 'stablecoin', 'algo-stable')) return 'a yield claim or a top-up';
  return 'a deposit, a borrow, a swap or a vote';
}

/**
 * A protocol's farm plan: seven steps, eight when it runs on two chains or more. Every step is
 * derived from the protocol's own record (category, chains, TVL, age), never from a hand-written
 * list of names, and every step carries what it costs and how long it takes.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const steps: FarmStep[] = [
    {
      text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: `about ${gas} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about ${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondFor(p),
      cost: `$25 of capital and about ${gas} of gas`,
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week: ${weeklyFor(p)}.`,
      cost: `about ${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Open ${p.name}'s own points or rewards page, connect the same wallet, and check what it records. Claim only from the link the protocol itself publishes — never pay to claim, and never follow a link from a chat or a search ad.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
  ];
  if (p.chains.length >= 2) {
    const second = p.chains[1]!;
    steps.push({
      text: `Repeat the main position on ${second} with $25, so the farm counts on two chains instead of one.`,
      cost: `$25 of capital and about ${gasFor(second)} of gas`,
      time: '20 minutes',
    });
  }
  steps.push({
    text: 'When you unwind, withdraw in two stages a week apart, revoke the approvals you no longer need, and keep the farm log — the dates, the amounts and every transaction hash.',
    cost: `about ${gas} of gas to unwind`,
    time: '15 minutes',
  });
  return steps;
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, calibration: Calibration | null = null): BoardRow[] {
  const cal = calibration ?? calibrate(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor, not just the
  // biggest ones. Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, cal);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      ratio: s.ratio,
      ratio_n: s.ratioN,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chains_multiplier: round4(s.chainsMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    ratio: row.model.ratio,
    ratio_n: row.model.ratio_n,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chains_multiplier: row.model.chains_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData; calibration: Calibration } {
  const calibration = calibrate(snapshot, model);
  const board = buildBoard(snapshot, model, calibration);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar, calibration };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
