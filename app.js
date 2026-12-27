// The screen of the green reader: after "Read greens" of the Roblox game (Hud/Reader.luau), for a phone held upright in one hand.
(function (G) {
'use strict'
const { sums, ground, camera: C, place, draw, store, sound } = G
const { sin, cos, atan2, sqrt, hypot, abs, min, max, floor, exp, PI } = Math
const $ = id => document.getElementById(id), body = document.body
const WAYS = [{ past: sums.DIES, words: ['Dies', 'Dies'] }, { past: .4572, words: ['18 past', '45 cm'] }, { past: .9144, words: ['36 past', '90 cm'] }, { past: 1.8288, words: ['72 past', '180 cm'] }] // inches past the hole
const BALL = .0213, CUP = .054 // true sizes
const across = (b, h) => { const c = max(CUP / metres(h), isAbove || soft < .5 ? 8 : 5), t = BALL / metres(b); return max(min(t, c * .8), soft < .5 ? c * .45 : 4.5) } // the ball on the screen: never larger than the hole, though it lies nearer
const IN = 39.3701, FT = 3.28084

let courses = [], course = null, hole = null, land = null, pin = null, ball = null // ball { x, z }, pin { x, y, z }: one table, the sums look at it
let solver = null, sim = null, lines = [], pick = 1, stimp = null, turf = null, metric = store.words.get('units') === 'm'
let view = null, W = 0, H = 0, bar = 150
let cam = null, own = null, start = null, moved = 1, up = 0, isAbove = true // cam: the picture as it is; own: where his fingers put the camera, null: the standard view
let flagMode = false, sheet = false, picker = false, roll = null, held = null, spot = null, busy = true
let run = 0
const memory = {} // ball and flag of each green, for this visit only

// ---------------------------------------------------------------- words, as in the game (Hud/Kit, Hud/Reader)
const rnd = v => floor(v + .5), one = v => v.toFixed(1)
function inches(m) { m = abs(m); if (metric) return m < 1 ? rnd(m * 100) + ' cm' : one(m) + ' m'; const n = rnd(m * IN); return n < 36 ? n + ' in' : rnd(m * FT) + ' ft' }
function aside(m) { const n = rnd(abs(m) * IN); if (metric || n < 48) return inches(m); return n % 12 ? `${floor(n / 12)} ft ${n % 12} in` : n / 12 + ' ft' }
function strength(m) { if (metric) return m.toFixed(2) + ' m'; let n = rnd(m * IN); if (n >= 114) return rnd(n / 12) + ' ft'; n = rnd(n / 6) * 6; return n < 12 ? '6 in' : n / 12 + ' ft' }
function length(m) { if (metric) return m < .5 ? rnd(m * 100) + ' cm' : one(m) + ' m'; return m < .5 ? rnd(m * IN) + ' in' : (m * FT < 9.75 ? rnd(m * FT * 2) / 2 : rnd(m * FT)) + ' ft' }
function rise(dy, D) {
  const way = dy > 0 ? ' uphill' : ' downhill'
  if (metric) return abs(dy) < (D < 3 ? .006 : .02) ? 'level' : inches(dy) + way
  const n = rnd(abs(dy) * IN * 2) / 2
  if (D < 3 && n && n < 6) return n + ' in' + way
  return abs(dy) * IN < (D < 3 ? .25 : .75) ? 'level' : inches(dy) + way
}
function answer(q) { // [how far aside, how hard]
  if (!q) return ['Reading', '']
  if (q.ok) return [abs(q.off) * IN < .5 ? 'Straight' : aside(q.off) + (q.off > 0 ? ' right' : ' left'), 'like ' + strength(q.L)]
  if (q.why === 'steep') return ['Too steep', 'runs ' + inches(q.least) + ' past']
  if (q.why === 'far') return ['Too far', 'for a putter']
  if (q.why === 'fast') return ['Too fast', 'to drop']
  return ['No line', 'from here']
}
function trust(h) {
  if (h.mark === 'rough') return 'Slopes only roughly known here: trust your eyes'
  if (h.inch) return `Real green, measured${h.year ? ' ' + h.year : ''}. About ${metric ? rnd(h.inch * 2.54) + ' cm' : max(1, rnd(h.inch)) + ' in'} off at ${metric ? '3 m' : '10 ft'}`
  return metric ? 'Real green. Can be several cm off at 3 m' : 'Real green. Can be a few inches off at 10 ft'
}
let told = 0
function say(words, seconds) {
  const me = ++told
  $('say').textContent = words; $('say').hidden = !words
  if (words && land && !busy) clearOf()
  if (words && seconds) setTimeout(() => { if (me === told) $('say').hidden = true }, seconds * 1000)
}

// ---------------------------------------------------------------- the ball, the flag and the lines
const good = (x, z) => { const d = land.edge(x, z); return d < 1.3 && (d < 0 || land.surface(x, z) === 1) }
function put(x, z) { // as near to there as a ball may lie
  const dx = x - pin.x, dz = z - pin.z, d = hypot(dx, dz)
  if (d < .35) return false
  if (!good(x, z)) {
    let k = 1
    while (k > .02 && !good(pin.x + dx * k, pin.z + dz * k)) k -= max(.01, .15 / d)
    if (k * d < .5) return false
    x = pin.x + dx * k; z = pin.z + dz * k
  }
  if (ball && hypot(ball.x - x, ball.z - z) < 1e-3) return false
  ball = { x, z }
  return true
}
function plant(x, z) {
  if (hypot(ball.x - x, ball.z - z) < .5 || land.edge(x, z) > -1) return false
  pin.x = x; pin.z = z; pin.y = land.height(x, z)
  return true
}
function learn() {
  sim = sums.physics(land, pin, turf)
  solver = sums.reader({ sim, pin, turf, height: land.height, lie: land.surface })
  lines = []
}
const best = i => { const q = lines[i]; return q ? q.ok ? q : q.slow : null }
function solve(rough) { // while a finger moves the ball: only the chosen speed, and quicker
  let guess = null
  const now = []
  WAYS.forEach((w, i) => {
    if (rough && i !== pick) return
    const o = lines[i], g = guess || (o && o.L && o.at ? { aim: o.aim + atan2(pin.z - ball.z, pin.x - ball.x) - atan2(o.pz - o.at.z, o.px - o.at.x), L: o.L } : null)
    const r = solver.solve(ball, w.past, g, rough)
    if (!r.ok && r.why === 'fast' && r.L) r.ok = r.quick = true // the line all the same, with a warning: over the middle the hole does not take it at this speed
    r.at = ball; r.px = pin.x; r.pz = pin.z; r.rough = rough
    now[i] = r
    if (r.L) guess = { aim: r.aim, L: r.L }
  })
  lines = now
  trace(); words()
}
let aimAt = null
function trace() { // the line on the ground
  const q = best(pick), y = land.height, m = memory[course.id + hole.number] = memory[course.id + hole.number] || {}
  if (!(spot && spot.ball === ball)) { m.ball = ball } // his real place is not even kept for this visit
  m.pin = { x: pin.x, z: pin.z }
  if (q && q.path.length > 1) {
    const p = q.path, n = min(140, p.length), o = []
    for (let i = 0; i < n; i++) { const v = p[rnd(i * (p.length - 1) / (n - 1))]; o.push([v[0], y(v[0], v[2]) + .012, v[2]]) }
    view.strip('line', o)
    const D = hypot(pin.x - ball.x, pin.z - ball.z), far = sqrt(D * D + q.off * q.off), a = []
    aimAt = { x: ball.x + cos(q.aim) * far, z: ball.z + sin(q.aim) * far }
    for (let i = 0; i <= 50; i++) { const k = i / 50, x = ball.x + (aimAt.x - ball.x) * k, z = ball.z + (aimAt.z - ball.z) * k; a.push([x, y(x, z) + .012, z]) }
    view.strip('aim', abs(q.off) > .02 ? a : null)
  } else { aimAt = null; view.strip('line', null); view.strip('aim', null) }
  const c = [], h = y(pin.x, pin.z)
  for (let i = 0; i < 28; i++) { const a = i * PI / 14, b = (i + 1) * PI / 14; for (const [e, r] of [[0, 0], [a, CUP], [b, CUP]]) { const x = pin.x + cos(e) * r, z = pin.z + sin(e) * r; c.push([x, y(x, z) + .006, z]) } }
  view.flat('cup', c)
  view.strip('pole', [[pin.x, h, pin.z], [pin.x, h + 2.13, pin.z]])
  const g = [0, 0], s = [] // the way the ground falls at the hole
  land.grad(pin.x, pin.z, .4, g)
  const l = hypot(...g)
  if (l > .003) {
    const D = hypot(pin.x - ball.x, pin.z - ball.z), z0 = C.clamp(D * .09, .35, 1.6), ux = -g[0] / l, uz = -g[1] / l, at = (a, b) => { const x = pin.x + ux * a - uz * b, z = pin.z + uz * a + ux * b; return [x, y(x, z) + .02, z] }
    const a = max(.14, z0 * .2), w = z0 * .1, e = a + z0, n = e - z0 * .42, h2 = z0 * .32
    s.push(at(a, -w), at(a, w), at(n, w), at(a, -w), at(n, w), at(n, -w), at(n, -h2), at(n, h2), at(e, 0))
  }
  view.flat('fall', s)
  again()
}
function reset() { if (roll) { roll = null; sound.roll(0); sound.sleep(1.5); body.classList.remove('rolling'); $('play').setAttribute('aria-label', 'Roll the ball') } }
function change() { reset(); solve(false); clearOf() } // ball or flag lie somewhere else
function setPace(v) {
  stimp = v
  if (v != null) store.words.set('pace', v)
  turf = v == null ? null : sums.turf(v)
}

// ---------------------------------------------------------------- the picture
const topOf = () => picker ? $('picker').getBoundingClientRect().bottom + 6 : $('top').getBoundingClientRect().bottom + 4
const lowOf = () => H - bar
function standard() {
  const t = topOf(), l = lowOf()
  if (isAbove) { const q = C.above(hole.green, come(), W, H, t, l, pin.y, sheet || picker ? up : null); up = q.yaw; return q }
  const q = best(pick)
  return C.behind(ball, pin, q ? q.aim : atan2(pin.z - ball.z, pin.x - ball.x), land.height, W, H, t, l)
}
function come() { const l = hole.line, a = l[l.length - 2]; return atan2(hole.flag[1] - a[1], hole.flag[0] - a[0]) }
function glide() { start = cam; moved = 0; again() }
let wanted = null, scale = .05, soft = 0, last = 0, asked = false
function again() { if (!asked) { asked = true; requestAnimationFrame(tick) } }
function tick(now) {
  asked = false
  const slow = min(.2, (now - last) / 1000 || .016), dt = min(.05, slow); last = now
  if (!land || !cam && busy) return
  let more = false
  if (held && held.moves) { // out from under his thumb: it glides to a place above it, where he can see it
    const k = 1 - exp(-dt * 9)
    if (held.lift) { held.dx -= held.dx * k; held.dy += (-62 - held.dy) * k; if (hypot(held.dx, held.dy + 62) > .3) more = true }
    const p = under(held.x + held.dx, held.y + held.dy)
    if (p && (held.what === 'flag' ? plant : put)(p.x, p.z)) solve(true)
  }
  if (roll) { rolling(dt); more = true }
  if (fling) { more = true; const mx = W / 2, my = (topOf() + lowOf()) / 2; if (fling.how === 'slide') slideBy(mx, my, mx + fling.vx * dt, my + fling.vy * dt); else if (orbit) turnBy(fling.vx * dt, fling.vy * dt); const k = exp(-dt * 6); fling.vx *= k; fling.vy *= k; if (hypot(fling.vx, fling.vy) < 8) { fling = null; clearOf() } }
  if (own) { const q = { ...own }; q.y = max(q.y, land.height(q.x, q.z) + .35); wanted = q }
  else if (!(held && held.moves)) wanted = standard()
  if (start) {
    moved = min(1, moved + slow / .55)
    cam = C.mix(start, wanted, C.smooth(moved))
    if (moved >= 1) start = null; else more = true
  } else cam = wanted
  soft = C.smooth((1.45 - cam.pitch) / .25) // 0 from above, 1 low
  paint()
  if (more) again()
}
const see = (x, y, z) => C.see(cam, W, H, { x, y, z })
const metres = p => p[2] / C.lens(cam, H) // to a point of the picture, there
const hash = (a, b) => { const v = sin(a * 12.9 + b * 78.2) * 43758.5; return v - floor(v) }
let strung = {}
function string(name, A) { // one bead for every metre of grid line near the putt, as geo.beadOf in Hud/Guide.luau
  const key = [course.id, hole.number, pin.x.toFixed(2), pin.z.toFixed(2), A.toFixed(3), rnd(ball.x * 2), rnd(ball.z * 2)].join()
  if (strung[name] === key) return
  strung[name] = key
  const tx = pin.x - ball.x, tz = pin.z - ball.z, D2 = max(tx * tx + tz * tz, 1e-4), n = 6 + floor(sqrt(D2)), g = [0, 0], y = land.height, rows = []
  for (const across of [0, 1]) for (let row = -n; row <= n; row++) for (let seg = -n; seg < n; seg++) {
    let ax = cos(A), az = sin(A), ox = -az, oz = ax
    if (across) [ax, az, ox, oz] = [ox, oz, ax, az]
    const x = pin.x + ax * seg + ox * row, z = pin.z + az * seg + oz * row, mx = x + ax / 2, mz = z + az / 2
    const on = C.clamp(((mx - ball.x) * tx + (mz - ball.z) * tz) / D2, 0, 1), off = hypot(mx - ball.x - tx * on, mz - ball.z - tz * on)
    if (off > 6 || land.edge(mx, mz) > -.5) continue
    if (hypot(mx - ball.x, mz - ball.z) < (name === 'beadsUp' ? 1.7 : .6)) continue // the ball is not lost among them
    land.grad(mx, mz, .5, g)
    const s = -(g[0] * ax + g[1] * az), k = C.smooth(C.clamp((abs(s) - .0015) / .0035, 0, 1)) * (1 - C.smooth(C.clamp((off - 4) / 2, 0, 1)))
    if (k > .05) rows.push([off, [x, z, ax, az, y(x, z), y(mx, mz), y(x + ax, z + az), C.clamp(s * 24, -1.5, 1.5), hash(seg, row), k]])
  }
  rows.sort((a, b) => a[0] - b[0])
  view.beads(name, rows.slice(0, 120).map(q => q[1]))
}
let beat = 0
function paint() {
  const bx = roll ? roll.x : ball.x, bz = roll ? roll.z : ball.z, by = roll ? roll.y : land.height(bx, bz)
  const b = see(bx, by + BALL, bz), h = see(pin.x, pin.y, pin.z), r = across(b, h)
  const list = [], moving = held && held.moves, cr = CUP / metres(h), fade = roll && roll.gone ? 0 : 1, Q = [...draw.CREAM, 1]
  if (spot && spot.ball === ball && !roll) { // as large as the phone says it may be wrong
    const c = see(spot.x, by, spot.z), R = max(20, spot.r / metres(c))
    list.push({ dot: [c[0], c[1], R], kind: 1, ink: [.55, .85, 1, .20] })
    view.strip('spot', Array.from({ length: 61 }, (_, i) => { const x = spot.x + cos(i * PI / 30) * spot.r, z = spot.z + sin(i * PI / 30) * spot.r; return [x, land.height(x, z) + .02, z] }))
    list.push({ name: 'spot', ink: [.72, .92, 1, .95], w: [2.5, 2.5, 0] })
  }
  if (soft > .02) list.push({ name: 'fall', flat: true, ink: [.25, .72, 1, .95 * soft] })
  if (cr > 8 || soft > .5 && cr > 3) list.push({ name: 'cup', flat: true, ink: [.05, .09, .06, 1] })
  else list.push({ dot: [h[0], h[1], 8], kind: 1, ink: [...draw.CREAM, 1] }, { dot: [h[0], h[1], 6.5], kind: 1, ink: [.05, .09, .06, 1] })
  if (soft > .02) list.push({ name: 'pole', ink: [.15, .2, .15, .6 * soft], w: [3, 11, .03], more: 1 }, { name: 'pole', ink: [.98, .97, .92, soft], w: [3, 11, .03] })
  const T = performance.now() / 1000 % 1000, way = atan2(pin.z - ball.z, pin.x - ball.x)
  if (soft < .5) { string('beadsUp', up); list.push({ beads: true, name: 'beadsUp', time: T, low: 0, ink: 1 - soft * 2 }) }
  else if (!moving) { string('beadsLow', way); list.push({ beads: true, name: 'beadsLow', time: T, low: 1, ink: soft * 2 - 1 }) }
  clearTimeout(beat); beat = setTimeout(again, 33) // they run all the time, at 30 pictures a second
  if (!moving || !lines[pick] || lines[pick].ok) {
    list.push({ name: 'aim', ink: [...draw.DARK, .8], w: [2, 3, .014], more: .9, dash: [.3, .55], open: true }, { name: 'aim', ink: [1, 1, 1, 1], w: [2, 3, .014], dash: [.3, .55], open: true })
    list.push({ name: 'line', ink: [...draw.DARK, 1], w: [2.2, 4, .02], more: 1, open: true }, { name: 'line', ink: Q, w: [2.2, 4, .02], open: true }) // slim: the straight aim beside it must stay to be seen
  }
  if (fade && b[2] > 0) {
    if (soft < .5) list.push({ dot: [(flagMode ? h : b)[0], (flagMode ? h : b)[1], moving ? 26 : 20], kind: 1, ink: [1, 1, 1, moving ? .30 : .20] })
    list.push({ dot: [b[0] + r * .15, b[1] + r * (.25 + .55 * soft), r * 1.45], kind: 2, ink: [.02, .07, .03, .6] }, { dot: [b[0], b[1], r], kind: 0, ink: Q })
  }
  const a = own ? cam.yaw : up
  const l = atan2(pin.z - ball.z, pin.x - ball.x)
  const s0 = see(ball.x, land.height(ball.x, ball.z) + BALL, ball.z), r0 = across(s0, h)
  view.frame({ cam, low: soft, up: [cos(up), sin(up)], line: [cos(l), sin(l)], home: [pin.x, pin.z], open: [s0[0], s0[1], soft < .5 ? 20 : r0 + 3], list })
  // marks of the screen
  const over = b[1] < h[1] && abs(b[0] - h[0]) < (h[1] - b[1]) * 1.2 // the line comes from above: the flag hangs below the hole
  let fx = h[0] - 2, fy = h[1] + (over ? 3 : -35), fs = 1
  if (soft > 0) { // low: the cloth at the top of the pole, or as high on it as the picture shows. It is never without its flag
    const top = see(pin.x, pin.y + 2.13, pin.z), y = top[2] > 0 ? C.clamp(topOf() + 4, top[1], max(top[1], h[1] - 40)) : topOf() + 4, k = C.clamp((h[1] - y) / max(h[1] - top[1], 1), 0, 1)
    const s = C.clamp(.55 / metres(h) / 17, 1, 2.6)
    fx += (h[0] + (top[0] - h[0]) * k - 3 * s - fx) * soft; fy += (y - fy) * soft; fs += (s - fs) * soft
  }
  $('flag').style.transform = `translate(${fx}px,${fy}px) scale(${fs},${over && soft < .5 ? -fs : fs})`
  $('flag').style.transformOrigin = soft > 0 ? '0 0' : ''
  $('flag').firstElementChild.style.opacity = 1 - soft
  $('flag').style.opacity = h[2] > 0 ? 1 : 0
  $('north').firstElementChild.style.transform = `rotate(${-PI / 2 - cam.yaw}rad)`
  const q = best(pick), A = aimAt && see(aimAt.x, land.height(aimAt.x, aimAt.z), aimAt.z), e = $('aim')
  const show = A && q && lines[pick].ok && !roll && !moving && abs(q.off) * IN >= .5 && A[2] > 0 && A[1] > topOf() - 10 && A[1] < lowOf() - 10 && A[0] > 0 && A[0] < W
  e.hidden = !show
  if (show) { // on the side of the aim away from the hole, never over the line
    e.textContent = aside(q.off)
    const w = e.offsetWidth, l = hypot(A[0] - b[0], A[1] - b[1]) || 1, s = q.off > 0 ? 1 : -1, nx = -(A[1] - b[1]) / l * s, ny = (A[0] - b[0]) / l * s // square to the aim
    const d = w / 2 * abs(nx) + 17 * abs(ny) + 12 + (soft < .5 && (over ? ny > -.3 : ny < .3) && nx > -.7 ? 22 : 0)
    e.style.transform = `translate(${C.clamp(A[0] + nx * d - w / 2, 6, W - w - 6)}px,${A[1] + ny * d - 17}px)`
  }
}
function under(x, y) { // the ground at a point of the screen
  const d = C.ray(cam, W, H, x, y)
  let t = .05, step = .1
  const over = t => cam.y + d.y * t - land.height(cam.x + d.x * t, cam.z + d.z * t)
  if (cam.y > pin.y + 6 && d.y < 0) t = (pin.y + 4 - cam.y) / d.y
  for (let i = 0; i < 600 && over(t) > 0; i++) { step = max(.05, over(t) * .5); t += step }
  if (over(t) > 0) return null
  let a = t - step, b = t
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m }
  return { x: cam.x + d.x * b, z: cam.z + d.z * b }
}
// ball, hole and line are never left under a control: the picture moves over
function clearOf() {
  if (!land || held || T.length || fling) return
  const c = own || standard(), t = max(topOf(), $('say').hidden ? 0 : $('say').getBoundingClientRect().bottom) + 6, l = min(lowOf(), body.classList.contains('used') || sheet ? H : $('credit').getBoundingClientRect().top) - 8, b = $('turn').getBoundingClientRect(), q = best(pick), P = []
  const at = (x, z, r) => { const p = C.see(c, W, H, { x, y: land.height(x, z), z }); if (p[2] > 0) P.push([p[0], p[1], r]) }
  at(ball.x, ball.z, 22); at(pin.x, pin.z, 14)
  if (q) for (let i = 0; i < q.path.length; i += 12) at(q.path[i][0], q.path[i][2], 6)
  const seen = P.filter(p => p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H)
  if (!seen.length) return again()
  let dy = 0, dx = 0
  const y0 = min(...P.map(p => p[1] - p[2])), y1 = max(...P.map(p => p[1] + p[2])), x0 = min(...P.map(p => p[0] - p[2]))
  if (y1 > l) dy = l - y1
  if (y0 + dy < t) dy = y1 - y0 > l - t ? 0 : t - y0
  const hit = P.filter(p => p[0] + p[2] > b.left - 4 && p[1] + p[2] + dy > b.top - 4 && p[1] - p[2] + dy < b.bottom)
  if (hit.length) {
    const left = b.left - 6 - max(...hit.map(p => p[0] + p[2])), high = b.top - 6 - max(...hit.map(p => p[1] + p[2] + dy))
    if (x0 + left > 6 && (abs(left) < abs(high) || y0 + dy + high < t)) dx = left; else dy += high
  }
  const w = $('what').getBoundingClientRect(), under = P.filter(p => p[0] - p[2] + dx < w.right + 4 && p[1] + p[2] + dy > w.top - 4)
  if (!sheet && under.length) {
    const right = w.right + 6 - min(...under.map(p => p[0] - p[2] + dx)), high = w.top - 6 - max(...under.map(p => p[1] + p[2] + dy)), x1 = max(...P.map(p => p[0] + p[2]))
    if (x1 + dx + right < W - 6 && !P.some(p => p[0] + p[2] + dx + right > b.left - 4 && p[1] + p[2] + dy > b.top - 4) && (right < abs(high) || y0 + dy + high < t)) dx += right; else dy += high
  }
  if (abs(dx) + abs(dy) > 1) {
    if (!own) own = { ...c, still: true } // still: only moved over, not his own
    C.slide(own, W, H, pin.y, 200, W / 2, H / 2, W / 2 + dx, H / 2 + dy)
    if (!start) glide()
  }
  again()
}
function layout() { // after any change of size, sheet or picker
  W = $('view').clientWidth; H = $('view').clientHeight
  const r = $('bar')
  bar = r.offsetHeight - (sheet ? 0 : $('sheet').offsetHeight)
  if (sheet) bar = r.offsetHeight - $('sheet').offsetHeight + $('sheet').querySelector('.in').scrollHeight
  document.documentElement.style.setProperty('--bar', bar + 'px')
  if (view) { const k = min(devicePixelRatio || 1, 2.5); if (view.gl.canvas.width !== rnd(W * k) || view.gl.canvas.height !== rnd(H * k)) view.size(W, H, k) }
  if (!cam || busy) return
  if (!own || own.still) { own = null; glide() }
  clearOf()
}

// ---------------------------------------------------------------- the ball rolls
function play() {
  if (roll) { reset(); return again() }
  const q = best(pick)
  if (!q || q.rough) return
  const p = { x: ball.x, y: land.height(ball.x, ball.z), z: ball.z }
  roll = { b: sim.launch(p, q.aim, q.power, land.surface(p.x, p.z)), acc: 0, t: 0, ...p }
  sound.tap(C.clamp(q.L / 15, 0, 1))
  body.classList.add('rolling', 'used'); $('play').setAttribute('aria-label', 'Stop')
  again()
}
function rolling(dt) {
  const r = roll, b = r.b
  r.t += dt
  if (!b.done) {
    r.acc += dt * 240
    while (r.acc >= 1 && !b.done) { r.acc--; sim.step(b) }
    sim.lift(b)
    sound.roll(b.done ? 0 : hypot(b.vx, b.vz)); if (b.done === 'holed') sound.cup()
    r.x = b.x; r.z = b.z; r.y = max(b.y, land.height(b.x, b.z)) - (b.in ? b.dip : 0)
    if (b.done) r.t = 0
  } else if (b.done === 'holed') {
    r.y = pin.y - 9.8 * min(r.t, .1) ** 2
    if (r.t > .06) r.gone = true
    if (r.t > 1.1) reset()
  } else if (r.t > 1.3) reset()
}

// ---------------------------------------------------------------- the fingers: on the ball or the flag it goes along, a short tap puts it there, anywhere else and with two: the camera
const T = []
let how = null, orbit = null, fling = null, touched = false
// metres to a point of the picture, closest and farthest: from above never wider than the whole green, low from 2 m to a little more than the green is wide
const closest = () => isAbove ? .007 : 2 / C.lens(own, H)
const farthest = () => isAbove ? C.above(hole.green, come(), W, H, topOf(), lowOf(), pin.y, own.yaw).m : C.clamp(middle()[2] * 1.2, 8, 22) / C.lens(own, H)
function middle() { const r = hole.green, x = r.reduce((s, q) => s + q[0], 0) / r.length, z = r.reduce((s, q) => s + q[1], 0) / r.length; return [x, z, max(...r.map(q => hypot(q[0] - x, q[1] - z)))] }
function take() { fling = null; start = null; if (!own) { own = { ...cam }; touched = false } own.still = false }
function hold() { // the picture stays on the green
  const t = topOf(), l = lowOf(), sy = (t + l) / 2, [x, z, r] = middle()
  if (isAbove) { // no more than 2 m past its edge on any side; what fits whole stands in the middle
    const c = cos(own.yaw), s = sin(own.yaw), m = (own.y - pin.y) / C.lens(own, H), p = C.hit(own, W, H, W / 2, sy, pin.y, 1e4)[0]
    const side = (f, half) => { const v = hole.green.map(f), a = min(...v) - 2 + half, b = max(...v) + 2 - half, w = f([p.x, p.z]); return (a > b ? (a + b) / 2 : C.clamp(w, a, b)) - w }
    const u = side(q => q[0] * c + q[1] * s, (l - t) * m / 2), v = side(q => -q[0] * s + q[1] * c, W * m / 2)
    own.x += u * c - v * s; own.z += u * s + v * c
  } else C.keep(own, W, H, W / 2, sy, pin.y, x, z, r)
  const p = C.hit(own, W, H, W / 2, sy, pin.y, 200)[0] // and what stands in the middle of the picture is green
  let k = 1
  while (k > 0 && land.edge(x + (p.x - x) * k, z + (p.z - z) * k) > 0) k -= .02
  own.x -= (p.x - x) * (1 - k); own.z -= (p.z - z) * (1 - k)
  again()
}
function slideBy(x0, y0, x1, y1) { C.slide(own, W, H, pin.y, 200, x0, y0, x1, y1); hold() }
function turnBy(dx, dy) { C.go(own, W, H, orbit, dx, dy); again() }
function begin(f) {
  take()
  how = isAbove ? 'slide' : 'round'
  f.vx = f.vy = 0; f.t = performance.now()
  if (how !== 'round') return
  const x = (ball.x + pin.x) / 2, z = (ball.z + pin.z) / 2, t = topOf(), l = lowOf()
  const line = { x, y: land.height(x, z), z, half: hypot(ball.x - pin.x, ball.z - pin.z) / 2, aim: atan2(pin.z - ball.z, pin.x - ball.x), wide: max(60, W / 2 - 40), tall: max(60, (l - t) / 2 - 24) }
  const [sx, sy, d] = C.see(own, W, H, line)
  if (d > .3 && sx > 0 && sx < W && sy > t && sy < l + 60) orbit = C.round(own, W, H, line, line, !touched, W / 2, (t + l) / 2)
  else { orbit = C.round(own, W, H, C.hit(own, W, H, W / 2, (t + l) / 2, pin.y, 200)[0], null, false); touched = true }
}
function grab(x, y) { // what lies under the finger
  const b = see(ball.x, land.height(ball.x, ball.z) + BALL, ball.z), p = see(pin.x, pin.y, pin.z), e = soft > .5 ? see(pin.x, pin.y + 2.1, pin.z) : [p[0], p[1] - 30, 1]
  const lx = e[0] - p[0], ly = e[1] - p[1], k = C.clamp(((x - p[0]) * lx + (y - p[1]) * ly) / max(lx * lx + ly * ly, 1), 0, 1)
  let db = b[2] > 0 ? hypot(b[0] - x, b[1] - y) : 1e9, dp = p[2] > 0 ? hypot(p[0] + lx * k - x, p[1] + ly * k - y) : 1e9
  if ((flagMode ? dp : db) > 44) return null // only what is chosen goes along
  return !flagMode ? { what: 'ball', dx: b[0] - x, dy: b[1] - y } : { what: 'flag', dx: p[0] - x, dy: p[1] - y }
}
function down(e) {
  if (busy || !cam) return
  e.preventDefault()
  body.classList.add('used')
  if (sheet || picker) { open(null); tapped = e.pointerId; return } // a tap beside it closes it
  if (held || T.length >= 2) return
  fling = null
  try { $('view').setPointerCapture(e.pointerId) } catch (q) {}
  const x = e.clientX, y = e.clientY, f = { id: e.pointerId, x, y, x0: x, y0: y, t0: performance.now(), t: performance.now(), vx: 0, vy: 0 }
  if (!T.length) {
    const g = grab(x, y)
    if (g) { held = { ...g, id: f.id, x, y, x0: x, y0: y, moves: false, lift: e.pointerType !== 'mouse' }; return }
    T.push(f); how = 'tap'
  } else { T.push(f); take(); touched = true; how = 'two' }
}
let tapped = null
function move(e) {
  if (held && held.id === e.pointerId) {
    if (!held.moves) {
      if (hypot(e.clientX - held.x0, e.clientY - held.y0) < 7) return
      reset(); held.moves = true; start = null; wanted = cam; spot = held.what === 'ball' ? null : spot; body.classList.add('moving')
    }
    held.x = e.clientX; held.y = e.clientY
    return again()
  }
  const n = T.findIndex(f => f.id === e.pointerId)
  if (n < 0) return
  const f = T[n], x = e.clientX, y = e.clientY
  if (how === 'tap') { if (hypot(x - f.x0, y - f.y0) < 9) return; begin(f); f.x = f.x0 + (x - f.x0) * .4; f.y = f.y0 + (y - f.y0) * .4 }
  const x0 = f.x, y0 = f.y
  f.x = x; f.y = y
  if (how === 'two') { const o = T[1 - n]; C.two(own, W, H, pin.y, 200, { x: x0, y: y0 }, o, f, o, closest(), farthest()); return hold() }
  if (how === 'slide') slideBy(x0, y0, x, y); else if (orbit) turnBy(x - x0, y - y0)
  const now = performance.now(), dt = max((now - f.t) / 1000, .004), k = min(1, dt / .05)
  f.vx += ((x - x0) / dt - f.vx) * k; f.vy += ((y - y0) / dt - f.vy) * k; f.t = now
}
function upOf(e) {
  if (tapped === e.pointerId) { tapped = null; return }
  const clean = e.type === 'pointerup'
  if (held && held.id === e.pointerId) {
    const was = held.moves
    held = null; body.classList.remove('moving')
    if (was) { if (!own && !isAbove) glide(); change() }
    return
  }
  const n = T.findIndex(f => f.id === e.pointerId)
  if (n < 0) return
  const f = T.splice(n, 1)[0], now = performance.now()
  if (how === 'tap' && clean && now - f.t0 < 450) {
    const p = under(f.x0, f.y0)
    how = null
    if (p && good(p.x, p.z) && (flagMode ? plant : put)(p.x, p.z)) { if (!flagMode) spot = null; if (!own && !isAbove) glide(); change() }
    return
  }
  if (!T.length && clean && now - f.t < 60 && (how === 'slide' || how === 'round')) { const v = hypot(f.vx, f.vy), k = min(1, 1800 / max(v, 1)); if (v > 60) fling = { vx: f.vx * k * (how === 'round' ? .6 : 1), vy: f.vy * k, how } }
  if (T.length === 1) begin(T[0]); else { how = null; if (!fling) clearOf() }
  again()
}

// ---------------------------------------------------------------- the controls
function open(what) { // 'sheet', 'picker' or nothing
  sheet = what === 'sheet'; picker = what === 'picker'
  body.classList.toggle('sheet', sheet); $('sheet').inert = !sheet; $('pull').setAttribute('aria-expanded', sheet); $('pull').setAttribute('aria-label', sheet ? 'Less' : 'More')
  $('picker').hidden = !picker; $('hole').setAttribute('aria-expanded', picker)
  layout()
}
function setFlag(yes) { // what a tap and a drag move
  flagMode = yes
  $('whatBall').setAttribute('aria-checked', !yes); $('whatFlag').setAttribute('aria-checked', yes)
  again()
}
function look(a) { isAbove = a; own = null; orbit = null; fling = null; body.classList.toggle('behind', !a); $('turnWord').textContent = a ? 'Behind' : 'Above'; $('turn').setAttribute('aria-label', a ? 'Behind' : 'Above'); glide(); clearOf() }
function words() {
  const q = lines[pick], [a, b] = answer(q)
  $('aside').textContent = a; $('like').textContent = b
  $('small').innerHTML = ''
  const away = ball ? hypot(pin.x - ball.x, pin.z - ball.z) : 0
  if (ball) $('small').append(Object.assign(document.createElement('b'), { textContent: length(away) }))
  $('small').append(a, Object.assign(document.createElement('em'), { textContent: b }))
  $('real').textContent = ball ? `${length(away)} to the hole, ${rise(pin.y - land.height(ball.x, ball.z), away)}` : ''
  let s = 36
  const box = $('answer'), quick = !!(q && q.quick)
  $('like').classList.toggle('quick', quick); $('warn').hidden = !quick
  box.style.fontSize = s + 'px'
  while (s > 30 && box.scrollWidth > box.clientWidth) box.style.fontSize = --s + 'px'
  $('play').classList.toggle('off', !best(pick))
  WAYS.forEach((w, i) => { const e = $('ways').children[i]; e.textContent = w.words[metric ? 1 : 0]; e.setAttribute('aria-checked', i === pick) })
  $('holeWord').textContent = hole ? title(course, hole.number) : 'Hole 1'
  if (!ball || held && held.moves) return
  const D = hypot(pin.x - ball.x, pin.z - ball.z), ax = (pin.x - ball.x) / D, az = (pin.z - ball.z) / D, g = [0, 0]
  $('facts').textContent = `${length(D)} to the hole, ${rise(pin.y - land.height(ball.x, ball.z), D)}`
  let side = 0
  for (let i = 0; i <= 10; i++) { land.grad(ball.x + ax * D * i / 10, ball.z + az * D * i / 10, .3, g); side += (-g[0] * az + g[1] * ax) / 11 }
  land.grad(ball.x, ball.z, .3, g)
  $('slope').textContent = `Slope at the ball ${one(hypot(...g) * 100)}%, on the line ${one(abs(side) * 100)}% falling ${side > 0 ? 'left' : 'right'}`
  const c = come(), out = b => { let d = 0; while (d < 90 && land.edge(ball.x + cos(b) * d, ball.z + sin(b) * d) < 0) d += .15; return metric ? one(d) : rnd(d * FT) }
  $('edges').textContent = `From the edge: front ${out(c + PI)}, back ${out(c)}, left ${out(c - PI / 2)}, right ${out(c + PI / 2)} ${metric ? 'm' : 'ft'}`
  $('pace').textContent = stimp ?? rnd(sums.STIMP * 2) / 2
  $('feet').classList.toggle('on', !metric); $('metres').classList.toggle('on', metric)
  $('note').textContent = trust(hole) + '. Aim counts from the middle of the hole.'
}
const kinds = c => c.holes ? c.holes.map(h => [h.number, h.practice ? 1 : h.unnumbered || c.unnumbered ? 2 : 0]) : c.greens.map(g => [g[0], g[3] || (c.unnumbered ? 2 : 0)])
function title(c, n) { // a hole, a practice green, or a green the map gives no number
  const k = kinds(c), me = k.find(q => q[0] === n)
  if (!me || !me[1]) return 'Hole ' + n
  const same = k.filter(q => q[1] === me[1]), i = same.indexOf(me) + 1
  return (me[1] === 1 ? 'Practice' : 'Green') + (same.length > 1 ? ' ' + i : '')
}
function fillPicker() {
  $('course').textContent = course.name
  const all = kinds(course), have = new Set(all.map(q => q[0])), box = $('holes'), last = max(0, ...all.filter(q => !q[1]).map(q => q[0]), ...course.leftOut.filter(q => q <= 27))
  box.textContent = ''
  const show = Array.from({ length: last > 18 ? last : last > 9 ? 18 : last ? 9 : 0 }, (_, i) => i + 1).concat(all.filter(q => q[1]).sort((a, b) => b[1] - a[1]).map(q => q[0]))
  for (const n of show) {
    const word = title(course, n), extra = !word.startsWith('Hole')
    const b = document.createElement('button')
    b.textContent = extra ? word : n; b.disabled = !have.has(n); b.className = (hole && hole.number === n ? 'on' : '') + (extra ? ' extra' : ''); b.setAttribute('aria-label', word)
    b.onclick = () => { open(null); if (n !== hole.number) go(course, n) }
    box.append(b)
  }
  const no = course.leftOut.filter(n => n <= last)
  $('missing').hidden = !no.length
  $('missing').textContent = `No measured green for hole${no.length > 1 ? 's' : ''} ${no.join(', ')}`
}
let area = '' // the chosen region of the list
function fillRegions() {
  const n = new Map()
  for (const c of courses) n.set(c.region || 'Top 100', (n.get(c.region || 'Top 100') || 0) + 1)
  const names = [...n.keys()].filter(r => r !== 'Top 100').sort((a, b) => n.get(b) - n.get(a)).concat('Top 100'), box = $('regions')
  box.textContent = ''
  for (const r of ['', ...names]) {
    const b = document.createElement('button')
    b.textContent = r || 'All'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', r === area)
    b.onclick = () => { area = r; for (const q of box.children) q.setAttribute('aria-checked', q === b); fillList(); $('list').scrollTop = 0 }
    box.append(b)
  }
}
function fillList() {
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), want = plain($('search').value).split(/\s+/).filter(Boolean), box = $('list')
  box.textContent = ''
  const found = courses.filter(c => (!area || want.length || (c.region || 'Top 100') === area) && want.every(w => plain(c.name + ' ' + c.id + ' ' + (c.region || '')).includes(w))).sort((a, b) => a.name.localeCompare(b.name))
  for (const c of found) {
    const b = document.createElement('button')
    b.textContent = c.name; if (c.region) b.append(Object.assign(document.createElement('small'), { textContent: c.region })); b.className = course && c.id === course.id ? 'on' : ''
    b.onclick = () => { $('search').blur(); $('courses').hidden = true; open(null); if (!course || c.id !== course.id) fetchCourse(c, 1) }
    box.append(b)
  }
  if (!found.length) box.append(Object.assign(document.createElement('p'), { textContent: 'No course by that name' }))
}

