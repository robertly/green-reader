// Where he stands. Asked only on his tap; the place lives in this page alone: nothing here stores or sends it.
(function (G) {
'use strict'
const { sin, cos, tan, sqrt, hypot, PI } = Math
function utm(lat, lon, zone) { // easting, northing: the same sums as utm() in engine/builder/shapes/geo.py
  const a = 6378137, f = 1 / 298.257222101, k = .9996, e = f * (2 - f), ep = e / (1 - e), p = lat * PI / 180, l = (lon - (zone * 6 - 183)) * PI / 180
  const s = sin(p), c = cos(p), t = tan(p), N = a / sqrt(1 - e * s * s), T = t * t, C = ep * c * c, L = l * c
  const M = a * ((1 - e / 4 - 3 * e * e / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e * e / 32 + 45 * e ** 3 / 1024) * sin(2 * p) + (15 * e * e / 256 + 45 * e ** 3 / 1024) * sin(4 * p) - (35 * e ** 3 / 3072) * sin(6 * p))
  return [500000 + k * N * (L + (1 - T + C) * L ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * L ** 5 / 120),
    k * (M + N * t * (L * L / 2 + (5 - T + 9 * C + 4 * C * C) * L ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * L ** 6 / 720))]
}
function local(o, lat, lon) { const a = utm(o.lat, o.lon, o.utmZone), b = utm(lat, lon, o.utmZone); return { x: b[0] - a[0], z: a[1] - b[1] } }
function far(o, lat, lon) { // rough metres, for sorting only
  const dl = ((lon - o.lon + 540) % 360 - 180) * cos((lat + o.lat) * PI / 360)
  return hypot(lat - o.lat, dl) * 111195
}
function nearest(courses, lat, lon) { // { course, hole, x, z, d }: the green whose middle is nearest
  let best = null
  for (const c of courses) {
    const f = far(c.origin, lat, lon)
    if (f > 30000 && best && f > best.d + 20000) continue
    const p = f < 30000 ? local(c.origin, lat, lon) : null
    if (!p) { if (!best || f < best.d) best = { course: c, hole: null, d: f }; continue }
    for (const [n, x, z] of c.greens) { const d = hypot(p.x - x, p.z - z); if (!best || d < best.d) best = { course: c, hole: n, x: p.x, z: p.z, d } }
  }
  return best
}
// can this page ask at all? A frame that forbids it (an artifact page) says so here, without any question to him
async function able() {
  if (!navigator.geolocation || !window.isSecureContext) return false
  const rule = document.permissionsPolicy || document.featurePolicy
  try { if (rule && !rule.allowsFeature('geolocation')) return false } catch (e) {}
  let framed = true
  try { framed = window.self !== window.top } catch (e) {}
  try { const p = await navigator.permissions.query({ name: 'geolocation' }); return !(framed && p.state === 'denied') } catch (e) { return !framed }
}
// the fixes of a few seconds, the sharper ones count more. done({ lat, lon, accuracy }), fail('denied' | 'none')
function find(done, fail) {
  const got = [], t0 = Date.now()
  let id = null, over = false
  const stop = () => { over = true; navigator.geolocation.clearWatch(id); clearInterval(clock) }
  const end = () => {
    stop()
    if (!got.length) return fail('none')
    const best = Math.min(...got.map(q => q.accuracy)), use = got.filter(q => q.accuracy <= best * 2)
    let w = 0, lat = 0, lon = 0
    for (const q of use) { const k = 1 / q.accuracy ** 2; w += k; lat += (q.latitude - use[0].latitude) * k; lon += (q.longitude - use[0].longitude) * k }
    done({ lat: use[0].latitude + lat / w, lon: use[0].longitude + lon / w, accuracy: best })
  }
  const clock = setInterval(() => { // five seconds from the first fix; twenty without any
    if (over) return
    if (got.length ? Date.now() - got[0].at > 5000 : Date.now() - t0 > 20000) end()
  }, 250)
  id = navigator.geolocation.watchPosition(p => { if (!over) got.push({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: Math.max(1, p.coords.accuracy || 30), at: Date.now() }) },
    e => { if (over) return; if (e.code === 1) { stop(); fail('denied') } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 })
}
G.place = { utm, local, nearest, able, find }
})(globalThis.GR = globalThis.GR || {})
