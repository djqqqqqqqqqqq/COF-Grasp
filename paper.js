const demo = document.querySelector('#demo');
const start = document.querySelector('.start');
const chapters = [...document.querySelectorAll('[data-time]')];
const hlsScript = document.getElementById('hls-player');
const playlist = 'assets/demo-parts/index.m3u8';
const saveData = navigator.connection?.saveData ||
  ['slow-2g','2g'].includes(navigator.connection?.effectiveType);
const limitedData = saveData || navigator.connection?.type === 'cellular';
let stream, manifestReady = false, onScreen = false, resumeDemo = false, started = false;
let requestedTime = 0, pendingPlay = false;
let playerReady = location.protocol === 'file:' || !!window.Hls;
start.hidden = false;
demo.controls = false;
demo.tabIndex = -1;

// Only requested playback should display a loading indicator.
function watchPlayback(video) {
  const sync = () => {
    const busy = !video.error && !video.paused && (video.seeking || video.readyState < 3);
    video.parentElement.setAttribute('aria-busy', String(busy));
  };
  for (const type of ['play','waiting','seeking','seeked','playing','canplay','pause','ended','error']) {
    video.addEventListener(type,sync);
  }
}
watchPlayback(demo);

const demoCover = document.querySelector('.film .still');
const fullCover = new Image();
fullCover.src = demo.poster;
const coverReady = Promise.allSettled([
  fullCover.decode().then(()=>{ demoCover.src=fullCover.src; }),
  document.querySelector('#cover h1 img').decode()
]);
demo.addEventListener('playing',()=>demoCover.remove(),{once:true});

function syncBuffer() {
  if (!manifestReady) return;
  if (!onScreen || (started ? demo.paused : limitedData)) stream.pauseBuffering();
  else if (!stream.loadingEnabled) stream.startLoad(requestedTime);
  else stream.resumeBuffering();
}
function setDemoVisibility() {
  const visible = !document.hidden && (fraction >= .5 || document.fullscreenElement === demo);
  if (visible === onScreen) return;
  onScreen = visible;
  if (visible && (resumeDemo || pendingPlay || (!started && !limitedData)) && demo.readyState < 3) {
    yieldNetwork?.();
  }
  if (!visible && !demo.paused && !demo.ended) {
    resumeDemo = true;
    demo.pause();
  } else if (visible && pendingPlay && playerReady) {
    playDemo(requestedTime);
  } else if (visible && resumeDemo) {
    resumeDemo = false;
    demo.play().catch(()=>demo.focus({preventScroll:true}));
  }
  syncBuffer();
}
let fraction = 0;
new IntersectionObserver(entries=>{
  fraction = entries[entries.length-1].intersectionRatio;
  setDemoVisibility();
},{threshold:[0,.5]}).observe(demo);
document.addEventListener('visibilitychange',setDemoVisibility);
document.addEventListener('fullscreenchange',setDemoVisibility);
demo.addEventListener('play',syncBuffer);
demo.addEventListener('pause',syncBuffer);

function prepareDemo() {
  // Keep the existing MP4 for file previews and browsers without Media Source.
  if (location.protocol === 'file:') return;
  if (!window.Hls?.isSupported()) {
    if (demo.canPlayType('application/vnd.apple.mpegurl')) demo.src=playlist;
    return;
  }
  stream = new Hls({autoStartLoad:false,enableWorker:false,
    maxBufferLength:6,maxMaxBufferLength:6,backBufferLength:12});
  stream.on(Hls.Events.MANIFEST_PARSED,()=>{
    manifestReady = true;
    syncBuffer();
  });
  stream.on(Hls.Events.ERROR,(_,e)=>{
    if (!e.fatal) return;
    demo.pause();
    manifestReady = false;
    stream.destroy();
    stream = null;
    start.hidden = false;
    demo.parentElement.removeAttribute('aria-busy');
    start.dataset.retry = 'true';
    start.setAttribute('aria-label','Retry demo');
  });
  stream.loadSource(playlist);
  stream.attachMedia(demo);
}
function playerLoaded() {
  playerReady = true;
  prepareDemo();
  if (pendingPlay && onScreen) playDemo(requestedTime);
}
if (playerReady) prepareDemo();
else {
  hlsScript.addEventListener('load',playerLoaded,{once:true});
  hlsScript.addEventListener('error',playerLoaded,{once:true});
}

