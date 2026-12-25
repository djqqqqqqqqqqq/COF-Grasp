// Only the published gallery and geometry are immutable within this media revision.
// Change the cache version when replacing a render or mesh at the same URL.
const store = 'cof-grasp-media-v1';
const scope = self.registration.scope;
const pending = new Map();
const grids = /^assets\/grid30\/O\d\d-(?:init|stage[12]|final)\.mp4$/;
const gallery = /^assets\/(?:edge01|iris|upright)\/grasps\/O\d\d\/(?:linkerhand|shadowhand|allegrohand)\/0[123]\/(?:init|stage[12]|final)\.mp4$/;
const sheet = /^assets\/grid\/O\d\d-(?:init|stage[12]|final)\.webp$/;
function allowed(path) {
  return path === 'assets/objects.js' || path === 'workspace/hand.js' ||
    gallery.test(path) || grids.test(path) || sheet.test(path);
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Foreground playback and background warming join the same full-file request.
function getAsset(path, background) {
  if (pending.has(path)) return pending.get(path);
  const url = scope + path;
  const task = (async () => {
    const cache = await caches.open(store);
    const hit = await cache.match(url);
    if (hit) return {response: hit, saved: true};
    const response = await fetch(url, {priority: background ? 'low' : 'high'});
    const saved = response.status === 200 && cache.put(url, response.clone()).then(
      () => true, () => false
    );
    return {response, saved};
  })();
  pending.set(path, task);
  const release = () => pending.delete(path);
  task.then(asset => asset.saved).then(release, release);
  return task;
}

// Cache Storage holds 200 responses. Media elements can request arbitrary byte ranges.
async function playback(response, range) {
  if (!range || response.status !== 200) return response;
  const size = Number(response.headers.get('Content-Length'));
  const stream = range[1] === '0' && !range[2] && size && !response.headers.has('Content-Encoding');
  const file = stream ? null : await response.blob();
  const length = stream ? size : file.size;
  const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]),length-1) : length-1;
  if (start > end) return new Response(null, {status:416, headers:{'Content-Range':'bytes */'+length}});
  return new Response(stream ? response.body : file.slice(start,end+1), {
    status:206, headers:{
      'Content-Type':'video/mp4', 'Accept-Ranges':'bytes',
      'Content-Length':String(end-start+1), 'Content-Range':'bytes '+start+'-'+end+'/'+length
    }
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const path = request.url.slice(scope.length);
  if (!allowed(path)) return;
  const header = request.headers.get('Range');
  const range = header && /^bytes=(\d*)-(\d*)$/.exec(header);
  if (header && ((!gallery.test(path) && !grids.test(path)) || !range || !(range[1] || range[2]))) return;
  const result = getAsset(path, false);
  event.waitUntil(result.then(asset => asset.saved).catch(() => {}));
  event.respondWith(result.then(asset => playback(asset.response.clone(), range), () => fetch(request)));
});

// Each page requests at most two background files at a time. No queue survives closing it.
self.addEventListener('message', event => {
  const {data, source, ports} = event;
  if (!source?.url.startsWith(scope) || !ports[0]) return;
  const reply = result => ports[0].postMessage(result);
  event.waitUntil((async () => {
    if (data === 'inventory') {
      const keys = await (await caches.open(store)).keys();
      reply(keys.map(key => key.url.slice(scope.length)));
    } else if (typeof data === 'string' && allowed(data)) {
      const {response, saved} = await getAsset(data, true);
      reply(response.status === 200 ? await saved : null);
    }
  })().catch(() => reply(null)));
});
