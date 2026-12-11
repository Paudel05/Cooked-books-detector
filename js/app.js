import { FIELDS, analyze, toCSV, fromCSV, parseNumberList, fmt, pct, BENEISH } from './engine.js';
import { SAMPLES } from './samples.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SAMPLE_EMOJI = { 'steady-pantry': '🥗', rocketship: '🚀', 'brittle-steel': '🏚️' };
const PART_COLORS = {
  beneish: 'var(--heat)', accruals: '#c38d2b', cash: '#8c6bb1', altman: 'var(--expected)', piotroski: '#4a9a7a', benford: '#d0628f',
};

let lastReport = null;
let activeSample = null;

/* ------------------------------------------------------------------ */
/* Build input table                                                   */
/* ------------------------------------------------------------------ */

function buildInputTable() {
  const tbody = $('#input-table tbody');
  let group = '';
  const rows = [];
  for (const f of FIELDS) {
    if (f.group !== group) {
      group = f.group;
      rows.push(`<tr class="group"><td colspan="3">${esc(group)}</td></tr>`);
    }
    rows.push(`<tr>
      <td class="label"><label for="p-${f.key}">${esc(f.label)}</label>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</td>
      <td><input id="p-${f.key}" data-year="prior" data-key="${f.key}" inputmode="decimal" autocomplete="off" placeholder="${f.optional ? 'optional' : ''}" aria-label="${esc(f.label)}, prior year"></td>
      <td><input id="c-${f.key}" data-year="current" data-key="${f.key}" inputmode="decimal" autocomplete="off" placeholder="${f.optional ? 'optional' : ''}" aria-label="${esc(f.label)}, current year"></td>
    </tr>`);
  }
  tbody.innerHTML = rows.join('');
}

function buildSampleChips() {
  $('#sample-row').innerHTML = SAMPLES.map((s) => `
    <button class="sample-chip" type="button" data-sample="${s.id}" aria-pressed="false">
      <span class="em" aria-hidden="true">${SAMPLE_EMOJI[s.id] || '📊'}</span>
      <span><b>${esc(s.company.replace(' (fictional)', ''))}</b><small>${esc(s.tagline)}</small></span>
    </button>`).join('');
}

/* ------------------------------------------------------------------ */
/* State <-> form                                                      */
/* ------------------------------------------------------------------ */

function readForm() {
  const input = {
    company: $('#company').value.trim(),
    currency: $('#currency').value.trim(),
    unit: $('#unit').value,
    prior: {},
    current: {},
    benfordNumbers: parseNumberList($('#benford-input').value),
  };
  for (const el of document.querySelectorAll('#input-table input')) {
    input[el.dataset.year][el.dataset.key] = el.value;
  }
  return input;
}

function writeForm(input) {
  $('#company').value = input.company || '';
  $('#currency').value = input.currency || '';
  $('#unit').value = input.unit ?? 'millions';
  for (const el of document.querySelectorAll('#input-table input')) {
    const v = input[el.dataset.year]?.[el.dataset.key];
    el.value = v === null || v === undefined ? '' : v;
  }
  const nums = input.benfordNumbers || [];
  $('#benford-input').value = Array.isArray(nums) ? nums.join('\n') : nums;
  if (nums.length) $('#benford-box').open = true;
  updateBenfordCount();
}

function hasAnyData(input) {
  return FIELDS.some((f) => String(input.current[f.key] ?? '').trim() !== '' || String(input.prior[f.key] ?? '').trim() !== '');
}

function updateBenfordCount() {
  const n = parseNumberList($('#benford-input').value).filter((x) => Math.abs(x) >= 10).length;
  $('#benford-count').textContent = n ? `${n} usable numbers (≥ 10)${n < 100 ? ' — 100+ recommended for a reliable test' : ''}` : '';
}

/* ------------------------------------------------------------------ */
/* Rendering helpers                                                   */
/* ------------------------------------------------------------------ */

function polar(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
}

