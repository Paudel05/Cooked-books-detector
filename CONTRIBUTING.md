# Contributing

Thanks for helping make forensic accounting accessible to everyone!

## Ground rules

- **Zero dependencies.** The app must keep working by opening a static web server, with no build step.
- **Cite your sources.** Any new model or threshold needs a reference to published research.
- **Fictional samples only.** Don't add data presented as a real company's figures unless it is sourced and cited from public filings.
- **Plain language.** Every red flag should be understandable by a non-accountant.

## Development

```bash
npm start        # serve the app at http://localhost:8080
npm test         # run the test suite (Node 18+)
npm run demo     # try the CLI
```

All model logic lives in `js/engine.js` as pure functions, so please add tests in `tests/` for any change there.

## Good first issues

- Add a second-digit Benford test
- Add industry presets for Altman thresholds
- Translate the UI
- Improve accessibility of charts