function playDemo(time) {
  yieldNetwork?.();
  requestedTime = time;
  if (!onScreen) demo.scrollIntoView({block:'center'});
  pendingPlay = !playerReady;
  if (pendingPlay) {
    demo.parentElement.setAttribute('aria-busy','true');
    return;
  }
  demo.parentElement.setAttribute('aria-busy',String(demo.readyState < 3));
  started = true;
  resumeDemo = false;
  start.hidden = true;
  demo.controls = true;
  demo.removeAttribute('tabindex');
  demo.currentTime = time;
  demo.play().catch(error => {
    if (error.name !== 'AbortError') {
      demo.parentElement.removeAttribute('aria-busy');
      start.hidden = false;
    }
  });
  syncBuffer();
}
start.onclick = () => {
  if (start.hasAttribute('data-retry')) {
    start.removeAttribute('data-retry');
    prepareDemo();
  }
  playDemo(requestedTime);
  demo.focus({preventScroll: true});
};
for (const chapter of chapters) {
  chapter.onclick = () => playDemo(Number(chapter.dataset.time));
}
demo.addEventListener('timeupdate', () => {
  const current = chapters.filter(c => Number(c.dataset.time) <= demo.currentTime).pop();
  for (const c of chapters) {
    if (c === current) c.setAttribute('aria-current', 'true');
    else c.removeAttribute('aria-current');
  }
});

// Both viewport entry and the media cache use this one decode path.
const figures = [...document.querySelectorAll('.progressive > img[data-src]')];
function loadFigure(image, visible) {
  if (image.hasAttribute('src')) return;
  figureView.unobserve(image);
  if (visible) yieldNetwork?.(image.dataset.src);
  const box = image.parentElement;
  box.setAttribute('aria-busy','true');
  image.fetchPriority = visible ? 'high' : 'low';
  image.src = image.dataset.src;
  image.decode().then(() => {
    box.querySelector('.still')?.remove();
  }).catch(() => {
    // The inline preview stays in place if the full image is unavailable.
  }).finally(() => box.removeAttribute('aria-busy'));
}
const figureView = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) loadFigure(entry.target,true);
});
figures.forEach(image => figureView.observe(image));

function selectButton(chosen) {
  for (const button of chosen.parentElement.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button === chosen));
  }
}
for (const group of document.querySelectorAll('.plates')) {
  const buttons = group.querySelectorAll('button');
  for (const choice of buttons) {
    choice.onclick = () => {
      selectButton(choice);
      for (const button of buttons) {
        document.getElementById(button.getAttribute('aria-controls')).hidden = button !== choice;
      }
    };
  }
}
const uprightSlots = new Set(["O13/allegrohand/03","O13/linkerhand/02","O13/shadowhand/02","O14/allegrohand/03","O14/linkerhand/03","O14/shadowhand/03","O18/allegrohand/01","O18/linkerhand/01","O18/linkerhand/03","O18/shadowhand/02","O19/allegrohand/01","O19/allegrohand/03","O19/linkerhand/03","O19/shadowhand/01","O19/shadowhand/02","O21/allegrohand/02","O21/linkerhand/02","O21/shadowhand/03"]);
const hands = document.querySelector('.hands');
const stages = document.querySelector('#grasp-stages');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const tiles = [];
let grid, gridURL, preview, previewURL, selectedSeries, selectedPhase, prioritize, yieldNetwork;
let inView = false, resumeAt = 0, restoring = false;
const restricted = limitedData;
const eagerGrid = !motion.matches && !saveData;

// Download sheets only on spare bandwidth. Decode the cached previews near
// the gallery, leaving the first inline pose available even on a slow network.
const stageSheets = new Map([...stages.querySelectorAll('[data-phase]')].reverse()
  .map(button => [button.dataset.src,button.dataset.phase]));
