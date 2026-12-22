import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRaster } from './raster.mjs';
import { drawJelly, drawJellyFace } from './jelly.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const defaultOutput = join(root, '..', 'public');
const iosAssets = join(root, '..', 'ios/App/App/Assets.xcassets');

export async function generateIcons(outputDirectory = defaultOutput) {
  const palette = JSON.parse(await readFile(join(root, '..', 'docs/art/palette.json'), 'utf8'));
  await mkdir(outputDirectory, { recursive: true });
  const midnight = palette.theme.midnight;
  const colors = iconColours(palette);
  for (const size of [192, 512]) await writePNG(join(outputDirectory, `icon-${size}.png`), renderAppIcon(size, colors, false));
  await writePNG(join(outputDirectory, 'icon-maskable-512.png'), renderAppIcon(512, colors, true));
  await writePNG(join(outputDirectory, 'apple-touch-icon.png'), renderAppIcon(180, colors, false));
  await writePNG(join(iosAssets, 'AppIcon.appiconset/AppIcon-1024.png'), renderAppIcon(1024, colors, false, true));
  for (const scale of [1, 2, 3]) await writePNG(join(iosAssets, `Splash.imageset/splash@${scale}x.png`), renderSplash(240 * scale, colors));
  await writePNG(join(outputDirectory, 'og.png'), renderOgImage(colors));
  await writeFile(join(outputDirectory, 'favicon.svg'), favicon(colors));
  await writeFile(join(outputDirectory, 'manifest.webmanifest'), `${JSON.stringify({
    name: 'Gloop Pop', short_name: 'Gloop Pop', start_url: '.', scope: '.', display: 'standalone', orientation: 'portrait',
    background_color: midnight.skyTop, theme_color: midnight.skyTop,
    icons: [
      { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: './icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2)}\n`);
}

function renderSplash(size, c) {
  const image = createRaster(size, size);
  // The gloop is 180 pt; the rest of the 240 pt picture lets its glow fade out before the edge.
  drawGloop(image, size / 2, size * .545, size * .75, size * .75, c, 'cherry');
  return image.encodePNG();
}

function iconColours(palette) {
  const midnight = palette.theme.midnight;
  return { sky: midnight.skyTop, skyLow: midnight.skyBottom, ink: palette.face.ink, cherry: palette.flavour.cherry, lemon: palette.flavour.lemon, orange: palette.flavour.orange, blueberry: palette.flavour.blueberry, grape: palette.flavour.grape, bubblegum: palette.flavour.bubblegum, apple: palette.flavour.apple, white: palette.face.eyeWhite, blush: palette.face.blush, mouth: palette.face.mouthInside, tongue: palette.face.tongue, star: palette.theme.midnight.star, haze: palette.theme.midnight.bokehB, gold: palette.ui.gold, topperStem: palette.topper.stem, topperLeaf: palette.topper.leaf, topperLeafDark: palette.topper.leafDark };
}

// Android adaptive icons: the 108 dp foreground is full bleed, but the apple must sit inside the
// 66 dp safe-zone circle (radius 33 dp) so circle and squircle launcher masks never crop it.
// Measured at 0.58 the apple reached 32.2 dp from centre, so 0.54 leaves about 3 dp inside the 33 dp circle.
// spec-note: sized to the circle, not the 66 dp square, because launchers mask to circles and squircles.
export const ANDROID_APPLE_SCALE = .54;
export const ANDROID_APPLE_CENTRE_Y = .531;
const androidDensities = [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]];

export async function generateAndroidForeground(resDirectory = join(root, '..', 'android/app/src/main/res')) {
  const palette = JSON.parse(await readFile(join(root, '..', 'docs/art/palette.json'), 'utf8'));
  const colors = iconColours(palette);
  for (const [density, size] of androidDensities) {
    const directory = join(resDirectory, `mipmap-${density}`);
    await mkdir(directory, { recursive: true });
    await writePNG(join(directory, 'ic_launcher_foreground.png'), renderAdaptiveForeground(size, colors));
  }
}

