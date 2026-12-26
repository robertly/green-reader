// The camera: the game's Hud/ReadCam.luau (what the finger touches stays under the finger) and the two standard views of Hud/Reader.luau.
// cam: { x, y, z, yaw, pitch, fov } metres, radians, degrees. yaw from +x to +z; seen from straight above it is what points up the picture.
(function (G) {
'use strict'
const { sin, cos, tan, atan, atan2, abs, min, max, sqrt, hypot, PI } = Math
const LOW = 8 * PI / 180, HIGH = 86 * PI / 180, FAR = 30, WIDE = 50, ABOVE = 46
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
const smooth = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t) }
const wrap = a => atan2(sin(a), cos(a))
const lens = (c, h) => h / 2 / tan(c.fov * PI / 360)
function axes(yaw, pitch) {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch)
  return [[cy * cp, -sp, sy * cp], [-sy, 0, cy], [cy * sp, cp, sy * sp]] // forward, right, up
}
function ray(c, w, h, x, y) {
  const [f, r, u] = axes(c.yaw, c.pitch), F = lens(c, h), a = (x - w / 2) / F, b = (h / 2 - y) / F
  return { x: f[0] + r[0] * a + u[0] * b, y: f[1] + u[1] * b, z: f[2] + r[2] * a + u[2] * b }
}
function hit(c, w, h, x, y, level, most) {
  const d = ray(c, w, h, x, y), t = clamp(d.y < -1e-4 ? (level - c.y) / d.y : most, .05, most)
  return [{ x: c.x + d.x * t, y: c.y + d.y * t, z: c.z + d.z * t }, t]
}
function see(c, w, h, p) { // place on the screen, and depth
  const [f, r, u] = axes(c.yaw, c.pitch), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z
  const d = dx * f[0] + dy * f[1] + dz * f[2], F = lens(c, h) / max(d, 1e-3)
  return [w / 2 + (dx * r[0] + dz * r[2]) * F, h / 2 - (dx * u[0] + dy * u[1] + dz * u[2]) * F, d]
}
function hold(c, w, h, p, depth, x, y) { const d = ray(c, w, h, x, y); c.x = p.x - d.x * depth; c.y = p.y - d.y * depth; c.z = p.z - d.z * depth }
function slide(c, w, h, level, most, x0, y0, x1, y1) {
  const [p] = hit(c, w, h, x0, y0, level, most), [q] = hit(c, w, h, x1, y1, level, most)
  c.x += p.x - q.x; c.z += p.z - q.z
}
function zoom(c, w, h, p, d, x, y, k, turn, least, far) {
  const F = lens(c, h)
  c.yaw -= turn
  hold(c, w, h, p, clamp(d / k, min(least * F, d), max(far * F, d)), x, y)
}
function two(c, w, h, level, most, a0, b0, a1, b1, least, far) {
  const x0 = (a0.x + b0.x) / 2, y0 = (a0.y + b0.y) / 2, ux = b0.x - a0.x, uy = b0.y - a0.y, vx = b1.x - a1.x, vy = b1.y - a1.y
  const [p, d] = hit(c, w, h, x0, y0, level, most)
  zoom(c, w, h, p, d, x0, y0, max(hypot(vx, vy), 12) / max(hypot(ux, uy), 12), atan2(ux * vy - uy * vx, ux * vx + uy * vy), least, far)
  slide(c, w, h, level, most, x0, y0, (a1.x + b1.x) / 2, (a1.y + b1.y) / 2)
}
function need(half, off, pitch, F, wide, tall) {
  const a = half * abs(sin(off)), b = half * abs(cos(off)), near = b * cos(pitch)
  return min(FAR, max(a * F / wide + near, b * sin(pitch) * F / tall + near, near + 1.2))
}
function round(c, w, h, p, line, fresh, tx, ty) {
  const [x, y, d] = see(c, w, h, p)
  return { p, x, y, depth: d, line, yaw: c.yaw, pitch: c.pitch, fov: c.fov, fresh, tx: tx ?? x, ty: ty ?? y, ratio: line ? d / need(line.half, c.yaw - line.aim, c.pitch, lens(c, h), line.wide, line.tall) : 1 }
}
function go(c, w, h, o, dx, dy) {
  const k = 2.8 / max(300, min(w, h))
  c.yaw += dx * k * .5 // sideways half as quick as up and down: a full swipe goes a quarter round
  c.pitch = clamp(c.pitch + dy * k, min(LOW, c.pitch), max(HIGH, c.pitch))
  const l = o.line, g = l ? smooth(max(abs(c.yaw - o.yaw) / .9, abs(c.pitch - o.pitch) / .6)) : 0
  c.fov = o.fov + (WIDE - o.fov) * g
  let d = o.depth
  if (l) d = need(l.half, c.yaw - l.aim, c.pitch, lens(c, h), l.wide, l.tall) * (o.fresh ? o.ratio + (1 - o.ratio) * g : o.ratio)
  hold(c, w, h, o.p, min(d, max(FAR, o.depth)), o.x + (o.tx - o.x) * g, o.y + (o.ty - o.y) * g)
}
function keep(c, w, h, x, y, level, gx, gz, r) { // the green is never lost
  const away = hypot(c.x - gx, c.z - gz), d = ray(c, w, h, x, y), flat = hypot(d.x, d.z)
  let t = d.y < -1e-4 ? (level - c.y) / d.y : 1e6
  if (flat > 1e-6) t = min(t, max(1.5 * r, away) / flat)
  const qx = c.x + d.x * t - gx, qz = c.z + d.z * t - gz, q = hypot(qx, qz)
  if (q > r) { c.x -= qx * (1 - r / q); c.z -= qz * (1 - r / q) }
}
// from above: the whole green in the free picture (top..low), turned so that it is as large as it can be, but rather as he comes up to it
function above(ring, come, w, h, top, low, ground, way) {
  const W = w - 28, H = max(80, low - top - 12)
  let best = null
  for (let i = 0; i < 36; i++) {
    const a = way ?? i * PI / 18, ux = cos(a), uz = sin(a)
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9
    for (const q of ring) { const u = q[0] * ux + q[1] * uz, r = -q[0] * uz + q[1] * ux; a0 = min(a0, u); a1 = max(a1, u); b0 = min(b0, r); b1 = max(b1, r) }
    const m = max((a1 - a0 + 3) / H, (b1 - b0 + 3) / W), s = m * (1 + .12 * (1 - cos(a - come)))
    if (!best || s < best.s) best = { s, m, a, a0, a1, b0, b1 }
  }
  const { m, a, a0, a1, b0, b1 } = best, ux = cos(a), uz = sin(a), cu = (a0 + a1) / 2 + ((top + low) / 2 - h / 2) * m, cr = (b0 + b1) / 2
  return { x: cu * ux - cr * uz, z: cu * uz + cr * ux, y: ground + m * h / 2 / tan(ABOVE * PI / 360), yaw: a, pitch: PI / 2, fov: ABOVE, m }
}
// the lens for two things at given heights of the picture (Play/Line.lens)
function frame(a, b, ball, far, high, least, most) {
  let lo = high / 2 / tan(most * PI / 360), hi = high / 2 / tan(least * PI / 360)
  const u = (ball - .5) * high, v = (.5 - far) * high
  for (let i = 0; i < 40; i++) { const f = (lo + hi) / 2; if (atan(u / f) + atan(v / f) > a - b) lo = f; else hi = f }
  const f = (lo + hi) / 2
  return [a - atan(u / f), f]
}
function behind(ball, pin, aim, height, w, h, top, low) {
  const BACK = 1.9, UP = 1.15, g = height(ball.x, ball.z), x = ball.x - cos(aim) * BACK, z = ball.z - sin(aim) * BACK
  const y = max(g + UP, height(x, z) + .5), D = hypot(pin.x - x, pin.z - z), aside = abs(wrap(atan2(pin.z - z, pin.x - x) - aim))
  let [down, f] = frame(atan((y - g) / BACK), atan((y - pin.y) / D), (low - 46) / h, (top + 46) / h, h, 20, 72)
  const wide = tan(min(aside + .035, 1)) / (w / h)
  if (h / 2 / f < wide) { f = h / 2 / wide; down = atan((y - g) / BACK) - atan(((low - 46) / h - .5) * h / f) }
  return { x, y, z, yaw: aim, pitch: down, fov: atan(h / 2 / f) * 360 / PI }
}
function mix(a, b, k) {
  const q = {}
  for (const n of ['x', 'y', 'z', 'pitch', 'fov']) q[n] = a[n] + (b[n] - a[n]) * k
  q.yaw = a.yaw + wrap(b.yaw - a.yaw) * k
  return q
}
G.camera = { axes, ray, hit, see, slide, zoom, two, round, go, keep, above, behind, mix, lens, smooth, wrap, clamp }
})(globalThis.GR = globalThis.GR || {})
