/**
 * Cooked Books Detector — forensic accounting engine
 * ---------------------------------------------------
 * Pure, dependency-free functions. Runs in the browser and in Node (>=18).
 *
 * Models implemented:
 *   - Beneish M-Score (8-variable)        Beneish (1999), Financial Analysts Journal
 *   - Sloan accrual ratio                 Sloan (1996), The Accounting Review
 *   - Altman Z-Score (Z and Z'')          Altman (1968; 2000)
 *   - Piotroski F-Score                   Piotroski (2000), Journal of Accounting Research
 *   - Benford's Law first-digit test      Nigrini (2012), conformity thresholds
 *
 * IMPORTANT: these are statistical screening tools. A high score is a reason
 * to look closer, never proof of fraud.
 */

export const VERSION = '1.0.0';

/* ------------------------------------------------------------------ */
/* Field definitions                                                   */
/* ------------------------------------------------------------------ */

export const FIELDS = [
  // Income statement
  { key: 'revenue', label: 'Revenue (net sales)', group: 'Income statement', hint: 'Total net sales for the year' },
  { key: 'cogs', label: 'Cost of goods sold', group: 'Income statement', hint: 'Cost of sales / cost of revenue' },
  { key: 'sga', label: 'SG&A expenses', group: 'Income statement', hint: 'Selling, general & administrative' },
  { key: 'depreciation', label: 'Depreciation', group: 'Income statement', hint: 'Depreciation expense (from cash-flow statement if needed)' },
  { key: 'ebit', label: 'EBIT (operating profit)', group: 'Income statement', hint: 'Earnings before interest and tax' },
  { key: 'netIncome', label: 'Net income', group: 'Income statement', hint: 'Profit for the year (continuing operations)' },
  // Cash flow
  { key: 'cfo', label: 'Cash flow from operations', group: 'Cash flow', hint: 'Net cash from operating activities' },
  // Balance sheet
  { key: 'receivables', label: 'Accounts receivable', group: 'Balance sheet', hint: 'Trade receivables, net' },
  { key: 'inventory', label: 'Inventory', group: 'Balance sheet', hint: 'Optional', optional: true },
  { key: 'currentAssets', label: 'Total current assets', group: 'Balance sheet' },
  { key: 'ppe', label: 'Property, plant & equipment (net)', group: 'Balance sheet' },
  { key: 'securities', label: 'Long-term investments / securities', group: 'Balance sheet', hint: 'Optional, defaults to 0', optional: true },
  { key: 'totalAssets', label: 'Total assets', group: 'Balance sheet' },
  { key: 'currentLiabilities', label: 'Total current liabilities', group: 'Balance sheet' },
  { key: 'longTermDebt', label: 'Long-term debt', group: 'Balance sheet' },
  { key: 'totalLiabilities', label: 'Total liabilities', group: 'Balance sheet' },
  { key: 'retainedEarnings', label: 'Retained earnings', group: 'Balance sheet' },
  // Market
  { key: 'marketCap', label: 'Market capitalisation', group: 'Market', hint: 'Optional — leave blank for private companies', optional: true },
  { key: 'sharesOutstanding', label: 'Shares outstanding', group: 'Market', hint: 'Optional', optional: true },
];

export const FIELD_KEYS = FIELDS.map((f) => f.key);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Convert anything number-like to a finite number, or null. */
export function num(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (s === '') return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); } // accounting negatives: (123)
  s = s.replace(/[,\s$€£¥₹%]/g, '').replace(/^Rs\.?/i, '').replace(/^NPR/i, '');
  if (s === '' || s === '-' ) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -Math.abs(n) : n;
}

function div(a, b) {
  if (a === null || b === null || b === 0) return null;
  return a / b;
}

function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

