/* MendPace preview service worker.
   - Demo clips (clips/media/*) the app has saved are served from the phone, with byte ranges so Safari can play them offline.
     Files are never saved here on their own: the app decides what to keep (core set, the patient's plan, anything they choose).
   - Everything else: network first, falling back to the last copy, so a session can start without internet once the app has loaded before. */
const CLIPS = 'mendpace-clips-v1';
const SHELL = 'mendpace-shell-v1';

/* The app's own page and the scripts it loads, kept at install so the first offline open works too. */
const SHELL_FILES = ['./', 'index.html', 'clips/manifest.json'];
const CDN_FILES = ['https://cdn.tailwindcss.com/3.4.16', 'https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js', 'https://unpkg.com/htm@3.1.1/dist/htm.umd.js',
  'https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js', 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await Promise.all([...SHELL_FILES.map(u => c.add(u).catch(() => {})),
    ...CDN_FILES.map(u => fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)).catch(() => {}))]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keep = [CLIPS, SHELL];
  for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

async function clip(req) {
  const hit = await (await caches.open(CLIPS)).match(req.url);
  if (!hit) return fetch(req);
  const range = req.headers.get('range');
  if (!range) return hit;
  const buf = await hit.arrayBuffer(); const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'video/mp4', 'Content-Length': String(end - start + 1),
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' } });
}

async function shell(req) {
  const c = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.status === 200 || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.includes('/clips/media/')) { e.respondWith(clip(req)); return; }
  if (req.headers.get('range')) return; /* the prototype's own films stream as before */
  if (url.protocol.startsWith('http')) e.respondWith(shell(req));
});
