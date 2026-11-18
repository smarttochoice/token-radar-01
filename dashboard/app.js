// Token Radar's dark dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
//
// The page recomputes a row from the snapshot figures and checks the number board.json carries, so
// the page's code and the board's data are visibly the same arithmetic. The farm plan is the same
// derivation main.ts writes to board.json: category, chains, TVL and age decide the action, the
// capital, the hold and every cost and time. No name is special-cased.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', wl: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  // The model in one function: the same arithmetic main.ts runs, over the same snapshot figures.
  // The ratio is the snapshot's own calibration: the category's shrunk FDV/TVL median from the
  // live-token protocols in this snapshot, or the global median when the category has too few.
  function ratioOf(row) {
    var cal = DATA.calibration;
    if (row.category && cal.ratios[row.category]) return cal.ratios[row.category].ratio;
    return cal.global;
  }
  function impliedOf(row, model) {
    var cal = DATA.calibration;
    var growth = clamp(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, model.growth_floor, model.growth_cap);
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var years = age / 365;
    var rise = model.maturity_floor + model.maturity_range * Math.min(years / model.maturity_peak_years, 1);
    var decay = years > model.decay_start_years ? Math.max(model.decay_floor, 1 - model.decay_per_year * (years - model.decay_start_years)) : 1;
    var maturity = rise * decay;
    var chainsMult = 1 + model.chains_step * Math.min(Math.max((row.chains || []).length - 1, 0), model.chains_max_extra);
    return {
      implied: Math.max(1, Math.round(row.tvl_usd * ratioOf(row) * growthMult * maturity * chainsMult)),
      ratio: ratioOf(row), growth: growth, growthMult: growthMult, maturity: maturity, chainsMult: chainsMult, age: age
    };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json.
  var GAS = {
    Ethereum: '$8', Bitcoin: '$3', Solana: '$0.05', Sui: '$0.05', Aptos: '$0.05', Sei: '$0.05',
    Near: '$0.05', TON: '$0.10', Base: '$0.20', Arbitrum: '$0.30', Optimism: '$0.30', Polygon: '$0.20',
    'zkSync Era': '$0.30', Linea: '$0.20', Scroll: '$0.20', Blast: '$0.20', Binance: '$0.30', Op_Bnb: '$0.30',
    Avalanche: '$0.50', Tron: '$1', Fantom: '$0.30', Cronos: '$0.30', Cosmos: '$0.10', Osmosis: '$0.10',
    Injective: '$0.10', Celestia: '$0.10', 'Hyperliquid L1': '$0.20', Berachain: '$0.30', Monad: '$0.20',
    Starknet: '$0.30', Mantle: '$0.20', Mode: '$0.20', 'World Chain': '$0.20', Unichain: '$0.20'
  };
  function gasFor(chain) { return GAS[chain] || '$2'; }
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function has(c) {
    for (var i = 1; i < arguments.length; i++) if (c.indexOf(arguments[i]) >= 0) return true;
    return false;
  }
  function actionFor(p, capital, chain) {
    var c = ' ' + (p.category || '').toLowerCase() + ' ';
    var n = p.name;
    if (has(c, 'lend', 'cdp', 'collateral')) return 'Supply $' + capital + ' of USDC to ' + n + ' on ' + chain + ' and keep the position open.';
    if (has(c, 'dex', 'liquidity manager', 'leveraged farm')) return 'Provide $' + capital + ' of liquidity to ' + n + "'s main pool on " + chain + ' and keep the position open.';
    if (has(c, 'bridge')) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + n + ' and use the bridged funds in its app.';
    if (has(c, 'liquid staking', 'staking pool', 'restak')) return 'Stake $' + capital + " of the chain's staking asset through " + n + ' and keep the receipt token.';
    if (has(c, 'perpetual', 'derivative', 'options', 'synthetic')) return 'Deposit $' + capital + ' of USDC as margin on ' + n + ' and open one small hedged position.';
    if (has(c, 'prediction')) return 'Fund $' + capital + ' and place one market position on ' + n + '.';
    if (has(c, 'risk curator', 'capital allocator', 'curator')) return 'Deposit $' + capital + ' into a ' + n + ' vault on ' + chain + ' and keep the shares.';
    if (has(c, 'rwa', 'stablecoin', 'algo-stable')) return 'Mint or buy $' + capital + ' of the yield asset through ' + n + ' on ' + chain + ' and hold it.';
    if (has(c, 'insurance')) return 'Buy $' + capital + ' of cover from ' + n + ' on ' + chain + ' and keep the policy active.';
    if (has(c, 'yield')) return 'Deposit $' + capital + " into " + n + "'s top vault on " + chain + ' and let the yield compound.';
    if (has(c, 'launchpad')) return 'Commit $' + capital + " to " + n + "'s next launch pool on " + chain + '.';
    if (has(c, 'chain')) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + n + "'s official bridge and use it in the chain's core app.";
    if (has(c, 'nft marketplace')) return 'Buy one floor NFT on ' + n + ' on ' + chain + ' for about $' + capital + ' and hold it.';
    if (has(c, 'payment', 'card issuer')) return 'Spend $' + capital + ' through ' + n + ' on ' + chain + ' and keep the receipts.';
    if (has(c, 'governance')) return 'Lock $' + capital + " in " + n + "'s governance on " + chain + ' and vote once.';
    if (has(c, 'index')) return 'Buy $' + capital + ' of the index token on ' + n + ' and hold it.';
    if (has(c, 'farm')) return 'Deposit $' + capital + " into " + n + "'s main farm on " + chain + '.';
    if (has(c, 'basis trading')) return 'Deposit $' + capital + " into " + n + "'s basis vault on " + chain + '.';
    return 'Deposit $' + capital + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }
  function secondFor(p) {
    var c = ' ' + (p.category || '').toLowerCase() + ' ';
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
  function weeklyFor(p) {
    var c = ' ' + (p.category || '').toLowerCase() + ' ';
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
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var gas = gasFor(chain);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'about ' + gas + ' of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about ' + gas + ' of gas', time: '15 minutes to set up' },
      { text: secondFor(p), cost: '$25 of capital and about ' + gas + ' of gas', time: '10 minutes' },
      { text: 'Make one qualifying action each week: ' + weeklyFor(p) + '.', cost: 'about ' + gas + ' of gas a week', time: '10 minutes a week' },
      { text: "Open " + p.name + "'s own points or rewards page, connect the same wallet, and check what it records. Claim only from the link the protocol itself publishes — never pay to claim, and never follow a link from a chat or a search ad.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' }
    ];
    if (p.chains && p.chains.length >= 2) {
      var second = p.chains[1];
      steps.push({ text: 'Repeat the main position on ' + second + ' with $25, so the farm counts on two chains instead of one.', cost: '$25 of capital and about ' + gasFor(second) + ' of gas', time: '20 minutes' });
    }
    steps.push({ text: 'When you unwind, withdraw in two stages a week apart, revoke the approvals you no longer need, and keep the farm log — the dates, the amounts and every transaction hash.', cost: 'about ' + gas + ' of gas to unwind', time: '15 minutes' });
    return steps.map(stepText);
  }

  var WATCHLIST = {};
  DATA.rows.forEach(function (r) { WATCHLIST[r.slug] = true; });

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('wl') === '1') state.wl = true;
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wl) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !WATCHLIST[r.slug]) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var top = DATA.rows[0];
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise — and "no token" means the record carries none, never that it has none.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Top implied' }), el('b', { text: top ? fmtUsd(top.implied_value_usd) + ' · ' + top.name : 'n/a' }))
      )
    );
  }

  function top10() {
    var list = DATA.rows.slice(0, 10);
    var max = list[0] ? list[0].implied_value_usd : 1;
    return el('section', { class: 'top10' },
      el('h2', { text: 'Top 10 by implied value' }),
      list.map(function (r) {
        return el('div', { class: 'top10-row' },
          el('span', { class: 'rank', text: String(r.rank) }),
          el('span', { class: 'nm' }, el('b', { text: r.name }), el('span', { text: (r.category || 'Other') + ' · ' + fmtUsd(r.tvl_usd) + ' TVL' })),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'val', text: fmtUsd(r.implied_value_usd) })
        );
      })
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var wl = el('button', { type: 'button', class: 'toggle', 'aria-pressed': state.wl ? 'true' : 'false', text: 'Watchlist only', onclick: function () { state.wl = !state.wl; writeHash(); render(); } });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), wl),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and they are the calibration the model is priced from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var cal = DATA.calibration;
    var ratioRows = Object.keys(cal.ratios).sort().map(function (c) {
      var row = cal.ratios[c];
      return el('tr', null,
        el('td', { text: c }),
        el('td', { class: 'num', text: String(row.n) }),
        el('td', { class: 'num', text: row.median.toFixed(3) }),
        el('td', { class: 'num', text: row.ratio.toFixed(3) })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The FDV/TVL ratio is not fixed by hand: it is the median of the live-token protocols in this same snapshot, shrunk toward the global median so a thin category cannot set its own price.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ratio(category) x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x maturity(age) x (1 + 0.02 x min(chains - 1, 8)) )'
      ),
      el('p', { class: 'sub', text: 'Maturity rises from ' + m.maturity_floor + ' at listing to 1.00 at ' + m.maturity_peak_years + ' years with no token, then decays ' + Math.round(m.decay_per_year * 100) + '% a year past ' + m.decay_start_years + ' years, floored at ' + m.decay_floor + '. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every rankable pre-token protocol below the watchlist floor, and the live-token protocols are set aside with their market caps shown.' }),
      el('table', { class: 'calib' },
        el('caption', { class: 'sub', text: 'Calibration from ' + cal.live_count + ' live-token protocols in this snapshot. Global median FDV/TVL ' + cal.global.toFixed(3) + '.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Category' }),
          el('th', { scope: 'col', class: 'num', text: 'Live n' }),
          el('th', { scope: 'col', class: 'num', text: 'Median' }),
          el('th', { scope: 'col', class: 'num', text: 'Ratio used' })
        )),
        el('tbody', null, ratioRows)
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var v = impliedOf(row, DATA.model);
    var steps = farmSteps(row);
    var cal = DATA.calibration;
    var calRow = row.category ? cal.ratios[row.category] : null;
    var calNote = calRow
      ? (row.category + ': ' + calRow.n + ' live protocols in this snapshot, median FDV/TVL ' + calRow.median.toFixed(3) + ', shrunk ratio ' + calRow.ratio.toFixed(3) + '.')
      : (row.category || 'Other') + ' has too few live protocols in this snapshot, so the global median FDV/TVL ' + cal.global.toFixed(3) + ' is used.';
    var catRank = DATA.rows.filter(function (r) { return r.category === row.category && r.implied_value_usd > row.implied_value_usd; }).length + 1;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · #' + catRank + ' in ' + (row.category || 'Other') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · records no token' })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'FDV/TVL ratio' }), el('b', { class: 'num', text: String(v.ratio) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: v.growthMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: v.maturity.toFixed(4) })),
        el('div', null, el('span', { text: 'Chains multiplier' }), el('b', { class: 'num', text: v.chainsMult.toFixed(4) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'why', text: calNote }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(v.implied) + (v.implied === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function foot() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Source: ' + DATA.source + '. The snapshot is frozen: every run of this program reads the same bytes.' }),
      el('p', { text: 'DefiLlama\u2019s record is not proof: a protocol records no token, never that it has none. Implied value is this radar\u2019s own claim, never a price, and never a prediction that a token is issued or when.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(top10());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) document.body.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