/** Piecewise-linear map of x through points [[x0,y0],[x1,y1],...] (x ascending). */
function interp(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

/** Normalise a raw year object: every known key becomes number|null. */
export function normaliseYear(raw = {}) {
  const out = {};
  for (const k of FIELD_KEYS) out[k] = num(raw[k]);
  return out;
}

function missingOf(year, keys, prefix) {
  return keys.filter((k) => year[k] === null).map((k) => `${prefix}.${k}`);
}

/* ------------------------------------------------------------------ */
/* Beneish M-Score                                                     */
/* ------------------------------------------------------------------ */

// Coefficients and sample means from Beneish (1999), Table 2 / Table 3.
export const BENEISH = {
  intercept: -4.84,
  likelyThreshold: -1.78,
  greyThreshold: -2.22,
  indices: {
    DSRI: { w: 0.920, manip: 1.465, clean: 1.031, name: "Days' Sales in Receivables Index" },
    GMI: { w: 0.528, manip: 1.193, clean: 1.014, name: 'Gross Margin Index' },
    AQI: { w: 0.404, manip: 1.254, clean: 1.039, name: 'Asset Quality Index' },
    SGI: { w: 0.892, manip: 1.607, clean: 1.134, name: 'Sales Growth Index' },
    DEPI: { w: 0.115, manip: 1.077, clean: 1.001, name: 'Depreciation Index' },
    SGAI: { w: -0.172, manip: 1.041, clean: 1.054, name: 'SG&A Expenses Index' },
    TATA: { w: 4.679, manip: 0.031, clean: 0.018, name: 'Total Accruals to Total Assets' },
    LVGI: { w: -0.327, manip: 1.111, clean: 1.037, name: 'Leverage Index' },
  },
};

const BENEISH_EXPLAIN = {
  DSRI: 'Receivables grew much faster than sales. Revenue may be booked before customers actually pay — or before they have really agreed to buy.',
  GMI: 'Gross margins got worse. Companies with deteriorating prospects are under more pressure to dress up their numbers.',
  AQI: 'A bigger share of assets is now "soft" (intangibles, deferred costs). Costs may be capitalised as assets instead of being expensed.',
  SGI: 'Very fast sales growth. Not bad by itself, but high-growth firms face intense pressure to keep the streak alive.',
  DEPI: 'Depreciation slowed down relative to assets. Stretching asset lives quietly boosts reported profit.',
  SGAI: 'Overheads rose relative to sales. (In Beneish\'s model this slightly lowers the score.)',
  TATA: 'Profits are not backed by cash. High accruals are the single strongest manipulation signal in the model.',
  LVGI: 'Leverage increased. Debt covenants give management a reason to manage earnings. (Negative weight in the model.)',
};

export function beneish(cur, prev) {
  const need = ['revenue', 'cogs', 'receivables', 'currentAssets', 'ppe', 'totalAssets', 'depreciation', 'sga', 'currentLiabilities', 'longTermDebt'];
  const missing = [
    ...missingOf(cur, [...need, 'netIncome', 'cfo'], 'current'),
    ...missingOf(prev, need, 'prior'),
  ];
  if (missing.length) return { available: false, missing };

  const secC = cur.securities ?? 0;
  const secP = prev.securities ?? 0;
  const gm = (y) => div(y.revenue - y.cogs, y.revenue);
  const softAssets = (y, sec) => 1 - div(y.currentAssets + y.ppe + sec, y.totalAssets);
  const depRate = (y) => div(y.depreciation, y.depreciation + y.ppe);
  const lev = (y) => div(y.currentLiabilities + y.longTermDebt, y.totalAssets);

  const values = {
    DSRI: div(div(cur.receivables, cur.revenue), div(prev.receivables, prev.revenue)),
    GMI: div(gm(prev), gm(cur)),
    AQI: div(softAssets(cur, secC), softAssets(prev, secP)),
    SGI: div(cur.revenue, prev.revenue),
    DEPI: div(depRate(prev), depRate(cur)),
    SGAI: div(div(cur.sga, cur.revenue), div(prev.sga, prev.revenue)),
    TATA: div(cur.netIncome - cur.cfo, cur.totalAssets),
    LVGI: div(lev(cur), lev(prev)),
  };

  // Indices that cannot be computed (e.g. zero denominators) fall back to the
  // neutral value 1 (0 for TATA) and are reported as such.
  const notes = [];
  for (const k of Object.keys(values)) {
    if (values[k] === null || !Number.isFinite(values[k])) {
      notes.push(`${k} could not be computed (zero or missing denominator) — treated as neutral.`);
      values[k] = k === 'TATA' ? 0 : 1;
    }
  }

  let m = BENEISH.intercept;
  const indices = {};
  for (const [k, spec] of Object.entries(BENEISH.indices)) {
    const v = values[k];
    const contribution = spec.w * v;
    m += contribution;
    const midpoint = (spec.manip + spec.clean) / 2;
    // Flag indices that sit on the "manipulator side" and push the score up.
    const flagged = spec.w > 0 && v > midpoint && spec.manip > spec.clean;
    indices[k] = {
      key: k,
      name: spec.name,
      value: v,
      weight: spec.w,
      contribution,
      manipulatorMean: spec.manip,
      nonManipulatorMean: spec.clean,
      flagged,
      explain: BENEISH_EXPLAIN[k],
    };
  }

  let zone = 'unlikely';
  if (m > BENEISH.likelyThreshold) zone = 'likely';
  else if (m > BENEISH.greyThreshold) zone = 'grey';

  return { available: true, m, zone, indices, notes };
}

/* ------------------------------------------------------------------ */
/* Accruals & cash conversion                                          */
/* ------------------------------------------------------------------ */

export function accruals(cur, prev) {
  const missing = missingOf(cur, ['netIncome', 'cfo', 'totalAssets'], 'current');
  if (missing.length) return { available: false, missing };
  const avgTA = prev.totalAssets !== null ? (cur.totalAssets + prev.totalAssets) / 2 : cur.totalAssets;
  const sloan = div(cur.netIncome - cur.cfo, avgTA);
  const cashConversion = cur.netIncome !== 0 ? cur.cfo / cur.netIncome : null;
  const profitWithoutCash = cur.netIncome > 0 && cur.cfo < 0;
  let zone = 'safe';
  if (sloan > 0.10) zone = 'danger';
  else if (sloan > 0.05) zone = 'watch';
  return { available: true, sloan, cashConversion, profitWithoutCash, zone };
}

/* ------------------------------------------------------------------ */
/* Altman Z-Score                                                      */
/* ------------------------------------------------------------------ */

export function altman(cur) {
  const need = ['currentAssets', 'currentLiabilities', 'totalAssets', 'retainedEarnings', 'ebit', 'totalLiabilities'];
  const missing = missingOf(cur, need, 'current');
  if (missing.length) return { available: false, missing };
  if (cur.totalAssets === 0 || cur.totalLiabilities === 0) {
    return { available: false, missing: [], reason: 'Total assets and total liabilities must be non-zero.' };
  }

  const X1 = (cur.currentAssets - cur.currentLiabilities) / cur.totalAssets;
  const X2 = cur.retainedEarnings / cur.totalAssets;
  const X3 = cur.ebit / cur.totalAssets;

  if (cur.marketCap !== null && cur.revenue !== null) {
    const X4 = cur.marketCap / cur.totalLiabilities;
    const X5 = cur.revenue / cur.totalAssets;
    const z = 1.2 * X1 + 1.4 * X2 + 3.3 * X3 + 0.6 * X4 + 1.0 * X5;
    const zone = z > 2.99 ? 'safe' : z >= 1.81 ? 'grey' : 'distress';
    return {
      available: true, model: 'Z (public company)', z, zone,
      thresholds: { safe: 2.99, distress: 1.81 },
      components: { X1, X2, X3, X4, X5 },
    };
  }

  // Z'' — for private and non-manufacturing companies (book equity instead of market value).
  const bookEquity = cur.totalAssets - cur.totalLiabilities;
  const X4 = bookEquity / cur.totalLiabilities;
  const z = 6.56 * X1 + 3.26 * X2 + 6.72 * X3 + 1.05 * X4;
  const zone = z > 2.6 ? 'safe' : z >= 1.1 ? 'grey' : 'distress';
  return {
    available: true, model: "Z'' (private / non-manufacturing)", z, zone,
    thresholds: { safe: 2.6, distress: 1.1 },
    components: { X1, X2, X3, X4 },
  };
}

/* ------------------------------------------------------------------ */
/* Piotroski F-Score                                                   */
/* ------------------------------------------------------------------ */

export function piotroski(cur, prev) {
  const tests = [];
  const add = (id, label, pass, detail) => tests.push({ id, label, pass, detail });
  const have = (...vals) => vals.every((v) => v !== null && v !== undefined);

  const roa = (y) => div(y.netIncome, y.totalAssets);

  if (have(cur.netIncome, cur.totalAssets)) add('roa', 'Profitable (ROA > 0)', roa(cur) > 0, `ROA ${pct(roa(cur))}`);
  if (have(cur.cfo)) add('cfo', 'Positive operating cash flow', cur.cfo > 0, `CFO ${fmt(cur.cfo)}`);
  if (have(cur.netIncome, cur.totalAssets, prev.netIncome, prev.totalAssets)) {
    add('droa', 'Return on assets improved', roa(cur) > roa(prev), `${pct(roa(prev))} → ${pct(roa(cur))}`);
  }
  if (have(cur.cfo, cur.netIncome)) add('accrual', 'Cash flow exceeds net income', cur.cfo > cur.netIncome, `CFO ${fmt(cur.cfo)} vs NI ${fmt(cur.netIncome)}`);
  if (have(cur.longTermDebt, cur.totalAssets, prev.longTermDebt, prev.totalAssets)) {
    const a = div(prev.longTermDebt, prev.totalAssets);
    const b = div(cur.longTermDebt, cur.totalAssets);
    add('lev', 'Leverage fell', b < a, `Debt/assets ${pct(a)} → ${pct(b)}`);
  }
  if (have(cur.currentAssets, cur.currentLiabilities, prev.currentAssets, prev.currentLiabilities)) {
    const a = div(prev.currentAssets, prev.currentLiabilities);
    const b = div(cur.currentAssets, cur.currentLiabilities);
    if (a !== null && b !== null) add('liq', 'Liquidity improved (current ratio)', b > a, `${a.toFixed(2)} → ${b.toFixed(2)}`);
  }
  if (have(cur.sharesOutstanding, prev.sharesOutstanding)) {
    add('dil', 'No new shares issued', cur.sharesOutstanding <= prev.sharesOutstanding, `${fmt(prev.sharesOutstanding)} → ${fmt(cur.sharesOutstanding)}`);
  }
  if (have(cur.revenue, cur.cogs, prev.revenue, prev.cogs)) {
    const a = div(prev.revenue - prev.cogs, prev.revenue);
    const b = div(cur.revenue - cur.cogs, cur.revenue);
    if (a !== null && b !== null) add('gm', 'Gross margin improved', b > a, `${pct(a)} → ${pct(b)}`);
  }
  if (have(cur.revenue, cur.totalAssets, prev.revenue, prev.totalAssets)) {
    const a = div(prev.revenue, prev.totalAssets);
    const b = div(cur.revenue, cur.totalAssets);
    add('turn', 'Asset turnover improved', b > a, `${a.toFixed(2)}x → ${b.toFixed(2)}x`);
  }

  if (tests.length < 5) return { available: false, missing: ['Not enough data for a meaningful F-Score (need 5+ of 9 tests).'] };
  const score = tests.filter((t) => t.pass).length;
  // Scale to the 0–9 range when some tests are unavailable.
  const scaled = (score / tests.length) * 9;
  const zone = scaled >= 7 ? 'strong' : scaled >= 4 ? 'average' : 'weak';
  return { available: true, score, max: tests.length, scaled, zone, tests };
}

/* ------------------------------------------------------------------ */
/* Benford's Law                                                       */
/* ------------------------------------------------------------------ */

export const BENFORD_EXPECTED = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => Math.log10(1 + 1 / d));

