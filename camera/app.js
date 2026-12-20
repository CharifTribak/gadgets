'use strict';
/* Faux appareil photo : viseur réel, image d'horreur au déclenchement,
   puis rafale de selfies pour capter la réaction. Tout reste sur le téléphone. */

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => performance.now();

/* ---------------- réglages ---------------- */
const S = { img: 'auto', sound: true, customSound: false, vibrate: true,
            capture: 'video', recStart: 0, recMax: 5000, quitAfter: 3000, delay: 200, burst: 6, interval: 140, setupDone: false };
try { Object.assign(S, JSON.parse(localStorage.getItem('fc.settings') || '{}')); } catch {}
if ((S.v || 0) < 5) { Object.assign(S, { v: 5, recStart: 0, recMax: 5000, quitAfter: 3000 }); if (!S.capture) S.capture = 'video'; }
const saveS = () => { try { localStorage.setItem('fc.settings', JSON.stringify(S)); } catch {} };

/* ---------------- IndexedDB ---------------- */
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open('fakecam', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('shots', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = async (store, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => res(q ? q.result : undefined); t.onerror = () => rej(t.error);
    });
  };
  return {
    get: k => run('kv', 'readonly', s => s.get(k)),
    set: (k, v) => run('kv', 'readwrite', s => s.put(v, k)),
    addShot: o => run('shots', 'readwrite', s => s.put(o)),
    shots: () => run('shots', 'readonly', s => s.getAll()),
    delShot: id => run('shots', 'readwrite', s => s.delete(id)),
  };
})();

/* ---------------- UI utils ---------------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1600); }

/* ---------------- caméras ---------------- */
const vf = $('#viewfinder'), fv = $('#frontcam');
let mainStream = null, sideStream = null, facing = 'environment';
let concurrent = localStorage.getItem('fc.concurrent'); // 'yes' | 'no' | null
const stop = s => s && s.getTracks().forEach(t => t.stop());
const live = s => !!s && s.getVideoTracks().some(t => t.readyState === 'live');

async function gum(f, hi) {
  const size = hi ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : { width: { ideal: 1280 }, height: { ideal: 720 } };
  const tries = [
    { audio: false, video: { facingMode: { exact: f }, ...size } },
    { audio: false, video: { facingMode: f, ...size } },
    { audio: false, video: true },
  ];
  let err;
  for (const c of tries) {
    try { return await navigator.mediaDevices.getUserMedia(c); }
    catch (e) { err = e; if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw e; }
  }
  throw err;
}
function nextFrame(v, timeout = 1500) {
  return new Promise(res => {
    let done = false; const fin = () => { if (!done) { done = true; res(); } };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(fin); else v.addEventListener('timeupdate', fin, { once: true });
    setTimeout(fin, timeout);
  });
}
async function attach(v, s) { v.srcObject = s; try { await v.play(); } catch {} if (!v.videoWidth) await nextFrame(v); }
async function countFrames(v, ms) {
  if (!v.requestVideoFrameCallback) { const t = v.currentTime; await sleep(ms); return v.currentTime > t ? 10 : 0; }
  let n = 0, on = true; const cb = () => { if (!on) return; n++; v.requestVideoFrameCallback(cb); };
  v.requestVideoFrameCallback(cb); await sleep(ms); on = false; return n;
}
const devId = s => s?.getVideoTracks()[0]?.getSettings?.().deviceId;

async function startMain(f = facing) {
  stop(mainStream); mainStream = null; facing = f;
  $('#camMsg').hidden = true;
  try { mainStream = await gum(f, true); }
  catch (e) { showCamError(e); return false; }
  await attach(vf, mainStream);
  vf.classList.toggle('mirror', f === 'user');
  setupZoom();
  return true;
}
function showCamError(e) {
  const m = $('#camMsg'); m.hidden = false;
  m.innerHTML = e && e.name === 'NotAllowedError'
    ? 'Autorise l\'accès à l\'appareil photo pour continuer.<br><button id="retryCam">Réessayer</button>'
    : 'Impossible d\'ouvrir l\'appareil photo.<br><button id="retryCam">Réessayer</button>';
  $('#retryCam').onclick = () => startMain();
}

/* Certains téléphones savent ouvrir les deux caméras en même temps :
   dans ce cas la selfie est déjà prête et la capture tombe pile au délai voulu. */
