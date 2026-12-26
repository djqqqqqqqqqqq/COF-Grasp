// Only immutable media and geometry are cached. The page and controls update normally.
// Change the cache version when replacing a render or mesh at the same URL.
const store = 'cof-grasp-media-v1';
const scope = self.registration.scope;
const pending = new Map();
const grids = /^assets\/grid448\/(?:O\d\d-(?:init|stage[12])|final\/O\d\d-final)\.mp4$/;
const gallery = /^assets\/(?:edge01|iris|upright)\/grasps\/O\d\d\/(?:linkerhand|shadowhand|allegrohand)\/0[123]\/(?:init|stage[12]|final)\.mp4$/;
const atlas = /^assets\/previews-(?:init|stage[12]|final)\.webp$/;
const sheet = /^assets\/grid\/O\d\d-(?:init|stage[12]|final)\.webp$/;
const figure = /^assets\/(?:figures\/(?:pipeline|s2k|qualitative|real-rr|baseline)(?:-web)?|ablation\/[a-d])\.webp$/;
const demo = 'assets/demo-30fps.mp4';
const segment = /^assets\/demo-parts\/(?:init\.mp4|\d{2}\.m4s)$/;
const real = /^assets\/30fps\/real\/(?:[a-z]+|tactile320)\.mp4$/;
function movie(path) {
  return grids.test(path) || gallery.test(path) || path === demo || real.test(path);
}
function allowed(path) {
  return path === 'assets/objects.js?v=2' || path === 'workspace/hand.js' || path === 'workspace/hand-lite.js' ||
    movie(path) || atlas.test(path) || sheet.test(path) || segment.test(path) || figure.test(path);
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Offsets include the MP4 header and packet lookahead. Each file has just
// one keyframe, so only continuous prefixes are useful for instant playback.
const gridEnds = {"O01-final.mp4":[62089,117398,182455,243301,304192,373023],
"O01-init.mp4":[173062,307248,444468,587769,723005,840380],
"O01-stage1.mp4":[163952,299373,427165,566839,696101,804718],
"O01-stage2.mp4":[145908,262247,387420,498706,611469,706447],
"O02-final.mp4":[64958,118987,173514,239786,309356,368985],
"O02-init.mp4":[173177,309492,445247,589961,714883,838849],
"O02-stage1.mp4":[155623,288486,395490,525211,651054,743766],
"O02-stage2.mp4":[153015,269897,371798,503564,614648,708066],
"O03-final.mp4":[60977,117465,174337,230705,301858,367508],
"O03-init.mp4":[183335,329346,483269,641733,785082,915089],
"O03-stage1.mp4":[171659,303691,442501,579923,727888,846116],
"O03-stage2.mp4":[148474,265421,390841,509490,644317,744517],
"O04-final.mp4":[56145,110451,172041,229463,287851,359083],
"O04-init.mp4":[152753,275860,398090,520962,661254,767145],
"O04-stage1.mp4":[134840,240305,352413,453634,551220,652924],
"O04-stage2.mp4":[126883,237396,349771,440816,545234,636055],
"O05-final.mp4":[53822,109068,162606,220091,294939,365481],
"O05-init.mp4":[181028,321585,479566,642871,804547,947261],
"O05-stage1.mp4":[149121,270673,415785,569284,719096,840806],
"O05-stage2.mp4":[131807,242056,374556,508905,642780,758638],
"O06-final.mp4":[58024,110503,175066,235450,303806,372184],
"O06-init.mp4":[191620,339712,493530,658306,827041,962876],
"O06-stage1.mp4":[179508,314659,455595,623113,774501,912011],
"O06-stage2.mp4":[141052,255210,379308,508570,644560,751054],
"O07-final.mp4":[59946,116986,176035,243231,303402,366748],
"O07-init.mp4":[143942,252802,362492,486958,603036,702449],
"O07-stage1.mp4":[122742,236051,333032,435053,538195,619881],
"O07-stage2.mp4":[115709,210221,305936,410592,500393,575968],
"O08-final.mp4":[60716,119566,179083,240504,295912,358699],
"O08-init.mp4":[145510,252448,367662,474982,582818,681305],
"O08-stage1.mp4":[136249,252996,351241,468864,567349,645577],
"O08-stage2.mp4":[116696,224387,316856,419511,513825,586983],
"O09-final.mp4":[61629,112187,171675,229151,287390,356532],
"O09-init.mp4":[155858,271816,394881,519101,636473,747767],
"O09-stage1.mp4":[143537,252660,376558,493362,605012,706346],
"O09-stage2.mp4":[123298,223223,335936,437860,535823,632956],
"O10-final.mp4":[53451,108236,160280,223183,283236,342983],
"O10-init.mp4":[147571,259310,372431,486882,604426,702627],
"O10-stage1.mp4":[123577,225718,326360,436201,524091,603521],
"O10-stage2.mp4":[117291,211175,297750,391261,486546,561639],
"O11-final.mp4":[58973,115523,172974,236119,306055,370209],
"O11-init.mp4":[147160,260470,385190,499547,606121,708356],
"O11-stage1.mp4":[135660,245571,345917,454188,565308,656517],
"O11-stage2.mp4":[125278,231581,327955,429581,528057,616201],
"O12-final.mp4":[58496,106267,169787,236460,292692,348301],
"O12-init.mp4":[108593,197388,292592,375983,456165,522147],
"O12-stage1.mp4":[84273,148466,218690,286970,354789,410319],
"O12-stage2.mp4":[79486,143317,214540,276785,343819,398917],
"O13-final.mp4":[54051,102372,151681,211094,266927,312173],
"O13-init.mp4":[90092,158270,226364,298427,371870,428041],
"O13-stage1.mp4":[73022,121495,177962,234998,291933,340565],
"O13-stage2.mp4":[73008,122098,175098,234571,292195,336836],
"O14-final.mp4":[60579,118817,173568,232999,298498,359701],
"O14-init.mp4":[125249,243084,347957,447260,557907,638943],
"O14-stage1.mp4":[105660,195665,277990,365177,450201,519036],
"O14-stage2.mp4":[99064,186138,274702,358974,441799,510417],
"O15-final.mp4":[53814,107399,173583,231633,299628,355762],
"O15-init.mp4":[120876,219408,330199,432270,529218,623964],
"O15-stage1.mp4":[96514,178578,270443,352952,432098,499520],
"O15-stage2.mp4":[92681,171465,255970,336567,412506,476541],
"O16-final.mp4":[52567,106766,161728,232389,297068,348968],
"O16-init.mp4":[131376,229249,324769,415158,514418,598373],
"O16-stage1.mp4":[105724,177800,249620,328482,408442,475287],
"O16-stage2.mp4":[102707,181317,247743,331740,413531,479796],
"O17-final.mp4":[53733,107590,161578,225722,276635,310690],
"O17-init.mp4":[117661,203850,297269,381213,454425,513425],
"O17-stage1.mp4":[87959,156779,230676,298921,345395,381266],
"O17-stage2.mp4":[86649,154582,228450,291495,341095,375077],
"O18-final.mp4":[50197,97233,147918,195831,249968,291455],
"O18-init.mp4":[83308,145638,214518,275869,335190,393464],
"O18-stage1.mp4":[69020,122376,172868,226469,281517,323701],
"O18-stage2.mp4":[67975,121819,170446,225080,281858,321487],
"O19-final.mp4":[52400,107900,167400,223603,277160,330778],
"O19-init.mp4":[101458,178117,259775,328780,400468,474832],
"O19-stage1.mp4":[81841,138827,201296,259670,318947,373475],
"O19-stage2.mp4":[76711,139906,201568,255593,316433,368683],
"O20-final.mp4":[57218,105905,171390,231292,298534,360311],
"O20-init.mp4":[133427,243621,367645,470155,581117,686124],
"O20-stage1.mp4":[104259,197096,295771,388119,479764,558461],
"O20-stage2.mp4":[106786,195258,293996,380554,469736,546680],
"O21-final.mp4":[56443,118520,170452,230526,296880,357968],
"O21-init.mp4":[130750,257866,369346,474779,589429,671988],
"O21-stage1.mp4":[109990,203951,287638,370627,455704,521617],
"O21-stage2.mp4":[106123,197368,287626,369618,450398,517187],
"O22-final.mp4":[57881,110454,166211,224353,289515,353657],
"O22-init.mp4":[165748,286328,407844,539761,658442,775141],
"O22-stage1.mp4":[123506,220437,315493,410043,505324,578896],
"O22-stage2.mp4":[122754,221176,308131,401594,500136,573486]};
const prefixSuffix = '?prefix';

async function gridResponse(cache, url, ends, seconds, options) {
  const prefix = await cache.match(url+prefixSuffix);
  const head = prefix ? await prefix.blob() : new Blob();
  const size = ends[5];
  const stop = ends[seconds-1];
  if (head.size >= stop) return {response:prefix, seconds:ends.indexOf(head.size)+1, saved:true};
  if (!head.size && seconds===6) return {response:await fetch(url,options)};

  const range = 'bytes='+head.size+'-'+(stop-1);
  async function remaining() {
    const part = await fetch(url,{...options,headers:{Range:range},cache:'no-store'});
    if (part.status===206 && part.headers.get('Content-Range')==='bytes '+head.size+'-'+(stop-1)+'/'+size) return part;
    if (part.status===200 && Number(part.headers.get('Content-Length'))===size) return part;
    throw new Error('Unexpected grid byte range');
  }
  const headers = {'Content-Type':'video/mp4','Content-Length':String(stop)};
  if (seconds<6) {
    const part = await remaining();
    if (part.status===200) return {response:part};
    const bytes = await part.blob();
    if (head.size+bytes.size!==stop) throw new Error('Incomplete grid segment');
    options.signal.throwIfAborted();
    return {response:new Response(new Blob([head,bytes]),{headers}),seconds};
  }
  // Deliver the cached beginning immediately, even before the tail's HTTP
  // headers arrive. The media element sees a single, seekable MP4.
  const body = new ReadableStream({
    async start(controller) {
      controller.enqueue(new Uint8Array(await head.arrayBuffer()));
      const part = await remaining();
      const stream = part.status===206 ? part.body : (await part.blob()).slice(head.size).stream();
      const reader = stream.getReader();
      let length = head.size;
      for (;;) {
        const {value,done} = await reader.read();
        if (done) break;
        length += value.byteLength;
        controller.enqueue(value);
      }
      if (length!==size) throw new Error('Incomplete grid video');
      controller.close();
    }
  });
  return {response:new Response(body,{headers}),head};
}

// A current selection always uses the complete URL. Short prefixes have
// separate keys and never masquerade as complete videos in Cache Storage.
function getAsset(path,client,background=false,seconds=6,progress) {
  const key = seconds<6 ? path+prefixSuffix : path;
  const current = pending.get(path) || pending.get(key);
  if (current) {
    current.clients.add(client);
    if (!background) current.foreground = true;
    return current;
  }
  const controller = new AbortController();
  const item = {controller,clients:new Set([client]),foreground:!background};
  const url = scope + path;
  item.task = (async()=>{
    const cache = await caches.open(store);
    const hit = await cache.match(url);
    if (hit) return {response:hit,saved:true};
    const options = {priority:(item.foreground || progress)?'high':'low',signal:controller.signal};
    const ends = grids.test(path) && gridEnds[path.split('/').pop()];
    const asset = ends ? await gridResponse(cache,url,ends,seconds,options) :
      {response:await fetch(url,options)};
    if (asset.saved) return asset;
    const destination = asset.seconds ? url+prefixSuffix : url;
    if (asset.response.status!==200) return asset;
    let copy = asset.response.clone();
    if (progress && copy.body) {
      // Observe the stream being cached. Fetch has already decoded gzip.
      const headers = new Headers(copy.headers);
      if (headers.has('Content-Encoding')) {
        headers.delete('Content-Encoding');
        headers.delete('Content-Length');
      }
      const sheetSize=atlas.test(path) ? Number(headers.get('Content-Length')) : 0;
      let loaded=0, last=0;
      const stream = copy.body.pipeThrough(new TransformStream({
        transform(chunk,controller) {
          controller.enqueue(chunk);
          loaded+=chunk.byteLength;
          if (sheetSize>0 && sheetSize-loaded<=32768) item.finishingAtlas=true;
          const now=performance.now();
          if (now-last>=50 || loaded===chunk.byteLength) {
            last=now;
            progress({loaded});
          }
        }
      }));
      copy=new Response(stream,{headers});
    }
    asset.saved = cache.put(destination,copy).then(async()=>{
      if (ends && !asset.seconds) await cache.delete(url+prefixSuffix);
      return true;
    },error=>{
      // The consumer can still read the untouched response if storage is full.
      if (progress) {
        if (error.name!=='QuotaExceededError') return null;
        item.quota=true;
      }
      return false;
    });
    return asset;
  })();
  pending.set(key,item);
  const release = () => {
    if (pending.get(key)===item) pending.delete(key);
  };
  item.task.then(asset=>asset.saved).then(()=>{
    // Only bridge the immediate handoff to prepare(). Never retain network failures.
    if (item.quota && !controller.signal.aborted) setTimeout(release,5000);
    else release();
  },release);
  return item;
}

// Cache Storage holds 200 responses. Media elements can request arbitrary byte ranges.
async function playback(response, range, head) {
  if (!range || response.status !== 200) return response;
  const size = Number(response.headers.get('Content-Length'));
  const stream = range[1] === '0' && !range[2] && size && !response.headers.has('Content-Encoding');
  // Answer bounded probes such as bytes=0-1 without waiting for the tail.
  const local = head && range[1] && range[2] && Number(range[2]) < head.size;
  const file = stream ? null : local ? head : await response.blob();
  const length = stream || local ? size : file.size;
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
  const result = getAsset(path, event.clientId).task;
  event.waitUntil(result.then(asset => asset.saved).catch(() => {}));
  event.respondWith(result.then(asset => playback(asset.response.clone(), range, asset.head), error => {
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
      // Keep the last 32 KiB of a gallery preview when switching grids.
      if (item.finishingAtlas && grids.test(data.keep)) continue;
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
      const path = typeof data === 'string' ? data : data?.grid || data?.opening || data?.ahead;
      const seconds = data?.grid ? data.seconds : 6;
      if (data?.grid && (!grids.test(path) || !Number.isInteger(seconds) || seconds<1 || seconds>6)) return reply(null);
      if (typeof path !== 'string' || !allowed(path)) return reply(null);
      const {task,controller} = getAsset(path,source.id,!data?.ahead,seconds,data?.opening ? reply : null);
      const signal = controller.signal;
      try {
        const {response, saved, seconds:through} = await task;
        const stored = response.status === 200 ? await saved : null;
        reply(signal.aborted ? 'interrupted' : stored && through ? through : stored);
      } catch (error) {
        reply(signal.aborted ? 'interrupted' : null);
      }
    }
  })().catch(() => reply(null)));
});