function renderAdaptiveForeground(size, c) {
  const image = createRaster(size, size);
  paintSky(image, size, c);
  drawGloop(image, size / 2, size * ANDROID_APPLE_CENTRE_Y, size * ANDROID_APPLE_SCALE, size * ANDROID_APPLE_SCALE, c, 'cherry');
  return image.encodePNG();
}

function paintSky(image, size, c) {
  image.linearGradient(0, 0, size, size, [[0,c.sky],[1,c.skyLow]]);
  // A soft light behind the gloop lifts it off the dark sky.
  image.radialGradient(size * .5, size * .54, size * .62, [[0, `${c.haze}40`], [.5, `${c.haze}24`], [1, `${c.haze}00`]]);
  for (const [x, y, r, alpha] of [[.13, .17, .011, 'E6'], [.27, .08, .006, '99'], [.08, .36, .006, '80'], [.83, .12, .008, 'CC'], [.92, .29, .012, 'E6'], [.72, .05, .005, '80'], [.95, .5, .005, '80'], [.4, .15, .005, '80'], [.05, .62, .006, '80']]) image.fillCircle(size * x, size * y, size * r, `${c.star}${alpha}`);
}

function renderAppIcon(size, c, maskable, opaque = false) {
  const image = createRaster(size, size); const safe = maskable ? size * .15 : 0;
  paintSky(image, size, c);
  drawGloop(image, size / 2, size * .56, size - 2 * safe, size - 2 * safe, c, 'cherry');
  return image.encodePNG(opaque);
}

function drawGloop(image, cx, cy, width, height, c, flavour = 'lemon') {
  const bodyWidth = width * .72; const bodyHeight = height * .62; const x = cx - bodyWidth / 2; const y = cy - bodyHeight / 2; const cell = bodyHeight / 2;
  // spec-note: the icons draw the same soft jelly as the game (tools/jelly.mjs). The older flat body with a V-shaped mouth no longer matched it.
  const floor = y + bodyHeight * .99; image.fillShaded(cx - bodyWidth * .7, floor - bodyHeight * .2, bodyWidth * 1.4, bodyHeight * .4, (px, py) => [.03, .01, .1, .6 * Math.exp(-(((px - cx) / (bodyWidth * .4)) ** 4) - ((py - floor) / (bodyHeight * .07)) ** 2)]);
  drawJelly(image, x, y, bodyWidth, bodyHeight, cell, c[flavour], { sag: .035, outline: .05, glow: .3, clear: .2 });
  drawJellyFace(image, cx, cy + bodyHeight * .03, bodyHeight * .9, c, flavour, true);
  drawFlavourTopper(image, cx, y, width, height, c, 'cherry');
}

function renderOgImage(c) {
  const image = createRaster(1200, 630);
  image.linearGradient(0, 0, 1200, 630, [[0,c.sky],[1,c.skyLow]]);
  let seed = 11; const next = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 >>> 0; seed = (seed ^ seed >>> 13) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 60; i += 1) image.fillCircle(next() * 1200, next() * 630, 1 + next() ** 3 * 2, `${c.star}AA`);
  image.radialGradient(880, 400, 380, [[0, `${c.haze}52`], [.5, `${c.haze}20`], [1, `${c.haze}00`]]);
  // Socket tray and separate glossy groups, kept large enough to read in a 64 px preview.
  image.fillRoundRect(52, 80, 492, 492, 36, '#160C2D'); image.fillRoundRect(64, 92, 468, 468, 28, '#3C2466');
  const cell = 51; const gap = 6; const bx = 82; const by = 110;
  for (let row = 0; row < 8; row += 1) for (let col = 0; col < 8; col += 1) {
    const x = bx + col * (cell + gap); const y = by + row * (cell + gap);
    image.fillRoundRect(x, y + 3, cell, cell, 10, '#21143E'); image.fillRoundRect(x + 2, y, cell - 4, cell - 5, 9, '#51317D');
  }
  // Each gloop is one merged jelly body with one face (design §2.2), not a set of loose tiles.
  const span = (n) => n * cell + (n - 1) * gap;
  const boardGloop = (row, col, w, h, flavour) => {
    const colors = c[flavour]; const x = bx + col * (cell + gap); const y = by + row * (cell + gap); const bw = span(w); const bh = span(h); const k = Math.min(w, h);
    drawJelly(image, x - 2, y - 2, bw + 4, bh + 4, cell + gap, colors);
    const f = .78 * k * cell * (k === 1 ? 1.18 : 1); const fx = x + bw / 2; const fy = y + bh / 2 - f * .02; drawJellyFace(image, fx, fy, f, c, flavour);
    drawFlavourTopper(image, fx, y, Math.min(bw, bh * 1.4), bh, c, flavour);
  };
  boardGloop(0, 0, 2, 2, 'cherry'); boardGloop(0, 3, 2, 1, 'grape'); boardGloop(0, 7, 1, 2, 'bubblegum'); boardGloop(2, 5, 2, 2, 'blueberry'); boardGloop(3, 2, 3, 3, 'lemon'); boardGloop(6, 5, 3, 1, 'apple'); boardGloop(7, 0, 2, 1, 'orange');
  drawLogo(image, 880, 132, c);
  drawGloop(image, 855, 423, 325, 325, c, 'cherry');
  return image.encodePNG();
}

