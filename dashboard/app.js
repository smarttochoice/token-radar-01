// Token Radar dashboard: renders window.RADAR (data.js) into a sortable, filterable board with a
// detail view per protocol, the live-token set, and the model's own comparables. No fetch, no network.

const D = window.RADAR;
const $ = (id) => document.getElementById(id);
const rows = D.rows;
const watch = new Set(D.watchlist_slugs);
const isWatch = (r) => watch.has(r.slug);

/** Money, short: $2.75B, $514M, $48.2K. */
function money(n) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n}`;
}
/** Money, full, for the detail view. */
function moneyFull(n) { return `$${Math.round(n).toLocaleString('en-US')}`; }
/** A 7-day change, signed, with its colour. */
function pct(v) {
  if (v === null || v === undefined) return '<span>—</span>';
  const c = v > 0 ? 'pos' : v < 0 ? 'neg' : '';
  return `<span class="${c}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}
/** An age in days, as a readable span. */
function age(v) {
  if (v === null || v === undefined) return '—';
  if (v < 30) return `${v}d`;
  if (v < 365) return `${Math.round(v / 30)}mo`;
  return `${(v / 365).toFixed(1)}y`;
}
/** The watchlist/early badge a row carries. */
function badge(r) {
  return isWatch(r) ? '<span class="badge w">Watchlist</span>' : '<span class="badge e">Early</span>';
}

const state = { q: '', cat: '', set: 'all', sort: 'implied', dir: -1, sel: null };

function filtered() {
  const q = state.q.trim().toLowerCase();
  let out = rows.filter((r) => {
    if (state.set === 'watchlist' && !isWatch(r)) return false;
    if (state.set === 'early' && isWatch(r)) return false;
    if (state.cat && (r.category ?? 'Uncategorized') !== state.cat) return false;
    if (q && !(r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q))) return false;
    return true;
  });
  const key = state.sort;
  const d = state.dir;
  out.sort((a, b) => {
    if (key === 'name') return a.name.localeCompare(b.name) * -d;
    if (key === 'tvl') return (b.tvl_usd - a.tvl_usd) * -d;
    if (key === 'growth') return ((b.change_7d ?? -1e9) - (a.change_7d ?? -1e9)) * -d;
    if (key === 'age') return ((b.age_days ?? -1) - (a.age_days ?? -1)) * -d;
    if (key === 'rank') return (a.rank - b.rank) * -d;
    return (b.implied_value_usd - a.implied_value_usd) * -d;
  });
  return out;
}

function renderBoard() {
  const list = filtered();
  $('rows').innerHTML = list.map((r) => `<tr data-slug="${r.slug}" class="${state.sel === r.slug ? 'sel' : ''}">
    <td>${r.rank}</td>
    <td><span class="name">${r.name}</span> <span class="slug">${r.slug}</span>${badge(r)}</td>
    <td>${r.category ?? '—'}</td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num">${pct(r.change_7d)}</td>
    <td class="num">${age(r.age_days)}</td>
    <td class="num"><strong>${money(r.implied_value_usd)}</strong></td>
  </tr>`).join('');
  $('count').textContent = `${list.length} of ${rows.length} rows`;
  document.querySelectorAll('#rows tr').forEach((tr) => tr.addEventListener('click', () => showDetail(tr.dataset.slug)));
}

