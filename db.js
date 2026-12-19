// Everything lives in IndexedDB on this device. Nothing here talks to a network.
let db;
const open = () => db ||= new Promise((ok, no) => {
  const r = indexedDB.open('khizana', 1);
  r.onupgradeneeded = () => ['items','bodies','outfits'].forEach(s => r.result.createObjectStore(s, {keyPath:'id'})) || r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tx = async (store, mode, f) => { const d = await open(); return new Promise((ok, no) => {
  const t = d.transaction(store, mode), q = f(t.objectStore(store));
  t.oncomplete = () => ok(q?.result); t.onabort = t.onerror = () => no(t.error || q?.error); }); };
export const all = s => tx(s, 'readonly', o => o.getAll());
export const put = (s, v) => tx(s, 'readwrite', o => o.put(v));
export const del = (s, id) => tx(s, 'readwrite', o => o.delete(id));
export const getKV = k => tx('kv', 'readonly', o => o.get(k));
export const setKV = (k, v) => tx('kv', 'readwrite', o => o.put(v, k));
export const persist = () => navigator.storage?.persist?.().catch(() => false);