async function openSide() {
  let s; try { s = await gum('user', false); } catch { return false; }
  await attach(fv, s);
  const [a, b] = await Promise.all([countFrames(vf, 700), countFrames(fv, 700)]);
  const ok = a > 3 && b > 3 && live(mainStream) && devId(s) !== devId(mainStream);
  if (ok) { sideStream = s; return true; }
  stop(s); fv.srcObject = null;
  if (!live(mainStream) || a <= 3) await startMain('environment');
  return false;
}
async function prepareSide(force) {
  stop(sideStream); sideStream = null;
  if (facing !== 'environment' || !live(mainStream)) return;
  if (concurrent === 'no' && !force) return;
  const ok = await openSide();
  concurrent = ok ? 'yes' : 'no';
  localStorage.setItem('fc.concurrent', concurrent);
  camInfo();
}
function camInfo() {
  $('#camInfo').textContent = concurrent === 'yes'
    ? 'Ce téléphone ouvre les deux caméras en même temps : la capture démarre exactement au moment réglé.'
    : concurrent === 'no'
      ? 'Ce téléphone ne peut pas ouvrir les deux caméras à la fois : l\'appli bascule sur la selfie au déclenchement, la capture démarre donc un peu plus tard que réglé (souvent 300 à 800 ms).'
      : 'Test des caméras au prochain lancement.';
}

/* ---------------- zoom, mise au point ---------------- */
let zoom = 1, zCaps = null, zRaf = 0;
function setupZoom() {
  const t = mainStream?.getVideoTracks()[0];
  const caps = t?.getCapabilities?.() || {};
  zCaps = caps.zoom && caps.zoom.max > 1 ? caps.zoom : null;
  setZoom(1);
}
function setZoom(z) {
  const max = zCaps ? Math.min(zCaps.max, 10) : 8;
  zoom = Math.max(1, Math.min(max, z));
  if (zCaps) {
    cancelAnimationFrame(zRaf);
    zRaf = requestAnimationFrame(() => mainStream?.getVideoTracks()[0]
      .applyConstraints({ advanced: [{ zoom: Math.max(zCaps.min, zoom) }] }).catch(() => {}));
    vf.style.setProperty('--z', 1);
  } else vf.style.setProperty('--z', zoom);
  const chips = [...document.querySelectorAll('#zoomChips button')];
  let best = chips[0];
  for (const c of chips) if (zoom >= +c.dataset.z - 0.01) best = c;
  chips.forEach(c => { c.classList.toggle('on', c === best); c.textContent = c === best ? (Math.round(zoom * 10) / 10) + 'x' : c.dataset.z; });
}
document.querySelectorAll('#zoomChips button').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); setZoom(+b.dataset.z); }));

const stage = $('#stage');
const ptrs = new Map(); let pinch0 = 0, zoom0 = 1, tapStart = null;
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('#zoomChips') || e.target.closest('#camMsg button')) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) tapStart = { x: e.clientX, y: e.clientY, t: now() };
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; tapStart = null; }
});
stage.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2 && pinch0) { const [a, b] = [...ptrs.values()]; setZoom(zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch0); }
});
const endPtr = e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch0 = 0;
  if (tapStart && ptrs.size === 0 && now() - tapStart.t < 400 && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 12) focusAt(e.clientX, e.clientY);
  if (ptrs.size === 0) tapStart = null;
};
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
function focusAt(x, y) {
  const r = stage.getBoundingClientRect(), f = $('#focus');
  f.style.left = (x - r.left) + 'px'; f.style.top = (y - r.top) + 'px';
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  const t = mainStream?.getVideoTracks()[0], caps = t?.getCapabilities?.() || {};
  if (caps.focusMode?.includes('single-shot')) {
    t.applyConstraints({ advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: (x - r.left) / r.width, y: (y - r.top) / r.height }] }] }).catch(() => {});
  }
}

/* ---------------- boutons d'ambiance ---------------- */
$('#btnFlash').onclick = () => { $('#btnFlash').classList.toggle('on'); toast($('#btnFlash').classList.contains('on') ? 'Flash automatique' : 'Flash désactivé'); };
$('#btnTimer').onclick = () => toast('Minuteur désactivé');
$('#btnHdr').onclick = () => { $('#btnHdr').classList.toggle('on'); toast($('#btnHdr').classList.contains('on') ? 'HDR activé' : 'HDR désactivé'); };
$('#btnRatio').onclick = () => {
  const b = $('#btnRatio'), r = b.textContent === '3:4' ? '9:16' : '3:4';
  b.textContent = r; stage.classList.toggle('r169', r === '9:16');
};
let gridOn = false;
$('#thumb').onclick = () => toast('Aucune photo récente');

