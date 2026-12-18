# ReconcileAI public edition

[Open the demo](https://azmiman52.github.io/ReconcileAI/) · [Full application](https://github.com/azmiman52/ReconcileAI/tree/main)

GitHub Pages serves only docs/ from this branch. The public edition uses the v2 React case review component and two precomputed synthetic runs. Decisions stay in memory for the session. It accepts no file uploads, holds no credentials and makes no API calls. This is a portfolio demonstration. Do not enter real financial or personal information.

## Reproduce

Check out main at 106e800. Install the web dependencies with npm ci in apps/web. Check out this branch separately at apps/web/dist/edition in that checkout. The snapshots are included. From the edition directory run ../../node_modules/.bin/vite build and ensure docs/.nojekyll exists. With Playwright available, run node smoke.cjs to test locally. Pass the published URL as an argument for the public smoke test.

To regenerate the synthetic results on Windows, use the full project's local Java and offline model setup. Set JAVA_HOME and DEMO_PYTHON to your JDK directory and Python executable respectively. From the project root run apps/web/dist/edition/generate.ps1. The Java exporter invokes Matching directly and the Python exporter runs MiniLM and SmolLM2 over eligible demo cases. Recheck both reference sets before release.