function arc(cx, cy, r, fromDeg, toDeg) {
  const [x1, y1] = polar(cx, cy, r, fromDeg);
  const [x2, y2] = polar(cx, cy, r, toDeg);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function gaugeSVG(score) {
  const cx = 130, cy = 130, r = 100;
  const segs = [['var(--z0)', 0, 25], ['var(--z1)', 25, 50], ['var(--z2)', 50, 75], ['var(--z3)', 75, 100]];
  const toDeg = (v) => 180 - v * 1.8;
  const paths = segs.map(([c, a, b]) => `<path d="${arc(cx, cy, r, toDeg(a) - 0.6, toDeg(b) + 0.6)}" stroke="${c}" stroke-width="22" fill="none" opacity=".9"/>`).join('');
  const labels = [['RAW', 12.5], ['WARM', 37.5], ['COOKING', 62.5], ['BURNT', 87.5]].map(([t, v]) => {
    const [x, y] = polar(cx, cy, r + 24, toDeg(v));
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--ink-3)" letter-spacing="1">${t}</text>`;
  }).join('');
  const [nx, ny] = polar(cx, cy, r - 18, toDeg(score));
  return `<svg class="gauge" viewBox="0 0 260 168" role="img" aria-label="Cook-o-meter: ${score} out of 100">
    ${paths}${labels}
    <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="9" fill="var(--ink)"/>
    <text x="${cx}" y="${cy + 34}" text-anchor="middle" font-size="30" font-weight="600" fill="var(--ink)">${score}</text>
    <text x="${cx}" y="${cy + 34}" dx="28" text-anchor="start" font-size="11" fill="var(--ink-3)">/100</text>
  </svg>`;
}

function scaleBar(value, lo, hi, bands, ticks, label) {
  const pos = (v) => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;
  const parts = bands.map(([from, to, color]) => `<span style="width:${pos(to) - pos(from)}%;background:${color}"></span>`).join('');
  const tickHtml = ticks.map((t) => `<span class="tick" style="left:${pos(t)}%">${t}</span>`).join('');
  return `<div class="scale" aria-hidden="true"><div class="bar">${parts}</div>${tickHtml}<span class="mark" style="left:${pos(value)}%" data-label="${esc(label)}"></span></div>`;
}

function unavailable(result, what) {
  const missing = (result.missing || []).filter(Boolean);
  const reason = result.reason ? `<br>${esc(result.reason)}` : '';
  return `<div class="unavailable">${esc(what)} needs more data.${missing.length ? ` Missing: ${missing.slice(0, 8).map((m) => `<code>${esc(m)}</code>`).join(', ')}${missing.length > 8 ? '…' : ''}` : ''}${reason}</div>`;
}

const ZONE_DOT = { likely: 'bad', grey: 'warn', unlikely: 'ok', distress: 'bad', safe: 'ok', danger: 'bad', watch: 'warn', strong: 'ok', average: 'warn', weak: 'bad' };

/* ------------------------------------------------------------------ */
/* Report sections                                                     */
/* ------------------------------------------------------------------ */

function renderVerdict(r) {
  const c = r.composite;
  if (!c.available) return '';
  const unitLabel = [r.currency, r.unit].filter(Boolean).join(' ');
  const stack = c.parts.map((p) => `<span title="${esc(p.name)}" style="flex:${(p.risk * p.share).toFixed(2)} 0 0;background:${PART_COLORS[p.id]}"></span>`).join('');
  const list = c.parts.map((p) => `<li><i style="background:${PART_COLORS[p.id]}"></i>${esc(p.name)}<b>${Math.round(p.risk)}</b></li>`).join('');
  return `
    <div class="verdict">
      ${gaugeSVG(c.score)}
      <div>
        <div class="company">${esc(r.company)}${unitLabel ? ` · ${esc(unitLabel)}` : ''}</div>
        <h3 class="tier-${c.tier.id}">${esc(c.tier.label)}</h3>
        <p>${esc(c.tier.blurb)}</p>
        <p class="small"><span class="pill">confidence: ${esc(c.confidence)}</span> <span class="pill">${c.parts.length} of 6 models</span> <span class="pill">${r.flags.filter((f) => f.severity === 'high').length} high-severity flags</span></p>
      </div>
    </div>
    <div class="drivers">
      <div class="stack" role="img" aria-label="What drove the score">${stack}</div>
      <ul class="driver-list">${list}</ul>
      <p class="small muted" style="margin:6px 0 0">Each model's risk (0–100), weighted into the score. Bar length = contribution.</p>
    </div>`;
}