const modes = [...document.querySelectorAll('#modeTrack span')];
function selectMode(el) {
  modes.forEach(m => m.classList.toggle('on', m === el));
  const track = $('#modeTrack');
  track.style.transform = `translateX(${-(el.offsetLeft + el.offsetWidth / 2)}px)`;
  $('#shutter').classList.toggle('video', el.dataset.m === 'video');
  gridOn = el.dataset.m === 'portrait'; $('#grid').classList.toggle('on', gridOn);
}
modes.forEach(m => m.addEventListener('click', () => selectMode(m)));
let swipeX = null;
$('#modes').addEventListener('pointerdown', e => swipeX = e.clientX);
$('#modes').addEventListener('pointerup', e => {
  if (swipeX === null) return; const dx = e.clientX - swipeX; swipeX = null;
  if (Math.abs(dx) < 30) return;
  const i = modes.findIndex(m => m.classList.contains('on'));
  selectMode(modes[Math.max(0, Math.min(modes.length - 1, i + (dx < 0 ? 1 : -1)))]);
});

$('#flip').onclick = async () => {
  if (busy) return;
  $('#flip').classList.toggle('turn');
  stop(sideStream); sideStream = null; fv.srcObject = null;
  await startMain(facing === 'environment' ? 'user' : 'environment');
  if (facing === 'environment') prepareSide();
};

/* Roue crantée : ouvre les réglages */
$('#btnGear').addEventListener('click', () => { if (!busy) openSettings(); });


