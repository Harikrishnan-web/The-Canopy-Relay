# Canopy Relay

[Dashboard](https://harikrishnan-web.github.io/The-Canopy-Relay/) · [Admin](https://harikrishnan-web.github.io/The-Canopy-Relay/admin.html) · [Image scan](https://harikrishnan-web.github.io/The-Canopy-Relay/scan.html) (when enabled)

Canopy Relay monitors tomato plants in vertical farms. Open **`index.html`** to select a farm, inspect its layout, and see live readings. Use the direct [Admin link](https://harikrishnan-web.github.io/The-Canopy-Relay/admin.html) to register farms, resize layouts, edit plants, and control the public scanner. Public navigation omits Admin. The URL remains public and management requires administrator sign-in. When an administrator enables public scanning, **`scan.html`** appears in navigation.

The site runs on GitHub Pages with HTML, CSS, and browser JavaScript modules. Firebase Authentication identifies users, Cloud Firestore stores readings and enforces permissions, and the browser analyzes camera frames and photos locally. GitHub Actions prepares the deployment artifact. Running the site requires neither a Node server nor a package install.

## Using the farm

**Farm → vertical → bed → plant.** Plant numbers restart at 1 in every bed. B2V1P3 means Bed 2, Vertical 1, Plant 3. Positions are divided evenly with extras in earlier beds. Internal Firestore keys remain sequential within a vertical to preserve existing documents. Changing the layout can change the displayed bed and plant numbers.

**Batch scan by filename** has no application file-count or file-size cutoff. Add 150 or more photos in one or several selections. On capable devices the next photo is prepared while the current one is classified. At most two photos are in flight. The live report counts all processed files, including skips. The remaining time estimate uses observed throughput after the first scan, excluding invalid filenames and model startup. The browser, available memory and Firebase quotas still apply. Small patches of green foliage trigger automatic cropping with space for soil. The classifier can still reject images with insufficient detail.

**Batch scan by filename** in Admin or Image scan accepts multiple photos such as B2V1P3.jpg and B2V1P3_2.jpg. Choose the farm and select **Scan photos**. Review the report, then enter the submission password on public scans and select **Save reviewed readings**. Discarding the report writes nothing. Accepted views use median health and moisture and the maximum visible leaf and fruit counts. Conflicting stages skip stage and yield. Invalid images are skipped. No images are stored.

**Report dates** filter the latest observation per plant inclusively, in addition to any active report reset. Restore full report clears both filters. Overwritten readings are not archived.

1. In **Admin**, sign in with the farm password. Enter the farm name and number of verticals. Use **Set each vertical** to give each one its own bed count and total plant count, or **Same for all verticals** for a uniform layout. Switching from uniform to individual fills in a starting value. You can change the layout later.
2. Tap any position, such as **B1V2P50**, and enter just the health percentage or any combination of readings. The position supplies the vertical and plant numbers. The editor fills bed and vertical numbers automatically. Leaf count, observation date, stage, health, moisture, tomato count and disease status are editable. The date starts at the existing observation date or today. Change it when recording a new visit. Blank fields preserve stored values. Enter zero explicitly when appropriate.
3. Choose **Save reading**. Both views subscribe to the same Firestore collection. The current plant details and totals refresh when a change arrives. An open edit form retains its draft and checks for conflicting saves.
4. Choose **Download report** on the dashboard or admin page. The UTF-8 CSV includes the selected farm's entire current layout, including unrecorded positions and positions on other pages. Columns include date, bed, vertical, plant number, leaf count, growth status, health, moisture, tomato count, disease status, farm, plant ID and last update source. Dates use YYYY-MM-DD, falling back to the local calendar date of the last server update for older records. Unavailable values are empty. The report quotes text, escapes quotes and prefixes potential spreadsheet formulas. It represents the latest data for each position.

### Vertical summaries and report periods

Each vertical starts with a single illustrated plant and the rounded mean of its recorded health readings. The summary includes readings on every plant page. A zero counts, and empty positions are excluded. A dash means health has not yet been recorded. Select the summary to open the plants or close it again. Bed and vertical numbers come from the selected position.

Choose **Reset report** and enter the submission password to start a new period for this farm. **Restore full report** requires the same password and removes the start time and date filters. **Clear filters** removes ordinary date filters without a password when there is no active reset.

Firebase Authentication verifies the password in an isolated session, even when public scanning is disabled. The dashboard and Admin share the start time in this browser's local storage. Only positions saved after that time appear, with one latest reading per position. The password protects these controls. Clearing browser storage also removes the local period. Farm records, metrics and other devices remain unchanged.

### Same readings for a vertical

Under **Farm layout & readings**, expand a vertical and tap a plant for an individual edit, or choose **Same for all plants in V2** to apply shared readings to that vertical. The shared form starts empty. For example, entering 65 in moisture and confirming changes moisture on every position in V2, including other pages. Each plant keeps its own growth stage, leaf count and other omitted values. This is a one-time update. Individual plants can be edited again at any time. Camera scans and visitor submissions always target one plant.

The confirmation lists the farm, vertical, count and values. Firestore transactions check the current layout and each reading timestamp, then merge the changes in groups of up to 100. A conflict stops the current group. Previously completed groups remain saved and the editor reports how many positions were updated.

## Run locally

1. Use a recent browser and a static HTTP server. From the repository root, run the following if Python is installed.

   ```sh
   python -m http.server 8000 --bind 127.0.0.1
   ```

2. Open [the dashboard](http://127.0.0.1:8000/index.html) or [administration](http://127.0.0.1:8000/admin.html). ES modules and the configuration fetch require an HTTP origin. The dashboard displays only registered farms. It shows a loading message until Firestore responds, a registration prompt when no farms exist, and a connection message when data is unavailable.
3. For live data on a fresh clone, create **`assets/runtime-config.json`** locally. Copy the web API key from Firebase **Project settings → Your apps → Web app**. Git ignores this file.

   ```json
   {
     "apiKey": "<Firebase web API key>",
     "appCheckSiteKey": ""
   }
   ```

4. The checked-in `assets/config.js` supplies the project ID, web app ID, and Auth domain for `the-leaf-doctor`. For a fork or development environment, replace these three values with those of the matching Firebase web app and use that project's web key.

## Configure Firebase and administrator access

1. Create or select the default Cloud Firestore database in the Firebase project. Enable **Authentication → Sign-in method → Email/Password**. Scan submissions use a dedicated password-authenticated account.
2. Under **Authentication → Users**, provision the dedicated account `farm-admin@the-leaf-doctor.firebaseapp.com` with the chosen administrator password. The form supplies this fixed internal identifier and asks the operator only for the password. Every device authenticates directly with Firebase. For an existing account, use its Firebase password-reset flow to set a new password. Enter passwords only in the trusted provisioning or sign-in flow. The site stores no administrator password or password hash in Git, GitHub Actions, or browser configuration.
3. Copy the account's Firebase UID. Using a trusted Firebase console account, create `admins/<UID>` in Firestore, for example with a boolean field `active: true`. **Document existence grants access.** To revoke the role, delete the document. Setting its field to false still leaves the role in effect. Client-side rules prevent users from granting themselves this role.
4. Publish the checked-in `firestore.rules` from the Rules tab or use the Firebase CLI from the repository root. The following command replaces the project's active Firestore ruleset. Merge rules first if other apps share the database.

   ```sh
   firebase deploy --only firestore:rules --project the-leaf-doctor
   ```

5. Add the production hostname in **Authentication → Settings → Authorized domains**. Authorize the appropriate development host in the development project. Sign in on `admin.html`, create a farm and record its first plant reading. Public scanning starts disabled.

## Protect the public deployment

**Every visitor can inspect the Firebase web key in a deployed static site.** The repository secret keeps its literal value out of source control and allows replacement without editing JavaScript. Firebase Authentication and deployed Firestore rules enforce user permissions. App Check provides an additional application-level abuse control. [Firebase web key guidance](https://firebase.google.com/docs/projects/api-keys)

- **Restrict the browser key.** In Google Cloud **APIs & Services → Credentials**, select the key for this web app. Under application restrictions choose **Websites**, and allow the actual production origin, for example `https://YOUR-ACCOUNT.github.io/*`, or your custom domain. Pages projects on one account share an origin. Use a dedicated domain when origin isolation matters. Under **API restrictions**, allow only the Firebase services required by your enabled features. Check Firebase's API list for Authentication, Firestore, and App Check, then test sign-in, token refresh, reads, and writes. Exclude unrelated billable APIs such as Gemini and Maps. [Google Cloud key restrictions](https://cloud.google.com/docs/authentication/api-keys) · [Firebase API allowlist](https://firebase.google.com/docs/projects/api-keys)
- **Enable App Check.** Create a score-based reCAPTCHA Enterprise web key for your hosting domain and register the Firebase web app under **App Check** with that provider. Put the public site key in the GitHub Actions repository variable `APP_CHECK_SITE_KEY`. The client initializes App Check before Firestore and Auth and refreshes tokens automatically. Deploy the client, verify valid requests in the App Check metrics, then enable **Firestore enforcement** in Firebase. Review Authentication enforcement availability for your project separately. A blank site key skips client initialization. Enabling enforcement before deploying a configured client can block legitimate users. [Firebase web App Check setup](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
- **Handle the previously committed key.** Earlier commits contain the original web key. Inspect its current restrictions and API usage. To retire it, provision a restricted replacement in the same project, update the Actions secret and local configuration, redeploy, and verify clients before disabling the old key. Check other apps using that key first. Removing a literal from the latest commit cannot retract earlier clones.
- **Protect administrator credentials.** A Firebase web key, reCAPTCHA site key, admin password, and service-account private key serve different purposes. Only the first two belong in the browser runtime configuration. No service-account credential or admin password is required to publish Pages.

## Deploy to GitHub Pages

1. In the repository, open **Settings → Secrets and variables → Actions**. Add a **repository secret** named `FIREBASE_WEB_API_KEY`. Its value is the raw Firebase web key. Add the repository **variable** `APP_CHECK_SITE_KEY` when using App Check.
2. Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
3. Push to `main` or manually run **Deploy Canopy Relay to Pages** from the Actions tab. The package job runs the Node tests, then stages all three HTML pages, browser modules, stylesheet, and icons, then writes `assets/runtime-config.json` from the deployment settings. The build uses Python 3.11 in GitHub Actions to prepare the scanner and fetches four pinned Firebase browser modules and the Apache license, checks SHA-256 hashes, and rewrites the SDK imports in the staged files to use Pages. The staged HTML and script imports use the Git commit as a cache version, including dynamic imports. Firebase modules share their SDK version across builds. Local source checkouts import the same version from Google. A digest mismatch or missing or malformed web key fails the package step. A separate deploy job receives Pages and OIDC permissions.
4. Use the deployment URL reported by GitHub. Asset paths are relative, so both a project subpath and a custom domain work. Pages deployment and Firestore rules deployment are separate operations. [GitHub Pages deployments](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Data model and permissions

| Firestore path | Fields and meaning | Client access under the supplied rules |
| --- | --- | --- |
| `admins/{uid}` | Existence identifies an administrator | Signed-in users can check their own record. Provisioning requires trusted access. |
| `settings/scanner` | `enabled` boolean, global across farms | Public read, administrator write |
| `farms/{farmId}` | `name` up to 70 characters, `location` up to 100, `schema: 2`, `isPublic: true`, positive integer `verticals` and `perVertical`, optional `bedsPerVertical` (defaults to 1) and `counts` and `bedCounts` maps keyed by vertical number for plant and bed totals | Public farms are readable. Administrators create and update layouts. |
| `farms/{farmId}/plants/V{v}-P{p}` | One current observation per position | Readable with the parent farm. Administrators can write readings. The dedicated scan-submission identity can save a reading after fresh password authentication while scanning is enabled. |

A position stores integer coordinates `v` and `p`, the last source (`manual` or `scan`) and a server timestamp `updatedAt`. Optional fields are `date` (YYYY-MM-DD), `bed` (positive integer), `leaves` (nonnegative integer), `stage` (sapling, growing or fruiting), integer health and moisture percentages from 0 to 100, `count` from 0 to 9,999 tomatoes and `disease` (1–80 characters). A new document needs at least one detail besides the date. Rules validate coordinate bounds against the selected vertical, field names, types, value ranges, document ID, source and timestamp.

A configured farm stores one document, with a separate reading document created on the first save for each position. For example, `verticals: 3`, `perVertical: 2`, and `counts: {"2":50,"3":1}` give 2, 50 and 1 positions respectively. Missing keys use the shared count. The editor validates positive whole numbers and safe integer totals. The limits are the browser's numeric precision, available memory and Firestore document capacity. The app shows up to 12 editable counts, 48 vertical summaries and 100 plant cards per vertical at a time, with page controls. Totals include all active positions. Shrinking a layout hides outlying positions and excludes their readings from totals and reports. Expanding restores earlier data. Legacy public farms without layout dimensions appear read-only in one vertical. The reader prefers plant subcollection documents and falls back to an embedded array. Legacy kilogram values are not converted to fruit counts.

## Synchronization and calculations

The Firebase SDK listens to public farms, the scanner setting, and the selected farm's plant subcollection. Switching farms releases the previous plant listener. Firestore transactions compare the reading's last timestamp to the version opened in the dialog. A concurrent edit requires reopening that plant before saving. A save merges the supplied fields into the current reading. The application does not maintain a historical time series.

| Dashboard value | Calculation over active positions |
| --- | --- |
| Overall Farm Score | Rounded mean of recorded health percentages |
| Farm status | Healthy at 80–100, Needs attention at 55–79, Critical below 55, Awaiting readings if health is missing everywhere |
| Average moisture | Rounded mean of recorded moisture percentages |
| Tomato yield | Sum of recorded visible fruit counts |
| Plant positions | Sum of plant counts across all configured verticals |

Each aggregate uses the available observations for that field. Zero counts as an observation. A dash means no values have been recorded. For example, health values of 90 and 70 plus an unrecorded position give a score of 80 across two observed plants.

## Live camera, photo analysis and privacy

The first scan requests roughly 20 MB of cacheable assets from the same Pages site. Camera frames stay in the browser. A worker runs [TinyCLIP](https://github.com/microsoft/Cream/tree/main/TinyCLIP) using [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/), with one WebAssembly thread. The [quantized model](https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX) and runtime are MIT licensed. Their notices are packaged with the scanner.

The build script `scripts/stage-scanner.py` verifies dependency hashes, extracts the image encoder and computes the text vectors for `scripts/prompts.json` ahead of time. To prepare a development checkout, use the build workflow's Python dependency versions and run `python scripts/stage-scanner.py assets`. Only contributors building the asset bundle need Python. The dashboard and manual editor work independently of the scanner assets.

A 224 × 224 normalized image embedding is compared with descriptions of tomato growth stages, other crops and objects such as keyboards. The best tomato match needs similarity of at least 0.39, a margin of 0.0025 above the best alternative and 0.003 above the next stage. These are rejection heuristics, not probabilities. A failed check, ambiguous view or unavailable model never falls back to guessing the crop by color. Tiny seedlings can resemble other crops. Try again when true leaves are visible. Live scans recheck the stage before review.

The dashboard shows **Image scan** only after Firestore confirms that the administrator enabled public scanning. Direct visits also check the setting. A cached or pending setting keeps the public scanner hidden. Admins can scan inside the plant editor independently.

1. Open the Pages site over HTTPS. Choose **Start live camera** and allow video access. The camera requests the rear lens without audio. Frame one tomato plant with its leaves, fruit and soil in even light. The browser samples the preview about every 800 ms. **Use readings** stops the stream and opens the review form. **Stop camera**, navigating away, hiding the page or closing the editor releases the stream.
2. **Choose photo** accepts JPEG, PNG, WebP and device-decodable HEIF/HEIC files up to 25 MiB. **Take photo** offers the device picker when live video is unavailable or denied. No app, package, GPU runtime or separate model installation is needed. An internet connection is required for Firebase.
3. Check the readings and adjust estimates. The date defaults to today for a new scan. On the public scanner select a farm, vertical, bed and destination, then enter the submission password and choose **Submit reading**. The destination must be a configured position. The success link opens that plant. Discarding saves nothing. An admin reviews and saves directly from the plant editor.
4. Frames are scaled to at most 640 pixels for one plant or 1280 pixels for a row on the longest side using an in-memory canvas. Pixel buffers are cleared and the canvas is released after analysis. Photo input values are cleared, the image source is removed and temporary object URLs are revoked. The site stores no camera frames or photo files. Only confirmed readings and metadata are sent to Firebase. The phone controls any original file in its camera roll.

### Interpreting the estimates

- Visual health is the percentage of green tissue among green and suspect discolored regions. The algorithm looks for yellow and brown pixels bordered on several sides by green tissue and checks for separate clusters of small brown spots. It may miss large discolored leaves, hidden symptoms, nutrient deficiencies and diseases without obvious color changes. Symptoms are a screening aid. They cannot establish a diagnosis.
- A small RGB decision tree and color thresholds find candidate red and orange regions. Shape and nearby foliage filters produce a visible fruit count. Green or overlapping fruit can be missed. The independent stage check can recognize fruiting plants with green fruit. The tomato count stays blank when no red fruit is countable on a fruiting plant. Review all results before saving.
- One visible green leaflet counts as one leaf. The counter fills interior defects, separates shadow boundaries, finds thick points using a distance transform, checks thin stems and merges nearby peaks. Review the dots on the temporary binary foliage diagram. Tap a missed leaflet to add a dot or tap a dot to remove it. The numeric field can also be edited. The diagram stays in memory during review and is discarded when review ends. Overlapping or hidden leaflets and other green objects can affect the count.
- The moisture estimate compares the median brightness of multiple textured soil regions against the same frame's foliage. The scanner skips inconsistent patches, extreme shadows, glare and flat surfaces. It needs visible soil in the lower center. Without calibration the percentage is a relative appearance estimate rounded to five points. It cannot measure root-zone water content. Live scanning uses the median of three similar frames to reduce jitter. Check estimates before saving.

### Wide view and batch entry

Choose **Wide view · row of plants** for a photo or a live camera capture. Frame a single horizontal row with gaps between canopies. Choose **Scan this row** on live video. The browser counts separate bands of green foliage across the frame, splits at the gaps and runs the tomato classifier and measurements separately on each crop, from left to right. An uncertain crop stops the scan. Touching plants may merge and separate branches may split. Enter the count before capture to override detection with equal-width sections, or take closer photos. This method cannot reliably count stacked rows or obscured plants.

Use **Review plant** to check and edit each result. Select **One plant** for the current result, **Selected plants in this bed** for numbers or ranges such as `1, 3, 5-8`, or **Entire bed**. For multiple results, left-to-right mapping requires the same number of destinations in ascending order. Alternatively choose **Copy current plant’s reading to every target**. With one image result, applying it to multiple plants copies the same fields to each. Check the confirmation before saving. In Admin, start from a plant in the desired bed. Public submissions require the submission password and the enabled scanner setting.

Only populated reading fields are merged. The database transaction verifies bed membership and checks timestamps for concurrent updates. Larger groups are committed in chunks of 100, so a failure in a later chunk leaves earlier chunks saved. Check the saved count before retrying. Firestore rules validate each written plant against the farm layout. Deploy the updated rules when upgrading an existing installation.

### Calibrating moisture

1. With the same phone, growing medium and lighting, scan the plant with soil visible at the bottom. During review open **Calibrate moisture with a sensor**. Enter a measured moisture percentage and save it as the drier or wetter reference.
2. Repeat at a different moisture level using a new scan. Use readings at least ten percentage points apart. The wetter reference must have a sufficiently darker soil appearance. The measured value is copied into the editable review form. Saving a reference does not submit a reading.
3. The scanner interpolates between the reference measurements. It leaves moisture blank outside that range. **Clear calibration** when changing camera or growing medium. Calibration is shared by the scanner and admin editor in the current browser across farms. Local storage holds only numeric reference pairs. No image, sensor identifier or calibration data is uploaded. The confirmed plant reading goes to Firestore only on submission.

The decision tree in `assets/tree.js` was trained on 32 annotated images from Akshay K. Burusa's [Tomato Greenhouse Dataset](https://github.com/akshaykburusa/tomato_greenhouse_dataset) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The model uses color features derived from the annotations. Training photos are excluded from the site.

## Source map and interface

| File | Responsibility |
| --- | --- |
| `index.html`, `admin.html`, `scan.html` | Dashboard and authenticated management interface, including plant dialogs |
| `assets/dashboard.js`, `assets/admin.js` | Dashboard summaries and farm selection; account state, admin forms and scanner settings |
| `assets/ui.js` | Shared workspace, listeners, plant inspection, paging, form validation and saves |
| `assets/cloud.js`, `assets/config.js` | Firebase SDK 11.10.0 initialization, runtime config, optional App Check, subscriptions and transactions |
| `assets/model.js` | Stage definitions, validation, legacy normalization, virtual layout and metrics |
| `assets/art.js`, `assets/icons.svg` | Crop renderer registry, animated tomato illustrations, rack illustration and interface icons |
| `assets/camera.js`, `assets/photo.js`, `assets/vision.js`, `assets/tree.js`, `assets/classifier.js`, `assets/identify.js`, `assets/tomato-worker.js` | Camera lifecycle, decoding, frame analysis and fruit color classifier |
| `assets/leaves.js`, `assets/moisture.js`, `assets/calibration.js` | Leaf separation, soil appearance and optional browser-local calibration |
| `assets/scan.js`, `assets/scan-review.js`, `assets/report.js` | Protected public review and submission, full-farm CSV export |
| `scripts/stage-sdk.mjs`, `scripts/version-assets.mjs`, `tests/*.test.mjs` | Build-time SDK packaging and dependency-free tests |
| `assets/styles.css` | Adaptive grids, typography, status colors, touch controls, dialogs and reduced-motion styling |
| `firebase.json`, `firestore.rules` | Firebase CLI rules target and server-enforced access policy |
| `.github/workflows/static.yml`, `.gitignore` | Pages packaging and deployment, local runtime config exclusion |

Plant cards reflow with their available width. Summary cards use four columns on wider screens and two on smaller screens. Admin forms stack on phones, dialogs scroll within the viewport, and plant animation follows the user's reduced-motion preference. Tomato artwork changes with stage and low health. The illustrated tomatoes symbolize fruiting; the numeric reading gives the actual reported count. To introduce another crop, add its renderer to `art.js` and extend the schema, rules, forms, and image analysis together.

## Verify a deployment

Contributors can run `node --test` with Node 22.7 or newer from the project root. The tests cover camera review and cancellation, mixed layouts, partial updates, farm totals and CSV contents. Browser users need no development tools.

| Check | Expected result |
| --- | --- |
| Open all three pages on a phone and desktop | Navigation, fields, plant cards and dialog buttons fit the available width |
| Register counts 2, 50 and 1, then record health alone at B1V2P50 | The report has 53 positions. A second browser receives the new reading. |
| Record zero fruit and leave another position unrecorded | Zero displays as a value. Missing data displays as a dash. |
| Toggle the public scanner, then sign out | The dashboard follows the toggle. Farm management still requires an admin. |
| Open the same plant in two sessions and save different edits | The stale editor receives a conflict message. |
| Verify App Check before enforcement | Production reads and admin writes register valid tokens. |

**Troubleshooting.** A missing runtime config usually means a fresh clone lacks the local JSON or Pages is publishing a branch instead of the Actions artifact. For key or referrer errors, check the project, API allowlist and actual hostname. For permission errors, check deployed rules, role UID and App Check metrics. A signed-in account without an admin document cannot manage farms. If only photo processing fails, check HTTPS, camera permissions, the browser's image format support and device memory. Try opening the link directly in Safari or Chrome if an embedded browser blocks the camera. Manual entry remains available to administrators.

## Submission and deletion credentials

Firebase Authentication manages two additional password accounts. The scanner signs in as `scan-submit@the-leaf-doctor.firebaseapp.com` using the password entered on submission. The deletion confirmation uses `farm-removal@the-leaf-doctor.firebaseapp.com`. Secondary sessions are memory-only and isolated from the administrator session. Firestore rules bind each permission to its provisioned UID and require a password sign-in within two minutes. For a different Firebase project, create those accounts and substitute their UIDs in the rules. Rotate passwords for the existing accounts in Firebase. Passwords do not belong in GitHub Actions or the Pages bundle.

To delete a farm, sign in as administrator, choose the farm, expand **Delete selected farm**, enter the deletion password and confirm its name in the prompt. The separate deletion identity issues a time-limited approval for that farm. An administrator consumes it atomically when marking the farm for removal. Public reads and plant updates stop, then the app removes plant documents in batches and deletes the farm. An interrupted cleanup appears in the admin panel for retry. Only use deletion for farms whose readings you intend to remove.
