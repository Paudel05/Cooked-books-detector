<div align="center">

# 🔥 Cooked Books Detector

### Is this company cooking its books?

**Free, open-source forensic accounting.** Enter two years of financial statements and get a 0–100 fraud-risk score.
Five academic models used by auditors, short-sellers and analysts check the numbers and explain each red flag in plain language.

[![Tests](https://github.com/YOUR-USERNAME/cooked-books-detector/actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
[![Deploy](https://github.com/YOUR-USERNAME/cooked-books-detector/actions/workflows/pages.yml/badge.svg)](../../actions/workflows/pages.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-e4572e)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-2f7d5b)
![Runs in browser](https://img.shields.io/badge/privacy-100%25%20client--side-3d5a80)

**[▶ Try the live demo](https://YOUR-USERNAME.github.io/cooked-books-detector/)**

<img src="docs/screenshot.png" alt="Cooked Books Detector screenshot" width="900">

</div>

---

## Why this exists

Most accounting scandals left traces in the published numbers long before they became headlines. Typical traces are profits that never turned into cash, receivables growing faster than sales, and suspiciously "round" or threshold-dodging transactions. Academics built models that catch these patterns decades ago. The Beneish M-Score flagged Enron's warning signs before its collapse.

But those models are locked in spreadsheets, paywalled terminals and textbooks. **Cooked Books Detector puts them in one free, private tool anyone can use in 60 seconds.**

| Who | What they use it for |
|---|---|
| 📈 Retail investors | Sanity-check a stock before buying |
| 🏦 Lenders & credit analysts | Screen borrowers' statements |
| 🧾 Auditors & accountants | Fast first-pass risk assessment, Benford tests on ledgers |
| 🎓 Finance students & teachers | See forensic accounting models work on real numbers |
| 🤝 M&A / due diligence | Quick red-flag check on a target |

## Features

- **Cook-o-meter**: one 0–100 score that blends six lenses, with full transparency on what drove it
- **Plain-language red flags**: "Receivables grew 317% while sales grew 80%", not just a ratio
- **Beneish M-Score**: all 8 indices, compared with the averages of real manipulators and honest firms
- **Accrual analysis**: Sloan ratio and cash conversion, plus "profit without cash" detection
- **Altman Z-Score**: picks Z (public) or Z'' (private / non-manufacturing) automatically
- **Piotroski F-Score**: 9-point fundamental health checklist
- **Benford's Law**: paste a ledger to test digit patterns (MAD, χ², per-digit z-tests)
- **100% private**: runs entirely in your browser. No server, no tracking, no sign-up
- **Shareable links**: the data is encoded in the URL itself, so nothing is stored anywhere
- **CSV import/export, PDF report, JSON export**
- **Command-line tool** for batch screening and scripts
- **Zero dependencies**: plain HTML, CSS and JavaScript. Fully tested, MIT licensed

<img src="docs/report.png" alt="Forensic report" width="700">

## Quick start

### In the browser
Open the [live demo](https://YOUR-USERNAME.github.io/cooked-books-detector/) and click a sample company, or enter your own numbers.

To run it locally:

```bash
git clone https://github.com/YOUR-USERNAME/cooked-books-detector.git
cd cooked-books-detector
npm start            # or: python3 -m http.server 8080
# open http://localhost:8080
```

> ES modules require a web server. Opening `index.html` directly from disk won't work in most browsers.

### In the terminal (Node 18+)

```bash
node cli.js --sample rocketship
node cli.js examples/rocketship.csv --benford examples/rocketship-ledger.txt
node cli.js my-company.json --json > report.json
```

The CLI exits with code `3` when the score is 75 or higher, so you can use it in scripts and pipelines.

### As a library

```js
import { analyze } from './js/engine.js';

const report = analyze({
  company: 'Acme Corp',
  prior:   { revenue: 400, cogs: 220, /* … */ },
  current: { revenue: 720, cogs: 430, /* … */ },
  benfordNumbers: [12480, 3912.5, 187.2 /* … */],
});

report.composite.score;   // 0–100
report.flags;             // [{ severity, title, detail, source }]
report.beneish.m;         // -1.23
```

## Input data

You need two consecutive years from the annual report. All amounts should be in the same unit (e.g. millions).

| Field | Where to find it |
|---|---|
| `revenue`, `cogs`, `sga`, `ebit`, `netIncome` | Income statement |
| `depreciation`, `cfo` | Cash-flow statement |
| `receivables`, `inventory`*, `currentAssets`, `ppe`, `securities`*, `totalAssets` | Balance sheet (assets) |
| `currentLiabilities`, `longTermDebt`, `totalLiabilities`, `retainedEarnings` | Balance sheet (liabilities & equity) |
| `marketCap`*, `sharesOutstanding`* | Market data / notes (* optional) |

Use [`examples/template.csv`](examples/template.csv) as a starting point. Missing fields never break the tool. The models that need them are skipped and the report says why.

## How the score works

| Model | Weight | What it catches |
|---|---|---|
| **Beneish M-Score** (1999) | 40% | 8 ratios estimated from real SEC enforcement cases. Above −1.78 → likely manipulator |
| **Accrual quality** (Sloan 1996) | 20% | Earnings running ahead of cash. Above 10% of assets is a red zone |
| **Cash backing of profit** | 15% | Operating cash flow ÷ net income |
| **Altman Z-Score** (1968) | 15% | Financial distress, the most common *motive* for manipulation |
| **Piotroski F-Score** (2000) | 10% | Whether the underlying business is improving or decaying |
| **Benford's Law** (Nigrini 2012) | +10–20% | Unnatural digit patterns in transaction data (only when supplied) |

Each model produces a 0–100 risk. The Cook-o-meter is their weighted average, re-normalised over the models that had enough data. Tiers: **0–25 Looks clean · 25–50 Some smoke · 50–75 Smells cooked · 75–100 Well done 🔥**. All logic lives in [`js/engine.js`](js/engine.js) and is documented inline.

### The three sample companies (all fictional)

| Sample | Story | Score |
|---|---|---|
| 🥗 Steady Pantry Foods | Boring, honest grocer | **14** · Looks clean |
| 🏚️ Brittle Steel Works | Loss-making and distressed, but honest | **31** · Some smoke |
| 🚀 Rocketship Robotics | Profits up, cash flow negative, receivables ×4, threshold-dodging ledger | **84** · Well done 🔥 |

Brittle Steel shows an important design choice: **distress is not fraud**. A struggling company with honest numbers should not be labelled "cooked", and here it isn't.

## ⚠️ Disclaimer

This is a statistical **screening** tool, not an accusation. A high score means "look closer", never "this is fraud". Acquisitions, restructurings, rapid legitimate growth and accounting-standard changes can all trigger flags. The sample companies are fictional. Nothing here is investment, legal or audit advice.

## Project structure

```
├── index.html            # the web app
├── css/style.css         # light + dark theme, print styles
├── js/engine.js          # all forensic models (pure functions, no DOM)
├── js/app.js             # UI rendering
├── js/samples.js         # fictional demo companies
├── cli.js                # command-line interface
├── tests/                # node:test suite
├── examples/             # CSV / JSON / ledger samples + template
└── .github/workflows/    # CI tests + GitHub Pages deploy
```

## Roadmap

- [ ] Fetch statements automatically from SEC EDGAR (XBRL) by ticker
- [ ] Multi-year trend view (3–5 years)
- [ ] Industry-adjusted thresholds
- [ ] Second-digit and last-two-digit Benford tests
- [ ] Batch mode: screen a whole portfolio from one CSV
- [ ] Localised versions (Nepali, Hindi, Spanish…)

Contributions welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## References

- Beneish, M. D. (1999). *The Detection of Earnings Manipulation.* Financial Analysts Journal, 55(5), 24–36.
- Sloan, R. G. (1996). *Do Stock Prices Fully Reflect Information in Accruals and Cash Flows about Future Earnings?* The Accounting Review, 71(3), 289–315.
- Altman, E. I. (1968). *Financial Ratios, Discriminant Analysis and the Prediction of Corporate Bankruptcy.* Journal of Finance, 23(4), 589–609.
- Piotroski, J. D. (2000). *Value Investing: The Use of Historical Financial Statement Information to Separate Winners from Losers.* Journal of Accounting Research, 38, 1–41.
- Nigrini, M. J. (2012). *Benford's Law: Applications for Forensic Accounting, Auditing, and Fraud Detection.* Wiley.

## License

[MIT](LICENSE) © 2026 Saksham Paudel

**If this tool helped you, please ⭐ the repo. It helps others find it.**