/* ---------------- image d'horreur ---------------- */
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function genScare(W = 720, H = 1280) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), R = rng(666), TAU = Math.PI * 2;
  const cx = W / 2, cy = H * 0.47, fw = W * 0.37, fh = H * 0.31;

  // fond
  let g = x.createRadialGradient(cx, cy, 40, cx, cy, H * 0.75);
  g.addColorStop(0, '#2a0705'); g.addColorStop(0.5, '#0c0202'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // cheveux (arrière)
  const hair = (n, alpha, over) => {
    for (let i = 0; i < n; i++) {
      const sx = cx + (R() - 0.5) * fw * (over ? 1.4 : 2.2), sy = cy - fh * (0.95 + R() * 0.15);
      const side = sx < cx ? -1 : 1, spread = over ? 0.6 : 1.4;
      x.strokeStyle = `rgba(${4 + R() * 10 | 0},${2 + R() * 4 | 0},${2 + R() * 4 | 0},${alpha})`;
      x.lineWidth = 1 + R() * (over ? 2.5 : 4);
      x.beginPath(); x.moveTo(sx, sy);
      const ex = sx + side * (fw * (0.2 + R() * spread)) * (over ? 0.5 : 1), ey = over ? cy - fh * (0.1 - R() * 0.9) : H * (0.7 + R() * 0.35);
      x.bezierCurveTo(sx + side * fw * 0.25 * R(), sy + fh * 0.4, ex + (R() - 0.5) * 60, ey - fh * 0.5, ex, ey);
      x.stroke();
    }
  };
  hair(320, 0.95, false);

  // visage
  x.save(); x.beginPath(); x.ellipse(cx, cy, fw, fh, 0, 0, TAU); x.clip();
  g = x.createRadialGradient(cx - fw * 0.15, cy - fh * 0.3, 10, cx, cy, fh * 1.05);
  g.addColorStop(0, '#e9e4d3'); g.addColorStop(0.45, '#b9b39c'); g.addColorStop(0.8, '#5e5644'); g.addColorStop(1, '#17130d');
  x.fillStyle = g; x.fillRect(cx - fw, cy - fh, fw * 2, fh * 2);
  // veines
  for (let i = 0; i < 70; i++) {
    let px = cx + (R() - 0.5) * fw * 1.8, py = cy + (R() - 0.5) * fh * 1.8;
    x.strokeStyle = `rgba(${60 + R() * 50 | 0},${20 + R() * 20 | 0},${40 + R() * 40 | 0},${0.15 + R() * 0.3})`;
    x.lineWidth = 0.6 + R() * 1.6; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 6; k++) { px += (R() - 0.5) * 40; py += (R() - 0.5) * 40; x.lineTo(px, py); }
    x.stroke();
  }
  // ombres des joues
  for (const s of [-1, 1]) {
    g = x.createRadialGradient(cx + s * fw * 0.55, cy + fh * 0.15, 5, cx + s * fw * 0.55, cy + fh * 0.15, fw * 0.5);
    g.addColorStop(0, 'rgba(20,12,8,.55)'); g.addColorStop(1, 'rgba(20,12,8,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  x.restore();

  // yeux : orbites noires, coulures
  for (const s of [-1, 1]) {
    const ex = cx + s * fw * 0.4, ey = cy - fh * 0.2;
    g = x.createRadialGradient(ex, ey, 10, ex, ey, fw * 0.42);
    g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(0.55, 'rgba(25,10,8,.6)'); g.addColorStop(1, 'rgba(25,10,8,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(ex, ey, fw * 0.42, fh * 0.26, s * 0.2, 0, TAU); x.fill();
    x.fillStyle = '#000'; x.beginPath(); x.ellipse(ex, ey, fw * 0.2 + s * 3, fh * 0.13, s * 0.25, 0, TAU); x.fill();
    // coulures
    for (let d = 0; d < 4; d++) {
      const dx = ex + (R() - 0.5) * fw * 0.25, len = fh * (0.25 + R() * 0.7), w = 3 + R() * 7;
      g = x.createLinearGradient(0, ey, 0, ey + len);
      g.addColorStop(0, '#000'); g.addColorStop(0.7, '#1a0000'); g.addColorStop(1, '#3d0000');
      x.fillStyle = g; x.beginPath();
      x.moveTo(dx - w, ey); x.quadraticCurveTo(dx - w * 0.7, ey + len * 0.6, dx - w * 0.4, ey + len);
      x.arc(dx, ey + len, w * 0.5, Math.PI, 0, true);
      x.quadraticCurveTo(dx + w * 0.6, ey + len * 0.6, dx + w, ey); x.fill();
    }
    // reflet rouge
    x.fillStyle = 'rgba(255,40,30,.85)'; x.beginPath(); x.arc(ex + s * 6, ey - 6, 3.5, 0, TAU); x.fill();
    x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.arc(ex + s * 6 - 1, ey - 7, 1.4, 0, TAU); x.fill();
  }

  // nez
  x.fillStyle = 'rgba(0,0,0,.85)';
  for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * fw * 0.07, cy + fh * 0.12, fw * 0.035, fh * 0.03, s * 0.6, 0, TAU); x.fill(); }

  // bouche hurlante
  const mx = cx, my = cy + fh * 0.5, mw = fw * 0.3, mh = fh * 0.32;
  g = x.createRadialGradient(mx, my, 4, mx, my, mh);
  g.addColorStop(0, '#000'); g.addColorStop(0.75, '#120000'); g.addColorStop(1, '#3a0606');
  x.fillStyle = g; x.beginPath(); x.ellipse(mx, my, mw, mh, 0, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(70,10,10,.9)'; x.lineWidth = 4; x.stroke();
  const teeth = (top) => {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a0 = (top ? Math.PI : 0) + (i / n) * Math.PI, a1 = (top ? Math.PI : 0) + ((i + 1) / n) * Math.PI;
      const p0 = [mx + Math.cos(a0) * mw, my + Math.sin(a0) * mh], p1 = [mx + Math.cos(a1) * mw, my + Math.sin(a1) * mh];
      const am = (a0 + a1) / 2, len = 0.25 + R() * 0.35;
      const tip = [mx + Math.cos(am) * mw * (1 - len), my + Math.sin(am) * mh * (1 - len)];
      x.fillStyle = `rgb(${200 + R() * 30 | 0},${185 + R() * 30 | 0},${130 + R() * 30 | 0})`;
      x.beginPath(); x.moveTo(...p0); x.lineTo(...tip); x.lineTo(...p1); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(60,30,10,.7)'; x.lineWidth = 1; x.stroke();
    }
  };
  teeth(true); teeth(false);

  // mèches devant le visage
  hair(60, 0.8, true);

  // grain + teinte
  const img = x.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (R() - 0.5) * 46;
    d[i] = Math.min(255, Math.max(0, d[i] * 1.05 + n + 6)); d[i + 1] = Math.max(0, d[i + 1] * 0.9 + n); d[i + 2] = Math.max(0, d[i + 2] * 0.85 + n);
  }
  x.putImageData(img, 0, 0);

  // vignettage
  g = x.createRadialGradient(cx, cy, H * 0.2, cx, cy, H * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.92)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // bandes glitch
  for (let i = 0; i < 9; i++) {
    const y = R() * H, h = 4 + R() * 26, dx = (R() - 0.5) * 70;
    x.drawImage(c, 0, y, W, h, dx, y, W, h);
    if (R() < 0.4) { x.fillStyle = `rgba(255,0,0,${0.08 + R() * 0.12})`; x.fillRect(0, y, W, h); }
  }
  return c;
}