function drawFlavourTopper(image, cx, top, width, height, c, flavour) {
  const stemTop = top - height * .08; const stemBase = top + height * .06;
  if (flavour === 'bubblegum') { image.fillCircle(cx, stemTop - height * .025, width * .075, c.bubblegum.light); image.fillCircle(cx - width * .02, stemTop - height * .045, width * .018, '#FFFFFFCC'); return; }
  if (flavour === 'blueberry') {
    const points = []; for (let i = 0; i < 10; i += 1) { const angle = -Math.PI / 2 + i * Math.PI / 5; const radius = width * (i % 2 ? .035 : .075); points.push([cx + Math.cos(angle) * radius, stemTop + Math.sin(angle) * radius]); }
    image.fillPolygon(points, c.blueberry.dark); image.strokeCapsule(cx, stemTop + width * .04, cx, stemBase, width * .022, c.topperStem); return;
  }
  if (flavour === 'lemon') { image.fillPolygon([[cx - width * .045, stemBase - height * .02], [cx, stemTop - height * .01], [cx + width * .045, stemBase - height * .02]], c.lemon.dark); image.fillCircle(cx, stemBase - height * .035, width * .045, c.lemon.dark); image.fillCircle(cx - width * .012, stemBase - height * .05, width * .016, c.lemon.light); return; }
  image.strokeCapsule(cx, stemBase, cx - width * .025, stemTop, width * .035, c.topperStem);
  if (flavour === 'apple') {
    image.fillEllipse(cx - width * .055, stemTop + height * .015, width * .07, height * .035, c.topperLeaf, -.55);
    image.fillEllipse(cx + width * .06, stemTop, width * .065, height * .032, c.topperLeaf, .45);
  } else if (flavour === 'grape') {
    image.strokeCapsule(cx - width * .02, stemTop, cx + width * .07, stemTop - height * .055, width * .02, c.topperLeafDark);
    image.fillCircle(cx + width * .075, stemTop - height * .06, width * .035, c.grape.light);
  } else if (flavour === 'orange') {
    image.fillEllipse(cx - width * .055, stemTop, width * .075, height * .035, c.topperLeaf, -.6);
    image.fillEllipse(cx + width * .055, stemTop + height * .005, width * .075, height * .035, c.topperLeaf, .55);
  } else {
    image.fillEllipse(cx + width * .075, stemTop - height * .015, width * .115, height * .05, c.topperLeafDark, -.35);
    image.fillEllipse(cx + width * .076, stemTop - height * .017, width * .105, height * .04, c.topperLeaf, -.35);
    image.fillEllipse(cx + width * .065, stemTop - height * .03, width * .06, height * .012, '#FFFFFF66', -.35);
    image.strokeCapsule(cx + width * .015, stemTop - height * .015, cx + width * .13, stemTop - height * .02, width * .01, c.topperLeafDark);
  }
}

