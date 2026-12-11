#!/usr/bin/env node
/**
 * Cooked Books Detector — command line
 *
 *   node cli.js examples/rocketship.csv
 *   node cli.js data.json --json
 *   node cli.js --sample rocketship
 *   node cli.js data.csv --benford ledger.txt
 */
import { readFileSync } from 'node:fs';
import { analyze, fromCSV, parseNumberList, pct } from './js/engine.js';
import { SAMPLES } from './js/samples.js';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const asJSON = args.includes('--json');
const useColor = process.stdout.isTTY && !process.env.NO_COLOR && !asJSON;
const c = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = c('1'), dim = c('2'), red = c('31'), yellow = c('33'), green = c('32');

function usage() {
  console.log(`Cooked Books Detector CLI

Usage:
  node cli.js <file.csv|file.json> [--benford numbers.txt] [--json]
  node cli.js --sample <${SAMPLES.map((s) => s.id).join('|')}> [--json]

CSV format:  field,prior,current   (see examples/template.csv)
JSON format: { "company": "...", "prior": {...}, "current": {...}, "benfordNumbers": [...] }`);
}

let input;
const sampleId = flag('--sample');
if (sampleId) {
  input = SAMPLES.find((s) => s.id === sampleId);
  if (!input) { console.error(`Unknown sample "${sampleId}".`); process.exit(2); }
} else {
  const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--benford');
  if (!file || args.includes('--help') || args.includes('-h')) { usage(); process.exit(file ? 0 : 1); }
  const text = readFileSync(file, 'utf8');
  input = file.toLowerCase().endsWith('.json') ? JSON.parse(text) : fromCSV(text);
  if (!input.company) input.company = file.replace(/^.*[\\/]/, '').replace(/\.(csv|json)$/i, '');
}
const benfordFile = flag('--benford');
if (benfordFile) input = { ...input, benfordNumbers: parseNumberList(readFileSync(benfordFile, 'utf8')) };

const r = analyze(input);

if (asJSON) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}

const line = '─'.repeat(64);
console.log(`\n${bold('COOKED BOOKS DETECTOR')}  ${dim('forensic screening report')}`);
console.log(line);
console.log(`${bold(r.company)}`);
if (r.composite.available) {
  const s = r.composite.score;
  const col = s >= 75 ? red : s >= 50 ? yellow : s >= 25 ? yellow : green;
  const barLen = Math.round(s / 2.5);
  console.log(`\nCook-o-meter  ${col('█'.repeat(barLen))}${dim('░'.repeat(40 - barLen))}  ${bold(col(s))}/100`);
  console.log(`Verdict       ${bold(col(r.composite.tier.label))} ${dim(`(confidence: ${r.composite.confidence})`)}`);
  console.log(dim(`              ${r.composite.tier.blurb}`));
}
console.log(`\n${bold('Models')}`);
const row = (name, val, note) => console.log(`  ${name.padEnd(22)}${String(val).padStart(10)}   ${dim(note)}`);
row('Beneish M-Score', r.beneish.available ? r.beneish.m.toFixed(2) : 'n/a', r.beneish.available ? r.beneish.zone : 'missing data');
row('Sloan accruals', r.accruals.available ? pct(r.accruals.sloan) : 'n/a', r.accruals.available ? r.accruals.zone : 'missing data');
row('Altman Z', r.altman.available ? r.altman.z.toFixed(2) : 'n/a', r.altman.available ? `${r.altman.zone} · ${r.altman.model}` : 'missing data');
row('Piotroski F', r.piotroski.available ? `${r.piotroski.score}/${r.piotroski.max}` : 'n/a', r.piotroski.available ? r.piotroski.zone : 'missing data');
row("Benford's Law", r.benford.available ? `MAD ${r.benford.mad.toFixed(4)}` : 'n/a', r.benford.available ? `${r.benford.conformity} · n=${r.benford.n}` : 'no ledger supplied');

console.log(`\n${bold(`Red flags (${r.flags.length})`)}`);
if (!r.flags.length) console.log(green('  None found.'));
for (const f of r.flags) {
  const tag = f.severity === 'high' ? red('HIGH  ') : f.severity === 'medium' ? yellow('MEDIUM') : dim('LOW   ');
  console.log(`  ${tag} ${bold(f.title)}`);
  console.log(dim(`         ${f.detail}`));
}
console.log(`\n${dim('Screening tool only. A high score means "look closer", not "fraud".')}\n`);
process.exit(r.composite.available && r.composite.score >= 75 ? 3 : 0);