let scareURL = null;
async function loadScare() {
  if (scareURL) URL.revokeObjectURL(scareURL);
  let blob = null;
  if (S.img === 'custom') blob = await DB.get('img').catch(() => null);
  if (!blob) blob = await new Promise(r => genScare().toBlob(r, 'image/jpeg', 0.92));
  scareURL = URL.createObjectURL(blob);
  const im = $('#scareImg'); im.src = scareURL;
  try { await im.decode(); } catch {}
  $('#imgPreview').src = scareURL;
}

/* ---------------- son ---------------- */
let AC = null, customAudio = null;
function unlockAudio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function distCurve(k) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const v = i * 2 / n - 1; c[i] = (3 + k) * v * 20 * Math.PI / 180 / (Math.PI + k * Math.abs(v)); } return c; }
function scream() {
  if (!S.sound) return;
  if (S.customSound && customAudio) { customAudio.currentTime = 0; customAudio.volume = 1; customAudio.play().catch(() => {}); return; }
  if (!AC) return;
  const t = AC.currentTime, dur = 1.9;
  const out = AC.createGain();
  out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(1, t + 0.03);
  out.gain.setValueAtTime(1, t + dur - 0.5); out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const sh = AC.createWaveShaper(); sh.curve = distCurve(300); sh.oversample = '4x';
  const comp = AC.createDynamicsCompressor();
  sh.connect(out); out.connect(comp); comp.connect(AC.destination);
  [480, 730, 1050, 1390, 1820].forEach((f, i) => {
    const o = AC.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'square';
    o.frequency.setValueAtTime(f * 0.55, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.1); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + dur);
    const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = 5.5 + i * 1.9; lg.gain.value = f * 0.05;
    l.connect(lg); lg.connect(o.frequency);
    const g = AC.createGain(); g.gain.value = 0.16; o.connect(g); g.connect(sh);
    o.start(t); o.stop(t + dur); l.start(t); l.stop(t + dur);
  });
  const nb = AC.createBuffer(1, AC.sampleRate * dur | 0, AC.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const ns = AC.createBufferSource(); ns.buffer = nb;
  const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
  const ng = AC.createGain(); ng.gain.value = 0.45; ns.connect(bp); bp.connect(ng); ng.connect(sh); ns.start(t);
}
async function loadCustomSound() {
  const b = await DB.get('sound').catch(() => null);
  if (customAudio) { URL.revokeObjectURL(customAudio.src); customAudio = null; }
  if (b) { customAudio = new Audio(URL.createObjectURL(b)); customAudio.preload = 'auto'; }
}

/* ---------------- capture (vidéo) ---------------- */
function snap(v, mirror, maxW) {
  const w = v.videoWidth, h = v.videoHeight; if (!w) return null;
  const k = Math.min(1, maxW / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d');
  if (mirror) { x.translate(c.width, 0); x.scale(-1, 1); }
  x.drawImage(v, 0, 0, c.width, c.height); return c;
}
const toBlob = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
function luma(c) {
  const t = document.createElement('canvas'); t.width = t.height = 16;
  const x = t.getContext('2d'); x.drawImage(c, 0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16).data; let s = 0;
  for (let i = 0; i < d.length; i += 4) s += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  return s / 256;
}
function pickMime() {
  if (!window.MediaRecorder) return null;
  // VP8/WebM d'abord : l'encodage H.264 de certains Android donne des vidéos noires
  const list = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];
  return list.find(m => MediaRecorder.isTypeSupported?.(m)) || '';
}
const extOf = type => (type || '').includes('mp4') ? 'mp4' : 'webm';

let busy = false, session = null, sideWasTemp = false;
let quitWanted = false, captureDone = false, quitSignal = null, quitTimer = 0;

function onQuit() {
  quitWanted = true;
  const q = $('#quit'); q.disabled = true; q.textContent = '…';
  quitSignal && quitSignal();
  if (captureDone) showReveal();
}
$('#quit').addEventListener('click', e => { e.stopPropagation(); onQuit(); });

