# ReconcileAI public edition

[Open the demo](https://azmiman52.github.io/ReconcileAI/) · [Full application](https://github.com/azmiman52/ReconcileAI/tree/main)

GitHub Pages serves only docs/ from this branch. The v3.0 edition uses the shared React case review and question components with two synthetic runs. Start with CB1 to inspect a chargeback, change the priority threshold and save a snapshot. FEE1 and O2 have precomputed model explanations. Follow-up answers use local rules. Decisions and snapshots stay in memory until reload. The public edition accepts no uploads, holds no credentials and makes no API calls.

## Reproduce

Check out main at 646710c. Install the web dependencies with npm ci in apps/web. Check out this branch separately at apps/web/dist/edition in that checkout. The snapshots are included. From the edition directory run ../../node_modules/.bin/vite build and ensure docs/.nojekyll exists. With Playwright available, run node smoke.cjs to test locally. Pass the published URL as an argument for the public smoke test.

To regenerate the synthetic results on Windows, use the full project's local Java and offline model setup. Set JAVA_HOME and DEMO_PYTHON to your JDK directory and Python executable respectively. From the project root run apps/web/dist/edition/generate.ps1. The Java exporter invokes Matching directly and the Python exporter runs MiniLM and SmolLM2 over eligible demo cases. Recheck both reference sets before release.