/** Parse free text into numbers. Commas are treated as thousands separators. */
export function parseNumberList(text) {
  if (!text) return [];
  return String(text)
    .split(/[\s;|\t\n\r]+/)
    .map((t) => num(t))
    .filter((v) => v !== null);
}

export function firstDigit(x) {
  let a = Math.abs(x);
  if (!Number.isFinite(a) || a === 0) return null;
  while (a >= 10) a /= 10;
  while (a < 1) a *= 10;
  const d = Math.floor(a + 1e-9);
  return d >= 1 && d <= 9 ? d : null;
}

export function benford(numbers) {
  // Nigrini recommends excluding numbers below 10 for first-digit tests.
  const usable = (numbers || []).filter((x) => Number.isFinite(x) && Math.abs(x) >= 10);
  const n = usable.length;
  if (n === 0) return { available: false, n: 0, missing: ['No numbers ≥ 10 supplied.'] };

  const counts = Array(9).fill(0);
  for (const x of usable) {
    const d = firstDigit(x);
    if (d) counts[d - 1]++;
  }
  const observed = counts.map((c) => c / n);
  let chi2 = 0;
  let mad = 0;
  const digits = [];
  for (let i = 0; i < 9; i++) {
    const e = BENFORD_EXPECTED[i];
    const expCount = e * n;
    chi2 += (counts[i] - expCount) ** 2 / expCount;
    mad += Math.abs(observed[i] - e);
    // z-statistic with continuity correction (Nigrini)
    const se = Math.sqrt((e * (1 - e)) / n);
    const z = (Math.abs(observed[i] - e) - 1 / (2 * n)) / se;
    digits.push({ digit: i + 1, count: counts[i], observed: observed[i], expected: e, z, significant: z > 1.96 });
  }
  mad /= 9;

  // Nigrini (2012) first-digit MAD conformity ranges.
  let conformity;
  if (mad < 0.006) conformity = 'close';
  else if (mad < 0.012) conformity = 'acceptable';
  else if (mad < 0.015) conformity = 'marginal';
  else conformity = 'nonconformity';

  const CHI2_CRIT_8DF_5PCT = 15.507;
  const worst = [...digits].sort((a, b) => (b.observed - b.expected) - (a.observed - a.expected))[0];

  return {
    available: true,
    n,
    reliable: n >= 100,
    counts,
    digits,
    chi2,
    chi2Critical: CHI2_CRIT_8DF_5PCT,
    chi2Fails: chi2 > CHI2_CRIT_8DF_5PCT,
    mad,
    conformity,
    mostOverRepresented: worst,
  };
}