const atlases = new Map();
const availableSheets = new Set();
const cached = new Set();
let nearGallery = false;
function prepareAtlas(path) {
  availableSheets.add(path);
  const phase = stageSheets.get(path);
  if (!nearGallery || atlases.has(phase)) return;
  const image = new Image();
  atlases.set(phase,null);
  image.fetchPriority = 'low';
  image.src = path;
  image.decode().then(() => {
    atlases.set(phase,image);
    if (phase === selectedPhase && !hands.classList.contains('has-preview')) showAtlas();
  }).catch(() => atlases.delete(phase));
}
new IntersectionObserver(entries => {
  nearGallery = entries[entries.length-1].isIntersecting;
  if (!nearGallery) return;
  prioritize?.([gridURL,...stageSheets.keys()]);
  if (location.protocol === 'file:') {
    for (const path of stageSheets.keys()) prepareAtlas(path);
  } else availableSheets.forEach(prepareAtlas);
},{rootMargin:'450px 0px'}).observe(hands);

function showAtlas() {
  const image = atlases.get(selectedPhase);
  if (!image) return;
  const i = Number(selectedSeries.slice(1))-1;
  drawPreview(image,i%6,Math.floor(i/6),6,4);
}

function drawPreview(image,x=0,y=0,cols=1,rows=1) {
  const w = image.naturalWidth/(cols*3), h = image.naturalHeight/(rows*3);
  for (const {canvas,ctx,col,row} of tiles) {
    if (!canvas.classList.contains('decoded')) {
      ctx.drawImage(image,(x*3+col)*w,(y*3+row)*h,w,h,0,0,canvas.width,canvas.height);
    }
  }
  hands.classList.add('has-preview');
  updateGridStatus();
}

for (const [col,column] of hands.querySelectorAll('figure').entries()) {
  const first = column.querySelector('.hand-media');
  const caption = column.querySelector('figcaption');
  for (let row=0; row<3; row++) {
    const cell = row===0 ? first : first.cloneNode(true);
    if (row) caption.before(cell);
    const button = cell.querySelector('[data-hand]');
    const toggle = cell.querySelector('.play-hand');
    const canvas = button.querySelector('canvas');
    const ctx = canvas.getContext('2d', {alpha:false});
    const tile = {row,col,cell,button,toggle,canvas,ctx,name:caption.textContent,time:0};
    tiles.push(tile);
    button.onclick = () => {
      if (grid?.error) releaseGrid();
      else tile.paused = !tile.paused;
      updateRotation();
    };
  }
}

function gridPath(series,phase) {
  return 'assets/grid30/'+series+'-'+phase+'.mp4';
}
function previewPath(series,phase) {
  return 'assets/grid/'+series+'-'+phase+'.webp';
}
function loadPreview() {
  if (!previewURL || preview) return;
  const image = preview = new Image();
  image.fetchPriority = 'high';
  image.onload = () => {
    if (preview !== image) return;
    drawPreview(image);
  };
  image.onerror = () => { if (preview === image) updateGridStatus(); };
  image.src = previewURL === hands.dataset.cover ? hands.dataset.preview : previewURL;
}

