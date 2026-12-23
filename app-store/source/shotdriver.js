/* global window, document, requestAnimationFrame, PointerEvent, HTMLElement, AudioNode, MediaRecorder */
(() => {
  HTMLElement.prototype.setPointerCapture = function () {}; // simulated touches have no real pointer to capture
  const B = 'http://127.0.0.1:47613';
  const s = sessionStorage.getItem('__save');
  if (s) { localStorage.setItem('gloop-pop:save', s); localStorage.removeItem('gloop-pop:muted'); }
  // Tap the real audio output so the game's own sound can be recorded.
  const conn = AudioNode.prototype.connect; let tap = null; window.__tap = () => tap;
  AudioNode.prototype.connect = function (d, ...r) { if (d === this.context.destination) { if (!tap) tap = this.context.createMediaStreamDestination(); return conn.call(this, tap); } return conn.call(this, d, ...r); };
  // Records the game's own sound; the white flash and the beep start together, so picture and sound can be lined up later.
  window.__sync = async (name) => { const c = tap.context; await c.resume(); const m = new MediaRecorder(tap.stream, { audioBitsPerSecond: 256000 }); const parts = []; m.ondataavailable = (e) => parts.push(e.data); m.start(); await sleep(500); const w = document.createElement('div'); w.style.cssText = 'position:fixed;inset:0;background:white;z-index:99999'; const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 3000; g.gain.value = .5; o.connect(g); conn.call(g, tap); requestAnimationFrame(() => { document.body.append(w); o.start(); o.stop(c.currentTime + .15); }); await sleep(250); w.remove(); await sleep(350); window.__stopAudio = () => new Promise((r) => { m.onstop = async () => { const b = new Blob(parts, { type: m.mimeType }); await fetch(B + '/file/' + name + '.m4a', { method: 'POST', body: b }); r([m.mimeType, b.size, c.state]); }; m.stop(); }); };
  // Freeze the picture at an exact moment so it can be photographed.
  const raf = window.requestAnimationFrame.bind(window); const held = []; let frozen = false;
  window.requestAnimationFrame = (f) => frozen ? (held.push(f), 0) : raf(f);
  window.__freeze = (v) => { frozen = v; if (!v) for (const f of held.splice(0)) raf(f); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); window.__sleep = sleep;
  const q = () => window.__gloopQa;
  const canvas = () => document.getElementById('game');
  const ev = (type, x, y) => canvas().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  // Finger position for a piece whose top-left cell is row, col.
  window.__finger = (slot, row, col) => { const p = q().dropPoint(slot, row, col); const l = q().layout(); const k = canvas().getBoundingClientRect().width / l.width; const t = q().state().tray.find((x) => x.slot === slot); const h = Math.max(...t.cells.map((c) => c[0])) + 1; return { x: p.x, y: p.y + (h / 2 + 1.1) * l.cellSize * k }; };
  window.__drag = async (slot, row, col, ms = 700, hold = false, stop = 1) => {
    const a = q().trayPoint(slot), b = window.__finger(slot, row, col); ev('pointerdown', a.x, a.y); const t0 = performance.now();
    for (;;) { const u = Math.min(1, (performance.now() - t0) / ms); const e = (u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2) * stop; const arc = Math.sin(Math.PI * u) * 26; ev('pointermove', a.x + (b.x - a.x) * e + arc, a.y + (b.y - a.y) * e); if (u >= 1) break; await sleep(8); }
    if (!hold) { await sleep(130); ev('pointerup', b.x, b.y); }
  };
  window.__drop = (slot, row, col) => { const b = window.__finger(slot, row, col); ev('pointerup', b.x, b.y); };
  (async () => { for (;;) { try { const r = await fetch(B + '/next'); const c = await r.text(); if (!c) { await sleep(60); continue; } let out; try { out = await (new Function('return (async()=>{' + c + '})()'))(); } catch (e) { out = 'ERR ' + e; } await fetch(B + '/result', { method: 'POST', body: JSON.stringify(out ?? null) }); } catch { await sleep(250); } } })();
})();
