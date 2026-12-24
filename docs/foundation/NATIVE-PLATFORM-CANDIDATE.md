# Native platform and dedicated extractor qualification candidate

2026-12-24 IST. This batch is a **local preview candidate**, not the production native architecture acceptance. Electron + React and React Native remain the platform choices. Expo is a staged React Native build tool candidate (not a new locked architecture decision). No Docker dependency, no generic extraction fallback, and no change to approved production API/authentication contracts.

## Run on Windows (two PowerShell terminals)

Terminal 1, repository root:

```powershell
npm ci
$env:UDM_NATIVE_PREVIEW = '1'
npm run preview
```

For persistent jobs, replace `npm run preview` with `npm run local:start` after configuring the previously documented native PostgreSQL and Redis prerequisite. The clients expect port 4173. Copy the terminal pairing code to **one** client (desktop, mobile, or browser); restart the service to pair another. Native pairing defaults to disabled and is deliberately separate from browser sessions.

Terminal 2, desktop:

```powershell
npm ci --prefix apps/desktop/runtime --workspaces=false --ignore-scripts
npm run --prefix apps/desktop/runtime package:dir
& ".\apps\desktop\runtime\release\win-unpacked\UDM Preview.exe"
```

If the executable has the package name rather than the product name, list the executables in the folder and launch the UDM executable. Paste `https://demo.udm.example/watch/sample` or use **Use included sample**, inspect, select a real 480p, 720p or 1080p fixture, wait for job completion, then **Save to device**. Choose a new destination filename; existing files are never overwritten. The preview does not bundle the service. On Linux the unpacked executable is `release/linux-unpacked/udm-desktop-preview`. Use the normal OS sandbox; never pass --no-sandbox. GUI execution requires a supported desktop session and Electron runtime libraries.

## Android and iOS

Install native platform prerequisites for Expo/React Native: Android Studio SDK and adb on Android; Xcode on macOS for iOS. A development build is required for the custom Android network policy (Expo Go is not qualification).

```powershell
npm ci --prefix apps/mobile/runtime --workspaces=false --ignore-scripts
npm run --prefix apps/mobile/runtime export:verify
adb reverse tcp:4173 tcp:4173
npm run --prefix apps/mobile/runtime android
```

Connect an authorized emulator/device over adb and keep the backend loopback-only. The reverse mapping is a development-only bridge. On a Mac with the local service running and an iOS simulator, run `npm run --prefix apps/mobile/runtime ios`. Physical iOS and remote devices require the separately authorized HTTPS service; no LAN/public bind, tunnel, global cleartext exception or production auth workaround. The Android generated manifest uses a dedicated loopback-only HTTP policy. iOS has a local-network ATS exception; no production network qualification claim.

Choose the result in the native client, use **Export verified MP4**, and select an OS share destination. The app verifies the entire byte length and digest before opening the share sheet. Sharing does not establish that the receiving application saved the file. Export cache is private and can be cleared explicitly; failed partials are removed. Transfers are foreground-only, capped at 32 MiB per export and cancelled on background; OS process death/storage cleanup and real share-sheet behavior still require device tests.

## Dedicated source expansion

TILvids is a separate registered extractor for canonical `https://tilvids.com/videos/watch/<v4-UUID>` page URLs. It reads the instance's documented PeerTube REST API. The exact page and exact same-origin progressive MP4 media URLs must be operator-approved in `UDM_PREVIEW_SITES`. Only public, published, local, non-live entries with explicit download permission are accepted. Re-check permission before acquisition and keep byte-probed resolution and immutable digest validation. Short /w/ links, HLS-only instances, federated files, tokenized URLs, arbitrary PeerTube hosts and non-permitted downloads are not supported. Existing Framatube, NASA and Archive policies remain separate.

For a source you own or are authorized to download, fill in the actual canonical page and its corresponding permitted progressive file (the placeholder values are not runnable):

```powershell
$env:UDM_PREVIEW_SITES = '[{"url":"https://tilvids.com/videos/watch/REPLACE_UUID","mediaUrls":["https://tilvids.com/static/webseed/REPLACE_FILE.mp4"]}]'
$env:UDM_QUALIFY_URL = 'https://tilvids.com/videos/watch/REPLACE_UUID'
npm run source:qualify
```

Use the existing qualification output (route, measured variants, downloaded byte length and SHA-256); temporary file cleanup is automatic. No actual live public source was downloaded by this batch. Tests use controlled API shapes and original fixture bytes. Website support may change and must not be marked qualified without a real authorized download.

## Security and packaging gates

- Native namespace is flag-gated, exact loopback peer/Host only, no browser Origin, Fetch-Site or cookie, one-time code, bounded pairing attempts, memory-only 256-bit bearer with fixed one-hour lifetime, no refresh/persistence/URL credentials. The service must restart for a new pair. Existing browser cookie and origin checks remain intact. This is not the production access/refresh protocol.
- Shared transport restricts requests to fixed local API paths, rejects redirects, caps JSON responses, supplies idempotency keys, verifies complete asset headers/length/ETag/SHA-256 and aborts on mismatch. Desktop validates the renderer sender/frame, uses sandbox/context isolation/no Node integration, rejects renderer network, navigation, windows and permissions; native dialogs alone choose destinations. Exclusive same-directory staging and hard-link publication prevent overwrites. Unsupported filesystems fail closed. Mobile runs a foreground bounded private-file export without broad storage permission.
- Isolated pinned lockfiles plus npm audit, scoped patched packaging dependencies, local renderer/Android/iOS bundle checks, unpacked Linux/Windows candidate CI, manual non-publishing desktop installer matrix and SHA-256 artifact manifest. These are explicitly unsigned previews; no upload to stores or release endpoints. Generated native projects, dist, release outputs and staged SDK are ignored. Not all build tool overrides have cross-host compatibility evidence yet.
- Real Android/iOS install/runtime tests, Windows/macOS device save, full production scoped authentication, keychain, TLS, remote service deployment, device background transfers, lifecycle, signing/notarization, installer and store qualification, SBOM/provenance and security review are **open release gates**. Do not promote existing CR/AR/VER or claim production security.

Local regression evidence: root types/architecture/lint, 292 unit tests, per-file coverage floors, preview protocol suite including native pairing, 3 verified MP4 variants and device sink/no overwrite, Electron renderer bundle and Linux unpacked candidate, Android and iOS JavaScript/Hermes bundle export. Both isolated dependency audits returned zero known findings against the registry at qualification time. CI on the final commit and actual device/public-source tests remain independently required.

Additional local evidence: unsigned Linux x64 AppImage `UDM Preview-0.1.0.AppImage` built successfully (127,577,413 bytes; SHA-256 `7073336cf851cb98ac6cc974e370c9c18f4bd882dfb3ad80b07e3607ce6505e0`). The installer and checksum manifest are generated local artifacts, not committed or distributed. Android no-install prebuild generated the exact loopback-only network security XML and manifest reference. This is not Android APK compilation or GUI/device execution. Desktop preview uses the default Electron icon; product branding and desktop window association remain release polish.
