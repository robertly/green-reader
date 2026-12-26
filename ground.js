// The measured ground of one green, and what grows where. Heights: the .5 m grid of the game's TrueGreens files (Play/Truth.luau), packed by the build script.
(function (G) {
'use strict'
const { min, max, floor, sqrt, cos, sin } = Math
const NONE = 32767, STEP = .5

async function unpack(text) { // base64 -> inflate -> low bytes, then high bytes, of the steps from point to point
  const raw = Uint8Array.from(atob(text), c => c.charCodeAt(0))
  const s = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate')))
  const b = new Uint8Array(await s.arrayBuffer()), n = b.length / 2, v = new Int16Array(n)
  let last = 0
  for (let i = 0; i < n; i++) {
    const d = (b[i] | b[n + i] << 8) << 16 >> 16
    v[i] = d === NONE ? NONE : (last = last + d << 16 >> 16)
  }
  return v // millimetres
}
function fill(v, nx, nz) { // past the survey, 3 m outside the green, the ground goes on smoothly
  const Y = new Float64Array(v.length), hole = []
  let sum = 0, n = 0
  for (let k = 0; k < v.length; k++) if (v[k] === NONE) hole.push(k); else { Y[k] = v[k] / 1000; sum += Y[k]; n++ }
  const known = Uint8Array.from(v, q => q === NONE ? 0 : 1)
  const near = k => { const i = k % nx, o = []; if (i > 0) o.push(k - 1); if (i < nx - 1) o.push(k + 1); if (k >= nx) o.push(k - nx); if (k < nx * (nz - 1)) o.push(k + nx); return o }
  const N = hole.map(near)
  let left = hole.map((k, q) => q)
  while (left.length) { // first from the edge outwards
    const now = []
    for (const q of left) { let s = 0, c = 0; for (const o of N[q]) if (known[o]) { s += Y[o]; c++ } if (c) now.push([q, s / c]) }
    if (!now.length) { for (const q of left) Y[hole[q]] = sum / Math.max(1, n); break }
    for (const [q, y] of now) { Y[hole[q]] = y; known[hole[q]] = 1 }
    left = left.filter(q => !known[hole[q]])
  }
  for (let t = 0; t < 60; t++) hole.forEach((k, q) => { let s = 0; for (const o of N[q]) s += Y[o]; Y[k] = s / N[q].length }) // then even
  return { Y, mean: sum / Math.max(1, n) }
}
function dist(rings, x, z, reach) { // metres outside the nearest of these outlines, below 0 inside
  let best = reach || 1e9
  for (const r of rings) {
    const b = r.box || (r.box = r.reduce((o, q) => [min(o[0], q[0]), min(o[1], q[1]), max(o[2], q[0]), max(o[3], q[1])], [1e9, 1e9, -1e9, -1e9]))
    const ox = max(b[0] - x, 0, x - b[2]), oz = max(b[1] - z, 0, z - b[3])
    if (best > 0 && ox * ox + oz * oz > best * best) continue
    let d2 = 1e18, inside = false, a = r[r.length - 1]
    for (const c of r) {
      const ex = c[0] - a[0], ez = c[1] - a[1], px = x - a[0], pz = z - a[1]
      const t = min(1, max(0, (px * ex + pz * ez) / (ex * ex + ez * ez + 1e-12))), qx = px - ex * t, qz = pz - ez * t
      d2 = min(d2, qx * qx + qz * qz)
      if (a[1] > z !== c[1] > z && x < (a[0] - c[0]) * (z - c[1]) / (a[1] - c[1]) + c[0]) inside = !inside
      a = c
    }
    const d = inside ? -sqrt(d2) : sqrt(d2)
    if (d < best) best = d
  }
  return best
}
async function open(h) { // h: one hole of a course file
  const { x0, z0, nx, nz, turn } = h.grid, { Y, mean } = fill(await unpack(h.heights), nx, nz), c = cos(turn), s = sin(turn)
  function height(x, z) {
    const dx = x - x0, dz = z - z0
    let u = (dx * c + dz * s) / STEP, v = (-dx * s + dz * c) / STEP, out = 0
    if (u < 0 || v < 0 || u > nx - 1 || v > nz - 1) {
      const cu = min(nx - 1, max(0, u)), cv = min(nz - 1, max(0, v))
      out = sqrt((u - cu) ** 2 + (v - cv) ** 2) * STEP; u = cu; v = cv
    }
    const i = min(floor(u), nx - 2), j = min(floor(v), nz - 2), a = u - i, e = v - j, k = j * nx + i
    const y = (Y[k] * (1 - a) + Y[k + 1] * a) * (1 - e) + (Y[k + nx] * (1 - a) + Y[k + nx + 1] * a) * e
    if (!out) return y
    const w = min(1, out / 30)
    return y + (mean - y) * w * w * (3 - 2 * w)
  }
  function grad(x, z, e, o) { o[0] = (height(x + e, z) - height(x - e, z)) / (2 * e); o[1] = (height(x, z + e) - height(x, z - e)) / (2 * e) }
  const green = [h.green], F = h.fairwayEnd || [], B = h.bunkers || [], W = h.water || []
  const edge = (x, z, reach) => dist(green, x, z, reach)
  function surface(x, z) { // in the order of the engine (engine/SPEC.md, section 4)
    const d = edge(x, z)
    if (d > .5) { if (W.length && dist(W, x, z, 1) < 0) return 5; if (B.length && dist(B, x, z, 1) < 0) return 4 }
    return d < 0 ? 3 : d < 1.3 ? 1 : F.length && dist(F, x, z, 1) < 0 ? 7 : 0
  }
  return { height, grad, surface, edge, hole: h, Y }
}
G.ground = { open, dist, unpack, fill }
})(globalThis.GR = globalThis.GR || {})
