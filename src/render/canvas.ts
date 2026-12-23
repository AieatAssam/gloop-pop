// Arch §6: one viewport canvas, capped DPR, with a one-way adaptive quality drop.
import { DISPLAY_LIMITS, MAX_CANVAS_PIXELS, type DisplayLimits } from './density';
import { pixelRatio } from '../platform/viewport';

export interface CanvasSurface {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  resize(width: number, height: number): boolean;
  /** Call before drawing. Applies a waiting resolution change and returns true when it cleared the canvas. */
  beginFrame(): boolean;
  reportFrame(frameMs: number): void;
}

/** The DPR used for a canvas of this CSS size: capped at the device limit and at the pixel budget, never below 1. */
export function canvasDpr(capDpr: number, width: number, height: number, maxPixels = MAX_CANVAS_PIXELS): number {
  const area = Math.max(1, width * height);
  return Math.max(1, Math.min(capDpr, Math.sqrt(maxPixels / area)));
}

/** spec-note: A frame is slow above this rAF interval. A 60 Hz display runs at 16.7 ms, so 25 ms is about 40 fps. */
export const SLOW_FRAME_MS = 25;
const SLOW_WINDOW_FRAMES = 120;
const SLOW_WINDOW_MS = 2000;

/**
 * Decides when the DPR cap should drop. The test is the median of the last 120 frames: more than half
 * are slow, sustained for 2 s. The old test was a mean over 20 ms, and one cold start (font and sprite
 * setup) or a few long frames pushed it over and dropped a phone to DPR 1.5 for the whole session.
 */
export function createSlowFrameDetector(): { report(frameMs: number): boolean } {
  const samples = new Float32Array(SLOW_WINDOW_FRAMES);
  let cursor = 0;
  let filled = 0;
  let slowCount = 0;
  let slowMs = 0;
  return {
    report(frameMs) {
      const value = Math.max(0, frameMs);
      if (filled === samples.length) { if ((samples[cursor] ?? 0) > SLOW_FRAME_MS) slowCount -= 1; } else filled += 1;
      samples[cursor] = value;
      if (value > SLOW_FRAME_MS) slowCount += 1;
      cursor = (cursor + 1) % samples.length;
      if (filled === samples.length && slowCount * 2 > samples.length) slowMs += value;
      else slowMs = 0;
      if (slowMs < SLOW_WINDOW_MS) return false;
      slowMs = 0;
      return true;
    },
  };
}

/** spec-note: Recovery step-up. A frame whose average over a streak is at or under 18 ms (about 55 fps or better) counts as fast. */
export const FAST_MEAN_MS = 18;
/** spec-note: Recovery needs 20 s of fast frames with no frame over SLOW_FRAME_MS. Each later step-up needs 20 s more (40 s, then 60 s), and at most 2 step-ups happen per session, so a phone that keeps dropping cannot oscillate between DPR levels. */
export const RECOVER_MS = 20_000;
export const MAX_RECOVERIES = 2;

/**
 * Reports true once frames have been fast for `requiredMs`. Any frame over SLOW_FRAME_MS restarts the streak,
 * and the streak's mean frame time must stay at or under FAST_MEAN_MS.
 */
export function createFastFrameDetector(requiredMs: number): { report(frameMs: number): boolean } {
  let streakMs = 0;
  let streakFrames = 0;
  return {
    report(frameMs) {
      const value = Math.max(0, frameMs);
      if (value > SLOW_FRAME_MS) { streakMs = 0; streakFrames = 0; return false; }
      streakMs += value; streakFrames += 1;
      return streakMs >= requiredMs && streakMs / streakFrames <= FAST_MEAN_MS;
    },
  };
}

export function createCanvasSurface(canvas: HTMLCanvasElement, limits: DisplayLimits = DISPLAY_LIMITS): CanvasSurface {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas2D is not available.');
  let width = 0;
  let height = 0;
  let dprCap = Math.min(pixelRatio(), limits.maxDpr);
  let dpr = dprCap;
  let sizeChanged = false;
  let dprMax = dprCap;
  let recoveries = 0;
  let frameMean = 0;
  let meanBeforeDrop = 0;
  let dropsHelp = true;
  const slow = createSlowFrameDetector();
  let fast = createFastFrameDetector(RECOVER_MS);

  const applySize = (): void => {
    sizeChanged = false;
    dpr = canvasDpr(dprCap, width, height, limits.maxPixels);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  return {
    canvas, context,
    get width() { return width; },
    get height() { return height; },
    get dpr() { return dpr; },
    resize(nextWidth, nextHeight) {
      const nextW = Math.max(1, Math.round(nextWidth));
      const nextH = Math.max(1, Math.round(nextHeight));
      if (nextW === width && nextH === height) return false;
      width = nextW;
      height = nextH;
      // Turning an iPad changes how much the page is enlarged, and with it the sharpest useful size.
      const sharpest = Math.min(pixelRatio(), limits.maxDpr); dprCap = dprCap === dprMax ? sharpest : Math.min(dprCap, sharpest); dprMax = sharpest;
      applySize();
      return true;
    },
    beginFrame() {
      if (!sizeChanged) return false;
      applySize();
      return true;
    },
    // spec-note: Frames are reported after they are drawn, and resizing a canvas clears it. Resizing here showed one blank frame at every resolution change, so the new size waits for beginFrame.
    reportFrame(frameMs) {
      frameMean += (Math.min(frameMs, 100) - frameMean) * 0.05;
      if (dprCap < dprMax && recoveries < MAX_RECOVERIES) {
        if (fast.report(frameMs)) {
          recoveries += 1;
          dprCap = dprCap < 1.5 ? 1.5 : dprCap < 2 ? Math.min(2, dprMax) : dprMax;
          meanBeforeDrop = 0;
          fast = createFastFrameDetector(RECOVER_MS * (recoveries + 1));
          sizeChanged = true;
          return;
        }
      }
      if (!slow.report(frameMs) || dprCap <= 1.25 || !dropsHelp) return;
      // spec-note: iOS holds web pages at 30 fps in Low Power Mode. Fewer pixels cannot help there, so when the first drop leaves the frame time where it was, the full sharpness comes back and stays.
      if (limits.systemMayCapFrames && meanBeforeDrop > 0 && meanBeforeDrop < 36 && frameMean > meanBeforeDrop * 0.95) { dropsHelp = false; dprCap = dprMax; sizeChanged = true; return; }
      meanBeforeDrop = frameMean;
      dprCap = dprCap > 2 ? 2 : dprCap > 1.5 ? 1.5 : 1.25;
      fast = createFastFrameDetector(RECOVER_MS * (recoveries + 1));
      sizeChanged = true;
    },
  };
}