/* ------------------------------------------------------------------ */
/* Composite score & red flags                                         */
/* ------------------------------------------------------------------ */

export const TIERS = [
  { max: 25, id: 'raw', label: 'Looks clean', emoji: '🥗', blurb: 'Nothing in these numbers points to manipulation.' },
  { max: 50, id: 'warm', label: 'Some smoke', emoji: '♨️', blurb: 'A few signals worth a second look in the notes to the accounts.' },
  { max: 75, id: 'cooking', label: 'Smells cooked', emoji: '🍳', blurb: 'Several classic manipulation patterns. Read the footnotes carefully.' },
  { max: 101, id: 'burnt', label: 'Well done 🔥', emoji: '🔥', blurb: 'Strong, multiple red flags. Treat these numbers with real scepticism.' },
];

export function tierFor(score) {
  return TIERS.find((t) => score < t.max) || TIERS[TIERS.length - 1];
}

function compositeScore(r) {
  const parts = [];
  if (r.beneish.available) {
    parts.push({
      id: 'beneish', name: 'Beneish M-Score', weight: 40,
      risk: interp(r.beneish.m, [[-3.0, 0], [-2.22, 40], [-1.78, 70], [-1.0, 100]]),
    });
  }
  if (r.accruals.available) {
    parts.push({
      id: 'accruals', name: 'Accrual quality', weight: 20,
      risk: interp(r.accruals.sloan ?? 0, [[-0.05, 0], [0, 15], [0.05, 40], [0.10, 70], [0.20, 100]]),
    });
    let cashRisk;
    if (r.accruals.profitWithoutCash) cashRisk = 100;
    else if (r.accruals.cashConversion === null) cashRisk = 30;
    else if (r.raw.current.netIncome < 0) cashRisk = r.raw.current.cfo < 0 ? 40 : 20;
    else cashRisk = interp(r.accruals.cashConversion, [[0, 90], [0.5, 60], [0.8, 30], [1.0, 10], [1.2, 0]]);
    parts.push({ id: 'cash', name: 'Cash backing of profit', weight: 15, risk: cashRisk });
  }
  if (r.altman.available) {
    parts.push({
      id: 'altman', name: 'Financial distress (pressure to manipulate)', weight: 15,
      risk: r.altman.zone === 'distress' ? 85 : r.altman.zone === 'grey' ? 45 : 10,
    });
  }
  if (r.piotroski.available) {
    parts.push({
      id: 'piotroski', name: 'Fundamental quality', weight: 10,
      risk: clamp(((9 - r.piotroski.scaled) / 9) * 100, 0, 100),
    });
  }
  if (r.benford.available && r.benford.n >= 30) {
    const risk = interp(r.benford.mad, [[0.004, 0], [0.006, 15], [0.012, 45], [0.015, 70], [0.03, 100]]);
    parts.push({ id: 'benford', name: "Benford's Law (digit patterns)", weight: r.benford.reliable ? 20 : 10, risk });
  }
  const totalW = parts.reduce((s, p) => s + p.weight, 0);
  if (!totalW) return { available: false, score: null, parts };
  const score = parts.reduce((s, p) => s + p.risk * p.weight, 0) / totalW;
  // Confidence grows with the number of independent lenses available.
  const confidence = parts.length >= 5 ? 'high' : parts.length >= 3 ? 'medium' : 'low';
  return { available: true, score: Math.round(score), tier: tierFor(score), parts: parts.map((p) => ({ ...p, share: p.weight / totalW })), confidence };
}

