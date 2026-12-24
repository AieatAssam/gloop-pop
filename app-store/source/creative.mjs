/* global document */
// Draws the App Store header and search results images with the game's own drawing code, larger than any screen.
// Run: node creative.mjs [header|search-results]. Sizes and safe areas: App Store Connect Help, "Creative assets specifications".
import { mkdirSync, writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { build } from 'vite'; import { open } from './chrome.mjs';
const S = new URL('.', import.meta.url).pathname; const REPO = new URL('../..', import.meta.url).pathname; const OUT = process.env.OUT ?? S + '../creative';
const FILES = ['render/background.ts', 'render/gloopRenderer.ts', 'core/gloops.ts', 'render/boardView.ts', 'render/layout.ts'];
/** The game's drawing code as one script. Jelly textures get four times the detail, because the characters are drawn far larger than on a phone. The header also leaves out the faint cell lines. */
async function drawingCode(lines) {
  const swap = (code, from, to) => { if (!code.includes(from)) throw new Error('jellyTexture.ts changed: ' + from); return code.replace(from, to); };
  const result = await build({ configFile: false, root: REPO, logLevel: 'error', build: { write: false, minify: false, lib: { entry: 'art-entry', formats: ['iife'], name: 'Art' } }, plugins: [{ name: 'art', enforce: 'pre',
    resolveId: (id) => (id.endsWith('art-entry') ? '\0art' : null), load: (id) => (id === '\0art' ? FILES.map((f) => `export * from ${JSON.stringify(REPO + 'src/' + f)};`).join('\n') : null),
    transform: (code, id) => { if (!id.endsWith('jellyTexture.ts')) return null; const sharp = swap(code, 'TEXEL = 42', 'TEXEL = 168'); return lines ? sharp : swap(sharp, '* 0.085', '* 0'); } }] });
  return [result].flat()[0].output[0].code;
}
mkdirSync(OUT, { recursive: true });

/** Runs in the page. `w` and `h` are the picture in points; it is drawn at two pixels per point. */
async function paint(kind, w, h) {
  const { paintThemeScene, drawGloop, drawPiece, drawGloopTopper, components, createBoardView, computeLayout } = globalThis.Art;
  const canvas = document.createElement('canvas'); canvas.width = w * 2; canvas.height = h * 2; const ctx = canvas.getContext('2d', { alpha: false }); ctx.scale(2, 2);
  const F = { a: 1, o: 2, l: 3, g: 4, b: 5, p: 6, k: 7 };
  const gloops = (rows) => { const board = new Array(64).fill(0); rows.forEach((row, r) => [...row].forEach((v, c) => { board[r * 8 + c] = F[v] ?? 0; })); return components(board); };
  /** A soft dark pool under something standing on, or hanging above, a surface. */
  const shadow = (x, y, rx, ry, alpha) => { ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); const g = ctx.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx); g.addColorStop(0, `rgb(0 0 0 / ${alpha})`); g.addColorStop(1, 'rgb(0 0 0 / 0)'); ctx.fillStyle = g; ctx.fillRect(-rx, -rx, rx * 2, rx * 2); ctx.restore(); };
  if (kind === 'header') {
    const u = 1.55; const floor = 604; const c = 114;
    paintThemeScene(ctx, 'midnight', { width: w, height: h, base: floor - 62, u, portrait: false, lightX: w * 0.79 }, 104, 56);
    // Rows, x in cells from the middle, height above the counter in cells, face, tilt in degrees.
    const cast = [
      [['ggg', 'ggg', 'ggg'], -1.5, 0, 'grin', 0],
      [['aa', 'aa'], -3.53, 0, 'happy', 0], [['ll'], -3.6, 2.02, 'idle', -4], [['b.', 'bb', 'bb'], -5.56, 0, 'idle', 0], [['ooo'], -8.59, 0, 'happy', 0], [['pp', 'pp'], -8, 1.02, 'idle', 3],
      [['kk', 'kk'], 1.53, 0, 'happy', 0], [['.p', 'pp', 'pp'], 3.56, 0, 'idle', 0], [['aaa'], 5.59, 0, 'idle', 0], [['ll', 'll'], 6, 1.34, 'happy', 9],
    ];
    const draw = (part) => { for (const [rows, x, up, face, tilt] of cast) { const cols = Math.max(...rows.map((r) => r.length)); for (const g of gloops(rows)) { ctx.save(); ctx.translate(w / 2 + (x + cols / 2) * c, floor - up * c); ctx.rotate(tilt * Math.PI / 180); const at = [g, c, -cols * c / 2, -rows.length * c, 400]; if (part === 'topper') drawGloopTopper(ctx, ...at); else drawGloop(ctx, ...at, face, 1, false, undefined, false); ctx.restore(); } } };
    // The counter is polished: a faint mirror image that fades out downwards.
    const mirror = document.createElement('canvas'); mirror.width = w * 2; mirror.height = h * 2; const clean = document.createElement('canvas'); clean.width = w * 2; clean.height = h * 2; clean.getContext('2d').drawImage(canvas, 0, 0);
    ctx.save(); ctx.translate(0, floor * 2 + 4); ctx.scale(1, -1); draw('body'); ctx.restore();
    const m = mirror.getContext('2d'); m.scale(2, 2); m.drawImage(canvas, 0, 0, w, h); m.globalCompositeOperation = 'destination-in'; const fade = m.createLinearGradient(0, floor, 0, floor + 150); fade.addColorStop(0, 'rgb(0 0 0 / .34)'); fade.addColorStop(1, 'rgb(0 0 0 / 0)'); m.fillStyle = fade; m.fillRect(0, 0, w, h);
    ctx.drawImage(clean, 0, 0, w, h); ctx.save(); ctx.beginPath(); ctx.rect(0, floor, w, h); ctx.clip(); ctx.drawImage(mirror, 0, 0, w, h); ctx.restore();
    for (const [rows, x, up] of cast) if (!up) { const cols = Math.max(...rows.map((r) => r.length)); shadow(w / 2 + (x + cols / 2) * c, floor + 2, cols * c * 0.62, 20, 0.6); }
    draw('body'); draw('topper');
  } else {
    const c = 142; const size = c * 8; const x = (w - size) / 2; const y = 74;
    paintThemeScene(ctx, 'midnight', { width: w, height: h, base: 860, u: 2.1, portrait: false, lightX: w * 0.93 }, 120, 70);
    const rows = ['........', '........', 'pp....kk', 'p.....kk', 'gggg..ll', 'gggg..ll', 'bbgg.ooo', 'bbb.aaoo'];
    const away = { x: 0, y: 9000, width: 900, height: 200 }; const layout = { ...computeLayout(w, h), column: away, score: away, topBar: away, goalStrip: away, board: { x, y, width: size, height: size }, cellSize: c, tray: away, bottom: away, combo: away };
    const state = { v: 1, mode: 'classic', seed: 'shots', rng: { a: 1, b: 2, c: 3, d: 4 }, board: rows.join('').split('').map((v) => F[v] ?? 0), tray: [null, null, null], traysDealt: 20, score: 0, combo: 2, fuse: 2, bestCombo: 4, stage: 6, linesCleared: 30, rescue: { charge: 6, ready: false, used: false }, status: 'playing', moves: 60, stats: {} };
    createBoardView().draw(ctx, layout, state, 400);
    const square = [[0, 0], [0, 1], [1, 0], [1, 1]];
    drawPiece(ctx, F.g, square, c, x + 4 * c, y + 4 * c, 400, 'idle', 0.5);
    const lift = 1.14; const hx = x + 5 * c; const hy = y + 3.02 * c; shadow(hx + 6, hy + c * 1.16, c * 1.1, 44, 0.42);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(7 * Math.PI / 180); ctx.scale(lift, lift); drawPiece(ctx, F.g, square, c, -c, -c, 400, 'grin'); ctx.restore();
  }
  return canvas.toDataURL('image/png');
}
const c = await open({ url: 'about:blank', width: 800, height: 600, dpr: 2, touch: false });
for (const [name, w, h] of [['header', 1920, 823], ['search-results', 1920, 1280]]) { if (process.argv[2] && process.argv[2] !== name) continue;
  const code = await drawingCode(name !== 'header'); const r = await c.send('Runtime.evaluate', { expression: `(0, eval)(${JSON.stringify(code + ';globalThis.Art = Art;')}); (${paint})(${JSON.stringify(name)}, ${w}, ${h})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception));
  writeFileSync(S + 'tmp-creative.png', Buffer.from(r.result.value.split(',')[1], 'base64')); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', S + 'tmp-creative.png', '-pix_fmt', 'rgb24', `${OUT}/${name}.png`]); console.log(name); }
c.close(); process.exit(0);