function renderFlags(r) {
  const body = r.flags.length
    ? `<ul class="flags">${r.flags.map((f) => `
        <li class="flag ${f.severity}">
          <span class="sev">${f.severity}</span>
          <div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p><span class="src">${esc(f.source)}</span></div>
        </li>`).join('')}</ul>`
    : `<div class="empty-good">No red flags found in the data provided.</div>`;
  return `<div class="section"><div class="section-head"><h3>Red flags</h3><span class="kpi">${r.flags.length}</span></div>${body}</div>`;
}

function renderBeneish(r) {
  const b = r.beneish;
  const head = `<div class="section-head"><h3>Beneish M-Score</h3>${b.available ? `<span class="kpi"><span class="dot ${ZONE_DOT[b.zone]}"></span>${b.m.toFixed(2)}</span>` : ''}</div>`;
  if (!b.available) return `<div class="section">${head}${unavailable(b, 'The Beneish model')}</div>`;
  const zoneText = { likely: 'Likely manipulator (above −1.78)', grey: 'Grey zone (−2.22 to −1.78)', unlikely: 'Unlikely manipulator (below −2.22)' }[b.zone];
  const scale = scaleBar(b.m, -4, 0, [[-4, BENEISH.greyThreshold, 'var(--z0)'], [BENEISH.greyThreshold, BENEISH.likelyThreshold, 'var(--z1)'], [BENEISH.likelyThreshold, 0, 'var(--z3)']], [-4, -3, -2.22, -1.78, -1, 0], `M = ${b.m.toFixed(2)}`);
  const rows = Object.values(b.indices).map((i) => `
    <tr class="${i.flagged ? 'flagged' : ''}">
      <td><b>${i.key}</b> <span class="hide-sm muted">${esc(i.name)}</span>${i.flagged ? `<small>${esc(i.explain)}</small>` : ''}</td>
      <td class="n">${i.value.toFixed(3)}</td>
      <td class="n hide-sm">${i.nonManipulatorMean}</td>
      <td class="n hide-sm">${i.manipulatorMean}</td>
      <td class="n">${i.contribution >= 0 ? '+' : ''}${i.contribution.toFixed(2)}</td>
    </tr>`).join('');
  return `<div class="section">${head}
    <p class="small" style="margin:0"><b>${zoneText}.</b> <span class="muted">Built from 74 real earnings manipulators.</span></p>
    ${scale}
    <div class="table-wrap"><table class="data">
      <thead><tr><th>Index</th><th class="n">Value</th><th class="n hide-sm">Honest avg</th><th class="n hide-sm">Manipulator avg</th><th class="n">Adds to M</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    ${b.notes.length ? `<p class="small muted">${b.notes.map(esc).join(' ')}</p>` : ''}
  </div>`;
}

