/**
 * Sample companies — ALL FICTIONAL.
 * Figures are invented to demonstrate typical patterns; they do not describe
 * any real company. Amounts are in millions.
 */

// Deterministic PRNG so sample ledgers are identical on every load.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Log-uniform amounts across whole decades follow Benford's Law. */
function naturalLedger(seed, n, lo = 10, hi = 1_000_000) {
  const rnd = mulberry32(seed);
  const a = Math.log10(lo);
  const b = Math.log10(hi);
  return Array.from({ length: n }, () => Math.round(10 ** (a + rnd() * (b - a)) * 100) / 100);
}

/** A ledger where someone keeps booking amounts just under a $5,000 approval limit. */
function thresholdDodgingLedger(seed, n) {
  const rnd = mulberry32(seed);
  const natural = naturalLedger(seed + 1, Math.round(n * 0.62));
  const dodged = Array.from({ length: n - natural.length }, () => Math.round((4500 + rnd() * 499) * 100) / 100);
  return [...natural, ...dodged];
}

export const SAMPLES = [
  {
    id: 'steady-pantry',
    company: 'Steady Pantry Foods (fictional)',
    tagline: 'Boring grocer. Grows slowly, collects its cash.',
    currency: 'USD',
    unit: 'millions',
    prior: {
      revenue: 1200, cogs: 780, sga: 240, depreciation: 45, ebit: 118, netIncome: 72, cfo: 98,
      receivables: 100, inventory: 140, currentAssets: 420, ppe: 520, securities: 20, totalAssets: 1150,
      currentLiabilities: 260, longTermDebt: 280, totalLiabilities: 600, retainedEarnings: 380,
      marketCap: 1400, sharesOutstanding: 100,
    },
    current: {
      revenue: 1290, cogs: 834, sga: 255, depreciation: 48, ebit: 128, netIncome: 80, cfo: 121,
      receivables: 106, inventory: 147, currentAssets: 450, ppe: 540, securities: 22, totalAssets: 1205,
      currentLiabilities: 268, longTermDebt: 270, totalLiabilities: 605, retainedEarnings: 425,
      marketCap: 1550, sharesOutstanding: 99,
    },
    benfordNumbers: naturalLedger(7, 600),
  },
  {
    id: 'rocketship',
    company: 'Rocketship Robotics (fictional)',
    tagline: 'Hyper-growth darling. Profits soaring… cash going the other way.',
    currency: 'USD',
    unit: 'millions',
    prior: {
      revenue: 400, cogs: 220, sga: 90, depreciation: 20, ebit: 48, netIncome: 30, cfo: 35,
      receivables: 60, inventory: 50, currentAssets: 200, ppe: 150, securities: 10, totalAssets: 520,
      currentLiabilities: 110, longTermDebt: 90, totalLiabilities: 230, retainedEarnings: 120,
      marketCap: 2000, sharesOutstanding: 50,
    },
    current: {
      revenue: 720, cogs: 430, sga: 150, depreciation: 21, ebit: 120, netIncome: 85, cfo: -40,
      receivables: 250, inventory: 140, currentAssets: 470, ppe: 260, securities: 10, totalAssets: 1150,
      currentLiabilities: 330, longTermDebt: 300, totalLiabilities: 680, retainedEarnings: 200,
      marketCap: 5200, sharesOutstanding: 56,
    },
    benfordNumbers: thresholdDodgingLedger(42, 600),
  },
  {
    id: 'brittle-steel',
    company: 'Brittle Steel Works (fictional)',
    tagline: 'Struggling, loss-making — but reporting honestly.',
    currency: 'USD',
    unit: 'millions',
    prior: {
      revenue: 900, cogs: 760, sga: 110, depreciation: 60, ebit: 30, netIncome: 5, cfo: 40,
      receivables: 120, inventory: 200, currentAssets: 380, ppe: 700, securities: 0, totalAssets: 1150,
      currentLiabilities: 400, longTermDebt: 520, totalLiabilities: 980, retainedEarnings: 30,
      marketCap: 150, sharesOutstanding: 80,
    },
    current: {
      revenue: 820, cogs: 740, sga: 112, depreciation: 62, ebit: -20, netIncome: -45, cfo: 18,
      receivables: 115, inventory: 210, currentAssets: 360, ppe: 670, securities: 0, totalAssets: 1090,
      currentLiabilities: 430, longTermDebt: 540, totalLiabilities: 1010, retainedEarnings: -15,
      marketCap: 70, sharesOutstanding: 80,
    },
    benfordNumbers: naturalLedger(99, 450),
  },
];