// ---------------------------------------------------------------- the way in
function cover(words, retry) { body.classList.add('wait'); $('coverWord').textContent = words; $('again').hidden = !retry; $('again').onclick = retry || null }
async function fetchCourse(c, n, then) {
  const me = ++run
  busy = true; cover(c.name)
  body.classList.remove('used')
  try {
    const j = await store.course(c)
    if (me !== run) return
    await go(j, j.holes.some(h => h.number === n) ? n : j.holes[0].number, then)
  } catch (e) { if (me === run) { console.warn(e); cover('No signal for this course', () => fetchCourse(c, n, then)) } }
}
async function go(c, n, then) {
  const me = ++run
  busy = true
  cover(title(c, n))
  const h = c.holes.find(q => q.number === n), g = await ground.open(h)
  await new Promise(r => setTimeout(r, 30)) // the word first
  if (me !== run) return
  course = c; hole = h; land = g
  const m = memory[c.id + n] || {}, p = m.pin || { x: h.flag[0], z: h.flag[1] }
  pin = { x: p.x, z: p.z, y: g.height(p.x, p.z) }
  setFlag(false)
  reset(); held = null; T.length = 0; own = null; fling = null; ball = null; spot = null; isAbove = true; start = null; cam = null
  body.classList.remove('behind', 'moving'); $('turnWord').textContent = 'Behind'; $('turn').setAttribute('aria-label', 'Behind')
  view.setGreen(g); strung = {}; learn()
  if (m.ball) put(m.ball.x, m.ball.z)
  const a = come() + PI // some 5 m off, on the side he comes from
  for (const d of [5, 4, 3, 2]) for (const t of [.5, -.5, 0, 1.2, -1.2, 2, -2, 3]) { const x = pin.x + cos(a + t) * d, z = pin.z + sin(a + t) * d; if (!ball && g.edge(x, z) < -.3) put(x, z) }
  if (!ball) put(pin.x + cos(a) * 2, pin.z + sin(a) * 2)
  busy = false
  solve(false)
  fillPicker()
  $('credit').textContent = $('creditToo').textContent = c.credit
  layout()
  cam = standard(); clearOf(); start = null; again()
  if (then) then()
  body.classList.remove('wait')
}
function found(fix) {
  $('find').classList.remove('on')
  const q = place.nearest(courses, fix.lat, fix.lon)
  const reach = q && q.hole ? 50 + min(fix.accuracy, 30) : 0
  if (!q || q.d > reach) {
    const far = q && q.d < 30000 ? `${metric ? q.d < 950 ? rnd(q.d / 10) * 10 + ' m' : one(q.d / 1000) + ' km' : q.d < 900 ? rnd(q.d * 1.09361 / 10) * 10 + ' yards' : one(q.d / 1609.34) + ' miles'} to ${q.course.name}${q.d < 1500 ? ', ' + title(q.course, q.hole).toLowerCase() : ''}` : ''
    return say('You are not near a green' + (far ? '. ' + far : ''), 7)
  }
  const set = () => {
    const was = ball
    ball = null
    if (!put(q.x, q.z)) { ball = was; if (hypot(q.x - pin.x, q.z - pin.z) < 1) return say('You stand at the hole. Go to your ball', 6) }
    spot = { x: q.x, z: q.z, r: fix.accuracy, ball }
    change()
    if (!isAbove || own) look(true)
    say(hypot(q.x - ball.x, q.z - ball.z) > 1 ? 'You are beside the green. Drag the ball to fix' : 'About here, drag to fix', 9)
  }
  if (course && q.course.id === course.id && q.hole === hole.number) set()
  else if (course && q.course.id === course.id) go(course, q.hole, set)
  else fetchCourse(q.course, q.hole, set)
}
function findMe() {
  if (busy || $('find').classList.contains('on')) return
  body.classList.add('used'); open(null)
  $('find').classList.add('on')
  say('Finding you. Your place stays in this page: never stored, never sent')
  place.find(found, why => {
    $('find').classList.remove('on')
    let framed = true
    try { framed = window.self !== window.top } catch (e) {}
    if (why === 'denied' && framed) $('find').hidden = true
    say(why === 'denied' ? framed ? 'Location is not allowed here. Tap where your ball lies' : 'Location is off for this page. Allow it in Settings, or tap where your ball lies' : 'No location found. Tap where your ball lies', 7)
  })
}
// An iPhone drops the click when the finger slips a little, when the keyboard goes away under it or when a list still rolls. Then the button is pressed from here.
function sureTaps() {
  let t = null, late = 0, done = 0
  const button = e => e.target.closest && e.target.closest('button')
  document.addEventListener('pointerdown', e => { t = e.isPrimary && e.pointerType === 'touch' && button(e) ? { b: button(e), x: e.clientX, y: e.clientY, at: performance.now() } : null }, true)
  document.addEventListener('pointercancel', () => { t = null }, true)
  document.addEventListener('pointerup', e => {
    const q = t; t = null
    if (!q || hypot(e.clientX - q.x, e.clientY - q.y) > 16 || performance.now() - q.at > 900) return
    clearTimeout(late)
    late = setTimeout(() => { if (!q.b.isConnected || q.b.disabled) return; done = 0; q.b.click(); done = performance.now() }, 90)
  }, true)
  document.addEventListener('click', e => {
    if (e.isTrusted && performance.now() - done < 450) { e.preventDefault(); e.stopPropagation(); return } // it came after all
    clearTimeout(late)
  }, true)
}
function begin_() {
  sureTaps()
  try { view = draw.make($('view')) } catch (e) { console.error(e) }
  if (!view) return cover('This phone cannot draw the green')
  const on = (id, fn) => $(id).addEventListener('click', fn), v = $('view')
  v.addEventListener('pointerdown', down); v.addEventListener('pointermove', move)
  for (const n of ['pointerup', 'pointercancel']) v.addEventListener(n, upOf)
  v.addEventListener('wheel', e => { e.preventDefault(); if (busy) return; take(); touched = true; const [p, d] = C.hit(own, W, H, e.clientX, e.clientY, pin.y, 200); C.zoom(own, W, H, p, d, e.clientX, e.clientY, exp(-C.clamp(e.deltaY, -60, 60) * .004), 0, LEAST, farthest()); hold() }, { passive: false })
  v.addEventListener('webglcontextrestored', () => location.reload()); v.addEventListener('webglcontextlost', e => e.preventDefault())
  for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(n, e => e.preventDefault(), { passive: false })
  document.addEventListener('touchmove', e => { if (!e.target.closest || !e.target.closest('#list, #regions, button, input')) e.preventDefault() }, { passive: false })
  on('hole', () => { if (busy) return; body.classList.add('used'); open(picker ? null : 'picker'); if (picker) fillPicker() })
  on('pull', () => { if (!busy) open(sheet ? null : 'sheet') }); on('grip', () => open(null))
  on('turn', () => { if (!busy) look(!isAbove) }); on('play', () => { if (!busy) play() }); on('find', findMe)
  on('whatBall', () => { if (!busy) { open(null); setFlag(false); say('Tap or drag to place the ball', 2.5) } }); on('whatFlag', () => { if (!busy) { open(null); setFlag(true); say('Tap or drag to place the flag', 2.5) } }); on('less', () => pace(-.5)); on('more', () => pace(.5)); on('feet', () => units(false)); on('metres', () => units(true))
  on('change', () => { $('courses').hidden = false; $('search').value = ''; fillRegions(); fillList(); const at = $('list').querySelector('.on'); if (at) at.scrollIntoView({ block: 'center' }) }); on('shut', () => { $('courses').hidden = true })
  $('search').addEventListener('input', fillList)
  ;[...$('ways').children].forEach((b, i) => b.addEventListener('click', () => { if (busy) return; pick = i; reset(); if (!lines[i]) solve(false); trace(); words(); if (!isAbove && !own) glide(); clearOf() }))
  const pace = by => { setPace(C.clamp(rnd(((stimp ?? sums.STIMP) + by) * 2) / 2, 6, 13)); reset(); learn(); solve(false); clearOf() }
  const units = m => { metric = m; store.words.set('units', m ? 'm' : 'ft'); words(); again() }
  document.addEventListener('pointerdown', () => { body.classList.add('used'); if (!$('find').classList.contains('on')) say('') }, true) // the credit goes at the first touch; it stays in the sheet
  let sy = null // the sheet also follows a flick
  $('bar').addEventListener('pointerdown', e => { sy = e.clientY })
  $('bar').addEventListener('pointerup', e => { if (sy != null && !busy) { if (e.clientY - sy < -36 && !sheet) open('sheet'); else if (e.clientY - sy > 36 && sheet) open(null) } sy = null })
  addEventListener('resize', layout); document.addEventListener('visibilitychange', () => { last = performance.now(); again() })
  const old = parseFloat(store.words.get('pace'))
  if (old >= 6 && old <= 13) setPace(old)
  words(); layout()
  place.able().then(yes => { $('find').hidden = !yes })
  const first = () => { cover('Green reader'); store.index(j => { courses = j.courses }).then(j => { courses = j.courses; return fetchCourse(courses.find(c => c.id === 'moffett') || courses[0], 1) }).catch(e => { console.warn(e); cover('No signal', first) }) }
  first()
}
G.app = { state: () => ({ ball, pin, cam, own, busy, lines, pick, W, H, bar, spot, still: !start && !fling && !asked && !busy, hole: hole && hole.number, course: course && course.id, screen: (x, z) => see(x, land.height(x, z), z), path: best(pick) && best(pick).path }) } // for tools/shots.mjs
begin_()
})(globalThis.GR = globalThis.GR || {})