function renderCash(r) {
  const a = r.accruals;
  const head = `<div class="section-head"><h3>Accruals &amp; cash</h3>${a.available ? `<span class="kpi"><span class="dot ${ZONE_DOT[a.zone]}"></span>${pct(a.sloan)}</span>` : ''}</div>`;
  if (!a.available) return `<div class="section">${head}${unavailable(a, 'The accrual test')}</div>`;
  const { current: c, prior: p } = r.raw;
  const vals = [['Net income', p.netIncome, c.netIncome], ['Operating cash', p.cfo, c.cfo]];
  const all = vals.flatMap(([, x, y]) => [x, y]).filter((v) => v !== null);
  const maxAbs = Math.max(1, ...all.map(Math.abs));
  const hasNeg = all.some((v) => v < 0);
  const zeroAt = hasNeg ? 50 : 0;
  const bar = (v, color) => {
    if (v === null) return '<div class="track"></div>';
    const w = (Math.abs(v) / maxAbs) * (hasNeg ? 50 : 100);
    const left = v >= 0 ? zeroAt : zeroAt - w;
    return `<div class="track"><span class="fill" style="left:${left}%;width:${w}%;background:${color}"></span>${hasNeg ? `<span class="zero" style="left:${zeroAt}%"></span>` : ''}</div>`;
  };
  const rows = vals.map(([label, pv, cv], i) => {
    const color = i === 0 ? 'var(--heat)' : 'var(--expected)';
    return `<div class="row"><span>${label} <span class="muted small">prior</span></span>${bar(pv, color)}<span class="num small" style="text-align:right">${fmt(pv)}</span></div>
            <div class="row"><span>${label} <span class="muted small">current</span></span>${bar(cv, color)}<span class="num small" style="text-align:right">${fmt(cv)}</span></div>`;
  }).join('');
  const conv = a.cashConversion === null ? '—' : `${a.cashConversion.toFixed(2)}×`;
  return `<div class="section">${head}
    <div class="two-col">
      <div class="stat-card"><div class="lbl">Sloan accrual ratio</div><div class="big">${pct(a.sloan)}</div>
        <p>${a.zone === 'danger' ? 'Above 10%: earnings are running far ahead of cash.' : a.zone === 'watch' ? 'Between 5% and 10%: worth watching.' : 'Below 5%: earnings are well backed by cash.'}</p></div>
      <div class="stat-card"><div class="lbl">Cash conversion (CFO ÷ net income)</div><div class="big">${conv}</div>
        <p>${a.profitWithoutCash ? 'Profit is positive but operating cash flow is negative.' : 'Healthy companies usually convert at or above 1.0×.'}</p></div>
    </div>
    <div class="cash-bars">${rows}</div>
  </div>`;
}

function renderAltman(r) {
  const z = r.altman;
  const head = `<div class="section-head"><h3>Altman Z-Score</h3>${z.available ? `<span class="kpi"><span class="dot ${ZONE_DOT[z.zone]}"></span>${z.z.toFixed(2)}</span>` : ''}</div>`;
  if (!z.available) return `<div class="section">${head}${unavailable(z, 'The Altman model')}</div>`;
  const { safe, distress } = z.thresholds;
  const scale = scaleBar(z.z, -1, 6, [[-1, distress, 'var(--z3)'], [distress, safe, 'var(--z1)'], [safe, 6, 'var(--z0)']], [-1, distress, safe, 6], `Z = ${z.z.toFixed(2)}`);
  const zoneText = { safe: 'Safe zone', grey: 'Grey zone', distress: 'Distress zone' }[z.zone];
  return `<div class="section">${head}
    <p class="small" style="margin:0"><b>${zoneText}</b> · <span class="muted">${esc(z.model)}</span></p>
    ${scale}
    <p class="small muted" style="margin:0">${Object.entries(z.components).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(' · ')}</p>
  </div>`;
}

function renderPiotroski(r) {
  const f = r.piotroski;
  const head = `<div class="section-head"><h3>Piotroski F-Score</h3>${f.available ? `<span class="kpi"><span class="dot ${ZONE_DOT[f.zone]}"></span>${f.score}/${f.max}</span>` : ''}</div>`;
  if (!f.available) return `<div class="section">${head}${unavailable(f, 'The Piotroski test')}</div>`;
  const items = f.tests.map((t) => `<li class="${t.pass ? 'pass' : 'fail'}"><span class="ic">${t.pass ? '✓' : '✗'}</span><span>${esc(t.label)}<small>${esc(t.detail)}</small></span></li>`).join('');
  return `<div class="section">${head}<ul class="checklist">${items}</ul></div>`;
}

