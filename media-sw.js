// Only immutable media and geometry are cached. The page and controls update normally.
// Change the cache version when replacing a render or mesh at the same URL.
const store = 'cof-grasp-media-v1';
const scope = self.registration.scope;
const pending = new Map();
const grids = /^assets\/grid30\/O\d\d-(?:init|stage[12]|final)\.mp4$/;
const gallery = /^assets\/(?:edge01|iris|upright)\/grasps\/O\d\d\/(?:linkerhand|shadowhand|allegrohand)\/0[123]\/(?:init|stage[12]|final)\.mp4$/;
const atlas = /^assets\/previews-(?:init|stage[12]|final)\.webp$/;
const sheet = /^assets\/grid\/O\d\d-(?:init|stage[12]|final)\.webp$/;
const figure = /^assets\/(?:figures\/(?:pipeline|s2k|qualitative|real-rr|baseline)(?:-web)?|ablation\/[a-d])\.webp$/;
const demo = 'assets/demo-30fps.mp4';
const segment = /^assets\/demo-parts\/(?:init\.mp4|\d{2}\.m4s)$/;
const real = /^assets\/30fps\/real\/(?:[a-z]+|tactile480)\.mp4$/;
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
const gridEnds = {"O01-final.mp4":[256451,476774,699981,912399,1124841,1306712],
"O01-init.mp4":[330208,587246,852006,1120635,1394607,1613155],
"O01-stage1.mp4":[313080,566411,815074,1058945,1315094,1524827],
"O01-stage2.mp4":[270493,475679,701952,923427,1125020,1312128],
"O02-final.mp4":[266063,490079,688745,934697,1146952,1314974],
"O02-init.mp4":[312230,567992,837030,1104176,1344070,1583737],
"O02-stage1.mp4":[286389,543183,749499,998319,1236111,1414481],
"O02-stage2.mp4":[265940,490211,690674,935059,1151030,1326744],
"O03-final.mp4":[270798,500933,722771,965670,1209945,1398698],
"O03-init.mp4":[357916,621263,925232,1237568,1513180,1771251],
"O03-stage1.mp4":[317598,582593,842618,1117230,1398760,1628110],
"O03-stage2.mp4":[264763,497862,736716,966191,1217766,1411895],
"O04-final.mp4":[241929,447462,646329,822695,1014303,1194238],
"O04-init.mp4":[269684,518639,742437,962154,1224864,1428965],
"O04-stage1.mp4":[245063,448179,650619,843700,1025611,1210409],
"O04-stage2.mp4":[232257,436529,637803,807553,993817,1173485],
"O05-final.mp4":[245447,451041,706077,954933,1225498,1449516],
"O05-init.mp4":[336355,619204,915630,1247211,1562687,1847069],
"O05-stage1.mp4":[287603,518664,802656,1117465,1390599,1631915],
"O05-stage2.mp4":[252263,465979,713318,977717,1231483,1461508],
"O06-final.mp4":[272772,489757,741408,1012944,1271078,1473981],
"O06-init.mp4":[354663,651607,952660,1275583,1585005,1851847],
"O06-stage1.mp4":[336254,599988,875645,1190845,1487853,1757646],
"O06-stage2.mp4":[261382,477765,721604,973392,1232471,1433552],
"O07-final.mp4":[212035,380645,552803,740453,907361,1045513],
"O07-init.mp4":[270373,462246,678417,922482,1141213,1326441],
"O07-stage1.mp4":[219204,425293,601178,799626,990532,1140729],
"O07-stage2.mp4":[213337,380226,549507,744439,899791,1044821],
"O08-final.mp4":[210305,392000,572186,760426,927354,1064774],
"O08-init.mp4":[255567,458429,675032,887434,1084279,1268077],
"O08-stage1.mp4":[243543,459258,639314,853854,1044171,1189508],
"O08-stage2.mp4":[204028,389770,567058,753351,916129,1054499],
"O09-final.mp4":[232008,415860,621786,802915,993756,1172832],
"O09-init.mp4":[283277,500435,741887,960666,1182597,1391783],
"O09-stage1.mp4":[266969,469999,697963,922801,1130532,1315357],
"O09-stage2.mp4":[224776,415142,619342,805346,1000790,1179076],
"O10-final.mp4":[215786,399188,563312,752583,921752,1072530],
"O10-init.mp4":[270272,499610,711213,931392,1158567,1351573],
"O10-stage1.mp4":[228345,431962,619641,825427,1001405,1153664],
"O10-stage2.mp4":[211540,397728,564261,754759,936477,1080900],
"O11-final.mp4":[231566,440705,618299,804881,1006281,1180706],
"O11-init.mp4":[280483,484510,727683,934285,1154221,1348755],
"O11-stage1.mp4":[243619,456712,653694,853194,1070908,1244020],
"O11-stage2.mp4":[230727,436832,601996,796920,979102,1143892],
"O12-final.mp4":[143796,263257,387660,503628,626211,725612],
"O12-init.mp4":[194847,351869,524193,680315,825831,949503],
"O12-stage1.mp4":[146942,262108,389848,506891,633235,729528],
"O12-stage2.mp4":[145075,257331,381396,498991,619669,720414],
"O13-final.mp4":[128526,212969,315240,416020,525216,610660],
"O13-init.mp4":[156963,294843,417069,552797,693551,799750],
"O13-stage1.mp4":[129822,226512,324152,430266,534164,628555],
"O13-stage2.mp4":[127320,223200,317184,427224,533459,619486],
"O14-final.mp4":[183810,346298,498947,652434,798713,928215],
"O14-init.mp4":[228520,445243,638005,823241,1030314,1187469],
"O14-stage1.mp4":[182648,344046,498002,659401,805358,933244],
"O14-stage2.mp4":[174481,340990,500752,655608,794458,925706],
"O15-final.mp4":[170949,322550,478341,630220,787356,906928],
"O15-init.mp4":[218646,401765,610811,802753,983824,1159583],
"O15-stage1.mp4":[172989,326946,483676,632603,791741,913131],
"O15-stage2.mp4":[165215,314941,469990,607143,753716,872132],
"O16-final.mp4":[187157,336633,470370,620768,774012,902911],
"O16-init.mp4":[231959,431342,599782,777919,965218,1116282],
"O16-stage1.mp4":[184642,317675,459516,597377,752814,883319],
"O16-stage2.mp4":[182118,316340,455135,594789,750391,878334],
"O17-final.mp4":[165553,310001,448353,588323,690629,761658],
"O17-init.mp4":[209624,383361,552239,725485,857703,977974],
"O17-stage1.mp4":[157304,299059,432056,565687,665068,734104],
"O17-stage2.mp4":[154601,294333,429821,557437,654219,721664],
"O18-final.mp4":[116511,215230,302321,390379,487921,566214],
"O18-init.mp4":[157004,270574,402475,516317,629490,743711],
"O18-stage1.mp4":[121664,212841,308822,397769,497078,577068],
"O18-stage2.mp4":[120932,208229,299691,391467,490202,568606],
"O19-final.mp4":[132542,241701,346072,451023,548591,642591],
"O19-init.mp4":[185902,323482,468907,600579,729338,862349],
"O19-stage1.mp4":[143198,251333,357243,458401,567055,659800],
"O19-stage2.mp4":[140143,246374,353640,455029,562168,654897],
"O20-final.mp4":[195643,355485,539952,706352,885590,1031961],
"O20-init.mp4":[243943,444638,676360,875601,1084089,1276255],
"O20-stage1.mp4":[189693,360406,538926,708316,882741,1037487],
"O20-stage2.mp4":[185296,349644,527977,690455,867075,1013147],
"O21-final.mp4":[198665,376252,546633,711951,866223,999219],
"O21-init.mp4":[251870,474649,681954,892597,1106929,1259842],
"O21-stage1.mp4":[193293,365748,525604,682488,839351,970644],
"O21-stage2.mp4":[194320,354943,515052,670800,813956,943185],
"O22-final.mp4":[230610,423066,596737,790302,977947,1134559],
"O22-init.mp4":[313202,548936,787139,1036320,1268118,1494854],
"O22-stage1.mp4":[230869,421481,597943,785894,963918,1113453],
"O22-stage2.mp4":[222961,413542,595249,770247,954199,1101998]};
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
      let loaded=0, last=0;
      const stream = copy.body.pipeThrough(new TransformStream({
        transform(chunk,controller) {
          controller.enqueue(chunk);
          loaded+=chunk.byteLength;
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
