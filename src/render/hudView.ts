// SG §11.4–11.6, §15 and §20.4: score, combo pips, rescue charge and Adventure moves.
import type { GameState } from '../core/types';
import { landscapeScale, type Layout } from './layout';
import { PALETTE } from './palette';
import { S } from '../ui/strings';
import { scoreAt, scorePunchScale } from './fx/scorePunch';

const numberFormat = new Intl.NumberFormat('en-US');
const flameSprites = new Map<number, HTMLCanvasElement>();

export function drawHud(ctx: CanvasRenderingContext2D, layout: Layout, state: GameState, best: number, elapsed: number, scoreShown: number, comboLostAt = -1, challengeScore?: number, candyFlameUntil = -1, flameFlavour = 1, reducedMotion = false, scoreFrom = scoreShown, scoreStartedAt = elapsed, scoreDuration = 600, newBestAt = -1, flameBreakAt = -1, comboPulseAt = -1, scoreSparkleAt = -1, scorePoints = state.score - scoreFrom, adventureMovesChangedAt = -1): number {
  const u = landscapeScale(layout);
  if (state.adventure) {
    const moves = state.adventure.movesLeft; const text = numberFormat.format(moves); const x = layout.portrait ? layout.width / 2 : landscapeTextX(layout); const y = layout.portrait ? layout.score.y + layout.score.height * 0.59 : layout.score.y + 116 * u; const age = elapsed - adventureMovesChangedAt;
    const squash = reducedMotion || age < 0 || age >= 120 ? 1 : age < 60 ? 1 - 0.08 * age / 60 : 0.92 + 0.08 * (age - 60) / 60;
    const dangerPulse = !reducedMotion && moves <= 3 && age >= 0 && age < 200 ? 1 + 0.08 * Math.sin(Math.PI * age / 200) : squash;
    ctx.save(); ctx.textAlign = layout.portrait ? 'center' : 'left'; ctx.font = layout.portrait ? '800 52px "Baloo 2",sans-serif' : '800 54px "Baloo 2",sans-serif'; ctx.fillStyle = moves <= 3 ? PALETTE.ui.danger : PALETTE.ui.textPrimary; ctx.translate(x, y); ctx.scale(dangerPulse, dangerPulse); ctx.fillText(text, 0, 0); ctx.restore();
    ctx.save(); ctx.textAlign = layout.portrait ? 'center' : 'left'; ctx.font = '700 15px Nunito,sans-serif'; ctx.fillStyle = PALETTE.ui.textSecondary; ctx.fillText(S.movesLeft, x, y + 28); ctx.restore(); return state.score;
  }
  const duration = reducedMotion ? 150 : Math.min(600, Math.max(150, scoreDuration)); const age = elapsed - scoreStartedAt; const progress = Math.min(1, Math.max(0, age / duration));
  const score = scoreAt(scoreFrom, state.score, age, duration, reducedMotion);
  const tickAge = elapsed % 40; const tickPulse = !reducedMotion && progress < 1 ? 0.03 * Math.exp(-12 * Math.max(0, tickAge) / 1000) * Math.cos(2 * Math.PI * 12 * Math.max(0, tickAge) / 1000) : 0;
  const scoreScale = reducedMotion ? 1 : scorePunchScale(age, duration, scorePoints, false) + tickPulse;
  const pulseAlpha = !reducedMotion && age >= duration ? Math.max(0, 1 - (age - duration) / 300) : 0;
  const tier = state.combo >= 12 ? 4 : state.combo >= 8 ? 3 : 0; const flaming = tier >= 3 || elapsed < candyFlameUntil || (flameBreakAt >= 0 && elapsed - flameBreakAt < 400);
  ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = PALETTE.ui.textPrimary;
  if (layout.portrait) {
    ctx.font = '800 52px "Baloo 2", sans-serif'; drawScore(ctx, numberFormat.format(Math.round(score)), layout.width / 2, state.mode === 'daily' ? dailyHudLines(layout).score : layout.score.y + layout.score.height * 0.59, elapsed, flaming, flameFlavour, reducedMotion, tier, flameBreakAt, candyFlameUntil, scoreScale, pulseAlpha);
    if (state.mode === 'daily') { ctx.font = '800 14px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.textSecondary; const lines = dailyHudLines(layout); const tray = S.dailyTray(Math.min(30, state.traysDealt)); if (state.score > best && best > 0) ctx.fillStyle = PALETTE.ui.gold; ctx.fillText(best > 0 ? `${state.score > best ? S.newBest : S.best(numberFormat.format(best))} · ${tray}` : tray, layout.width / 2, lines.status); if (state.daily) { ctx.font = '800 14px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.gold; ctx.fillText(S.fodDouble(S.flavourName(state.daily.flavourOfDay)), layout.width / 2, lines.flavour); } }
    if (state.mode !== 'zen' && state.mode !== 'daily' && best > 0) { const isNewBest = state.score > best; ctx.font = '700 15px Nunito, sans-serif'; ctx.fillStyle = isNewBest ? PALETTE.ui.gold : PALETTE.ui.textSecondary; ctx.fillText(isNewBest ? S.newBest : S.best(numberFormat.format(best)), layout.width / 2, layout.score.y + layout.score.height * 0.88); }
  } else {
    // spec-note: landscape panel text is inset 10% of the panel width (it sat on the panel edge); Stage sits below the chase bar label instead of on it.
    const sx = landscapeTextX(layout);
    ctx.textAlign = 'left'; ctx.font = '700 18px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.textSecondary; ctx.fillText(S.score, sx, layout.score.y + 60 * u);
    ctx.font = '800 54px "Baloo 2", sans-serif'; ctx.fillStyle = PALETTE.ui.textPrimary; drawScore(ctx, numberFormat.format(Math.round(score)), sx, layout.score.y + 116 * u, elapsed, flaming, flameFlavour, reducedMotion, tier, flameBreakAt, candyFlameUntil, scoreScale, pulseAlpha);
    if (state.mode === 'daily') { ctx.font = '700 14px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.textSecondary; ctx.fillText(S.dailyTray(Math.min(30, state.traysDealt)), sx, layout.score.y + 178 * u); if (state.daily) { ctx.font = '800 14px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.gold; ctx.fillText(S.fodDouble(S.flavourName(state.daily.flavourOfDay)), sx, layout.score.y + 206 * u); } }
    if (state.mode !== 'zen' && best > 0) { const isNewBest = state.score > best; ctx.font = '700 16px Nunito, sans-serif'; ctx.fillStyle = isNewBest ? PALETTE.ui.gold : PALETTE.ui.textSecondary; ctx.fillText(isNewBest ? S.newBest : S.best(numberFormat.format(best)), sx, layout.score.y + (state.mode === 'daily' ? 150 : 148) * u); }
    if (state.mode === 'classic' || state.mode === 'expert') { ctx.font = '700 16px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.textDim; ctx.fillText(S.stageLabel(state.stage), sx, layout.score.y + 228 * u); }
  }
  if (scoreSparkleAt >= 0 && elapsed >= scoreSparkleAt && elapsed - scoreSparkleAt < 300) { const sparkleX = layout.portrait ? layout.width / 2 : landscapeTextX(layout); const sparkleY = layout.portrait ? layout.score.y + layout.score.height * 0.55 : layout.score.y + 116 * u; const count = reducedMotion ? 2 : 6; ctx.save(); ctx.fillStyle = PALETTE.fx.sugar; ctx.globalAlpha = Math.max(0, 1 - (elapsed - scoreSparkleAt) / 300); for (let i = 0; i < count; i += 1) drawSparkle(ctx, sparkleX + Math.sin(i * 1.7 + elapsed / 70) * (16 + i * 4), sparkleY - 12 + Math.cos(i * 2.1 + elapsed / 80) * 10, 2.5); ctx.restore(); }
  const comboY = layout.portrait ? layout.combo.y + 19 : layout.combo.y + 34 * u; ctx.textAlign = 'left'; ctx.font = '800 16px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.textPrimary;
  const lostAge = elapsed - comboLostAt; const meterAlpha = 1;
  if (meterAlpha > 0) {
    ctx.globalAlpha = meterAlpha; const multiplier = state.combo >= 20 ? '10' : (1 + Math.max(0, state.combo - 1) * 0.5).toFixed(1);
    const showCombo = state.combo > 0;
    const baseX = layout.portrait ? layout.board.x + 8 : landscapeTextX(layout);
    if (showCombo) { const age = elapsed - comboPulseAt; const scale = age >= 0 && age < 160 ? 1 + 0.25 * (1 - age / 160) : 1; ctx.save(); ctx.translate(baseX, comboY); ctx.scale(scale, scale); ctx.fillText(S.combo(state.combo, multiplier), 0, 0); ctx.restore(); }
    else if (state.combo === 0 && comboLostAt >= 0 && lostAge < 200) { ctx.globalAlpha = Math.max(0, 1 - lostAge / 200); ctx.fillStyle = PALETTE.fx.comboLost; ctx.fillText(S.comboLost, baseX, comboY); ctx.globalAlpha = meterAlpha; }
    else if (state.combo >= 2) { ctx.fillStyle = PALETTE.ui.textPrimary; ctx.fillText(S.combo(state.combo, multiplier), baseX, comboY); }
    const pipY = comboY + 18;
    if (showCombo) for (let i = 0; i < 3; i += 1) { ctx.globalAlpha = meterAlpha * (i === 2 && state.fuse === 1 ? 0.65 + 0.35 * Math.sin(elapsed / 400 * Math.PI * 2) : 1); ctx.fillStyle = i < state.fuse ? PALETTE.fx.comboTier1 : PALETTE.ui.track; ctx.beginPath(); ctx.arc(baseX + 6 + i * 16, pipY, 5, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  if ((state.mode === 'classic' || state.mode === 'expert') && (best > 0 || challengeScore !== undefined)) drawChaseBar(ctx, layout, score, best, challengeScore, elapsed, newBestAt);
  if (state.mode === 'classic') drawRescue(ctx, layout, state, elapsed);
  ctx.restore(); return score;
}

function drawScore(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, time: number, flaming: boolean, flavour: number, reduced: boolean, tier: number, flameBreakAt: number, flameUntil: number, scale: number, pulseAlpha: number): void {
  if (flavour < 1 || flavour > 7) flavour = 1; // A sugar cube (8 or 9) has no flavour colours.
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-x, -y);
  if (flaming) { const key = (['cherry','orange','lemon','apple','blueberry','grape','bubblegum'] as const)[flavour - 1]!; const colour = PALETTE.flavour[key].base; ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = colour; ctx.strokeText(text, x, y);
    if (!reduced) { ctx.globalCompositeOperation = 'lighter'; const count = tier >= 4 ? 16 : 12; const rate = tier >= 4 ? 34 : 22; const breakFade = flameUntil > time || flameBreakAt < 0 || time - flameBreakAt >= 400 ? 1 : Math.max(0, 1 - (time - flameBreakAt) / 400); for (let i = 0; i < count; i += 1) { const phase = (time * rate / 1000 + i * 1.618) % count; const progress = phase / count; const rise = 18 + progress * 12; const sway = Math.sin(time / 100 + i * 2.1) * 4; const fx = x + (i / (count - 1) - 0.5) * Math.min(120, text.length * 25) + sway; const fy = y - 8 - rise; const size = (1 + 4 * (1 - progress)) * (0.2 + 0.8 * (1 - progress)); const flame = flameSprite(flavour); if (flame) { ctx.globalAlpha = breakFade; ctx.drawImage(flame, fx - size, fy - size * 2, size * 2, size * 3); } } ctx.globalAlpha = 1; }
    ctx.restore();
  }
  ctx.fillStyle = PALETTE.ui.textPrimary; ctx.fillText(text, x, y);
  if (pulseAlpha > 0) { const colour = tier >= 4 ? PALETTE.fx.comboTier4 : tier >= 3 ? PALETTE.fx.comboTier3 : tier >= 2 ? PALETTE.fx.comboTier2 : tier >= 1 ? PALETTE.fx.comboTier1 : PALETTE.fx.numberFill; ctx.globalAlpha = pulseAlpha; ctx.fillStyle = colour; ctx.fillText(text, x, y); }
  ctx.restore();
}

function drawChaseBar(ctx: CanvasRenderingContext2D, layout: Layout, score: number, best: number, challengeScore: number | undefined, elapsed: number, passedAt: number): void {
  const chasingFriend = challengeScore !== undefined && score <= challengeScore; const target = chasingFriend ? challengeScore : best; if (target <= 0) return;
  const ratio = Math.min(1, score / target); const x = layout.portrait ? layout.board.x : landscapeTextX(layout); const width = layout.portrait ? layout.board.width : layout.score.width * 0.8; const y = layout.portrait ? layout.score.y + layout.score.height - 4 : layout.score.y + 178 * landscapeScale(layout); const height = 6;
  ctx.save(); ctx.globalAlpha = .6; ctx.fillStyle = PALETTE.ui.panelSolid; ctx.beginPath(); ctx.roundRect(x, y, width, height, 3); ctx.fill(); ctx.globalAlpha = .85; ctx.fillStyle = passedAt >= 0 && elapsed - passedAt < 120 ? PALETTE.light.flash : PALETTE.ui.gold; ctx.beginPath(); ctx.roundRect(x, y, width * ratio, height * (ratio >= .8 ? 1 + .5 * Math.max(0, Math.sin(elapsed / 450 * Math.PI * 2)) : 1), 3); ctx.fill(); if (passedAt >= 0 && elapsed - passedAt < 450) { ctx.fillStyle = PALETTE.ui.gold; for (let i = 0; i < 6; i += 1) { const sx = x + width * ratio + Math.sin(elapsed / 50 + i) * 5; const sy = y + 3 + Math.cos(elapsed / 45 + i * 2) * 7; drawSparkle(ctx, sx, sy, 3); } } ctx.globalAlpha = 1; if (!layout.portrait || layout.goalStrip.height === 0 && layout.gaps.b >= 20) { ctx.textAlign = 'left'; ctx.font = '800 14px Nunito, sans-serif'; ctx.fillStyle = PALETTE.ui.gold; const label = ratio >= 1 ? '' : chasingFriend ? S.toBeatFriend(Math.max(0, target - score)) : ratio >= .8 ? S.toBeatBest(Math.max(0, target - score)) : ''; if (label) ctx.fillText(label, x, y + 18); } ctx.restore();
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void { ctx.beginPath(); ctx.moveTo(x, y - radius); ctx.lineTo(x + radius * 0.28, y - radius * 0.28); ctx.lineTo(x + radius, y); ctx.lineTo(x + radius * 0.28, y + radius * 0.28); ctx.lineTo(x, y + radius); ctx.lineTo(x - radius * 0.28, y + radius * 0.28); ctx.lineTo(x - radius, y); ctx.lineTo(x - radius * 0.28, y - radius * 0.28); ctx.closePath(); ctx.fill(); }

function drawRescue(ctx: CanvasRenderingContext2D, layout: Layout, state: GameState, elapsed: number): void {
  // SG §11.6: a lifebuoy inside a ring of 10 ticks, plus a plain label so new players know what the ring is.
  const x = layout.portrait ? layout.board.x + layout.board.width - 22 : layout.score.x + 120 * landscapeScale(layout); const y = layout.portrait ? layout.combo.y + 22 : layout.score.y + 330 * landscapeScale(layout); const radius = layout.portrait ? 16 : 24 * landscapeScale(layout);
  const used = state.rescue.used; const ready = state.rescue.ready && !used; const pulse = ready ? 1 + 0.08 * (0.5 + 0.5 * Math.sin(elapsed / 1200 * Math.PI * 2)) : 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(pulse, pulse);
  const ringR = radius * 0.72; ctx.lineWidth = radius * 0.42;
  for (let i = 0; i < 4; i += 1) { ctx.strokeStyle = used ? PALETTE.ui.disabled : i % 2 ? PALETTE.ui.textPrimary : PALETTE.flavour.cherry.base; ctx.beginPath(); ctx.arc(0, 0, ringR, -Math.PI / 2 + i * Math.PI / 2 - Math.PI / 4, -Math.PI / 2 + (i + 1) * Math.PI / 2 - Math.PI / 4); ctx.stroke(); }
  for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; ctx.strokeStyle = used ? PALETTE.ui.disabled : i < state.rescue.charge ? PALETTE.ui.success : PALETTE.ui.track; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (radius + 3), Math.sin(a) * (radius + 3)); ctx.lineTo(Math.cos(a) * (radius + 7), Math.sin(a) * (radius + 7)); ctx.stroke(); }
  ctx.restore();
  const label = used ? S.rescueUsed : ready ? S.rescueReady : S.rescueLabel(state.rescue.charge);
  ctx.font = '800 14px Nunito, sans-serif'; ctx.fillStyle = used ? PALETTE.ui.disabledText : ready ? PALETTE.ui.gold : PALETTE.ui.textSecondary;
  if (layout.portrait) { ctx.textAlign = 'right'; ctx.fillText(label, x - radius - 14, y + 5); } else { ctx.textAlign = 'center'; ctx.fillText(label, x, y + radius + 30 * landscapeScale(layout)); }
}