// Rounded "Gloop Pop" lettering built from capsule strokes (SG §10 logo: each letter a flavour, ink outline).
function drawLogo(image, centreX, base, c) {
  const colours = [c.cherry.base, c.orange.base, c.lemon.base, c.apple.base, c.blueberry.base, c.grape.base, c.bubblegum.base, c.cherry.light];
  const r = 22; const capH = 80; const gap = 16;
  const arc = (cx, cy, radius, a0, a1) => { const segs = []; const steps = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 0.16)); for (let i = 0; i < steps; i += 1) { const t0 = a0 + (a1 - a0) * i / steps; const t1 = a0 + (a1 - a0) * (i + 1) / steps; segs.push([cx + Math.cos(t0) * radius, cy + Math.sin(t0) * radius, cx + Math.cos(t1) * radius, cy + Math.sin(t1) * radius]); } return segs; };
  const glyph = { G: (x) => { const R = 34; const cx = x + R; const cy = base - capH / 2 + 4; return { w: R * 2, segs: [...arc(cx, cy, R, -Math.PI * 0.28, Math.PI * 2 - 0.02 - Math.PI * 0.0), [cx + R, cy, cx + R * 0.3, cy]] }; },
    l: (x) => ({ w: 0, segs: [[x, base - capH, x, base]] }),
    o: (x) => ({ w: r * 2, segs: arc(x + r, base - r, r, 0, Math.PI * 2) }),
    p: (x) => ({ w: r * 2, segs: [[x, base - r * 2, x, base + 26], ...arc(x + r, base - r, r, 0, Math.PI * 2)] }),
    P: (x) => ({ w: 40, segs: [[x, base - capH, x, base], [x, base - capH, x + 18, base - capH], [x, base - 36, x + 18, base - 36], ...arc(x + 18, base - 58, 22, -Math.PI / 2, Math.PI / 2)] }) };
  const word = ['G', 'l', 'o', 'o', 'p', ' ', 'P', 'o', 'p'];
  const measure = word.reduce((sum, ch) => sum + (ch === ' ' ? 26 : glyph[ch](0).w + gap), -gap);
  let x = centreX - measure / 2; let colour = 0; const drawn = [];
  for (const ch of word) { if (ch === ' ') { x += 26; continue; } const g = glyph[ch](x); drawn.push([g.segs, colours[colour % colours.length]]); colour += 1; x += g.w + gap; }
  for (const [segs] of drawn) for (const [x1, y1, x2, y2] of segs) image.strokeCapsule(x1, y1 + 4, x2, y2 + 4, 34, c.ink);
  for (const [segs] of drawn) for (const [x1, y1, x2, y2] of segs) image.strokeCapsule(x1, y1, x2, y2, 32, c.ink);
  for (const [segs, col] of drawn) for (const [x1, y1, x2, y2] of segs) image.strokeCapsule(x1, y1, x2, y2, 20, col);
}

function favicon(c) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="j" x2="0" y2="1"><stop stop-color="${c.cherry.base}"/><stop offset=".48" stop-color="${c.cherry.base}"/><stop offset="1" stop-color="${c.cherry.light}"/></linearGradient><linearGradient id="b" x2="0" y2="1"><stop stop-color="${c.sky}"/><stop offset="1" stop-color="${c.skyLow}"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#b)"/><path d="M31 21c1-7 7-10 12-9-1 6-5 10-12 10" fill="${c.topperLeaf}"/><path d="M30 25c0-8 4-11 7-14" fill="none" stroke="${c.topperStem}" stroke-width="3" stroke-linecap="round"/><rect x="11" y="20" width="42" height="34" rx="13" fill="${c.cherry.outline}"/><rect x="13" y="18" width="38" height="34" rx="12" fill="url(#j)"/><ellipse cx="26" cy="24" rx="9" ry="3" fill="#ffffff99"/><ellipse cx="25" cy="35" rx="3" ry="4" fill="${c.ink}"/><ellipse cx="39" cy="35" rx="3" ry="4" fill="${c.ink}"/><circle cx="24.2" cy="33.5" r="1.3" fill="${c.white}"/><circle cx="38.2" cy="33.5" r="1.3" fill="${c.white}"/><path d="M27.5 41h9q0 6-4.5 6t-4.5-6z" fill="${c.mouth}" stroke="${c.ink}" stroke-width="1" stroke-linejoin="round"/></svg>`;
}

async function writePNG(path, bytes) { await writeFile(path, bytes); }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await generateIcons();
  await generateAndroidForeground();
}
