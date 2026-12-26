// Only immutable media and geometry are cached. The page and controls update normally.
// Change the cache version when replacing a render or mesh at the same URL.
const store = 'cof-grasp-media-v1';
const scope = self.registration.scope;
const pending = new Map();
const grids = /^assets\/grid30\/O\d\d-(?:init|stage[12]|final)\.mp4$/;
const gallery = /^assets\/(?:edge01|iris|upright)\/grasps\/O\d\d\/(?:linkerhand|shadowhand|allegrohand)\/0[123]\/(?:init|stage[12]|final)\.mp4$/;
const atlas = /^assets\/previews-(?:init|stage[12]|final)\.webp$/;
const sheet = /^assets\/grid\/O\d\d-(?:init|stage[12]|final)\.webp$/;
const figure = /^assets\/(?:figures\/(?:pipeline|s2k|qualitative|real-rr|baseline)|ablation\/[a-d])\.webp$/;
const demo = 'assets/demo-30fps.mp4';
const segment = /^assets\/demo-parts\/(?:init\.mp4|\d{2}\.m4s)$/;
const real = /^assets\/30fps\/real\/[a-z]+\.mp4$/;
function movie(path) {
  return grids.test(path) || gallery.test(path) || path === demo || real.test(path);
}
function allowed(path) {
  return path === 'assets/objects.js?v=2' || path === 'workspace/hand.js' ||
    movie(path) || atlas.test(path) || sheet.test(path) || segment.test(path) || figure.test(path);
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Foreground playback and background warming join the same full-file request.
function getAsset(path, client, background = false) {
  const current = pending.get(path);
  if (current) {
    current.clients.add(client);
    if (!background) current.foreground = true;
    return current.task;
  }
  const controller = new AbortController();
  const item = {controller, clients:new Set([client]), foreground:!background};
  const url = scope + path;
  const task = (async () => {
    const cache = await caches.open(store);
    const hit = await cache.match(url);
    if (hit) return {response: hit, saved: true};
    const response = await fetch(url, {
      priority: item.foreground ? 'high' : 'low', signal: controller.signal
    });
    const saved = response.status === 200 && cache.put(url, response.clone()).then(
      () => true, () => false
    );
    return {response, saved};
  })();
  item.task = task;
  pending.set(path, item);
  const release = () => {
    if (pending.get(path) === item) pending.delete(path);
  };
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
  if (header && (!movie(path) || !range || !(range[1] || range[2]))) return;
  // Keep the first request and chapter seeks on the same native range path.
  // A synthetic initial range can conflict with the server's validators on seek.
  if (path === demo && range) {
    event.respondWith(caches.open(store).then(cache => cache.match(request.url)).then(
      hit => hit ? playback(hit,range) : fetch(request)
    ));
    return;
  }
  const result = getAsset(path, event.clientId);
  event.waitUntil(result.then(asset => asset.saved).catch(() => {}));
  event.respondWith(result.then(asset => playback(asset.response.clone(), range), error => {
    if (error.name === 'AbortError') return new Response(null, {status:204});
    return fetch(request);
  }));
});

// The page schedules warmups. Closing it leaves only in-flight requests.
self.addEventListener('message', event => {
  const {data, source, ports} = event;
  if (!source?.url.startsWith(scope)) return;
  // Only stop this tab's speculative transfers or a discarded grid. An actual
  // viewer joining the same request protects it from background cancellation.
  if (data?.type === 'yield') {
    for (const [path, item] of pending) {
      if (!item.clients.has(source.id) || item.clients.size > 1 || path === data.keep) continue;
      if (item.foreground && !(path === data.discard && grids.test(path))) continue;
      pending.delete(path);
      item.controller.abort();
    }
    return;
  }
  if (!ports[0]) return;
  const reply = result => ports[0].postMessage(result);
  event.waitUntil((async () => {
    if (data === 'inventory') {
      const keys = await (await caches.open(store)).keys();
      reply(keys.map(key => key.url.slice(scope.length)));
    } else {
      const path = typeof data === 'string' ? data : data?.ahead;
      if (typeof path !== 'string' || !allowed(path)) return reply(null);
      const task = getAsset(path, source.id, typeof data === 'string');
      const signal = pending.get(path).controller.signal;
      try {
        const {response, saved} = await task;
        const stored = response.status === 200 ? await saved : null;
        reply(signal.aborted ? 'interrupted' : stored);
      } catch (error) {
        reply(signal.aborted ? 'interrupted' : null);
      }
    }
  })().catch(() => reply(null)));
});
