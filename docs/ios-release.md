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
  MARKETING_VERSION=2026.12.21 CURRENT_PROJECT_VERSION=1 archive
```

Then use Xcode → Window → Organizer → Distribute App.

## App configuration

| Setting | Value |
|---|---|
| Bundle ID | `net.aieat.gloop-pop` (Apple does not allow the underscore in the Android ID). Permanent once an app record exists |
| Team | `2V62NW5UT6` |
| Devices | iPhone portrait; iPad in every orientation |
| Version | `MARKETING_VERSION` takes at most three numbers: `YYYY.M.D`, no leading zeros. The `N` of Android's `YYYY.MM.DD.N` goes in `CURRENT_PROJECT_VERSION`, which must rise for each upload of the same version |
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
- [ ] Upload screenshots (iPhone 6.9-inch and iPad 13-inch). Check the current sizes in App Store Connect Help.
- [ ] App Privacy: **Data Not Collected**.
- [ ] Age rating questionnaire: no to every content question. Do not pick the Kids category unless you want its extra review rules.
- [ ] Publish the updated privacy page (merge to `main`) before submitting.
- [ ] Add a contact for App Review. No sign-in is needed.

## Listing text

- Name: `Gloop Pop`
- Subtitle (max 30): `Jelly block puzzle`
- Category: Games → Puzzle
- Keywords (max 100): `jelly,block,puzzle,blocks,daily,offline,casual,relax,rows,grid,zen,combo,levels`
- Support URL: https://github.com/AieatAssam/gloop-pop/issues
- Marketing URL: https://aieatassam.github.io/gloop-pop/
- Privacy policy URL: https://aieatassam.github.io/gloop-pop/privacy.html
- Description: use the full description in `play-store/listing.md`.