async function shoot() {
  if (busy || !live(mainStream)) return;
  busy = true; quitWanted = false; captureDone = false;
  let quitP = new Promise(r => quitSignal = r);
  unlockAudio();
  const th = snap(vf, facing === 'user', 300);
  if (th) $('#thumb').style.backgroundImage = `url(${th.toDataURL('image/jpeg', 0.7)})`;

  // déclic : très bref noir comme un vrai obturateur, puis le piège
  $('#blink').classList.add('on');
  await sleep(60);
  const sc = $('#scare'); sc.hidden = false; sc.classList.add('on');
  $('#blink').classList.remove('on');
  const tScare = now();
  scream();
  if (S.vibrate && navigator.vibrate) navigator.vibrate([400, 80, 600]);
  const q = $('#quit'); q.hidden = true; q.disabled = false; q.textContent = 'Quitter';
  clearTimeout(quitTimer); quitTimer = setTimeout(() => { q.hidden = false; }, S.quitAfter);

  // source : caméra selfie
  let src = null; sideWasTemp = false;
  try {
    if (facing === 'user') src = vf;
    else if (live(sideStream)) src = fv;
    else {
      stop(mainStream); mainStream = null;            // libère la caméra arrière
      sideStream = await gum('user', false); sideWasTemp = true;
      await attach(fv, sideStream); await nextFrame(fv);
      src = fv;
    }
  } catch { src = null; }
  const mode = sideWasTemp ? 'bascule' : (src === vf ? 'selfie' : 'simultanée');

  if (S.capture === 'photo') {
    const frames = [];
    if (src) {
      const wait = S.delay - (now() - tScare); if (wait > 0) await sleep(wait);
      for (let i = 0; i < S.burst; i++) {
        const c = snap(src, true, 1600);
        if (c) frames.push({ c, t: Math.round(now() - tScare) });
        if (i < S.burst - 1) await sleep(S.interval);
      }
    }
    if (sideWasTemp) { stop(sideStream); sideStream = null; fv.srcObject = null; }
    let best = 0;
    if (frames.length) {
      const L = frames.map(f => luma(f.c)), maxL = Math.max(...L);
      best = L.findIndex(l => l >= Math.max(18, maxL * 0.75)); if (best < 0) best = 0;
    }
    const blobs = await Promise.all(frames.map(f => toBlob(f.c)));
    session = { id: Date.now(), date: new Date().toISOString(), best, mode,
                frames: blobs.map((b, i) => ({ blob: b, t: frames[i].t })) };
    if (blobs.length) DB.addShot(session).then(pruneShots).catch(() => {});
  } else {
    let video = null, poster = null, t0 = 0, t1 = 0, err = '';
    if (src) {
      const wait = S.recStart - (now() - tScare); if (wait > 0) await Promise.race([sleep(wait), quitP]);
      const mime = pickMime();
      let rec = null, chunks = [], stopped = null;
      if (mime === null) err = 'enregistrement vidéo non pris en charge';
      else {
        try {
          rec = new MediaRecorder(src.srcObject, mime ? { mimeType: mime, videoBitsPerSecond: 4e6 } : { videoBitsPerSecond: 4e6 });
          rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onerror = e => { err = 'erreur enregistreur : ' + (e.error?.name || '?'); };
          stopped = new Promise(r => rec.onstop = r);
          rec.start(250);                         // morceaux de 250 ms : rien n'est perdu si l'arrêt se passe mal
        } catch (e) { rec = null; err = 'enregistreur : ' + e.name; }
      }
      t0 = Math.round(now() - tScare);
      // aperçu à 1 s d'enregistrement
      const posterAt = sleep(1000).then(() => { if (!poster) { const pc = snap(src, false, 900); if (pc) return toBlob(pc).then(b => poster = b); } });
      const maxLeft = S.recMax - (now() - tScare);
      await Promise.race([sleep(Math.max(0, maxLeft)), quitP]);
      if (!poster) { const pc = snap(src, false, 900); if (pc) poster = await toBlob(pc); }
      t1 = Math.round(now() - tScare);
      if (rec && rec.state !== 'inactive') {
        try { rec.requestData?.(); rec.stop(); await Promise.race([stopped, sleep(2000)]); } catch (e) { err = err || 'arrêt : ' + e.name; }
      }
      if (chunks.length) video = new Blob(chunks, { type: (rec && rec.mimeType) || mime || 'video/webm' });
      else if (!err) err = 'aucune donnée vidéo reçue';
      posterAt.catch(() => {});
    } else err = 'caméra selfie indisponible';
    if (sideWasTemp) { stop(sideStream); sideStream = null; fv.srcObject = null; }
    session = { id: Date.now(), date: new Date().toISOString(), video, poster, t0, t1, mode, err };
    if (video || poster) DB.addShot(session).then(pruneShots).catch(() => {});
  }

  captureDone = true;
  if (quitWanted) showReveal();
}
$('#shutter').addEventListener('click', shoot);
document.addEventListener('keydown', e => { if ((e.key === 'AudioVolumeUp' || e.key === 'AudioVolumeDown' || e.key === ' ') && !busy && $('#settings').hidden && $('#reveal').hidden) { e.preventDefault(); shoot(); } });