function benfordChart(b) {
  const W = 560, H = 220, pad = { l: 36, r: 10, t: 12, b: 28 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const maxV = Math.max(0.35, ...b.digits.map((d) => d.observed)) * 1.08;
  const y = (v) => pad.t + ih - (v / maxV) * ih;
  const bw = iw / 9;
  const grid = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7].filter((v) => v <= maxV).map((v) =>
    `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)" stroke-dasharray="2 3"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 100)}%</text>`).join('');
  const bars = b.digits.map((d, i) => {
    const x = pad.l + i * bw + bw * 0.18;
    const fill = d.significant && d.observed > d.expected ? 'var(--bad)' : 'var(--heat)';
    return `<rect x="${x}" y="${y(d.observed)}" width="${bw * 0.64}" height="${pad.t + ih - y(d.observed)}" rx="3" fill="${fill}" opacity=".85"><title>Digit ${d.digit}: ${pct(d.observed)} observed vs ${pct(d.expected)} expected (z = ${d.z.toFixed(2)})</title></rect>
            <text x="${pad.l + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${d.digit}</text>`;
  }).join('');
  const line = b.digits.map((d, i) => `${i ? 'L' : 'M'} ${pad.l + i * bw + bw / 2} ${y(d.expected)}`).join(' ');
  const dots = b.digits.map((d, i) => `<circle cx="${pad.l + i * bw + bw / 2}" cy="${y(d.expected)}" r="3.5" fill="var(--card)" stroke="var(--expected)" stroke-width="2"/>`).join('');
  return `<svg class="benford-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="First-digit distribution compared with Benford's Law">${grid}${bars}<path d="${line}" fill="none" stroke="var(--expected)" stroke-width="2"/>${dots}</svg>`;
}

function renderBenford(r) {
  const b = r.benford;
  const head = `<div class="section-head"><h3>Benford's Law</h3>${b.available ? `<span class="kpi">MAD ${b.mad.toFixed(4)}</span>` : ''}</div>`;
  if (!b.available) {
    return `<div class="section">${head}<div class="unavailable">Optional. Paste 100+ transaction amounts (invoices, expenses, payments) in the <b>Benford's Law test</b> box to check whether the digits look natural.</div></div>`;
  }
  const label = { close: 'Close conformity', acceptable: 'Acceptable conformity', marginal: 'Marginal conformity', nonconformity: 'Nonconformity' }[b.conformity];
  const dot = { close: 'ok', acceptable: 'ok', marginal: 'warn', nonconformity: 'bad' }[b.conformity];
  return `<div class="section">${head}
    <p class="small" style="margin:0 0 8px"><span class="dot ${dot}"></span><b>${label}</b> · n = ${b.n}${b.reliable ? '' : ' <span class="muted">(small sample: treat with caution)</span>'} · χ² = ${b.chi2.toFixed(1)} ${b.chi2Fails ? '<span class="muted">(fails at 5%, critical 15.5)</span>' : '<span class="muted">(passes at 5%)</span>'}</p>
    ${benfordChart(b)}
    <div class="legend"><span><i style="background:var(--heat)"></i>Observed</span><span><i style="background:var(--bad)"></i>Significantly over-represented</span><span><i style="background:var(--expected)"></i>Benford expected</span></div>
  </div>`;
}

function render() {
  const input = readForm();
  const report = $('#report');
  if (!hasAnyData(input) && !input.benfordNumbers.length) {
    lastReport = null;
    report.innerHTML = `<div class="empty-state"><div class="big-emoji" aria-hidden="true">🧾</div><p>Pick a sample company above, import a CSV, or type in two years of numbers.<br>The report updates as you type.</p></div>`;
    return;
  }
  const r = analyze(input);
  lastReport = r;
  report.innerHTML = [renderVerdict(r), renderFlags(r), renderBeneish(r), renderCash(r), renderAltman(r), renderPiotroski(r), renderBenford(r)].join('');
}

/* ------------------------------------------------------------------ */
/* Share links (state lives in the URL hash — nothing hits a server)   */
/* ------------------------------------------------------------------ */