// One decoded movie per object and stage. Each canvas copies only its own cell.
function paint(tile,time) {
  const {ctx,canvas,col,row} = tile;
  const {width:w,height:h} = canvas;
  ctx.drawImage(grid,col*w,row*h,w,h,0,0,w,h);
  tile.time = time;
  if (!canvas.classList.contains('decoded')) canvas.classList.add('decoded');
}
function releaseGrid() {
  if (!grid) return;
  const old = grid;
  grid = null;
  old.pause();
  old.removeAttribute('src');
  old.load();
}
function loadGrid() {
  const video = grid = document.createElement('video');
  video.loop = video.muted = video.playsInline = true;
  video.preload = 'auto';
  restoring = true;
  // Recover separately frozen viewing angles, then resume on the shared timeline.
  const stops = [...new Set(tiles.filter(t=>t.paused).map(t=>t.time))];
  const times = stops.filter(t=>t!==resumeAt).concat(resumeAt);
  function restore() {
    if (grid!==video || video.seeking || !times.length || video.readyState<2) return;
    const time = times[0];
    if (Math.abs(video.currentTime-time) > .016) {
      video.currentTime = time;
      return;
    }
    for (const tile of tiles) {
      if (tile.paused ? tile.time===time : times.length===1) paint(tile,time);
    }
    times.shift();
    if (times.length) return restore();
    restoring = false;
    updateRotation();
  }
  function draw(now,frame) {
    if (grid!==video) return;
    if (!restoring && video.readyState>=2) {
      for (const tile of tiles) if (!tile.paused) paint(tile,frame.mediaTime);
    }
    video.requestVideoFrameCallback(draw);
  }
  video.onloadeddata = video.onseeked = video.oncanplay = restore;
  video.onerror = () => {
    if (grid!==video) return;
    loadPreview();
    updateRotation();
  };
  video.onwaiting = () => {
    if (grid!==video || !inView || video.paused) return;
    hands.setAttribute('aria-busy','true');
    yieldNetwork?.(gridURL);
  };
  video.onplaying = () => {
    if (grid===video) hands.setAttribute('aria-busy','false');
  };
  video.src = gridURL;
  video.requestVideoFrameCallback(draw);
}
function updateGridStatus() {
  const playing = tiles.some(tile=>!tile.paused);
  const loadingVideo = playing && !grid?.error &&
    (!grid || restoring || (!grid.paused && grid.readyState < 3));
  // Reduced motion can request only the preview, without a running video.
  const loadingStill = !hands.classList.contains('has-preview') && preview && !preview.complete &&
    !tiles.some(tile=>tile.canvas.classList.contains('decoded'));
  hands.setAttribute('aria-busy', String(inView && !document.hidden && !!(loadingVideo || loadingStill)));
}
function updateRotation() {
  for (const {button,toggle,paused,title} of tiles) {
    toggle.classList.toggle('playing', !paused && !grid?.error);
    toggle.classList.toggle('retry', !!grid?.error);
    button.title = grid?.error ? 'Video unavailable. Retry playback' : '';
    button.setAttribute('aria-label',(grid?.error?'Retry ':paused?'Play ':'Pause ')+title);
  }
  const active = inView && !document.hidden;
  const play = tiles.some(tile=>!tile.paused);
  updateGridStatus();
  if (!active || (!play && !tiles.some(t=>t.time))) return grid?.pause();
  if (grid?.error) return;
  if (!grid) loadGrid();
  if (!play) return grid.pause();
  if (restoring || !grid.paused) return;
  const video = grid;
  video.play().catch(error => {
    if (error.name==='AbortError' || grid!==video) return;
    tiles.forEach(tile=>tile.paused=true);
    updateRotation();
  });
}

