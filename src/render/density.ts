// SG §9.13: how many device pixels the canvas and its cached artwork may use on this device.
import { isIosRuntime } from '../platform/native';
import { uprightPixelRatio } from '../platform/viewport';

export interface DisplayLimits {
  /** Highest device pixel ratio the canvas draws at. */
  maxDpr: number;
  /** Most device pixels the canvas may hold. */
  maxPixels: number;
  /** True where the system itself may hold the page at 30 fps, so slow frames do not always mean too many pixels. */
  systemMayCapFrames: boolean;
}

/** spec-note: Backing-store budget in device pixels. Above it the DPR drops below the cap of 2. A 600x960 dp tablet at DPR 2 (2.3 M px) ran at 36 fps on the Android 8 device, and 1.3 M px ran at 58 fps. Phones at 360x760 dp stay at DPR 2 (1.1 M px). */
export const MAX_CANVAS_PIXELS = 1_300_000;
/** spec-note: The iOS app needs iOS 16, so its slowest device is far faster than the Android 8 tablet the first budget protects. 5.7 M px is the full screen of a 13-inch iPad Pro (1032x1376 pt at 2x), the largest one, so every iPhone and iPad starts at its own sharpness. An enlarged iPad page (viewport.ts) has fewer CSS px and up to 2.8 device pixels in each. The adaptive drop still lowers it where frames are slow. */
export const IOS_MAX_CANVAS_PIXELS = 5_700_000;

export function displayLimits(ios: boolean): DisplayLimits {
  return ios ? { maxDpr: 3, maxPixels: IOS_MAX_CANVAS_PIXELS, systemMayCapFrames: true } : { maxDpr: 2, maxPixels: MAX_CANVAS_PIXELS, systemMayCapFrames: false };
}

/** Pixels per CSS px in cached artwork: 2, or the screen's own ratio where the canvas may go higher. */
export function artDensity(devicePixels: number, limits: DisplayLimits): number { return Math.max(2, Math.min(devicePixels || 1, limits.maxDpr)); }

// The iOS shell sets its bridge before any page script runs, so this is settled at load.
export const DISPLAY_LIMITS = displayLimits(isIosRuntime());
export const ART_DENSITY = artDensity(uprightPixelRatio(), DISPLAY_LIMITS);

/** A canvas of this CSS size with enough pixels for the screen. Its context already draws in CSS px, so set the size in CSS too. */
export function createArtCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = Math.ceil(width * ART_DENSITY); canvas.height = Math.ceil(height * ART_DENSITY);
  canvas.getContext('2d')?.scale(ART_DENSITY, ART_DENSITY); return canvas;
}