function encodeState(input) {
  const compact = { ...input, benfordNumbers: (input.benfordNumbers || []).slice(0, 400) };
  for (const y of ['prior', 'current']) {
    compact[y] = Object.fromEntries(Object.entries(input[y]).filter(([, v]) => String(v ?? '').trim() !== ''));
  }
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeState(s) {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (obj && typeof obj === 'object' && obj.current && obj.prior) return obj;
  } catch { /* ignore malformed links */ }
  return null;
}

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}

function slug(s) { return (s || 'report').toLowerCase().replace(/\(fictional\)/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report'; }

function setActiveSample(id) {
  activeSample = id;
  for (const b of document.querySelectorAll('.sample-chip')) b.setAttribute('aria-pressed', String(b.dataset.sample === id));
}

function loadSample(id) {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) return;
  writeForm(s);
  setActiveSample(id);
  render();
}

/** On GitHub Pages (user.github.io/repo) link straight back to the repository. */
function wireRepoLinks() {
  const { hostname, pathname } = location;
  const m = hostname.match(/^([^.]+)\.github\.io$/i);
  if (!m) return;
  const repo = pathname.split('/').filter(Boolean)[0];
  const url = repo ? `https://github.com/${m[1]}/${repo}` : `https://github.com/${m[1]}`;
  for (const id of ['repo-link', 'repo-link-2']) { const a = document.getElementById(id); if (a) a.href = url; }
}

/* ------------------------------------------------------------------ */
/* Wire up                                                             */
/* ------------------------------------------------------------------ */

function init() {
  buildInputTable();
  buildSampleChips();
  wireRepoLinks();

  let timer;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(render, 120); };
  document.addEventListener('input', (e) => {
    if (e.target.closest('.input-panel')) {
      if (e.target.id === 'benford-input') updateBenfordCount();
      if (activeSample) setActiveSample(null);
      schedule();
    }
  });
  $('#unit').addEventListener('change', render);

  $('#sample-row').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sample]');
    if (!b) return;
    loadSample(b.dataset.sample);
    if (window.innerWidth < 960) $('.report-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#btn-clear').addEventListener('click', () => {
    writeForm({ company: '', currency: '', unit: 'millions', prior: {}, current: {}, benfordNumbers: [] });
    setActiveSample(null);
    history.replaceState(null, '', location.pathname + location.search);
    render();
  });

  $('#btn-template').addEventListener('click', () => {
    const input = readForm();
    download(`${slug(input.company || 'template')}.csv`, toCSV(input), 'text/csv');
  });

  $('#csv-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = fromCSV(await file.text());
    const count = Object.values(parsed.current).filter((v) => v !== null).length + Object.values(parsed.prior).filter((v) => v !== null).length;
    if (!count) { toast('No recognised rows. Use the template format: field,prior,current'); return; }
    writeForm({ ...readForm(), ...parsed, company: parsed.company || file.name.replace(/\.csv$/i, ''), benfordNumbers: parseNumberList($('#benford-input').value) });
    setActiveSample(null);
    render();
    toast(`Imported ${count} values`);
    e.target.value = '';
  });

  $('#btn-share').addEventListener('click', async () => {
    const input = readForm();
    if (!hasAnyData(input)) { toast('Enter some numbers first'); return; }
    const url = `${location.origin}${location.pathname}#d=${encodeState(input)}`;
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); toast('Share link copied. Your data lives only in the link'); }
    catch { toast('Link is in the address bar. Copy it from there'); }
  });

  $('#btn-print').addEventListener('click', () => { if (!lastReport) { toast('Nothing to print yet'); return; } window.print(); });

  $('#btn-json').addEventListener('click', () => {
    if (!lastReport) { toast('Nothing to export yet'); return; }
    download(`${slug(lastReport.company)}-forensic-report.json`, JSON.stringify(lastReport, null, 2), 'application/json');
  });

  // Initial state: share link > default sample
  const m = location.hash.match(/#d=([A-Za-z0-9_-]+)/);
  const shared = m ? decodeState(m[1]) : null;
  if (shared) { writeForm(shared); render(); }
  else loadSample('rocketship');
}

init();