function showGrasps() {
  const choice = document.querySelector('[data-object][aria-pressed="true"]');
  const step = stages.querySelector('[aria-pressed="true"]');
  const {series} = choice.dataset;
  const phase = step.dataset.phase;
  const view = graspViews[series];
  const crop = phase==='init' ? view.init : view;
  const changed = selectedSeries!==series;
  const reset = changed || grid?.error;
  resumeAt = changed ? 0 : (tiles.find(t=>!t.paused) || tiles[0]).time;
  const previous = gridURL;
  releaseGrid();
  if (preview) preview.removeAttribute('src');
  selectedSeries = series;
  selectedPhase = phase;
  gridURL = gridPath(series,phase);
  yieldNetwork?.(gridURL,previous);
  preview = null;
  previewURL = previewPath(series,phase);
  hands.classList.remove('has-preview');
  hands.style.setProperty('--zoom',crop.zoom);
  hands.style.setProperty('--ratio',crop.ratio);
  hands.style.gridTemplateColumns = crop.cols || '';
  hands.classList.toggle('initial',phase==='init');
  for (const tile of tiles) {
    const {button,canvas,cell,name,row} = tile;
    const hand = button.dataset.hand;
    const slot = view[hand][row];
    if (reset) tile.paused = motion.matches;
    if (changed) tile.time = 0;
    canvas.classList.remove('decoded');
    button.dataset.slot = slot;
    const upright = uprightSlots.has([series,hand,slot].join('/'));
    tile.title = [name,choice.textContent,step.textContent,'row '+(row+1)].join(' · ');
    cell.style.setProperty('--slide',(upright ? -1 : 1)*crop.slide[hand][row]+'%');
  }
  showAtlas();
  // A decoded atlas covers the first frame of a cached movie. Stills remain
  // necessary for reduced motion, paused poses, and a cold start.
  if (!hands.classList.contains('has-preview') || !cached.has(gridURL) ||
      !inView || tiles.some(tile=>tile.paused)) loadPreview();
  // Explicit selections bypass background warming, even just above the viewport.
  if (previous && eagerGrid) loadGrid();
  updateRotation();
  // Stage switches usually follow object selection. Move this set ahead of unrelated clips.
  if (inView) prioritize?.([gridURL, step.dataset.src, ...Array.from(stageSheets.values(),
    stage=>gridPath(series,stage)).filter(path=>path!==gridURL)]);
}

// Hover changes the order of idle work only.
function onIntent(button,path) {
  let timer;
  const hint = () => prioritize?.([path()]);
  button.addEventListener('pointerenter', () => {
    timer = setTimeout(hint,70);
  });
  button.addEventListener('pointerleave', () => clearTimeout(timer));
  button.addEventListener('focus',hint);
  button.addEventListener('pointerdown',hint);
}

for (const choice of document.querySelectorAll('[data-object], #grasp-stages button')) {
  onIntent(choice, () => gridPath(choice.dataset.series || selectedSeries,
    choice.dataset.phase || selectedPhase));
  choice.onclick = () => {
    if (choice.getAttribute('aria-pressed') === 'true') return;
    if (choice.dataset.series && !motion.matches) {
      const previous = choice.parentElement.querySelector('[aria-pressed="true"]');
      const dx = previous.offsetTop === choice.offsetTop ? previous.offsetLeft - choice.offsetLeft : 0;
      choice.style.setProperty('--entry',Math.max(-24,Math.min(dx,24))+'px');
    }
    selectButton(choice);
    showGrasps();
  };
}
showGrasps();
const visibility = new IntersectionObserver(entries => {
  const wasVisible = inView;
  inView = entries[entries.length-1].isIntersecting;
  if (wasVisible && !inView && grid && restoring && !grid.error) {
    releaseGrid();
    yieldNetwork?.(null,gridURL);
  }
  if (inView && (!grid || restoring)) yieldNetwork?.(gridURL);
  updateRotation();
});
visibility.observe(hands);
document.addEventListener('visibilitychange',updateRotation);

// Keep each set of switches independently navigable.
for (const group of document.querySelectorAll('.switches')) {
  group.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const buttons = [...group.querySelectorAll('button:enabled')];
    const i = buttons.indexOf(event.target);
    if (i < 0) return;
    const next = {ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:buttons.length-1}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const button = buttons[(next+buttons.length)%buttons.length];
    button.focus();
    button.click();
  });
}

const clips = [...document.querySelectorAll('.real-clips video')];
// The iframe loads its scripts with defer. Keep its preview until the first
// size message, but release the network even when a script failed to load.
const workspaceFrame = document.getElementById('finger-workspace');
workspaceFrame.addEventListener('load', () => workspaceFrame.setAttribute('data-loaded',''));
const panels = ['workspace/hand.js','assets/objects.js?v=2'];
const trialFiles = new Map(clips.map(video => [video.dataset.src,video]));
const figureFiles = new Map(figures.filter(img=>!img.closest('.no-webgl')).map(img=>[img.dataset.src,img]));
const openingFiles = new Set([gridURL, ...panels, ...stageSheets.keys(), ...figureFiles.keys(), ...trialFiles.keys()]);
function galleryAssets() {
  const objects = [...document.querySelectorAll('[data-object]')].map(b => b.dataset.series);
  const movies = [...stageSheets.values()].flatMap(phase => objects.map(id => gridPath(id,phase)));
  return [...openingFiles, ...movies.filter(path=>!openingFiles.has(path))];
}

