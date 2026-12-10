# Canopy Relay

A static vertical farm monitor with an administrator console. Serve the repository root over HTTPS or localhost. Open `index.html` for the dashboard and `admin.html` for management. The old editor URL forwards to the admin console.

## Connect Firebase

1. The existing Firebase web configuration is in `assets/config.js`. Create Firestore in that project if necessary.
2. Enable Email/Password authentication and create an administrator account. Create a Firestore document at `admins/<account UID>` using the Firebase console. Its existence grants administrator access. Enable Anonymous authentication for public scanner submissions.
3. Review and publish `firestore.rules` using the Firebase console or run `firebase deploy --only firestore:rules --project the-leaf-doctor` with an authorized Firebase CLI session. Deploying rules replaces the project's active rules. Merge rules for other applications sharing the database first.
4. Add the GitHub Pages host to the Firebase Auth authorized domains. Set the repository's Pages source to GitHub Actions and push to main to run the static deployment workflow. No build step or server credentials are required.
5. Sign in on the admin page, register a farm, and select a plant position to enter its first reading. Public scanning starts disabled. The scanner setting is stored at `settings/scanner`.

## Layout and metrics

Each new farm uses one document in `farms` plus a plant subcollection keyed by V1-P1, V1-P2, and so on. Empty positions exist from the moment a layout is created. Reducing the layout preserves outlying data for later expansion. Only active positions contribute to metrics. Public farms from the earlier schema are shown read-only in one vertical, with their original stages. Legacy kilogram yields have no fruit-count equivalent and are left uncounted.

Overall Farm Score is the rounded arithmetic mean of recorded plant health percentages. Healthy starts at 80, Needs attention at 55, and Critical falls below 55. Mean moisture and total visible fruit count use available readings. A dash means no observations. Zero is a valid reading. The read-only example is explicitly marked Sample farm.

## Private image scanning

A single-use browser worker runs SmolVLM-500M with Transformers.js and WebGPU. First use downloads model weights from Hugging Face and the pinned JS runtime from jsDelivr. A compatible GPU with sufficient memory is required. Weights may be cached. Selected photos and image tensors stay in memory. Closing the dialog or finishing the analysis terminates the worker. The app has no photo upload endpoint or storage integration.

The scan proposes stage, visible tomato count, visible disease symptoms, apparent health, and relative surface wetness. Complete public scans synchronize automatically. Incomplete scans prompt for missing fields. Admin scans populate the form for review before saving. A photo cannot measure substrate moisture or confirm disease. Use measured moisture when available. Counts cover visible tomatoes only. No crop-specific accuracy benchmark has been established.

Public scanning allows authenticated visitors (including anonymous Firebase accounts) to submit validated numeric readings to active positions while enabled. A static client cannot attest that a value originated from a model. Keep public scanning disabled when observations must be administrator-controlled. Concurrent updates to the same plant are detected when saving. Extend the crop renderer registry in `assets/art.js` for additional plant artwork.
