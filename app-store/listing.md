# App Store listing: Gloop Pop

Copy-paste source for App Store Connect. Limits are Apple's, checked 23 December 2026. Wording follows `docs/design.md` §1 and the AGENTS.md text rules (plain words, no hype). Do not name other games or other phone platforms in the listing.

## Name (max 30)

```
Gloop Pop
```

## Subtitle (max 30)

```
Jelly block puzzle
```

## Promotional text (max 170, can change without a new version)

```
Drag jelly blocks to fill rows. Same colours join up and pop all at once. 120 Adventure levels, a new Daily board every day, and no ads.
```

## Description (max 4000)

```
Drag jelly blocks onto the board to fill rows, and when same-colour jellies touch they join into one big gloop that pops all at once.

HOW TO PLAY
• Drag a piece from the tray onto the 8×8 board.
• Fill a row or a column to clear it.
• Jellies of the same flavour stick together into one gloop with one face.
• Clear a line through any part of a gloop and the whole gloop pops.
• Build a giant gloop, then pop it for a Big Pop, Huge Pop or Mega Pop.
• No timer and no rotation. Plan with the three pieces you can see.

MODES
• Classic: endless. How long can you last?
• Daily: the same board for everyone today.
• Adventure: 120 levels with goals. Win up to 3 stars.
• Zen: no game over. Relax and pop.
• Expert: bigger pieces, all 7 flavours, no rescue.

MORE TO DO
• Daily missions and a weekly goal.
• Achievements, levels and themes to unlock.
• Combos with rising sound, and vibration on iPhone.

PLAYS OFFLINE
• No account, no ads, no in-app purchases.
• Your progress is saved on your device.
```

## Keywords (max 100 bytes, no spaces)

Words already in the name and subtitle are left out, because Apple searches those too.

```
blocks,brain,casual,relax,offline,daily,rows,lines,grid,zen,combo,levels,merge,cute,squishy,logic
```

## Links and rights

- Support URL (required): https://aieatassam.github.io/gloop-pop/support.html (page source: `public/support.html`, published with the web build)
  Contact is through GitHub issues. Apple says the page "must lead to actual contact information", so if App Review objects, add an email address to it.
- Marketing URL: https://aieatassam.github.io/gloop-pop/
- Privacy policy URL: https://aieatassam.github.io/gloop-pop/privacy.html
- Copyright (required): `2026 ` followed by the name of the person or company that owns the app. Apple adds the © itself.

## Category and price

- Primary category: **Games** → **Puzzle**. Second games subcategory: **Casual**.
- In-app purchases: none. Do not choose the Kids category unless you want its extra review rules.

## Pictures and videos

| Asset | Files | Size |
|---|---|---|
| App icon | `graphics/icon-1024.png` | 1024×1024, no transparency. The app already contains it; this is a spare copy |
| iPhone, large display (6 pictures) | `screenshots/iphone-large/` | 1320×2868 |
| iPhone, medium display (6 pictures) | `screenshots/iphone-medium/` | 1206×2622 |
| iPad 13-inch (6 pictures) | `screenshots/ipad-13/` | 2064×2752 |
| Header | `creative/header.png` | 3840×1646 |
| Search results | `creative/search-results.png` | 3840×2560 |
| iPhone preview | `video/iphone-preview.mp4` | 886×1920, 26.5 s |
| iPad preview | `video/ipad-preview.mp4` | 1200×1600, 26.5 s |

Upload the pictures in number order. The iPad set is required because the app runs on iPad. App Store Connect picks the preview's cover picture at 5 seconds, which shows the Mega Pop. `source/README.md` says how to retake everything after a visual change.

The header and search results images are optional and show on iOS and iPadOS 27 or later. Upload them on the **Header and Search Results** tab under Product Page Information, then check the crops with **Preview**. Apple may crop the edges, so the main characters stay in the middle. Neither has text, so they work in every language.

## App Privacy

**Data Not Collected.** The app has no accounts, ads, analytics or tracking, and makes no network requests for gameplay. This matches `PrivacyInfo.xcprivacy`.

## Age rating questionnaire

Expected rating: **4+**.

- Parental controls, age checks: no. (Links that leave the app ask an adult question, but nothing in the app is limited by age.)
- Web access, user-made content, messaging or chat, social features, ads: no. Sharing a score uses the system share sheet, only when the player taps Share.
- Violence, sexual content, strong language, horror, alcohol, tobacco, drugs, medical or wellness content: none.
- Gambling, simulated gambling, contests, loot boxes: none. Coins are earned by playing and cannot be bought.

## App Review information

- Sign-in required: no.
- Contact name, phone and email: set in App Store Connect. Do not write them here, because this repository is public.
- Notes:

```
No account or sign-in is needed. The game works fully offline. The first launch opens a short tutorial, which can be skipped. Classic and Daily are open from the start. Adventure opens at player level 2, Zen at level 3 and Expert at level 8; players level up by playing any mode.

There are no purchases and no ads. Coins are earned by playing and cannot be bought. Links in Settings, Credits ask a multiplication question before opening Safari.
```

## Version release notes

The first version has no "What's New" field. From the second version on, write one or two plain sentences there.