// Never wait for the entire movie library or the demo stream to open the page.
const entrance = document.getElementById('entrance');
const enterButton = entrance.querySelector('button');
const openingProgress = entrance.querySelector('progress');
const prepared = document.getElementById('prepared');
const canCache = location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator;
function enterPage() {
  clearTimeout(entranceLimit);
  window.removeEventListener('scroll',enterPage);
  document.removeEventListener('keydown',skipOnEscape);
  document.removeEventListener('focusin',skipOnFocus);
  entrance.remove();
}
function skipOnEscape(event) {
  if (event.key === 'Escape') enterPage();
}
function skipOnFocus(event) {
  if (!entrance.contains(event.target)) enterPage();
}
const entranceLimit = setTimeout(enterPage, Math.max(0,6000-performance.now()));
if (restricted || !canCache || location.hash || scrollY || !navigator.onLine) {
  enterPage();
} else {
  enterButton.hidden = false;
  enterButton.onclick = enterPage;
  window.addEventListener('scroll',enterPage,{passive:true});
  document.addEventListener('keydown',skipOnEscape);
  document.addEventListener('focusin',skipOnFocus);
}
const unavailable = new Set();
function updateEntrance() {
  if (!entrance.isConnected) return;
  let count = 0;
  for (const path of openingFiles) if (cached.has(path)) count++;
  openingProgress.max = openingFiles.size;
  openingProgress.value = count;
  prepared.textContent = count+' / '+openingFiles.size;
  if (count + unavailable.size === openingFiles.size) coverReady.then(enterPage);
}

