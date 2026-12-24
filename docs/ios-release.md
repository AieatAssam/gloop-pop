# iOS build and release

Gloop Pop's iOS app wraps the same Vite client in Capacitor, like the Android app (`docs/android-release.md`). The web build stays at `/gloop-pop/`; iOS uses `vite build --base=/`.

## Requirements

- macOS with Xcode 27 or newer, and Node.js 24 or newer.
- Capacitor 9.2.0. Minimum iOS version 16.0. Native packages come through Swift Package Manager; CocoaPods is not used.
- If `xcodebuild` says it needs Xcode, either run `sudo xcode-select -s /Applications/Xcode.app` once or prefix commands with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.

## Build and open

```sh
npm ci
npm run build:ios
npm run open:ios
```

Always run `npm run build:ios` before building in Xcode. `npm run check` and `npm run build` leave a `/gloop-pop/` bundle in `dist/`, which shows a blank screen inside the app if it gets synced.

Do not build from a folder synced by iCloud Drive (Desktop or Documents). iCloud adds copies such as `AppPlugin 2.swift` to `node_modules`, and the build then fails with "invalid redeclaration". Keep the clone somewhere like `~/Developer`. If it happens, delete `node_modules` and run `npm ci`.

`VITE_SITE_URL` must be set (`.env`), because shared scores link to it.

Command-line archive. Keep build output outside the repository: iCloud adds file attributes that break code signing.

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath ~/Library/Developer/Xcode/Archives/GloopPop.xcarchive \
  MARKETING_VERSION=2026.12.21 CURRENT_PROJECT_VERSION=26122101 archive
```

Then use Xcode → Window → Organizer → Distribute App.

## TestFlight from GitHub Actions (`.github/workflows/ios-testflight.yml`)

Each push to `main` that changes the app runs the full check, builds, signs and uploads to App Store Connect. Actions → iOS TestFlight → Run workflow does the same by hand. Without the secrets the job says so and does nothing. Numbers follow STRATA 2062: the version is today's date in UTC (`2026.12.24`) and the build number is `YYMMDDNN` (`26122401`), where `NN` restarts at 01 each day. Each build reserves its number with a tag such as `ios-v2026.12.24.1`. For a build uploaded by hand, use a number no tag has taken and add its tag, or the next automatic upload may repeat it. Apple needs some minutes to process a build before it shows in TestFlight.

The setup and secret names are the same as in the cyber-race repository. Both apps are on the same team, so everything except the profile can be reused. GitHub cannot copy secrets between repositories, so set them again under Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `APPLE_CERTS_P12` | The Apple Distribution certificate with its private key as a `.p12`, base64. Same as cyber-race |
| `APPLE_CERTS_PASSWORD` | Password of that `.p12`. Same as cyber-race |
| `APPLE_IOS_PROFILE` | **New:** App Store Connect provisioning profile for `net.aieat.gloop-pop`, base64 |
| `ASC_KEY_P8` | The whole text of the App Store Connect API key. Same as cyber-race |
| `ASC_KEY_ID` | The key's ID. Same as cyber-race |
| `ASC_ISSUER_ID` | The issuer ID. Same as cyber-race |

To make the profile: developer.apple.com → Certificates, Identifiers & Profiles → Profiles → + → App Store Connect, pick `net.aieat.gloop-pop` and the Apple Distribution certificate that is in the `.p12`, then download it. Profiles last a year.

The app record must exist in App Store Connect before the first upload. In TestFlight, create an internal group with automatic distribution, so testers get each build without extra steps.

## App configuration

| Setting | Value |
|---|---|
| Bundle ID | `net.aieat.gloop-pop` (Apple does not allow the underscore in the Android ID). Permanent once an app record exists |
| Team | `2V62NW5UT6` |
| Devices | iPhone portrait; iPad in every orientation |
| Version | `MARKETING_VERSION` takes at most three numbers: `YYYY.M.D`, no leading zeros. `CURRENT_PROJECT_VERSION` is `YYMMDDNN` and must rise for each upload. Android keeps its own `YYYYMMDDNN` codes, because Google Play refuses a code lower than one already uploaded |
| Encryption | `ITSAppUsesNonExemptEncryption` is `false` |
| Photos | `NSPhotoLibraryAddUsageDescription` covers "Save Image" in the share sheet |
| Privacy manifest | `PrivacyInfo.xcprivacy`: no tracking, no collected data |

Native code in `ios/App/App/`:

- `GloopSharePlugin.swift`: share sheet and external links, same contract as `GloopSharePlugin.java`.
- `GloopHapticsPlugin.swift`: plays the `navigator.vibrate` patterns with Core Haptics. The vibration switch is hidden on devices without a haptic engine, such as iPads.
- `GloopBackupPlugin.swift`: keeps a second copy of the save in Application Support, because iOS may clear a web view's `localStorage`. It is only used when `localStorage` has no save.
- `CapacitorView.swift`: registers both plugins.

The app icon and launch image are drawn by `npm run gen:icons`.

Saves live in the web view's local storage and are removed with the app.

## Device checks before each release

- The app opens in portrait on iPhone and rotates on iPad.
- Top and bottom controls are clear of the camera cutout and home indicator. Dragging a tray piece does not trigger the home gesture.
- Finish the tutorial, clear a line, open and close each panel, finish a game.
- Vibration, sound, the silent switch, and sound after a phone call or a trip to the background.
- Share a score as text and picture, including Save Image. On iPad the share sheet opens as a popover.
- Settings → Credits links ask the adult question, then open Safari.
- Kill and reopen the app: the run and the settings are still there. Repeat in airplane mode.

## App Store Connect checklist

- [ ] Register the bundle ID and create the app record.
- [ ] Upload the archive, then test it in TestFlight on a real iPhone.
- [ ] Upload the pictures and previews from `app-store/` (large and medium iPhone, iPad 13-inch). Check the current sizes in App Store Connect Help.
- [ ] App Privacy: **Data Not Collected**.
- [ ] Age rating questionnaire: no to every content question. Do not pick the Kids category unless you want its extra review rules.
- [ ] Publish the privacy and support pages (merge to `main`) before submitting.
- [ ] Add a contact for App Review. No sign-in is needed.

## Listing text, pictures and previews

Everything for App Store Connect is in [`app-store/listing.md`](../app-store/listing.md): text, privacy and age rating answers, review notes, pictures and preview videos.