function growth(a, b) {
  if (a === null || b === null || a === 0) return null;
  return (b - a) / Math.abs(a);
}

function redFlags(r) {
  const flags = [];
  const { current: c, prior: p } = r.raw;
  const push = (severity, title, detail, source) => flags.push({ severity, title, detail, source });

  if (r.accruals.available && r.accruals.profitWithoutCash) {
    push('high', 'Profit without cash',
      `Reported net income of ${fmt(c.netIncome)} but operating cash flow was ${fmt(c.cfo)}. Profits that never turn into cash are the classic sign of aggressive accounting.`, 'Cash flow');
  }
  if (r.accruals.available && r.accruals.sloan > 0.10) {
    push('high', 'Earnings built on accruals',
      `The Sloan accrual ratio is ${pct(r.accruals.sloan)} (above 10% is a red zone). A large gap between earnings and cash usually reverses later.`, 'Sloan');
  }

  const sg = growth(p.revenue, c.revenue);
  const rg = growth(p.receivables, c.receivables);
  if (sg !== null && rg !== null && rg - sg > 0.15) {
    push(rg - sg > 0.4 ? 'high' : 'medium', 'Receivables outrunning sales',
      `Receivables grew ${pct(rg)} while sales grew ${pct(sg)}. Customers are taking much longer to pay — or some of the sales are not real.`, 'Balance sheet');
  }
  const ig = growth(p.inventory, c.inventory);
  if (sg !== null && ig !== null && ig - sg > 0.2) {
    push('medium', 'Inventory piling up',
      `Inventory grew ${pct(ig)} against sales growth of ${pct(sg)}. Unsold stock can hide overstated profits or coming write-downs.`, 'Balance sheet');
  }
  const cfg = growth(p.cfo, c.cfo);
  if (sg !== null && sg > 0.1 && c.cfo !== null && p.cfo !== null && c.cfo < p.cfo) {
    push('medium', 'Sales up, cash down',
      `Sales rose ${pct(sg)} but operating cash flow fell from ${fmt(p.cfo)} to ${fmt(c.cfo)}${cfg !== null ? ` (${pct(cfg)})` : ''}.`, 'Cash flow');
  }

  if (r.beneish.available) {
    if (r.beneish.zone === 'likely') {
      push('high', 'Beneish model says "likely manipulator"',
        `M-Score is ${r.beneish.m.toFixed(2)}, above the −1.78 threshold. In Beneish's study this pattern caught most known earnings manipulators.`, 'Beneish');
    } else if (r.beneish.zone === 'grey') {
      push('medium', 'Beneish M-Score in the grey zone',
        `M-Score is ${r.beneish.m.toFixed(2)}, between −2.22 and −1.78.`, 'Beneish');
    }
    for (const idx of Object.values(r.beneish.indices)) {
      if (idx.flagged && !['TATA'].includes(idx.key)) {
        const strong = idx.value >= idx.manipulatorMean;
        push(strong ? 'medium' : 'low', `${idx.name} (${idx.key}) elevated`,
          `${idx.key} = ${idx.value.toFixed(2)} (typical manipulator ${idx.manipulatorMean}, typical honest firm ${idx.nonManipulatorMean}). ${idx.explain}`, 'Beneish');
      }
    }
  }

  if (r.altman.available && r.altman.zone === 'distress') {
    push('medium', 'Financial distress',
      `Altman ${r.altman.model} = ${r.altman.z.toFixed(2)} (distress zone). Distress is not fraud, but companies under pressure are more tempted to bend the numbers — and lenders should worry either way.`, 'Altman');
  }
  if (r.piotroski.available && r.piotroski.scaled <= 3) {
    push('low', 'Weak fundamentals',
      `Piotroski F-Score ${r.piotroski.score}/${r.piotroski.max}. The underlying business is deteriorating on most measures.`, 'Piotroski');
  }
  if (r.benford.available && r.benford.n >= 30 && (r.benford.conformity === 'nonconformity' || r.benford.conformity === 'marginal')) {
    const w = r.benford.mostOverRepresented;
    push(r.benford.conformity === 'nonconformity' && r.benford.reliable ? 'high' : 'medium',
      "Numbers don't follow Benford's Law",
      `Digit ${w.digit} appears ${pct(w.observed)} of the time vs ${pct(w.expected)} expected (MAD ${r.benford.mad.toFixed(4)}, ${r.benford.conformity}). Invented or threshold-dodging figures often break this natural pattern.`, 'Benford');
  }

  const order = { high: 0, medium: 1, low: 2 };
  return flags.sort((a, b) => order[a.severity] - order[b.severity]);
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Run every model.
 * @param {{company?:string, currency?:string, unit?:string, current:object, prior:object, benfordNumbers?:number[]}} input
 */
export function analyze(input = {}) {
  const current = normaliseYear(input.current);
  const prior = normaliseYear(input.prior);
  const benfordNumbers = Array.isArray(input.benfordNumbers)
    ? input.benfordNumbers.map(num).filter((v) => v !== null)
    : parseNumberList(input.benfordNumbers);

  const r = {
    version: VERSION,
    company: input.company || 'Unnamed company',
    currency: input.currency || '',
    unit: input.unit || '',
    raw: { current, prior },
    beneish: beneish(current, prior),
    accruals: accruals(current, prior),
    altman: altman(current),
    piotroski: piotroski(current, prior),
    benford: benfordNumbers.length ? benford(benfordNumbers) : { available: false, n: 0, missing: ['No numbers supplied for the Benford test.'] },
  };
  r.composite = compositeScore(r);
  r.flags = redFlags(r);
  return r;
}

/* ------------------------------------------------------------------ */
/* CSV import / export                                                 */
/* ------------------------------------------------------------------ */

/** CSV with columns: field,prior,current  (header optional, '#' comments allowed). */
export function toCSV(input) {
  const lines = ['# Cooked Books Detector input — one row per line item', `# company: ${input.company || ''}`, 'field,prior,current'];
  for (const f of FIELDS) {
    const p = input.prior?.[f.key];
    const c = input.current?.[f.key];
    lines.push(`${f.key},${p ?? ''},${c ?? ''}`);
  }
  return lines.join('\n') + '\n';
}

export function fromCSV(text) {
  const out = { company: '', prior: {}, current: {} };
  const aliases = new Map();
  for (const f of FIELDS) {
    aliases.set(f.key.toLowerCase(), f.key);
    aliases.set(f.label.toLowerCase(), f.key);
  }
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*company:\s*(.*)$/i);
      if (m) out.company = m[1].trim();
      continue;
    }
    const cells = splitCSVLine(line);
    if (cells.length < 3) continue;
    const key = aliases.get(cells[0].trim().toLowerCase());
    if (!key) continue; // header row or unknown field
    out.prior[key] = num(cells[1]);
    out.current[key] = num(cells[2]);
  }
  return out;
}

function splitCSVLine(line) {
  const cells = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function fmt(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  const s = abs >= 1000 ? abs.toLocaleString('en-US', { maximumFractionDigits: 0 }) : abs.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return v < 0 ? `−${s}` : s;
}

export function pct(v, digits = 1) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}
