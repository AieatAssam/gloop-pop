// SG §15.3: on a portrait iPad the page is laid out like a large phone and shown bigger, so the board, pieces, text and buttons all grow together.
import { isIosRuntime } from './native';

/** The CSS height a portrait iPad is laid out at. spec-note: at 1000 the bars above and below the board have just reached their largest size (SG §15.3, k = 1.15), so the rest goes to the board. At 844, the phone reference, the bars grew too and the board stayed smaller. */
const REFERENCE_HEIGHT = 1000;
const TABLET_WIDTH = 700;

/**
 * How much larger than its CSS size the page is shown, for a window of this size in points.
 * spec-note: The board used to stop at 560 px and the pieces at 26 px per cell, so a 13-inch iPad left half of its width empty. A sideways iPad keeps scale 1, because the landscape layout already grows with the window.
 */
export function tabletScale(width: number, height: number): number {
  return width >= TABLET_WIDTH && height / width >= 1.25 ? Math.max(1, Math.min(2, height / REFERENCE_HEIGHT)) : 1;
}

let scale = 1;
/** CSS px to points: 1 except on a portrait iPad. */
export function viewportScale(): number { return scale; }
/** Device pixels per CSS px, with the enlargement included. */
export function pixelRatio(): number { return (typeof devicePixelRatio === 'number' ? devicePixelRatio || 1 : 1) * scale; }

/** The most device pixels one CSS px ever gets on this device. Cached artwork is made once, so an iPad started sideways already needs the density of its enlarged upright page. */
export function uprightPixelRatio(): number {
  const own = typeof devicePixelRatio === 'number' ? devicePixelRatio || 1 : 1; if (!isIosRuntime() || typeof screen === 'undefined') return own;
  return own * tabletScale(Math.min(screen.width, screen.height), Math.max(screen.width, screen.height));
}

function fit(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]'); if (!meta) return;
  // The page's own size follows the width set here, so the window's size in points is that size times the zoom.
  const zoom = window.visualViewport?.scale ?? 1; const width = window.innerWidth * zoom; const height = window.innerHeight * zoom; if (width < 1 || height < 1) return;
  const next = tabletScale(width, height); if (Math.abs(next - scale) < 0.005) return;
  scale = next; const wide = next === 1 ? 'device-width' : String(Math.round(width / next));
  meta.content = `width=${wide}, ${next === 1 ? 'initial-scale=1, ' : ''}viewport-fit=cover, user-scalable=no`;
}

if (isIosRuntime() && typeof document !== 'undefined') { fit(); window.addEventListener('resize', fit); }