function flameSprite(flavour: number): HTMLCanvasElement | undefined { let sprite = flameSprites.get(flavour); if (sprite || typeof document === 'undefined') return sprite; sprite = document.createElement('canvas'); sprite.width = 32; sprite.height = 48; const context = sprite.getContext('2d'); if (!context) return undefined; const key = (['cherry','orange','lemon','apple','blueberry','grape','bubblegum'] as const)[flavour - 1]!; const gradient = context.createLinearGradient(0, 0, 0, 48); gradient.addColorStop(0, PALETTE.flavour[key].base); gradient.addColorStop(1, PALETTE.ui.gold); context.fillStyle = gradient; context.beginPath(); context.moveTo(16, 48); context.bezierCurveTo(0, 32, 8, 16, 16, 0); context.bezierCurveTo(24, 16, 32, 32, 16, 48); context.fill(); flameSprites.set(flavour, sprite); return sprite; }

/** Portrait Daily text baselines: the status and flavour lines stay below the score digits and above the board. */
export function dailyHudLines(layout: Layout): { score: number; status: number; flavour: number } {
  // spec-note: SG §15.1 gives one line (best) here, but Daily also shows the tray count and flavour; best and tray share a line so three lines never overlap on short phones.
  const flavour = Math.min(layout.score.y + layout.score.height * 0.88 + 17, layout.board.y - 4);
  const status = flavour - 16;
  return { score: Math.min(layout.score.y + layout.score.height * 0.59, status - 16), status, flavour };
}

function landscapeTextX(layout: Layout): number { return layout.score.x + layout.score.width * 0.1; }
