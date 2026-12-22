// SG §10: tells the cached text pictures when the web fonts are usable.
const CANVAS_FONTS = ['800 40px "Baloo 2"', '700 40px "Baloo 2"', '800 14px Nunito', '700 14px Nunito'];
const listeners: (() => void)[] = [];
const faces = typeof document === 'undefined' ? undefined : document.fonts as FontFaceSet | undefined;
let ready = !faces;

/** False while text would still be drawn in the fallback font. Such text may be drawn, but not kept. */
export function fontsReady(): boolean { return ready; }
/** Runs whenever text drawn or measured earlier may be in the wrong font. */
export function onFontsChanged(listener: () => void): void { listeners.push(listener); }

function changed(): void { for (const listener of listeners) listener(); }
// spec-note: The "loadingdone" event alone is not enough. In the iOS app a restored score kept the fallback font, because its digits were cached before the font arrived and nothing changed them afterwards. So the fonts are asked for here, and nothing is cached until they answer. A font that fails to load counts as an answer.
if (faces) {
  const done = (): void => { ready = true; changed(); };
  Promise.all(CANVAS_FONTS.map((font) => faces.load(font))).then(done, done);
  faces.addEventListener('loadingdone', changed);
}
