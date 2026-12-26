// The putter on the ball, the ball over the green, the ball in the cup: the recordings of our web game (all CC0, see web/CREDITS.md).
// It wakes only when he plays a putt and lets go again after it, so that his own music is not stopped by looking at a green.
(function (G) {
'use strict'
const files = { putt: 'sound/putt.mp3', putt2: 'sound/putt2.mp3', cup: 'sound/cup.mp3' }, raw = {}, buf = {}
let ac = null, out = null, media = null, noise = null, hiss = null, off = 0
for (const k in files) raw[k] = fetch(files[k]).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)
function quiet() { // iPhones mute page sound when the ringer is off, but not beside a playing media element: a silent one
  if (media) return media
  const n = 8000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i) }
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true)
  media = document.createElement('audio'); media.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); media.loop = true; media.setAttribute('playsinline', ''); media.style.display = 'none'; document.body.append(media)
  return media
}
async function wake() { // from a tap only
  clearTimeout(off)
  try {
    quiet().play().catch(() => {})
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
      ac = new AC(); out = ac.createGain(); out.gain.value = 1; out.connect(ac.destination)
      const n = ac.sampleRate * 2 | 0; noise = ac.createBuffer(1, n, ac.sampleRate); const w = noise.getChannelData(0); for (let i = 0; i < n; i++) w[i] = Math.random() * 2 - 1
    }
    await Promise.all([ac.state === 'running' ? 0 : ac.resume(), ...Object.keys(raw).map(async k => { if (buf[k]) return; const b = await raw[k]; if (b) { raw[k] = null; buf[k] = await new Promise((ok, no) => ac.decodeAudioData(b, ok, no)) } })])
  } catch (e) {}
}
function sleep(s) { clearTimeout(off); off = setTimeout(() => { if (hiss) return; try { media && media.pause(); ac && ac.suspend() } catch (e) {} }, s * 1000) }
const live = () => ac && ac.state === 'running'
function clip(k, gain, rate) { if (!live() || !buf[k]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf[k]; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(out); s.start() }
function tone(f, f2, d, gain, t = 0) { if (!live()) return; const n = ac.currentTime + t, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(f2, n + d); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(gain, n + .001); g.gain.exponentialRampToValueAtTime(.0001, n + d); o.connect(g).connect(out); o.start(n); o.stop(n + d + .02) }
async function tap(p) { // p: 0 soft .. 1 hard
  await wake()
  clip(Math.random() < .5 ? 'putt' : 'putt2', .4 + .7 * p, .97 + Math.random() * .06); tone(640, 520, .05, .05 + .08 * p)
}
function roll(v) { // metres a second; 0: it lies
  if (!(v > .02)) { if (hiss) { hiss.g.gain.setTargetAtTime(0, ac.currentTime, .06); hiss.s.stop(ac.currentTime + .4); hiss = null } return }
  if (!live()) return
  if (!hiss) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = .8; g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(); hiss = { s, f, g } }
  hiss.g.gain.setTargetAtTime(Math.min(v / 3.5, 1) * .07, ac.currentTime, .05); hiss.f.frequency.setTargetAtTime(260 + 240 * Math.min(v, 4), ac.currentTime, .06)
}
function cup() { clip('cup', 1.1, 1); tone(260, 130, .09, .22); tone(210, 120, .06, .1, .11) }
G.sound = { tap, roll, cup, sleep, state: () => ({ ac: ac && ac.state, have: Object.keys(buf) }) }
})(globalThis.GR = globalThis.GR || {})
