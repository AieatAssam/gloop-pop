// The game's jelly shading (src/render/jellyTexture.ts) for the pictures made outside the browser: app icons, launch image and share image.
const CORNER = 0.62; const ROUND = 0.52; const POWER = 2.5; const EDGE = 0.012;
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

/** One soft body in the box x, y, w, h. `cell` is the size of one board cell, so the rim, shine and glow keep the game's proportions. */
export function drawJelly(image, x, y, w, h, cell, colours, { sag = 0, glow = 0.42, outline = 0.05, clear = 0.46 } = {}) {
  const halfW = w / cell / 2; const halfH = h / cell / 2; const corner = Math.min(CORNER, halfW, halfH); const cx = x + w / 2; const cy = y + h / 2;
  const light = rgb(colours.light); const base = rgb(colours.base); const dark = rgb(colours.dark); const shine = rgb(colours.glow); const ink = rgb(colours.outline);
  // Distance in cells to the outline, negative outside. `sag` widens the foot and narrows the top, like jelly settling under its own weight.
  const distance = (u, v) => {
    const wide = 1 + sag * v / halfH; const qx = Math.max(0, corner - (halfW - Math.abs(u) / wide)); const qy = Math.max(0, corner - (halfH - Math.abs(v)));
    return corner - (qx ** POWER + qy ** POWER) ** (1 / POWER);
  };
  const reach = cell * 0.75;
  image.fillShaded(x - reach, y - reach, w + reach * 2, h + reach * 2, (px, py) => {
    const u = (px - cx) / cell; const v = (py - cy) / cell; const d = distance(u, v);
    if (d < 0) return [...shine, glow * Math.exp(-((d / 0.3) ** 2))];
    if (d < outline) return [...ink, 1];
    let gx = (distance(u + EDGE, v) - distance(u - EDGE, v)) / (2 * EDGE); let gy = (distance(u, v + EDGE) - distance(u, v - EDGE)) / (2 * EDGE); const steep = Math.hypot(gx, gy); if (steep > 1) { gx /= steep; gy /= steep; }
    const tilt = (1 - Math.min(1, d / ROUND)) ** 1.35 * 0.94; const nx = -gx * tilt; const ny = -gy * tilt; const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const spanX = halfW * 2; const spanY = halfH * 2; const along = u / spanX + 0.5; const down = v / spanY + 0.5;
    const rim = smooth(0.34, 0, d); const deep = Math.min(0.92, 0.6 * rim * (0.72 + 0.4 * Math.max(0, -ny * 0.6 - nx * 0.3)) + 0.2 * smooth(0.15, 0.6, down) * (1 - smooth(0.62, 1, down)));
    const core = Math.exp(-(((u - spanX * 0.04) / Math.max(0.62, spanX * 0.52)) ** 2) - ((v - spanY * 0.2) / Math.max(0.55, spanY * 0.46)) ** 2);
    const leave = Math.max(0, ny * 0.95 + nx * 0.28) * smooth(0, 0.13, d) * smooth(0.52, 0.2, d); const lit = Math.min(1, clear * core * smooth(0.04, 0.4, d) + 0.98 * leave);
    const mx = 2 * nz * nx; const my = 2 * nz * ny; const pane = smooth(-0.99, -0.9, my) * smooth(-0.5, -0.66, my) * smooth(0.42, 0.06, Math.abs(mx)) * smooth(0.05, 0.1, d);
    const run = smooth(0.02, 0.2, along) * smooth(0.8, 0.5, along); const glint = smooth(0.09, 0.03, Math.abs((along - 0.865) * Math.min(spanX, 1.8))); const shape = (0.13 + 0.87 * Math.max(run, glint * 0.9)) * (0.3 + 0.7 * smooth(-0.55, -0.9, my));
    const sheen = smooth(-0.05, -0.75, my) * 0.24 * smooth(0.02, 0.12, d); const kick = smooth(0.7, 0.86, mx) * smooth(0.1, 0.35, my) * smooth(0.06, 0.12, d) * 0.4; const wet = Math.min(1, pane * 0.95 * shape + sheen + kick);
    return [...base.map((value, c) => { let out = value + (dark[c] - value) * Math.min(0.95, deep); const through = core > leave ? light[c] : light[c] * 0.8 + shine[c] * 0.2; out += (through - out) * lit; return out + (1 - out) * wet; }), 1];
  });
}

/** The game's face (drawFace in gloopRenderer.ts) centred on x, y; `f` is the face size. `grin` opens the mouth. */
export function drawJellyFace(image, x, y, f, c, flavour, grin = false) {
  for (const side of [-1, 1]) {
    image.fillEllipse(x + side * f * 0.31, y + f * 0.1, f * 0.08, f * 0.05, c.blush);
    const ex = x + side * f * 0.2; const ey = y - f * 0.06; const rx = f * 0.078; const ry = f * 0.102;
    image.fillEllipse(ex, ey, rx, ry, c.ink); image.fillEllipse(ex, ey + ry * 0.52, rx * 0.56, ry * 0.27, `${c[flavour].base}80`);
    image.fillEllipse(ex - rx * 0.3, ey - ry * 0.36, f * 0.031, f * 0.034, c.white); image.fillCircle(ex + rx * 0.36, ey + ry * 0.34, f * 0.012, c.white);
  }
  const line = f * 0.036;
  if (grin) {
    const w = f * 0.115; const h = f * 0.125; const top = y + f * 0.085; const inside = (px, py, grow) => py >= top - grow && ((px - x) / (w + grow)) ** 2 + ((py - top) / (h + grow)) ** 2 <= 1;
    image.fillWhere(x - w * 1.4, top - line, w * 2.8, h * 1.5, c.ink, (px, py) => inside(px, py, line * 0.55));
    image.fillWhere(x - w, top, w * 2, h, c.mouth, (px, py) => inside(px, py, 0));
    image.fillWhere(x - w, top, w * 2, h, c.tongue, (px, py) => inside(px, py, 0) && ((px - x) / (w * 0.62)) ** 2 + ((py - top - h * 0.95) / (h * 0.42)) ** 2 <= 1);
    return;
  }
  const steps = 14; const point = (i) => { const t = i / steps; return [x + f * 0.09 * (2 * t - 1), y + f * 0.1 + f * 0.12 * 2 * t * (1 - t)]; };
  for (let i = 0; i < steps; i += 1) image.strokeCapsule(...point(i), ...point(i + 1), line, c.ink);
}
