# Team 19 Battery Health Dashboard V4 Evidence Edition

Explainable Machine Learning Framework for Battery Health Assessment and Dynamic Backup Time Prediction

Extract the ZIP into one folder. For a local preview, open a terminal in that folder and run `python -m http.server 8000` (or `py -m http.server 8000` on Windows). Open http://localhost:8000/ in a browser. The browser loads models.json over HTTP.

For the existing Vercel project, keep all extracted files together at the connected GitHub repository root. Commit them to the branch connected to Vercel. This is a static site with no build command or API. Check the Vercel deployment preview before using the production link.

## Demonstration

1. Review the four verified examples, each with a different health band.
2. Select Monitor candidate. With 0.90 efficiency and a 45 min requirement, expect 1.6564 Ah, 82.82% health, 149.70 min (M4) and 142.48 min (M6).
3. Set required runtime to 180 min and calculate. The health band remains Monitor and the lower estimate falls short by 37.52 min.
4. Edit the battery inputs and calculate again. Minimum voltage must be at or below average voltage.

The colour thresholds use full-precision state of health. Green Normal is at least 90%. Blue Monitor is at least 80% and below 90%. Yellow Inspect is at least 65% and below 80%. Red Replace is below 65%. Runtime target status is displayed separately.

The site carries forward the capstone's controlled CSGB benchmark models and recorded examples. These predictions require separate validation for field or safety-critical use.

## Pages

- index.html contains the four verified examples and live browser predictions.
- electrical.html explains electrical terms and the circuit and cell arrangement diagrams.
- models.html covers the feature pipeline, rules for health bands, validation split and metrics.
- graphs.html compares the four saved outputs and includes an interactive formula-only load sweep.

The dashboard uses the original V2 models and examples. The source archive can be hosted as static files. No separate frontend build step is required.

- evidence.html contains the archived Phase 3 Revision 2 evaluation tables, TRI analysis, explainability, persistence timings, and the supplied P3 candidate predictions from Supplement S07.

The emblem and student attribution appear on every page.

## Project resources

Open resources.html for the GitHub repository, four YouTube demos and three PowerPoint downloads. Include the slides/ folder when uploading the extracted site files so the downloads resolve.

Include the documents/ folder when deploying. The four project PDFs and the PDF version of the capstone presentation open in new tabs. The original presentation is also included in slides/.