function showDetail(slug) {
  const r = rows.find((x) => x.slug === slug);
  if (!r) return;
  state.sel = slug;
  const base = r.tvl_usd * r.category_multiple;
  const el = $('detail');
  el.hidden = false;
  el.innerHTML = `<button class="close" id="closeDetail">Close</button>
    <h2>${r.name}</h2>
    <p class="meta">${r.slug} · ${r.category ?? 'Uncategorized'} · ${r.chains.join(', ') || 'no chains listed'} · listed ${r.listed_at ?? 'date unknown'} (${age(r.age_days)})${badge(r)}</p>
    <div class="big">${moneyFull(r.implied_value_usd)}</div>
    <p class="meta">implied value, from this snapshot's own figures</p>
    <div class="grid">
      <div>
        <h3>How the value is built</h3>
        <table><tbody>
          <tr><td>TVL</td><td class="num">${moneyFull(r.tvl_usd)}</td></tr>
          <tr><td>Category multiple (${r.category ?? 'Uncategorized'})</td><td class="num">× ${r.category_multiple}</td></tr>
          <tr><td>Base (TVL × multiple)</td><td class="num">${moneyFull(base)}</td></tr>
          <tr><td>Growth (${r.change_7d === null ? 'no 7-day change' : `${r.change_7d.toFixed(1)}%${r.growth_pct !== r.change_7d ? `, clamped to ${r.growth_pct.toFixed(1)}%` : ''}`})</td><td class="num">× ${r.growth_multiplier}</td></tr>
          <tr><td>Maturity</td><td class="num">× ${r.maturity_multiplier}</td></tr>
          <tr><td>Chains (${r.chains.length})</td><td class="num">× ${r.chains_multiplier}</td></tr>
          <tr><td>Early bonus</td><td class="num">× ${r.early_multiplier}</td></tr>
          <tr><td><strong>Implied value</strong></td><td class="num"><strong>${moneyFull(r.implied_value_usd)}</strong></td></tr>
        </tbody></table>
      </div>
      <div>
        <h3>Farm plan</h3>
        <ol>${r.farm_steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      </div>
    </div>`;
  $('closeDetail').addEventListener('click', () => { el.hidden = true; state.sel = null; renderBoard(); });
  renderBoard();
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderLive() {
  $('liveRows').innerHTML = D.live.map((p) => `<tr>
    <td><span class="name">${p.name}</span> <span class="slug">${p.slug}</span></td>
    <td>${p.category ?? '—'}</td>
    <td class="num">${money(p.tvl_usd)}</td>
    <td class="num">${p.mcap_usd === null ? '—' : money(p.mcap_usd)}</td>
    <td class="num">${p.mcap_usd === null || p.tvl_usd === 0 ? '—' : (p.mcap_usd / p.tvl_usd).toFixed(3)}</td>
    <td class="num">${pct(p.change_7d)}</td>
  </tr>`).join('');
}

function renderMults() {
  $('multRows').innerHTML = D.category_multiples.map((m) => `<tr>
    <td>${m.category}</td>
    <td class="num">${m.live_count}</td>
    <td class="num">${m.median_multiple.toFixed(3)}</td>
    <td class="num">${m.used_multiple.toFixed(3)}</td>
    <td>${m.fallback ? 'Overall live median (fewer than 3 live comparables)' : 'Category median'}</td>
  </tr>`).join('');
}

function renderStats() {
  const top = rows[0];
  $('stats').innerHTML = `
    <div class="stat"><b>${rows.length}</b><span>protocols ranked</span></div>
    <div class="stat"><b>${D.watchlist_size}</b><span>watchlist covered</span></div>
    <div class="stat"><b>${D.early_size}</b><span>early finds below the floor</span></div>
    <div class="stat"><b>${top ? money(top.implied_value_usd) : '—'}</b><span>top implied value${top ? ` — ${top.name}` : ''}</span></div>`;
  $('asof').textContent = D.as_of;
  $('asof2').textContent = D.as_of;
  $('source').textContent = D.source;
  $('model').textContent = `${D.model_version} (category multiples from live comparables)`;
  const cats = [...new Set(rows.map((r) => r.category ?? 'Uncategorized'))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${c}</option>`).join('');
}

$('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
$('cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
$('set').addEventListener('change', (e) => { state.set = e.target.value; renderBoard(); });
$('sort').addEventListener('change', (e) => { state.sort = e.target.value; state.dir = -1; renderBoard(); });
document.querySelectorAll('#board thead th').forEach((th) => th.addEventListener('click', () => {
  const k = th.dataset.k;
  if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = -1; }
  $('sort').value = ['implied', 'tvl', 'growth', 'age', 'name'].includes(k) ? k : state.sort;
  renderBoard();
}));

renderStats();
renderBoard();
renderLive();
renderMults();