async function pruneShots() {
  const all = (await DB.shots()).sort((a, b) => b.id - a.id);
  for (const s of all.slice(30)) await DB.delShot(s.id);
}

/* ---------------- révélation ---------------- */
let revealURLs = [], revealIdx = 0;
// compatible vidéos, rafales de photos et anciennes réactions
const posterOf = s => s.poster || (s.frames ? (s.frames[s.best] || s.frames[0])?.blob : null);
function showReveal() {
  if (!$('#reveal').hidden) return;
  clearTimeout(quitTimer); $('#quit').hidden = true;
  const sc = $('#scare'); sc.classList.remove('on'); sc.hidden = true;
  $('#reveal').hidden = false;
  revealURLs.forEach(URL.revokeObjectURL); revealURLs = [];
  const v = $('#revealVid'), im = $('#revealImg'), strip = $('#revealStrip');
  v.pause(); v.removeAttribute('src'); v.hidden = true; im.hidden = true; im.removeAttribute('src');
  strip.innerHTML = ''; strip.hidden = true;
  if (session?.video) {
    const p = posterOf(session); if (p) { const pu = URL.createObjectURL(p); revealURLs.push(pu); v.poster = pu; }
    const u = URL.createObjectURL(session.video); revealURLs.push(u);
    const info = `de +${session.t0} à +${session.t1} ms · ${extOf(session.video.type).toUpperCase()} ${Math.round(session.video.size / 1024)} Ko`;
    v.onerror = () => {
      v.hidden = true; const p2 = posterOf(session);
      if (p2) { im.src = URL.createObjectURL(p2); revealURLs.push(im.src); im.hidden = false; }
      $('#revealTime').textContent = info + ' · lecture impossible ici, le fichier reste enregistrable';
    };
    // les WebM de MediaRecorder n'ont pas de durée : sans ce correctif la boucle reste figée ou noire
    v.onloadedmetadata = () => {
      if (v.duration === Infinity || isNaN(v.duration)) {
        v.ontimeupdate = () => { v.ontimeupdate = null; v.currentTime = 0; v.play().catch(() => {}); };
        v.currentTime = 1e101;
      } else v.play().catch(() => {});
    };
    v.src = u; v.hidden = false;
    $('#revealTime').textContent = info;
  } else if (session?.frames?.length) {
    session.frames.forEach((f, i) => {
      const u = URL.createObjectURL(f.blob); revealURLs.push(u);
      const t = document.createElement('img'); t.src = u; t.onclick = () => pick(i); strip.appendChild(t);
    });
    strip.hidden = session.frames.length < 2; im.hidden = false;
    pick(session.best || 0);
  } else if (session?.poster) {
    const u = URL.createObjectURL(session.poster); revealURLs.push(u); im.src = u; im.hidden = false;
    $('#revealTime').textContent = 'aperçu seulement' + (session.err ? ' · ' + session.err : '');
  } else $('#revealTime').textContent = 'Rien capturé' + (session?.err ? ' : ' + session.err : '');
}
function pick(i) {
  revealIdx = i;
  $('#revealImg').src = revealURLs[i];
  $('#revealTime').textContent = `+${session.frames[i].t} ms`;
  [...$('#revealStrip').children].forEach((t, k) => t.classList.toggle('on', k === i));
}
function fileOfSession() {
  const blob = session.video || (session.frames ? session.frames[revealIdx]?.blob : null) || session.poster;
  if (!blob) return null;
  const d = new Date(session.id), p = n => String(n).padStart(2, '0');
  const ext = session.video ? extOf(blob.type) : 'jpg';
  const suf = session.frames ? `_${revealIdx + 1}` : '';
  return new File([blob], `reaction_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${suf}.${ext}`, { type: blob.type || 'image/jpeg' });
}
function download(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('#rvSave').onclick = () => { const f = session && fileOfSession(); if (f) { download(f); toast('Enregistré dans Téléchargements'); } };
$('#rvShare').onclick = async () => {
  const f = session && fileOfSession(); if (!f) return;
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'Sa réaction' }); } catch {} }
  else { download(f); toast('Partage indisponible : fichier téléchargé'); }
};
async function rearm() {
  $('#reveal').hidden = true;
  const v = $('#revealVid'); v.pause(); v.removeAttribute('src');
  $('#thumb').style.backgroundImage = '';
  busy = false; clearTimeout(quitTimer); $('#quit').hidden = true;
  if (!live(mainStream)) await startMain(facing);
  if (facing === 'environment' && concurrent === 'yes' && !live(sideStream)) prepareSide();
}
$('#rvAgain').onclick = rearm;
$('#rvSettings').onclick = async () => { await rearm(); openSettings(); };

