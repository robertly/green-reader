// The sums of the green reader: the ball of the Roblox game (Play/Physics.luau, Const.luau) and the search for the line (Play/Read.luau), line by line.
// Trees, water and clubs other than the putter are left out. Metres, seconds, radians; x east, z south, y up. Change nothing here without tools/check_sums.
(function (G) {
'use strict'
const { sqrt, sin, cos, exp, abs, floor, min, max, log, acos, atan2, tan, PI } = Math
const g0 = 9.81, DT = 1 / 240, RB = .02135, MB = .0459, D2R = PI / 180, SPEED = 8.6 // SPEED: of the ball, putter at full power
const SURF = { ROUGH: 0, FRINGE: 1, GREEN: 3, BUNKER: 4, WATER: 5, FAIRWAY: 7 }
const TURF = [] // e bounce, k grip, give dents, mu rolling drag
TURF[0] = { e: .62, k: .5, give: 1.1, mu: .3 }
TURF[1] = { e: .9, k: .42, give: .9, mu: .1 }
TURF[3] = { e: .95, k: .46, give: 1.15, mu: .056 }
TURF[4] = { e: .16, k: .9, give: .4, mu: .8 }
TURF[5] = { e: 0, k: 1, give: 0, mu: 1 }
TURF[7] = { e: .88, k: .42, give: .98, mu: .17 }
const HOLE = { r: .065, rim: .078, fast: 1.4, slack: .1 }
const HOPS = 40
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
const K = .5 * 1.2 * PI * RB * RB / MB
const cd0 = .2267, cd1 = .2785, clm = .3387, clk = 7.89, cds = .028
const loss = lie => lie === 4 ? .3 : lie === 0 ? .72 : 1

// g: { height(x, z), grad(x, z, e), surface(x, z) }; pin may be moved between two balls
function physics(g, pin, turf) {
  const S = turf || TURF, { height, grad } = g
  function launch(p, a, power, lie) {
    const v = SPEED * power * loss(lie)
    return { x: p.x, y: p.y, z: p.z, vx: cos(a) * v, vy: 0, vz: sin(a) * v, wx: 0, wy: 0, wz: 0, roll: true, t: 0, done: null, bounces: 0, tick: 0, surf: lie, ground0: p.y,
      ghost: false, wait: 0, in: false, dip: 0, over: 0, edge: 0, grab: 0, pole: false, dirty: false, fresh: true, still: 0, sx: 1e9, sz: 1e9 }
  }
  function impact(b, nx, ny, nz, e, k) {
    const vn = b.vx * nx + b.vy * ny + b.vz * nz
    if (vn >= 0) return 0
    const tx = b.vx - vn * nx, ty = b.vy - vn * ny, tz = b.vz - vn * nz, sx = -RB * nx, sy = -RB * ny, sz = -RB * nz
    const ux = tx + b.wy * sz - b.wz * sy, uy = ty + b.wz * sx - b.wx * sz, uz = tz + b.wx * sy - b.wy * sx
    const u = sqrt(ux * ux + uy * uy + uz * uz)
    const j = u > 1e-6 ? min(2 / 7, k * (1 + e) * -vn / u) : 0
    const jx = -ux * j, jy = -uy * j, jz = -uz * j, q = 2.5 / (RB * RB)
    b.vx = tx + jx - e * vn * nx; b.vy = ty + jy - e * vn * ny; b.vz = tz + jz - e * vn * nz
    b.wx += q * (sy * jz - sz * jy); b.wy += q * (sz * jx - sx * jz); b.wz += q * (sx * jy - sy * jx)
    return -vn
  }
  function cup(b) { // slow enough for how near the middle it comes: it drops. Too quick: the rim turns it
    const R = HOLE.r, dx = b.x - pin.x, dz = b.z - pin.z, d = sqrt(dx * dx + dz * dz)
    if (d >= R) {
      if (!b.in) return
      b.in = false; b.dip = 0
      const q = b.grab, k = q * (.15 + .85 * b.edge), nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz
      if (q < .02 || vn <= 0) return
      const f = 1 - .3 * k
      b.vx = (b.vx - vn * nx * k) * f; b.vz = (b.vz - vn * nz * k) * f
      b.wx = b.vz / RB; b.wz = -b.vx / RB; b.wy = 0
      return
    }
    if (b.in) { b.dip = min(.6 * RB, .5 * g0 * (b.t - b.over) ** 2); return }
    b.in = true; b.over = b.t
    const v = sqrt(b.vx * b.vx + b.vz * b.vz)
    const edge = min(1, abs(v > 1e-4 ? (dx * -b.vz + dz * b.vx) / v / R : 0))
    const top = HOLE.fast * sqrt(max(0, 1 - edge * edge)) + HOLE.slack
    if (v <= top) { b.done = 'holed'; return }
    b.edge = edge
    b.grab = .92 * clamp((top * 2.2 - v) / (top * 1.2), 0, 1) ** 1.3
  }
  const s = [0, 0]
  function rolling(b) {
    if (b.tick % 2 === 1 || b.fresh) { b.surf = g.surface(b.x, b.z); b.fresh = false }
    if (b.surf === 5) { b.done = 'water'; return }
    grad(b.x, b.z, .3, s)
    const gx = s[0], gz = s[1], f = S[b.surf]
    const v0 = sqrt(b.vx * b.vx + b.vz * b.vz), ux = b.vx + b.wz * RB, uz = b.vz - b.wx * RB, u = sqrt(ux * ux + uz * uz)
    if (u > .06 && v0 > .02) { // it slides until spin and speed agree
      const a = min(g0 * f.k * .9 * DT, u * 2 / 7), jx = -ux / u * a, jz = -uz / u * a
      b.vx += jx - gx * g0 * DT; b.vz += jz - gz * g0 * DT
      b.wz += 2.5 / RB * jx; b.wx -= 2.5 / RB * jz; b.wy = 0
      const q = max(0, 1 - f.mu * g0 * DT / v0)
      b.vx *= q; b.vz *= q
    } else {
      if (u <= .06) { b.vx -= ux * 2 / 7; b.vz -= uz * 2 / 7 }
      b.vx -= gx * g0 * .714 * DT; b.vz -= gz * g0 * .714 * DT
      const n = sqrt(b.vx * b.vx + b.vz * b.vz)
      const q = max(0, n - f.mu * (1 + .35 * exp(-n * 4)) * g0 * DT) / (n === 0 ? 1 : n)
      b.vx *= q; b.vz *= q
      b.wz = -b.vx / RB; b.wx = b.vz / RB; b.wy = 0
    }
    const v = sqrt(b.vx * b.vx + b.vz * b.vz)
    b.x += b.vx * DT; b.z += b.vz * DT
    if (v > 2.6) { // a quick ball may leave the ground over a crest
      const h = height(b.x, b.z), vy = gx * b.vx + gz * b.vz, fall = b.y + vy * DT - .5 * g0 * DT * DT
      if (fall > h + .004) { b.roll = false; b.vy = vy; b.y = fall; return }
      b.y = h; b.dirty = false
    } else b.dirty = true
    if (!b.ghost) { cup(b); if (b.done) { b.y = pin.y; return } }
    if (b.tick % 240 === 0) {
      b.still = (b.x - b.sx) ** 2 + (b.z - b.sz) ** 2 < .0004 ? b.still + 1 : 0
      b.sx = b.x; b.sz = b.z
    }
    if ((v < .035 && sqrt(gx * gx + gz * gz) * .714 < f.mu * 1.35) || b.still >= 2 || b.t > 60) {
      if (!b.ghost) {
        const dx = b.x - pin.x, dz = b.z - pin.z
        if (sqrt(dx * dx + dz * dz) < HOLE.rim) { b.done = 'holed'; b.y = pin.y; return }
      }
      b.y = height(b.x, b.z)
      b.done = 'rest'
    }
  }
  function flying(b) {
    let rx = b.vx, ry = b.vy, rz = b.vz
    const v = sqrt(rx * rx + ry * ry + rz * rz) || 1e-6, w = sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) || 1e-6
    const q = w * RB / v, cd = min(cd0 + cd1 * q, .55) + (v < 22 ? cds * (1 - v / 22) : 0), cl = clm * (1 - exp(-clk * q))
    const kd = K * v * cd * DT, kl = K * v * cl * DT / w
    b.vx += (b.wy * rz - b.wz * ry) * kl - rx * kd
    b.vy += (b.wz * rx - b.wx * rz) * kl - ry * kd - g0 * DT
    b.vz += (b.wx * ry - b.wy * rx) * kl - rz * kd
    const f = 1 - .045 * DT * (1 + v * .01)
    b.wx *= f; b.wy *= f; b.wz *= f
    b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT
    if (b.wait > 0) { b.wait--; return }
    const h = height(b.x, b.z), gap = b.y - h
    if (gap > 6) { b.wait = floor((gap - 4) / ((abs(b.vy) + 4 * sqrt(b.vx * b.vx + b.vz * b.vz) + 10) * DT)); return }
    if (!b.ghost) {
      const dx = b.x - pin.x, dz = b.z - pin.z, d2 = dx * dx + dz * dz
      if (d2 < .0016 + RB * RB && b.y > pin.y && b.y < pin.y + 2.2 && !b.pole) {
        b.pole = true
        const d = sqrt(d2) || 1e-4
        impact(b, dx / d, 0, dz / d, .25, .2)
        b.vx *= .45; b.vz *= .45
      }
      if (b.y <= h && d2 < HOLE.r * HOLE.r && sqrt(b.vx * b.vx + b.vz * b.vz) < 7) { b.y = h; b.done = 'holed'; return }
    }
    if (b.y > h) return
    const k = g.surface(b.x, b.z), t = S[k]
    grad(b.x, b.z, .3, s)
    const l = sqrt(s[0] * s[0] + 1 + s[1] * s[1]), n1 = -s[0] / l, n2 = 1 / l, n3 = -s[1] / l
    b.y = h; b.surf = k
    if (k === 5) { b.done = 'water'; return }
    let nx = n1, ny = n2, nz = n3
    const vn = -(b.vx * nx + b.vy * ny + b.vz * nz)
    if (vn <= 0) { b.y = h + .001; return }
    const sp = sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz)
    const e = t.e * (vn < 20 ? .51 - .0375 * vn + .000903 * vn * vn : .12)
    const phi = acos(clamp(vn / sp, 0, 1)), th = min(15.4 * D2R * (sp / 18.6) * (phi / (44.4 * D2R)) * t.give, .42)
    if (th > .004 && b.bounces < HOPS) {
      const tx = b.vx + vn * nx, ty = b.vy + vn * ny, tz = b.vz + vn * nz, tl = sqrt(tx * tx + ty * ty + tz * tz) || 1
      const c = cos(th), s2 = sin(th) / tl
      nx = nx * c - tx * s2; ny = ny * c - ty * s2; nz = nz * c - tz * s2
    }
    impact(b, nx, ny, nz, e, t.k)
    b.bounces++
    if (k === 4) { b.vx *= .35; b.vz *= .35; b.wx *= .2; b.wy *= .2; b.wz *= .2 }
    else if (k === 0) { b.vx *= .78; b.vz *= .78; b.wx *= .6; b.wy *= .6; b.wz *= .6 }
    const out = b.vx * n1 + b.vy * n2 + b.vz * n3
    if (out < .42) { b.roll = true; b.vx -= out * n1; b.vz -= out * n3 }
  }
  function step(b) { b.t += DT; b.tick++; if (b.roll) rolling(b); else flying(b) }
  function lift(b) { if (b.dirty) { b.y = height(b.x, b.z); b.dirty = false } return b }
  return { launch, step, lift }
}

