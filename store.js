// The files of the page: from the browser's own store when they are there, else from beside the page. Works without any store as well.
(function (G) {
'use strict'
let base = null
function db() {
  return base || (base = new Promise(yes => {
    try {
      const q = indexedDB.open('green-reader', 1)
      q.onupgradeneeded = () => q.result.createObjectStore('files')
      q.onsuccess = () => yes(q.result)
      q.onerror = q.onblocked = () => yes(null)
      setTimeout(() => yes(null), 1500)
    } catch (e) { yes(null) }
  }))
}
async function ask(mode, fn) {
  try {
    const d = await db()
    if (!d) return null
    return await new Promise(yes => { const r = fn(d.transaction('files', mode).objectStore('files')); r.onsuccess = () => yes(r.result ?? null); r.onerror = () => yes(null) })
  } catch (e) { return null }
}
const get = k => ask('readonly', s => s.get(k)), put = (k, v) => ask('readwrite', s => s.put(v, k))
async function load(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json() }
async function index(fresh) { // the list as kept at once, and the new one when it comes
  const old = await get('index')
  const now = load('index.json').then(j => { put('index', j); return j })
  if (!old) return now
  now.then(fresh, () => {})
  return old
}
async function course(c) { // c: its line in the index; v changes when the file does
  const old = await get('course/' + c.id)
  if (old && old.v === c.v) return old
  try { const j = await load('courses/' + c.id + '.json'); put('course/' + c.id, j); return j } catch (e) { if (old) return old; throw e }
}
// green speed and units, and nothing about where he is
const words = { get(k) { try { return localStorage.getItem('green-reader.' + k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem('green-reader.' + k, v) } catch (e) {} } }
G.store = { index, course, words }
})(globalThis.GR = globalThis.GR || {})