async function warmGallery() {
  const installed = await navigator.serviceWorker.register('./media-sw.js?v=11');
  const next = installed.installing || installed.waiting;
  if (next && next.state!=='activated') {
    await new Promise(resolve => next.addEventListener('statechange', () => {
      if (next.state==='activated' || next.state==='redundant') resolve();
    }));
  }
  const registration = await navigator.serviceWorker.ready;
  function request(path) {
    return new Promise(resolve => {
      const {port1,port2} = new MessageChannel();
      port1.onmessage = ({data}) => {
        port1.close();
        resolve(data);
      };
      registration.active.postMessage(path,[port2]);
    });
  }
  const inventory = await request('inventory');
  if (!inventory) return enterPage();
  function prepare(path) {
    if (stageSheets.has(path)) prepareAtlas(path);
    if (figureFiles.has(path)) loadFigure(figureFiles.get(path),false);
    if (trialFiles.has(path)) loadTrial(trialFiles.get(path));
    if (path === panels[0]) workspaceFrame.loading = 'eager';
    if (path === panels[1]) document.dispatchEvent(new Event('objects-ready'));
    if (path === gridURL && eagerGrid && !grid && !document.hidden) loadGrid();
  }
  inventory.forEach(path => cached.add(path));
  const assets = galleryAssets();
  const queue = assets.filter(path => !cached.has(path));
  for (const path of openingFiles) {
    if (cached.has(path) && (!restricted || stageSheets.has(path))) prepare(path);
  }
  const status = document.querySelector('#gallery-cache');
  const progress = status.querySelector('progress');
  const toggle = status.querySelector('button');
  const label = status.querySelector('span');
  let paused = restricted;
  const link = navigator.connection;
  const slow = link?.effectiveType === '3g' || link?.downlink < 3 || link?.rtt > 180;
  const parallel = slow ? 1 : link?.downlink >= 8 ? 3 : 2;
  let running = 0, failures = 0, timer;
  progress.max = assets.length;
  progress.value = assets.length - queue.length;
  function refresh() {
    if (paused && entrance.isConnected) enterPage();
    else updateEntrance();
    status.hidden = progress.value === progress.max;
    toggle.textContent = paused ? 'Resume' : 'Pause';
    label.textContent = (paused ? 'Cache paused' : 'Caching media') + ' · ' +
      Math.floor(progress.value*100/progress.max)+'%';
  }
  prioritize = paths => {
    for (const path of paths.slice().reverse()) {
      const i = queue.indexOf(path);
      if (i > 0) queue.unshift(...queue.splice(i,1));
    }
  };
  const visible = new Set();
  const model = document.querySelector('#method-3 .model');
  function lowBuffer(video) {
    if (video.error || video.ended) return false;
    if (video.seeking || video.readyState < 3) return true;
    const end = Math.min(video.duration - .05, video.currentTime + 2);
    const buffered = video.buffered;
    for (let i=0; i<buffered.length; i++) {
      if (buffered.start(i) <= video.currentTime + .05 && buffered.end(i) >= end) return false;
    }
    return true;
  }
  function buffering() {
    const waitingForPlayer = !started && !limitedData && !playerReady;
    if (!entrance.isConnected && onScreen && (pendingPlay || waitingForPlayer ||
        ((!demo.paused || (!started && stream && !limitedData)) && lowBuffer(demo)))) return true;
    if (inView && grid && !grid.error && (restoring || (!grid.paused && lowBuffer(grid)))) return true;
    if (waitingForTrials || clips.some(v => !v.paused && lowBuffer(v))) return true;
    for (const element of visible) {
      if (element === model && model.getAttribute('aria-busy') === 'true') return true;
      if (element === workspaceFrame && !workspaceFrame.matches('[height], [data-loaded]')) return true;
      if (element.tagName === 'IMG' && !element.complete) return true;
    }
    return false;
  }
  function defer(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; pump(); },ms);
  }
  // Foreground elements load directly, never through this queue. The worker
  // can stop an in-flight speculative response even after its headers arrive.
  yieldNetwork = (keep,discard) => {
    if (running || discard) registration.active.postMessage({type:'yield',keep,discard});
    defer(450);
  };
  function pump() {
    if (timer || paused || document.hidden || !navigator.onLine || !queue.length) return;
    if (buffering()) return defer(250);
    const watching = !demo.paused || (inView && grid && !grid.paused) || clips.some(v => !v.paused);
    // While the cover is up, one slow file must not block the other groups.
    const limit = watching ? 1 : entrance.isConnected ? (slow ? 2 : 4) : parallel;
    while (queue.length && running < limit) {
      const path = queue.shift();
      running++;
      request(path).then(saved => {
        running--;
        if (saved === true) {
          cached.add(path);
          unavailable.delete(path);
          progress.value++;
          failures = 0;
          prepare(path);
        } else {
          queue.push(path);
          if (entrance.isConnected && saved !== 'interrupted' && openingFiles.has(path)) unavailable.add(path);
          if (saved !== 'interrupted' && (saved === false || ++failures >= 3)) paused = true;
        }
        refresh();
        pump();
      });
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
    }
    if (buffering()) yieldNetwork(visible.has(model) ? panels[1] :
      visible.has(workspaceFrame) ? panels[0] : inView ? gridURL :
      entries.find(e=>e.isIntersecting && e.target.tagName==='IMG')?.target.dataset.src);
  });
  for (const el of [model, workspaceFrame,...figures]) {
    observer.observe(el);
  }
  document.addEventListener('click',event => {
    const button = event.target.closest('.plates button');
    if (!button) return;
    const id = button.getAttribute('aria-controls');
    const target = id === 'method-3' ? panels[1] : id === 'method-5' ? panels[0] : null;
    yieldNetwork(target);
    if (target) prepare(target);
  },true);
  for (const media of [demo,...clips]) {
    for (const name of ['play','waiting','seeking']) {
      media.addEventListener(name,()=>yieldNetwork());
    }
  }
  toggle.onclick = () => {
    paused = !paused;
    failures = 0;
    refresh();
    if (paused) yieldNetwork();
    else pump();
  };
  window.addEventListener('online',pump);
  document.addEventListener('visibilitychange',()=>yieldNetwork());
  prioritize(nearGallery ? [gridURL,...stageSheets.keys()] : [gridURL]);
  refresh();
  if (entrance.isConnected) pump();
  else defer(300);
}
if (canCache) {
  warmGallery().catch(() => {
    enterPage();
    document.querySelector('#gallery-cache').hidden = true;
  });
}