/* ---------------- réglages ---------------- */
function bindSettings() {
  document.querySelectorAll('input[name=img]').forEach(r => { r.checked = r.value === S.img; r.onchange = () => { S.img = r.value; saveS(); loadScare(); }; });
  const chk = (id, k, after) => { const el = $(id); el.checked = !!S[k]; el.onchange = () => { S[k] = el.checked; saveS(); after && after(); }; };
  chk('#optSound', 'sound'); chk('#optCustomSound', 'customSound'); chk('#optVibrate', 'vibrate');
  const num = (id, k, min, max) => { const el = $(id); el.value = S[k]; el.onchange = () => { const v = Math.max(min, Math.min(max, Math.round(+el.value || 0))); S[k] = v; el.value = v; saveS(); }; };
  num('#optRecStart', 'recStart', 0, 5000); num('#optRecMax', 'recMax', 1000, 15000);
  num('#optDelay', 'delay', 0, 2000); num('#optBurst', 'burst', 1, 12); num('#optInterval', 'interval', 60, 600);
  const showCap = () => { $('#capVideo').hidden = S.capture !== 'video'; $('#capPhoto').hidden = S.capture !== 'photo'; };
  document.querySelectorAll('input[name=cap]').forEach(r => { r.checked = r.value === S.capture; r.onchange = () => { S.capture = r.value; saveS(); showCap(); }; });
  showCap(); num('#optQuitAfter', 'quitAfter', 0, 15000);
  $('#fileImg').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    await DB.set('img', f); S.img = 'custom'; saveS();
    document.querySelector('input[name=img][value=custom]').checked = true; loadScare();
  };
  $('#fileSound').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    await DB.set('sound', f); S.customSound = true; $('#optCustomSound').checked = true; saveS(); loadCustomSound();
  };
  $('#testSound').onclick = () => { unlockAudio(); const was = S.sound; S.sound = true; scream(); S.sound = was; };
  $('#reprobe').onclick = async () => { $('#camInfo').textContent = 'Test en cours…'; await prepareSide(true); };
  $('#closeSettings').onclick = closeSettings;
}
async function renderGallery() {
  const g = $('#gallery'); g.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src)); g.innerHTML = '';
  const all = (await DB.shots().catch(() => [])).sort((a, b) => b.id - a.id);
  if (!all.length) { g.innerHTML = '<div class="empty">Aucune réaction pour l\'instant.</div>'; return; }
  for (const s of all) {
    const pb = posterOf(s); if (!pb) continue;
    const cell = document.createElement('div'); cell.className = 'cell';
    const im = document.createElement('img'); im.src = URL.createObjectURL(pb);
    const lab = document.createElement('span'); lab.textContent = (s.video ? '▶ ' : '') + new Date(s.id).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    cell.append(im, lab);
    cell.onclick = () => { session = s; closeSettings(false); busy = true; showReveal(); };
    g.appendChild(cell);
  }
}
function openSettings() {
  unlockAudio();
  $('#introHint').hidden = S.setupDone;
  camInfo(); renderGallery();
  $('#settings').hidden = false;
}
function closeSettings(markDone = true) {
  $('#settings').hidden = true;
  if (markDone !== false) { S.setupDone = true; saveS(); }
  goFullscreen();
}

/* ---------------- plein écran, veille, cycle de vie ---------------- */
const standalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
function goFullscreen() {
  if (standalone() || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('portrait').catch(() => {})).catch(() => {});
}
document.addEventListener('pointerdown', () => { unlockAudio(); if (S.setupDone && $('#settings').hidden) goFullscreen(); }, { once: false, passive: true });

let wake = null;
async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    stop(mainStream); mainStream = null; stop(sideStream); sideStream = null; fv.srcObject = null;
  } else if (!busy) {
    await startMain(facing); keepAwake();
    if (facing === 'environment' && concurrent === 'yes') prepareSide();
  }
});

/* ---------------- démarrage ---------------- */
(async function init() {
  bindSettings();
  selectMode(document.querySelector('#modeTrack span.on'));
  loadScare(); loadCustomSound();
  if (!navigator.mediaDevices?.getUserMedia) { showCamError(); return; }
  const ok = await startMain('environment');
  keepAwake();
  if (!S.setupDone) openSettings();
  if (ok) prepareSide();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
