# Converged
Converged is a privacy-first, AI-powered photo organisation platform that automates the sorting of cluttered galleries into meaningful collections, detects duplicates and eliminates tedious manual organisation.

## Run locally

Use Node.js 22.12 or later and npm. Run `npm ci` on a fresh checkout, then `npm run dev`. Open the localhost URL printed by Vite. Select JPEG, PNG, WebP or AVIF files, or choose **Try demo** to process the bundled sample collection. Sound starts off. The artwork uses one WebGL2 canvas and a depth-sorted Canvas 2D thumbnail layer. Reduced motion skips the intro and photo choreography. A locally rendered poster replaces the live scene if WebGL is unavailable.

The browser reads selected files, generates previews and runs the bundled vision model locally. Keep the tab open until the download finishes. Clearing the collection releases the app’s temporary previews and edits. This does not remove downloaded copies. Direct folder export requires a compatible browser and a destination without an existing folder of the same collection name.

## Verify changes

The first visit plays the opening once per tab. In development, append `?frame=1.06` to the local URL to freeze the rays. Use 1.37 for the junction, 1.85 for the fan, 2.55 for the copper bend, 2.77 for the cropped arch, 3.1 for the complete pose and 3.65 for the settled layout. The footer replays the intro when motion is available.

The Himachal example uses a deterministic mapping of licensed illustrative photos. The separate 24-file demo goes through the same local workers as a personal selection. See [photo credits](public/demo/ATTRIBUTION.md) and the OFL texts in [public/fonts](public/fonts). The Latin upright fonts can be restored with `node scripts/download-fonts.mjs`.

Run `npm run typecheck`, `npm run lint` and `npm test`. For browser tests, run `npm run build` first, install Chromium with `npx playwright install chromium` if needed, then run `npm run test:e2e`. Playwright uses port 4173. Stop older previews on that port before testing a new build.

## Build for hosting

Run `npm run build` to refresh `dist/`. To keep the checked-in build unchanged during local review, use `npm run build -- --outDir node_modules/.preview` and `npm run preview -- --outDir node_modules/.preview` instead.

Serve the complete build at the origin root over HTTPS. Keep the models, runtime, fonts and demo files on that origin. Serve WASM as `application/wasm`, MJS as JavaScript and ONNX as `application/octet-stream`. The isolation headers in `vite.config.ts` enable multithreaded inference on supporting browsers. The app falls back to a single thread without them. Verify that binary asset requests return the actual files rather than the HTML entry point.