const FLAT = { height: () => 0, grad: (x, z, e, o) => { o[0] = 0; o[1] = 0 }, surface: () => 3 }
const plain = turf => physics(FLAT, { x: 1e6, y: 0, z: 0 }, turf)
const turfOf = mu => { const t = TURF.slice(); t[3] = { ...TURF[3], mu }; return t }
function stimpOf(mu) { // feet that a ball rolls on the flat from the ramp of a stimpmeter
  const s = plain(turfOf(mu)), b = s.launch({ x: 0, y: 0, z: 0 }, 0, 1.83 / SPEED, 3)
  b.wz = -b.vx / RB
  while (!b.done) s.step(b)
  return b.x / .3048
}
const STIMP = stimpOf(TURF[3].mu) // the greens of the game as they are
function turf(stimp) {
  let a = .02, b = .16
  for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (stimpOf(m) > stimp) a = m; else b = m }
  return turfOf((a + b) / 2)
}
const DIES = .04, ROWS = 48

// h: { sim, pin, turf (null: the game's own), height, lie(x, z) } -> solve(from, want, guess, rough)
function reader(h) {
  const { sim, pin, height } = h
  let far = null, runs = 0, known = null
  function strength() { // metres on the flat, by power
    const flat = plain(h.turf); far = [0, 0]
    for (let i = 1; i <= ROWS; i++) {
      const b = flat.launch({ x: 0, y: 0, z: 0 }, 0, (i / ROWS) ** 1.6, 3)
      while (!b.done) flat.step(b)
      far[i + 1] = max(far[i] + 1e-4, b.x)
    }
  }
  function powerOf(L) { // far counts from 1, as in Luau
    let i = 2
    while (i <= ROWS && far[i] < L) i++
    const p = sqrt(far[i - 1]), q = sqrt(far[i]), a = ((i - 2) / ROWS) ** 1.6, b = ((i - 1) / ROWS) ** 1.6
    return a + (b - a) * max(0, min(1, (sqrt(max(L, 0)) - p) / (q - p)))
  }
  function go(p, lie, a, L, keep) { // one ball without a hole. miss: right of the middle; past: metres behind the hole, below 0 short of it
    runs++
    const b = sim.launch(p, a, powerOf(L), lie), path = [], n = 240 * 40
    b.ghost = true
    let best = 1e9, bi = 0, bx = p.x, bz = p.z, vx = cos(a), vz = sin(a), i = 0
    while (!b.done && i < n) {
      if (keep && i % 8 === 0) path.push([b.x, 0, b.z, i])
      const x0 = b.x, z0 = b.z
      sim.step(b); i++
      const dx = b.x - x0, dz = b.z - z0, d2 = dx * dx + dz * dz
      const u = d2 > 0 ? max(0, min(1, ((pin.x - x0) * dx + (pin.z - z0) * dz) / d2)) : 0
      const ex = x0 + dx * u - pin.x, ez = z0 + dz * u - pin.z, e = ex * ex + ez * ez
      if (e < best) { best = e; bi = i; bx = x0 + dx * u; bz = z0 + dz * u; vx = b.vx; vz = b.vz }
    }
    if (keep) path.push([b.x, 0, b.z, i])
    const near = sqrt(best), gone = sqrt((b.x - pin.x) ** 2 + (b.z - pin.z) ** 2), v = sqrt(vx * vx + vz * vz)
    let ux = vx / max(v, 1e-9), uz = vz / max(v, 1e-9)
    const short = bi >= i - 2
    if (short || v < .05) { const D = sqrt((pin.x - p.x) ** 2 + (pin.z - p.z) ** 2); ux = (pin.x - p.x) / D; uz = (pin.z - p.z) / D }
    let past = short && near > .03 ? -gone : gone
    if (b.done === 'water') past = 99
    return { near, miss: (bz - pin.z) * ux - (bx - pin.x) * uz, past, i: bi, path, v }
  }
  function aimed(p, lie, a, L, D, fine) { // over the middle with this strength: only the aim is looked for
    let r = go(p, lie, a, L), gain = 1 / D
    for (let k = 0; k < 9 && abs(r.miss) >= fine; k++) {
      const m0 = r.miss, a0 = a
      a -= max(-.35, min(.35, r.miss * gain))
      r = go(p, lie, a, L)
      const dm = r.miss - m0
      if (abs(dm) > 1e-5) gain = max(.15 / D, min(4 / D, (a - a0) / dm))
    }
    return [a, r]
  }
  function finish(p, lie, a, L, D, a0) { // the real ball, with the hole
    const last = go(p, lie, a, L, true), real = sim.launch(p, a, powerOf(L), lie)
    for (let n = 0; !real.done && n < 240 * 40; n++) sim.step(real)
    const turn = 2 * PI, w = (((a - a0 + PI) % turn) + turn) % turn - PI
    const path = [], tail = [[pin.x, pin.y, pin.z]]
    for (const q of last.path) { q[1] = height(q[0], q[2]); (q[3] < last.i ? path : tail).push(q) }
    path.push([pin.x, pin.y, pin.z])
    return { ok: real.done === 'holed', why: 'fast', aim: a, L, power: powerOf(L), off: D * tan(max(-1.4, min(1.4, w))), path, tail, past: last.past, speed: last.v, t: last.i / 240, runs }
  }
  function solve(from, want, guess, rough) {
    runs = 0
    if (known && known.x === from.x && known.z === from.z && known.px === pin.x && known.pz === pin.z && want < known.r.least - .06 && !rough) return known.r
    if (!far) strength()
    const top = far[ROWS + 1], p = { x: from.x, y: height(from.x, from.z), z: from.z }
    const D = sqrt((pin.x - p.x) ** 2 + (pin.z - p.z) ** 2), lie = h.lie(p.x, p.z), a0 = atan2(pin.z - p.z, pin.x - p.x)
    const fineM = rough ? .02 : .004, fineP = rough ? .15 : .015
    let a, L
    if (guess && guess.L) { a = guess.aim; L = guess.L } else { a = a0; L = max(.15, D + want + (pin.y - p.y) * 9) }
    L = max(.1, min(L, top))
    let j11 = D, j12 = 0, j21 = 0, j22 = 1, r = go(p, lie, a, L), done = false
    for (let k = 0; k < (rough ? 6 : 14); k++) {
      const e1 = r.miss, e2 = r.past - want
      if (abs(e1) < fineM && abs(e2) < fineP) { done = true; break }
      const det = j11 * j22 - j12 * j21
      if (abs(det) < 1e-4 * D) break
      let da = -(j22 * e1 - j12 * e2) / det, dL = -(-j21 * e1 + j11 * e2) / det
      da = max(-.3, min(.3, da)); dL = max(-.3 * L, min(.35 * L + .2, dL))
      const na = a + da, nL = max(.1, min(L + dL, top))
      dL = nL - L
      const q = go(p, lie, na, nL), s1 = da * D, s2 = dL, ss = s1 * s1 + s2 * s2 // Broyden
      if (ss < 1e-12) break
      const y1 = q.miss - e1 - (j11 * da + j12 * dL), y2 = q.past - want - e2 - (j21 * da + j22 * dL)
      if (abs(y1) < 3 && abs(y2) < 3) { j11 += y1 * s1 / ss * D; j12 += y1 * s2 / ss; j21 += y2 * s1 / ss * D; j22 += y2 * s2 / ss }
      a = na; L = nL; r = q
    }
    if (!done && rough) done = abs(r.miss) < .15 && abs(r.past - want) < .6
    if (!done) {
      if (rough) return { ok: false, why: 'lost', runs, aim: a }
      // the sure way: weaker and harder in turn until two strengths have the wish between them
      let lo = 0, hi = null, ah = a0, rh = null, LL = max(.15, min(.5 * D, top)), aa = a0
      for (;;) {
        const [na, q] = aimed(p, lie, aa, LL, D, .004)
        if (q.past >= want && q.near < .05) { hi = LL; ah = na; rh = q; break }
        lo = LL
        if (q.near < .4) aa = na
        if (LL >= top) return { ok: false, why: 'far', runs }
        LL = min(top, LL * 1.12 + .05)
      }
      for (let k = 0; k < 26; k++) {
        if (abs(rh.past - want) < fineP || hi - lo < .002) break
        const m = (lo + hi) / 2, [na, q] = aimed(p, lie, ah, m, D, .003)
        if (q.past >= want && q.near < .05) { hi = m; ah = na; rh = q } else lo = m
      }
      a = ah; L = hi; r = rh
      if (r.past - want > .06) {
        const slow = finish(p, lie, a, L, D, a0)
        const no = slow.ok ? { ok: false, why: 'steep', least: slow.past, slow, runs } : { ok: false, why: 'fast', least: slow.past, runs }
        known = { x: from.x, z: from.z, px: pin.x, pz: pin.z, r: no }
        return no
      }
    }
    const out = finish(p, lie, a, L, D, a0)
    if (!out.ok && rough) out.ok = true
    return out
  }
  return { solve }
}
G.sums = { SURF, STIMP, DIES, RB, physics, reader, turf }
})(globalThis.GR = globalThis.GR || {})
