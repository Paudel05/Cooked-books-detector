import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze, beneish, altman, piotroski, accruals, benford, normaliseYear,
  parseNumberList, firstDigit, num, toCSV, fromCSV, tierFor, BENFORD_EXPECTED,
} from '../js/engine.js';
import { SAMPLES } from '../js/samples.js';

const sample = (id) => SAMPLES.find((s) => s.id === id);
const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('num() parses accounting formats', () => {
  assert.equal(num('1,234.5'), 1234.5);
  assert.equal(num('(250)'), -250);
  assert.equal(num('$ 1,000'), 1000);
  assert.equal(num(''), null);
  assert.equal(num('abc'), null);
  assert.equal(num(null), null);
  assert.equal(num(42), 42);
});

test('Beneish indices match a hand calculation (Rocketship sample)', () => {
  const s = sample('rocketship');
  const r = beneish(normaliseYear(s.current), normaliseYear(s.prior));
  assert.equal(r.available, true);
  close(r.indices.DSRI.value, (250 / 720) / (60 / 400));
  close(r.indices.SGI.value, 720 / 400);
  close(r.indices.TATA.value, (85 - -40) / 1150);
  close(r.indices.GMI.value, ((400 - 220) / 400) / ((720 - 430) / 720));
  // M-score recomputed from the indices
  const m = -4.84 + Object.values(r.indices).reduce((s2, i) => s2 + i.weight * i.value, 0);
  close(r.m, m, 1e-9);
  assert.equal(r.zone, 'likely');
});

test('Clean company scores as unlikely manipulator', () => {
  const s = sample('steady-pantry');
  const r = beneish(normaliseYear(s.current), normaliseYear(s.prior));
  assert.equal(r.zone, 'unlikely');
  assert.ok(r.m < -2.22);
});

test('Beneish reports missing fields instead of guessing', () => {
  const r = beneish(normaliseYear({ revenue: 100 }), normaliseYear({}));
  assert.equal(r.available, false);
  assert.ok(r.missing.includes('current.cogs'));
  assert.ok(r.missing.includes('prior.revenue'));
});

test('Altman uses Z for public and Z\'\' for private companies', () => {
  const s = sample('brittle-steel');
  const pub = altman(normaliseYear(s.current));
  assert.match(pub.model, /public/);
  assert.equal(pub.zone, 'distress');
  const priv = altman(normaliseYear({ ...s.current, marketCap: null }));
  assert.match(priv.model, /private/);
  const c = s.current;
  const expected = 6.56 * ((c.currentAssets - c.currentLiabilities) / c.totalAssets) + 3.26 * (c.retainedEarnings / c.totalAssets)
    + 6.72 * (c.ebit / c.totalAssets) + 1.05 * ((c.totalAssets - c.totalLiabilities) / c.totalLiabilities);
  close(priv.z, expected, 1e-9);
});

test('Piotroski: perfect score for steady sample, low for rocketship', () => {
  const a = sample('steady-pantry');
  const b = sample('rocketship');
  assert.equal(piotroski(normaliseYear(a.current), normaliseYear(a.prior)).score, 9);
  assert.ok(piotroski(normaliseYear(b.current), normaliseYear(b.prior)).score <= 3);
});

test('Accruals detect profit without cash', () => {
  const s = sample('rocketship');
  const r = accruals(normaliseYear(s.current), normaliseYear(s.prior));
  assert.equal(r.profitWithoutCash, true);
  assert.equal(r.zone, 'danger');
});

test('Benford expected distribution sums to 1', () => {
  close(BENFORD_EXPECTED.reduce((a, b) => a + b, 0), 1, 1e-12);
  close(BENFORD_EXPECTED[0], 0.30103, 1e-5);
});

test('firstDigit handles decimals and negatives', () => {
  assert.equal(firstDigit(0.00456), 4);
  assert.equal(firstDigit(-9821), 9);
  assert.equal(firstDigit(1000), 1);
  assert.equal(firstDigit(0), null);
});

test('Benford: natural data conforms, threshold-dodging does not', () => {
  const good = benford(sample('steady-pantry').benfordNumbers);
  const bad = benford(sample('rocketship').benfordNumbers);
  assert.ok(['close', 'acceptable'].includes(good.conformity), good.conformity);
  assert.equal(bad.conformity, 'nonconformity');
  assert.equal(bad.mostOverRepresented.digit, 4);
  assert.ok(bad.chi2Fails);
});

test('parseNumberList treats commas as thousands separators', () => {
  assert.deepEqual(parseNumberList('1,234\n5,678.90 (12)\t42'), [1234, 5678.9, -12, 42]);
});

test('Composite score ranks the samples sensibly', () => {
  const score = (id) => analyze(sample(id)).composite.score;
  const clean = score('steady-pantry');
  const distressed = score('brittle-steel');
  const cooked = score('rocketship');
  assert.ok(clean < 25, `clean=${clean}`);
  assert.ok(cooked >= 75, `cooked=${cooked}`);
  assert.ok(clean < distressed && distressed < cooked);
});

test('Distress alone is not reported as manipulation', () => {
  const r = analyze(sample('brittle-steel'));
  assert.notEqual(r.beneish.zone, 'likely');
  assert.ok(r.flags.some((f) => f.title === 'Financial distress'));
  assert.ok(!r.flags.some((f) => f.title === 'Profit without cash'));
});

test('Tiers cover the full 0–100 range', () => {
  assert.equal(tierFor(0).id, 'raw');
  assert.equal(tierFor(49.9).id, 'warm');
  assert.equal(tierFor(60).id, 'cooking');
  assert.equal(tierFor(100).id, 'burnt');
});

test('CSV round-trip preserves values', () => {
  const s = sample('rocketship');
  const back = fromCSV(toCSV(s));
  assert.equal(back.company, s.company);
  for (const k of Object.keys(s.current)) {
    assert.equal(back.current[k], s.current[k], k);
    assert.equal(back.prior[k], s.prior[k], k);
  }
});

test('analyze() never throws on empty input', () => {
  const r = analyze({});
  assert.equal(r.composite.available, false);
  assert.deepEqual(r.flags, []);
});
