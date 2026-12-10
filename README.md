# Canopy Relay

[Sitelink](https://harikrishnan-web.github.io/The-Canopy-Relay/)

Canopy Relay monitors tomato plants in vertical farms. Open **`index.html`** to select a farm, inspect its layout, and see live readings. Open **`admin.html`** to register farms, resize layouts, edit plants, and control the public scanner. When an administrator enables public scanning, **`scan.html`** appears in navigation.

The site runs on GitHub Pages with HTML, CSS, and browser JavaScript modules. Firebase Authentication identifies users, Cloud Firestore stores readings and enforces permissions, and a browser worker analyzes photos locally. GitHub Actions prepares the deployment artifact. Running the site requires neither a Node server nor a package install.

## Run locally

1. Use a recent browser and a static HTTP server. From the repository root, run the following if Python is installed.

   ```sh
   python -m http.server 8000 --bind 127.0.0.1
   ```

2. Open [the dashboard](http://127.0.0.1:8000/index.html) or [administration](http://127.0.0.1:8000/admin.html). ES modules and the configuration fetch require an HTTP origin. The dashboard includes a labeled, read-only sample farm while live farms are unavailable.
3. For live data on a fresh clone, create **`assets/runtime-config.json`** locally. Copy the web API key from Firebase **Project settings → Your apps → Web app**. Git ignores this file. In the original working copy it has already been created.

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
3. Push to `main` or manually run **Deploy Canopy Relay to Pages** from the Actions tab. The package job stages all three HTML pages, browser modules, stylesheet, and icons, then writes `assets/runtime-config.json` from the deployment settings. A missing or malformed web key fails the package step. A separate deploy job receives Pages and OIDC permissions.
4. Use the deployment URL reported by GitHub. Asset paths are relative, so both a project subpath and a custom domain work. Pages deployment and Firestore rules deployment are separate operations. [GitHub Pages deployments](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Data model and permissions

| Firestore path | Fields and meaning | Client access under the supplied rules |
| --- | --- | --- |
| `admins/{uid}` | Existence identifies an administrator | Signed-in users can check their own record. Provisioning requires trusted access. |
| `settings/scanner` | `enabled` boolean, global across farms | Public read, administrator write |
| `farms/{farmId}` | `name` up to 70 characters, `location` up to 100, `schema: 2`, `isPublic: true`, `verticals` from 1–16, `perVertical` from 1–32 | Public farms are readable. Administrators create and update layouts. |
| `farms/{farmId}/plants/V{v}-P{p}` | One current observation per position | Readable with the parent farm. Administrators can write readings. The dedicated scan-submission identity can save a reading after fresh password authentication while scanning is enabled. |

A reading contains integer `v` and `p` coordinates, a `stage` of `sapling`, `growing`, or `fruiting`, integer `health` and `moisture` percentages from 0–100, integer `count` from 0–9,999, and a nonempty `disease` description up to 80 characters. `source` is `manual` or `scan`; `updatedAt` is a Firestore server timestamp. Rules check field names, types, ranges, coordinates, document ID, source, and timestamp. Deletion uses a farm-specific approval and requires an authenticated administrator.

New farms materialize their layout in the browser. Registering a 3 × 4 farm writes one farm document and displays 12 positions immediately. A plant document is created on its first save. Shrinking a layout hides outlying positions and removes them from metrics. Expanding restores earlier readings. Legacy public farms without layout dimensions appear read-only in one vertical. The reader prefers plant subcollection documents and falls back to an embedded array. Legacy kilogram values are not converted to fruit counts.

## Synchronization and calculations

The Firebase SDK listens to public farms, the scanner setting, and the selected farm's plant subcollection. Switching farms releases the previous plant listener. Firestore transactions compare the reading's last timestamp to the version opened in the dialog. A concurrent edit requires reopening that plant before saving. Each save replaces the current reading. The application does not maintain a historical time series.

| Dashboard value | Calculation over active positions |
| --- | --- |
| Overall Farm Score | Rounded mean of recorded health percentages |
| Farm status | Healthy at 80–100, Needs attention at 55–79, Critical below 55, Awaiting readings if health is missing everywhere |
| Average moisture | Rounded mean of recorded moisture percentages |
| Tomato yield | Sum of recorded visible fruit counts |
| Plant positions | Verticals multiplied by plants per vertical for configured farms |

Each aggregate uses the available observations for that field. Zero counts as an observation. A dash means no values have been recorded. For example, health values of 90 and 70 plus an unrecorded position give a score of 80 across two observed plants.

## Photo analysis and privacy

1. The dashboard shows an Image scan navigation link only after a server-confirmed enabled setting. Direct visits to the scanner also check this setting. A cached or pending setting keeps it hidden. Administrators can scan configured farms from their editor independently.
2. Selecting a JPEG, PNG, or WebP up to 10 MiB starts a dedicated module worker. The worker decodes the photo, scales its longest edge to at most 768 pixels, and reads pixels through an offscreen canvas.
3. The worker loads Transformers.js **3.7.2** from jsDelivr and **SmolVLM-500M-Instruct** weights from Hugging Face. It uses WebGPU, quantized vision and decoder weights, and deterministic decoding. A compatible GPU, sufficient memory, HTTPS or localhost, and network access for the first model download are required. [Model card](https://huggingface.co/HuggingFaceTB/SmolVLM-500M-Instruct)
4. The model first checks for a tomato plant, then estimates stage, visible tomato count, symptoms, visual health, and surface wetness. Invalid numeric or stage answers leave fields incomplete. Public scans always open a review form. Choose a farm, vertical and plant, enter the submission password, then submit. Discarding or leaving saves nothing. Admin scans populate the plant editor.
5. The file input is cleared after selection. Photos stay in memory, and the worker is terminated after analysis, failure, or dialog closure. The browser may cache model assets. Firestore receives only the observation and its metadata.

Moisture from an image is an estimate of surface appearance. Use a sensor reading for substrate moisture. Occluded fruit affects counts, and visible symptoms alone cannot establish a disease diagnosis. There is no crop-specific accuracy benchmark. A visitor allowed to submit a scan can supply values satisfying the same rules; the static client cannot prove a reading came from the model.

## Source map and interface

| File | Responsibility |
| --- | --- |
| `index.html`, `admin.html`, `scan.html` | Dashboard and authenticated management interface, including plant dialogs |
| `assets/dashboard.js`, `assets/admin.js` | Dashboard summaries and farm selection; account state, admin forms and scanner settings |
| `assets/ui.js` | Shared workspace, listeners, plant inspection, worker lifecycle, form validation and saves |
| `assets/cloud.js`, `assets/config.js` | Firebase SDK 11.10.0 initialization, runtime config, optional App Check, subscriptions and transactions |
| `assets/model.js` | Stage definitions, validation, legacy normalization, virtual layout, metrics and sample data |
| `assets/art.js`, `assets/icons.svg` | Crop renderer registry, animated tomato illustrations, rack illustration and interface icons |
| `assets/vision.js` | On-device image decoding, inference and result parsing |
| `assets/styles.css` | Adaptive grids, typography, status colors, touch controls, dialogs and reduced-motion styling |
| `firebase.json`, `firestore.rules` | Firebase CLI rules target and server-enforced access policy |
| `.github/workflows/static.yml`, `.gitignore` | Pages packaging and deployment, local runtime config exclusion |

Plant cards reflow with their available width. Summary cards use four columns on wider screens and two on smaller screens. Admin forms stack on phones, dialogs scroll within the viewport, and plant animation follows the user's reduced-motion preference. Tomato artwork changes with stage and low health. The illustrated tomatoes symbolize fruiting; the numeric reading gives the actual reported count. To introduce another crop, add its renderer to `art.js` and extend the schema, rules, forms, and inference prompts together.

## Verify a deployment

| Check | Expected result |
| --- | --- |
| Open both pages on a phone and desktop | Navigation, fields, plant cards and dialog buttons fit the available width |
| Register a 2 × 3 farm and record V2-P3 | Six positions appear. A second browser receives the new reading. |
| Record zero fruit and leave another position unrecorded | Zero displays as a value. Missing data displays as a dash. |
| Toggle the public scanner, then sign out | The dashboard follows the toggle. Farm management still requires an admin. |
| Open the same plant in two sessions and save different edits | The stale editor receives a conflict message. |
| Verify App Check before enforcement | Production reads and admin writes register valid tokens. |

**Troubleshooting.** A missing runtime config usually means a fresh clone lacks the local JSON or Pages is publishing a branch instead of the Actions artifact. For key or referrer errors, check the project, API allowlist and actual hostname. For permission errors, check deployed rules, role UID and App Check metrics. A signed-in account without an admin document cannot manage farms. If only photo processing fails, check WebGPU support, model download access, file type and device memory. Manual entry remains available to administrators.
## Submission and deletion credentials

Firebase Authentication manages two additional password accounts. The scanner signs in as `scan-submit@the-leaf-doctor.firebaseapp.com` using the password entered on submission. The deletion confirmation uses `farm-removal@the-leaf-doctor.firebaseapp.com`. Secondary sessions are memory-only and isolated from the administrator session. Firestore rules bind each permission to its provisioned UID and require a password sign-in within two minutes. For a different Firebase project, create those accounts and substitute their UIDs in the rules. Rotate passwords for the existing accounts in Firebase. Passwords do not belong in GitHub Actions or the Pages bundle.

To delete a farm, sign in as administrator, choose the farm, expand **Delete selected farm**, enter the deletion password and confirm its name in the prompt. The separate deletion identity issues a time-limited approval for that farm. An administrator consumes it atomically when marking the farm for removal. Public reads and plant updates stop, then the app removes plant documents in batches and deletes the farm. An interrupted cleanup appears in the admin panel for retry. Only use deletion for farms whose readings you intend to remove.