// Keep the original clips and individual controls, starting the group together.
const trials = document.querySelector('.real-clips');
const autoTrials = !restricted && !motion.matches;
const stopped = new Set(autoTrials ? [] : clips);
let trialsVisible = false;
let waitingForTrials = false;
const trialStatus = trials.querySelector('.load-indicator');
function loadTrial(video) {
  if (video.hasAttribute('src')) return;
  video.preload = 'auto';
  video.src = video.dataset.src;
}
function playTrial(video) {
  loadTrial(video);
  video.play().catch(error => {
    if (error.name !== 'AbortError') stopped.add(video);
  });
}
// A late clip joins the same start, never a timer-based second wave.
// The individual controls stay live while the group is preparing.
function syncTrials() {
  const active = trialsVisible && !document.hidden;
  const pending = active && autoTrials ?
    clips.filter(v=>!stopped.has(v) && !v.error && v.readyState<3) : [];
  if (pending.length) {
    if (!waitingForTrials) {
      waitingForTrials = true;
      trials.setAttribute('aria-busy','true');
      yieldNetwork?.();
      for (const video of pending) loadTrial(video);
    }
    trialStatus.textContent = 'Loading videos · '+(clips.length-pending.length)+' / '+clips.length;
    return;
  }
  waitingForTrials = false;
  trials.removeAttribute('aria-busy');
  for (const video of clips) {
    const play = active && !stopped.has(video) && !video.error;
    if (play && video.paused) playTrial(video);
    else if (!play && !video.paused) video.pause();
  }
}
function tryStartTrials() {
  if (waitingForTrials) syncTrials();
}
for (const video of clips) {
  video.addEventListener('canplay',tryStartTrials);
  video.addEventListener('error',tryStartTrials);
  watchPlayback(video);
  const button = video.nextElementSibling;
  // The browser may clear the native poster as soon as play() is requested.
  const cover = new Image();
  cover.alt = '';
  cover.className = 'still';
  cover.src = video.poster;
  button.before(cover);
  video.addEventListener('playing',()=>cover.remove(),{once:true});
  video.controls = false;
  video.muted = true;
  button.hidden = false;
  button.onclick = () => {
    if (video.paused) {
      yieldNetwork?.();
      stopped.delete(video);
      if (video.error) video.load();
      playTrial(video);
    } else {
      stopped.add(video);
      video.pause();
      tryStartTrials();
    }
  };
  video.onplay = video.onpause = () => {
    button.classList.toggle('playing',!video.paused);
    button.setAttribute('aria-label',(video.paused?'Play ':'Pause ')+video.getAttribute('aria-label'));
  };
}
const trialVisibility = new IntersectionObserver(entries => {
  trialsVisible = entries[entries.length-1].isIntersecting;
  syncTrials();
});
trialVisibility.observe(trials);
document.addEventListener('visibilitychange',syncTrials);

const workspace = document.getElementById('finger-workspace');
window.addEventListener('message', event => {
  if (event.source !== workspace.contentWindow || event.data?.type !== 'cof-workspace-resize') return;
  const h = event.data.height;
  if (Number.isFinite(h) && h >= 100 && h <= 1900) workspace.height = Math.ceil(h);
});

const copyButton = document.getElementById('copy');
copyButton.onclick = async () => {
  const bib = document.getElementById('bib');
  try {
    await navigator.clipboard.writeText(bib.textContent);
    copyButton.textContent = 'Copied';
  } catch {
    window.getSelection().selectAllChildren(bib);
    copyButton.textContent = 'Selected · Copy with Ctrl/Cmd+C';
  }
  window.setTimeout(() => {copyButton.textContent = 'Copy BibTeX'}, 2500);
};
