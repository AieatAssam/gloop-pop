# How the App Store pictures and previews were made

Everything shows the real app running in the iOS Simulator (iPhone 18 Pro and iPad Pro 13-inch, iOS 27.3). The boards, score and level progress are made-up sample saves. Sounds in the previews are the app's own, over the game's music track.

Needs macOS with Xcode, Node 24, ffmpeg and Google Chrome (Chrome only lays out the captions). Run in this folder:

1. Build the simulator app with the test hook: `VITE_QA_HOOK=true npm run build:ios` in the repository root, then an `xcodebuild` Release build for `iphonesimulator`. Then `zsh make-app.sh <path to App.app>`. This makes `Shots.app`, a copy with its own ID and `shotdriver.js` added.
2. `export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer` and `export SIM=<simulator id>` (`xcrun simctl list devices`). Only one device may run `Shots.app` at a time, because both would answer the same script.
3. Stills: `P=ph LAUNCH=1 node scenes.mjs` on the iPhone, `P=pad LAUNCH=1 node scenes.mjs` on the iPad. `node scenes.mjs level win` retakes just those. The drag and pop scenes save a few moments; copy the best to `raw/<ph|pad>-hold.png` and `raw/<ph|pad>-pop.png`.
4. Clips: `P=ph node video.mjs`, then `T=midnight P=ph node video.mjs b`. Same with `P=pad`. `zsh scan.sh ph-v-a …` prints the frame rate and any sudden dark frame: retake those. `zsh sync.sh ph-v-a …` prints the flash and beep times that line up picture and sound; put them in `CUTS` in `preview.mjs`.
5. `node stickers.mjs`, `node store.mjs`, `DEVICE=iphone node preview.mjs`, `DEVICE=ipad node preview.mjs`. These write into `../screenshots` and `../video`.
6. Run plain `npm run build:ios` again so no test hook reaches a release build, and `xcrun simctl uninstall $SIM net.aieat.gloop-pop.shots`.

The header and search results images come from `node creative.mjs`. It draws them with the game's own code from `src/render/`, so it needs neither the simulator nor steps 1 to 4. The board on the search image is a made-up position.

Captions are in `store.mjs` and `preview.mjs`. Colours come from `docs/art/palette.json`.
