// Lays the captures out as store pictures: a plain caption above the real screen.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { open } from './chrome.mjs';
const S = new URL('.', import.meta.url).pathname; const REPO = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''); const OUT = process.env.OUT ?? REPO + '/app-store/screenshots'; const p = JSON.parse(readFileSync(REPO + '/docs/art/palette.json')); const m = p.theme.midnight, sun = p.theme.sunset;
const b64 = (f, t) => `url(data:${t};base64,${readFileSync(f).toString('base64')})`; const font = b64(REPO + '/node_modules/@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2', 'font/woff2');
const SCENES = [
  ['01-same-colours-join', 'hold', 'Same colours join<br>into one big gloop', p.flavour.grape.dark, m.skyTop, 'apple', 'left'],
  ['02-huge-pop', 'pop', 'Fill a row,<br>pop the whole gloop', p.flavour.bubblegum.dark, m.skyTop, 'lemon', 'right'],
  ['03-adventure-map', 'map', '120 Adventure levels<br>with goals', p.flavour.blueberry.dark, m.skyTop, 'grape', 'left'],
  ['04-level-complete', 'win', 'Win up to 3 stars<br>on every level', p.flavour.apple.dark, m.skyTop, 'orange', 'right'],
  ['05-modes', 'home', 'Classic, Daily,<br>Zen and Expert', p.flavour.orange.dark, m.skyTop, 'blueberry', 'left'],
  ['06-themes', 'sunset', 'Unlock themes<br>as you play', sun.skyBottom, sun.skyTop, 'cherry', 'right'],
];
const SIZES = { 'iphone-large': ['ph', 1320, 2868, .845], 'iphone-medium': ['ph', 1206, 2622, .845], 'ipad-13': ['pad', 2064, 2752, .83] };
const only = process.argv.slice(2); const c = await open({ url: 'about:blank', width: 1320, height: 2868, dpr: 1, touch: false });
for (const [dir, [dev, W, H, k]] of Object.entries(SIZES)) { if (process.env.SIZE && process.env.SIZE !== dir) continue; mkdirSync(`${OUT}/${dir}`, { recursive: true }); await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  for (const [name, shot, text, top, low, flavour, side] of SCENES) { if (only.length && !only.includes(name)) continue;
    const u = W / 100; const sw = Math.round(W * k); const sh = dev === 'ph' ? sw * 2622 / 1206 : sw * 2752 / 2064; const cap = H - sh - u * 5.2; const pad = dev === 'pad'; const fs = pad ? u * 5.6 : u * 8.6; const st = pad ? u * 15 : u * 21;
    const words = text.replace('<br>', pad ? '<br>' : '<br>');
    writeFileSync(S + 'store-' + dir + '.html', `<meta charset=utf8><style>@font-face{font-family:B;src:${font}}*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:radial-gradient(ellipse 90% 34% at 50% 6%,${top},${top}00),linear-gradient(${low},${m.skyTop})}
      h1{position:absolute;left:0;right:0;top:0;height:${cap}px;display:flex;align-items:center;justify-content:center;text-align:center;font:800 ${fs}px/1.06 B;color:${p.ui.textPrimary};letter-spacing:-.01em}
      .s{position:absolute;left:${(W - sw) / 2}px;top:${cap}px;width:${sw}px;height:${sh}px;border-radius:${pad ? u * 3 : u * 9}px;overflow:hidden;box-shadow:0 0 0 ${u * .7}px ${p.ui.panelBorder},0 ${u * 2}px ${u * 7}px ${p.ui.panelSolid}}.s img{width:100%;height:100%;display:block}
      .c{position:absolute;width:${st}px;${side}:${pad ? u * 1.2 : -u * 3.2}px;top:${cap - st * (pad ? .86 : .5)}px;transform:rotate(${side === 'left' ? -9 : 9}deg)}</style><h1><span>${words}</span></h1><div class=s><img src="raw/${dev}-${shot}.png"></div><img class=c src="st-${flavour}.png">`);
    await c.goto('file://' + S + 'store-' + dir + '.html'); await new Promise((r) => setTimeout(r, 150)); await c.send('Runtime.evaluate', { expression: 'Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]).then(()=>1)', awaitPromise: true });
    await c.shot(S + 'tmp-' + dir + '.png'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', S + 'tmp-' + dir + '.png', '-pix_fmt', 'rgb24', `${OUT}/${dir}/${name}.png`]); } }
c.close(); process.exit(0);
