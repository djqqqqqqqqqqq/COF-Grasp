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

// A failed initial request for a single icon or legend must not strand the whole page.
async function decodeOpeningImage(image) {
  try {
    await image.decode();
  } catch (error) {
    if (image.naturalWidth || location.protocol==='file:') throw error;
    const url = new URL(image.src);
    url.searchParams.set('retry','1');
    image.src=url.href;
    await image.decode();
  }
}
const demoCover = document.querySelector('.film .still');
const fullCover = new Image();
fullCover.className = demoCover.className;
fullCover.alt = '';
fullCover.src = demo.poster;
const coverReady = Promise.all([
  decodeOpeningImage(fullCover).then(()=>demoCover.replaceWith(fullCover)),
  ...Array.from(document.querySelectorAll('#cover h1 img,.legend img'),decodeOpeningImage)
]).then(()=>true,()=>false);
demo.addEventListener('playing',()=>{ demoCover.remove(); fullCover.remove(); },{once:true});

function syncBuffer() {
  if (!manifestReady) return;
  if (!onScreen || (started ? demo.paused : limitedData || document.getElementById('entrance')?.open)) stream.pauseBuffering();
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
  if (image.hasAttribute('src')) return image.decode();
  figureView.unobserve(image);
  if (visible) yieldNetwork?.(image.dataset.src);
  const box = image.parentElement;
  box.setAttribute('aria-busy','true');
  image.fetchPriority = visible ? 'high' : 'low';
  image.src = image.dataset.src;
  const decoded = image.closest('.no-webgl') ? decodeOpeningImage(image) : image.decode();
  return decoded.then(() => {
    box.querySelector('.still')?.remove();
  }).finally(() => box.removeAttribute('aria-busy'));
}
const figureView = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) loadFigure(entry.target,true).catch(openingFailed);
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

// Use the centers of the outer Method tabs as the two figure margins.
const methodTabs = document.querySelector('#method .plates');
const alignMethod = new ResizeObserver(() => {
  const bar = methodTabs.getBoundingClientRect();
  const first = methodTabs.firstElementChild.getBoundingClientRect();
  const last = methodTabs.lastElementChild.getBoundingClientRect();
  const start = first.left + first.width / 2 - bar.left;
  const end = bar.right - last.right + last.width / 2;
  methodTabs.parentElement.style.setProperty('--method-edges',
    first.top === last.top ? `${start}px ${end}px` : 'auto');
});
for (const tab of [methodTabs, methodTabs.firstElementChild, methodTabs.lastElementChild]) alignMethod.observe(tab);

const uprightSlots = new Set(["O13/allegrohand/03","O13/linkerhand/02","O13/shadowhand/02","O14/allegrohand/03","O14/linkerhand/03","O14/shadowhand/03","O18/allegrohand/01","O18/linkerhand/01","O18/linkerhand/03","O18/shadowhand/02","O19/allegrohand/01","O19/allegrohand/03","O19/linkerhand/03","O19/shadowhand/01","O19/shadowhand/02","O21/allegrohand/02","O21/linkerhand/02","O21/shadowhand/03"]);
const hands = document.querySelector('.hands');
const stages = document.querySelector('#grasp-stages');
// Align the outer stage labels with the hand names, including after font changes.
const handNames = hands.querySelectorAll('figcaption');
const alignStages = new ResizeObserver(() => {
  const bar = stages.getBoundingClientRect();
  const left = handNames[0].getBoundingClientRect().left;
  const right = handNames[2].getBoundingClientRect().right;
  stages.style.setProperty('--start', (left - bar.left) + 'px');
  stages.style.setProperty('--end', (bar.right - right) + 'px');
});
for (const element of [stages, hands, ...handNames]) alignStages.observe(element, {box:'border-box'});
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const tiles = [];
let defaultSource, fetchingDefault = false;
let selectionTimer, lastSelection = -Infinity;
let grid, gridURL, preview, previewURL, selectedSeries, selectedPhase, prioritize, yieldNetwork;
let inView = false, resumeAt = 0, restoring = false;
const restricted = limitedData;
const trialMovie = document.getElementById('trials');
const canDrawFrames = typeof trialMovie.requestVideoFrameCallback === 'function';
const eagerGrid = canDrawFrames && !motion.matches && !saveData;

// Cache by stage, independently of the visual order of the controls.
const stageSheets = new Map(['final','init','stage1','stage2'].map(phase =>
  [stages.querySelector('[data-phase="'+phase+'"]').dataset.src, phase]));
const atlases = new Map();
const availableSheets = new Set();
const cached = new Set();
let nearGallery = false;
function prepareAtlas(path) {
  availableSheets.add(path);
  const phase = stageSheets.get(path);
  if ((!nearGallery && phase!=='final' && cached.has(path)) || atlases.has(phase)) return;
  const image = new Image();
  atlases.set(phase,null);
  image.fetchPriority = 'low';
  image.src = path;
  return image.decode().then(() => {
    atlases.set(phase,image);
    if (phase === selectedPhase) showAtlas();
  }).catch(() => {
    atlases.delete(phase);
    availableSheets.delete(path);
    if (phase===selectedPhase) loadPreview();
    return false;
  });
}
new IntersectionObserver(entries => {
  nearGallery = entries[entries.length-1].isIntersecting;
  if (!nearGallery) return;
  prioritize?.([gridURL,...stageSheets.keys()]);
  if (location.protocol === 'file:') {
    for (const path of stageSheets.keys()) prepareAtlas(path);
  } else availableSheets.forEach(prepareAtlas);
},{rootMargin:'450px 0px'}).observe(hands);

function showAtlas(quick = true) {
  // The inline sheet is ready even if the first click interrupts downloads.
  const image = atlases.get(selectedPhase) || (quick && document.getElementById('quick-'+selectedPhase));
  if (!image?.naturalWidth) return;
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
    if (!canDrawFrames) {
      button.disabled = toggle.hidden = true;
      continue;
    }
    button.onclick = () => {
      if (grid?.error) releaseGrid();
      else tile.paused = !tile.paused;
      updateRotation();
    };
  }
}

function gridPath(series,phase) {
  return 'assets/grid448/'+(phase==='final'?'final/':'')+series+'-'+phase+'.mp4';
}
function previewPath(series,phase) {
  return 'assets/grid/'+series+'-'+phase+'.webp';
}
function loadPreview() {
  if (!previewURL || preview) return;
  const image = preview = new Image();
  image.fetchPriority = eagerGrid ? 'low' : 'high';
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
  clearTimeout(selectionTimer);
  selectionTimer=undefined;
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
  video.src = gridURL===defaultGrid && defaultSource ? defaultSource : gridURL;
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
  if (selectionTimer || (fetchingDefault && gridURL===defaultGrid)) return;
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
    if (reset) tile.paused = !canDrawFrames || motion.matches;
    if (changed) tile.time = 0;
    canvas.classList.remove('decoded');
    button.dataset.slot = slot;
    const upright = uprightSlots.has([series,hand,slot].join('/'));
    tile.title = [name,choice.textContent,step.textContent,'row '+(row+1)].join(' · ');
    cell.style.setProperty('--slide',(upright ? -1 : 1)*crop.slide[hand][row]+'%');
  }
  showAtlas(!!previous);
  // A decoded atlas covers the first frame of a cached movie. Stills remain
  // necessary for reduced motion, paused poses, and a cold start.
  if (!hands.classList.contains('has-preview') && !availableSheets.has(step.dataset.src) &&
      (!cached.has(gridURL) || !eagerGrid || tiles.some(tile=>tile.paused))) loadPreview();
  // Keep the preview immediate. During a burst, skip opening intermediate decoders.
  if (previous && eagerGrid) {
    const now=performance.now();
    const rapid=now-lastSelection<350;
    lastSelection=now;
    if (rapid && !cached.has(gridURL) && gridURL!==defaultGrid) {
      selectionTimer=setTimeout(()=>{
        selectionTimer=undefined;
        if (!grid) loadGrid();
      },140);
    } else if (!(fetchingDefault && gridURL===defaultGrid)) loadGrid();
  }
  updateRotation();
  if (inView) prioritize?.([gridURL, step.dataset.src]);
}

// Move only the clear lens. A new choice can interrupt its flight at any point.
const objectMenu = document.querySelector('#grasps .objects');
const lens = document.createElement('span');
lens.className = 'object-lens';
lens.setAttribute('aria-hidden','true');
objectMenu.querySelector('[aria-pressed="true"]').append(lens);
let flight;
function moveLens(choice) {
  const from = lens.getBoundingClientRect();
  flight?.cancel();
  choice.append(lens);
  if (motion.matches) return;
  const to = lens.getBoundingClientRect();
  const dx = from.x - to.x, dy = from.y - to.y;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  const stretch = horizontal ? 'scale(1.24,.86)' : 'scale(.93,1.32)';
  flight = lens.animate([
    {transform: `translate(${dx}px,${dy}px)`},
    {transform: `translate(${dx*.42}px,${dy*.42}px) ${stretch}`, offset: .32},
    {transform: `translate(${-dx*.018}px,${-dy*.018}px) scale(.97,1.08)`, offset: .69},
    {transform: 'none'}
  ], {duration: 430, easing: 'cubic-bezier(.26,.62,.32,1)'});
}
function lightObject(event) {
  const button = event.target;
  if (motion.matches || !button.hasAttribute('data-object')) return;
  const x = Math.min(1, Math.max(0, event.offsetX/button.clientWidth));
  const y = Math.min(1, Math.max(0, event.offsetY/button.clientHeight));
  button.style.setProperty('--pull', (x-.5)*9 + 'px ' + (y-.5)*6 + 'px');
  button.style.setProperty('--light', event.offsetX + 'px ' + event.offsetY + 'px');
}
objectMenu.addEventListener('pointerdown', lightObject, {passive:true});
objectMenu.addEventListener('pointermove', lightObject, {passive:true});

for (const choice of document.querySelectorAll('[data-object], #grasp-stages button')) {
  choice.onclick = () => {
    if (choice.getAttribute('aria-pressed') === 'true') return;
    if (choice.hasAttribute('data-object')) moveLens(choice);
    selectButton(choice);
    showGrasps();
  };
}
showGrasps();
const defaultGrid = gridURL;
const visibility = new IntersectionObserver(entries => {
  const wasVisible = inView;
  inView = entries[entries.length-1].isIntersecting;
  if (wasVisible && !inView && gridURL!==defaultGrid &&
      (selectionTimer || (grid && restoring && !grid.error))) {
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

// The iframe loads its scripts with defer. Keep its preview until the first
// size message, but release the network even when a script failed to load.
const workspaceFrame = document.getElementById('finger-workspace');
function loadWorkspace() {
  if (workspaceFrame.hasAttribute('src')) return;
  workspaceFrame.loading = 'eager';
  workspaceFrame.src = workspaceFrame.dataset.src;
}
// Direct selection also works while the service worker is starting or paused.
document.querySelector('[aria-controls="method-5"]').addEventListener('click',loadWorkspace);
workspaceFrame.addEventListener('load', () => {
  if (workspaceFrame.hasAttribute('src')) workspaceFrame.setAttribute('data-loaded','');
});
const panels = ['workspace/hand-lite.js','assets/objects.js?v=2'];
const trialFile = trialMovie.dataset.src;
const figureFiles = new Map(figures.filter(img=>!img.closest('.no-webgl')).map(img=>[img.dataset.src,img]));
// Prioritize the small preview sheets so rapid selections have a local image.
const openingFiles = new Set([...(canDrawFrames ? [gridURL] : []), ...stageSheets.keys(),
  ...panels, ...(canDrawFrames ? [trialFile] : []), ...figureFiles.keys()]);
const objectIDs = [...document.querySelectorAll('[data-object]')].map(b => b.dataset.series);
const finalClips = objectIDs.map(id=>gridPath(id,'final')).filter(path=>path!==defaultGrid);
function galleryAssets() {
  if (!canDrawFrames) return warmFiles;
  const later = [...stageSheets.values()].filter(phase=>phase!=='final')
    .flatMap(phase=>objectIDs.map(id=>gridPath(id,phase)));
  return [...finalClips, ...warmFiles, ...later];
}

// One complete default rotation and one playable second per other Final clip.
const entrance = document.getElementById('entrance');
const retryOpening = entrance.querySelector('button[type="button"]');
const openingProgress = entrance.querySelector('progress');
const prepared = document.getElementById('prepared');
const canCache = location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator;
const openingCount = openingFiles.size + 1; // Includes the cover group.
const entryBudget = 6800; // Reserve the last 200 ms for completing and releasing the bar.
const entryStart = performance.now();
const loadDefault = canDrawFrames && !saveData && navigator.onLine && location.protocol!=='file:';
const warmFiles = [...openingFiles].filter(path=>!loadDefault || path!==defaultGrid);
const defaultReady = () => !loadDefault || finished.has(defaultGrid);
const pendingFinals = new Set(canCache && loadDefault && !restricted ? finalClips : []);
const finalCount = pendingFinals.size;
let firstTransfer = new AbortController();
let startBackground, entryTimer;
function enterPage() {
  if (!entrance.isConnected) return;
  firstTransfer?.abort();
  clearTimeout(entryTimer);
  document.removeEventListener('keydown',skipOnEscape);
  entrance.remove();
  if (inView && gridURL===defaultGrid && !grid) updateRotation();
  syncBuffer();
  startBackground?.();
}
function skipOnEscape(event) {
  if (event.key === 'Escape') enterPage();
  if (event.key === 'Tab') {
    event.preventDefault();
    const skip = entrance.querySelector('button[type="submit"]');
    const toRetry = !retryOpening.hidden && !retryOpening.disabled &&
      (document.activeElement===skip || (!entrance.contains(document.activeElement) && !event.shiftKey));
    (toRetry ? retryOpening : skip).focus();
  }
}
if (saveData || !entrance.open || !navigator.onLine || location.protocol==='file:' ||
    getComputedStyle(entrance).visibility==='hidden') {
  enterPage();
} else {
  entrance.dataset.managed='';
  entrance.addEventListener('close',enterPage);
  retryOpening.onclick = async () => {
    retryOpening.disabled=true;
    // A 200 response may be cached before decoding fails. Keep completed
    // assets on explicit retry, including all previously warmed gallery clips.
    const broken = new Set(figures.filter(img=>img.hasAttribute('src') && img.complete && !img.naturalWidth)
      .map(img=>img.dataset.src));
    for (const path of openingFiles) {
      if (cached.has(path) && !finished.has(path)) broken.add(path);
    }
    if (broken.size && window.caches) {
      await Promise.allSettled([...broken].map(async path=>{
        const response = await fetch(path+(path.includes('?')?'&':'?')+'retry', {cache:'reload'});
        if (response.ok) {
          const cache = await caches.open('cof-grasp-media-v1');
          await cache.put(path,response);
        }
      }));
    }
    if (entrance.isConnected && entrance.open) location.reload();
  };
  document.addEventListener('keydown',skipOnEscape);
  requestAnimationFrame(paintProgress);
  // A throttled animation loop must not keep the page locked.
  entryTimer = setTimeout(()=>showProgress(1), entryBudget+100);
}

// Count decoded file bytes, independent of HTTP compression. Reserve the
// last part of each task for its image, interactive view or video first frame.
const finished = new Set();
const openingBytes = {
  "workspace/hand-lite.js": 695998,
  "assets/objects.js?v=2": 3743524,
  "assets/30fps/real/tactile320.mp4": 1626561,
  "assets/previews-final.webp": 170164,
  "assets/previews-init.webp": 211226,
  "assets/previews-stage1.webp": 178104,
  "assets/previews-stage2.webp": 167964,
  "assets/figures/baseline-web.webp": 159520,
  "assets/figures/pipeline-web.webp": 207904,
  "assets/figures/qualitative-web.webp": 206338,
  "assets/figures/real-rr-web.webp": 209318,
  "assets/figures/s2k-web.webp": 52672,
  "assets/ablation/a.webp": 44880,
  "assets/ablation/b.webp": 36650,
  "assets/ablation/c.webp": 76972,
  "assets/ablation/d.webp": 82354,
  "assets/grid448/final/O13-final.mp4": 312173
};
const received = new Map();
const totalBytes = [...openingFiles].reduce((n,path)=>n+openingBytes[path],0);
let loadedBytes=0, shown=0, lastPaint=0;
function showProgress(value) {
  if (!entrance.isConnected || value<=shown) return;
  shown=value;
  openingProgress.value=shown;
  prepared.textContent=(100*shown).toFixed(2)+'%';
  if (shown===1) {
    clearTimeout(entryTimer);
    entryTimer=setTimeout(enterPage,90);
  }
}
function paintProgress(now) {
  if (!entrance.isConnected || shown===1) return;
  // Progress measures the wait for entry. Downloads may finish in the background.
  const elapsed=Math.max(0,now-entryStart)/entryBudget;
  const complete=elapsed>=1 ||
    (defaultReady() && !pendingFinals.size && (restricted || finished.size>=openingCount-2));
  const resources=.9*loadedBytes/totalBytes + .1*finished.size/openingCount;
  const finals=(finalCount-pendingFinals.size+Number(defaultReady()))/(finalCount+1);
  const target=complete ? 1 : Math.max(.95*elapsed,.45*finals+.25*resources+.30*elapsed);
  const dt=Math.min(64,now-lastPaint);
  lastPaint=now;
  if (motion.matches || target-shown<.00005) showProgress(target);
  else if (complete) showProgress(Math.min(1,shown+dt/130));
  else showProgress(shown+(target-shown)*(1-Math.exp(-dt/170)));
  if (shown<1) requestAnimationFrame(paintProgress);
}
function noteBytes(path,count) {
  if (!entrance.isConnected || !openingFiles.has(path)) return;
  const previous=received.get(path)||0;
  const loaded=Math.min(count,openingBytes[path]);
  if (loaded<=previous) return;
  loadedBytes+=loaded-previous;
  received.set(path,loaded);
}
function readyForEntry(path) {
  finished.add(path);
  if (!entrance.isConnected) return;
  noteBytes(path,openingBytes[path]);
}
function openingFailed(reason) {
  if (!entrance.isConnected) return;
  console.warn('COF-Grasp loading failed',reason);
  retryOpening.hidden=false;
}
function firstFrame(video) {
  if (video.error) return Promise.reject(video.error);
  if (video.readyState>=2) return;
  return new Promise((resolve,reject)=>{
    video.addEventListener('loadeddata',resolve,{once:true});
    video.addEventListener('error',reject,{once:true});
  });
}
// Start independently of service worker installation. The small default movie
// is shared by all nine canvases and survives switching away and back.
async function primeDefaultGrid() {
  fetchingDefault=true;
  for (let attempt=0; attempt<2; attempt++) {
    try {
      const controlled=navigator.serviceWorker?.controller?.scriptURL.endsWith('media-sw.js?v=17');
      const response=await fetch(defaultGrid+(attempt?'?retry':''),{priority:'high'});
      if (!response.ok) throw new Error('Default grid HTTP '+response.status);
      const clip=await response.blob();
      if (clip.size!==openingBytes[defaultGrid]) throw new Error('Incomplete default grid');
      defaultSource=URL.createObjectURL(clip);
      fetchingDefault=false;
      if (gridURL===defaultGrid) {
        loadGrid();
        await firstFrame(grid);
        if (gridURL===defaultGrid && (restoring || !tiles.every(t=>t.canvas.classList.contains('decoded')))) {
          throw new Error('Default grid has no decoded frame');
        }
      }
      // An existing worker already stores the regular foreground fetch.
      if ((!controlled || attempt) && canCache && window.caches) {
        caches.open('cof-grasp-media-v1').then(cache=>cache.put(defaultGrid,new Response(clip,{
          headers:{'Content-Type':'video/mp4','Content-Length':String(clip.size)}
        }))).then(()=>cached.add(defaultGrid),()=>{});
      }
      readyForEntry(defaultGrid);
      return;
    } catch (error) {
      if (defaultSource) {
        if (gridURL===defaultGrid) releaseGrid();
        URL.revokeObjectURL(defaultSource);
        defaultSource=null;
      }
      fetchingDefault=!attempt;
      if (attempt) {
        openingFailed(error);
        if (!entrance.isConnected && inView && gridURL===defaultGrid) updateRotation();
      }
    }
  }
}
if (loadDefault) primeDefaultGrid();
const model = document.querySelector('#method-3 .model');
const modelReady = new Promise(resolve=>{
  model.addEventListener('model-ready',()=>resolve(true),{once:true});
  model.addEventListener('model-error',()=>resolve(false),{once:true});
});
const workspaceReady = new Promise(resolve=>{
  window.addEventListener('message',event=>{
    if (event.source!==workspaceFrame.contentWindow || event.data?.type!=='cof-workspace-resize') return;
    const {height} = event.data;
    if (!Number.isFinite(height) || height<100 || height>1900) return;
    workspaceFrame.height=Math.ceil(height);
    resolve();
  });
});
async function prepare(path) {
  if (cached.has(path)) noteBytes(path,openingBytes[path]);
  if (stageSheets.has(path) && await prepareAtlas(path)===false) return openingFailed(path);
  if (figureFiles.has(path)) await loadFigure(figureFiles.get(path),false);
  if (path===trialFile) {
    loadTrials();
    await firstFrame(trialMovie);
  }
  if (path===panels[0]) {
    loadWorkspace();
    await workspaceReady;
  }
  if (path===panels[1]) {
    document.dispatchEvent(new Event('objects-ready'));
    if (!await modelReady) return openingFailed(path);
  }
  if (path===gridURL && !restricted) {
    if (!grid) loadGrid();
    await firstFrame(grid);
  }
  if (openingFiles.has(path)) readyForEntry(path);
}
if (entrance.isConnected) {
  Promise.all([coverReady,loadFigure(document.querySelector('.no-webgl img[data-src]'),false)])
    .then(([ok])=>ok ? readyForEntry('cover') : openingFailed('cover'),openingFailed);
}

// On first visit, avoid one network round trip per object. Write each MP4
// prefix as it arrives, using exactly the keys and offsets used for playback.
async function primeFinals() {
  if (!finalCount || !entrance.isConnected || document.hidden) return;
  const cache = await caches.open('cof-grasp-media-v1');
  const existing = new Set((await cache.keys()).map(key=>key.url));
  const parts = Object.entries({"O05": 53822, "O08": 60716, "O07": 59946, "O02": 64958, "O09": 61629, "O10": 53451, "O01": 62089, "O06": 58024, "O12": 58496, "O04": 56145, "O03": 60977, "O11": 58973, "O15": 53814, "O20": 57218, "O14": 60579, "O21": 56443, "O18": 50197, "O19": 52400, "O17": 53733, "O22": 57881, "O16": 52567});
  const keys = parts.map(([id])=>new URL(gridPath(id,'final'),document.baseURI).href);
  // A returning visitor only needs the missing ranges, never the whole pack.
  if (keys.some(url=>existing.has(url) || existing.has(url+'?prefix'))) return;
  const {signal} = firstTransfer;
  const response = await fetch('assets/final-first-3dede6e7a973.bin',{signal,priority:'high'});
  const size = parts.reduce((n,[,length])=>n+length,0);
  // Pages may gzip the pack. Only unencoded Content-Length measures MP4 bytes.
  const declared = !response.headers.has('Content-Encoding') && response.headers.get('Content-Length');
  if (response.status!==200 || (declared && Number(declared)!==size)) {
    firstTransfer.abort();
    return;
  }
  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let received=0, start=0, i=0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes.set(value,received);
    received+=value.length;
    while (i<parts.length && received>=start+parts[i][1]) {
      signal.throwIfAborted();
      const [id,length]=parts[i], end=start+length;
      if (String.fromCharCode(...bytes.subarray(start+4,start+8))!=='ftyp') throw new Error('Invalid MP4 prefix');
      const key=keys[i];
      if (!await cache.match(key) && !await cache.match(key+'?prefix')) {
        await cache.put(key+'?prefix',new Response(bytes.subarray(start,end),{
          headers:{'Content-Type':'video/mp4','Content-Length':String(length)}
        }));
      }
      pendingFinals.delete(gridPath(id,'final'));
      start=end;
      i++;
    }
  }
}
// Start alongside worker registration. On interruption the regular scheduler
// resumes from the committed inventory, including partially received packs.
const firstSeconds = primeFinals().catch(()=>firstTransfer.abort()).finally(()=>{firstTransfer=null});
document.addEventListener('visibilitychange',()=>firstTransfer?.abort(),{once:true});
async function warmGallery() {
  const installed = await navigator.serviceWorker.register('./media-sw.js?v=17');
  const next = installed.installing || installed.waiting;
  if (next && next.state!=='activated') {
    await new Promise(resolve => next.addEventListener('statechange', () => {
      if (next.state==='activated' || next.state==='redundant') resolve();
    }));
  }
  const registration = await navigator.serviceWorker.ready;
  let lastOpeningPacket = -Infinity;
  function request(path) {
    return new Promise(resolve => {
      const {port1,port2} = new MessageChannel();
      port1.onmessage = ({data}) => {
        if (typeof data?.loaded==='number') {
          lastOpeningPacket = performance.now();
          // Join the worker's live response for the first frame, before cache.put finishes.
          if (path.opening===trialFile && navigator.serviceWorker.controller && !trialMovie.hasAttribute('src')) {
            loadTrials();
          }
          return noteBytes(path.opening,data.loaded);
        }
        port1.close();
        resolve(data);
      };
      registration.active.postMessage(path,[port2]);
    });
  }
  await firstSeconds;
  const inventory = await request('inventory');
  if (!inventory) throw new Error('Cache unavailable');
  inventory.forEach(path => {if (!path.endsWith('?prefix')) cached.add(path)});
  // Prefixes are committed by the worker only after checking the exact byte range.
  const assets = galleryAssets();
  const queue = assets.filter(path => {
    const ready=cached.has(path) || (finalClips.includes(path) && inventory.includes(path+'?prefix'));
    if (ready) pendingFinals.delete(path);
    else if (finalCount && finalClips.includes(path)) pendingFinals.add(path);
    return !ready;
  });
  const retried = new Set();
  const through = new Map();
  let round = 1;
  for (const path of warmFiles) {
    if (cached.has(path) && (!restricted || stageSheets.has(path))) prepare(path).catch(openingFailed);
  }
  const status = document.querySelector('#gallery-cache');
  const toggle = status.querySelector('button');
  let paused = restricted;
  const link = navigator.connection;
  const slow = link?.effectiveType === '3g' || link?.downlink < 3 || link?.rtt > 180;
  const parallel = slow ? 2 : link?.downlink >= 8 ? 4 : 3;
  let running = 0, failures = 0, timer;
  function refresh() {
    status.hidden = !queue.length && !running;
    toggle.classList.toggle('paused',paused);
    toggle.setAttribute('aria-label',(paused?'Resume':'Pause')+' background caching');
  }
  prioritize = paths => {
    for (const path of paths.slice().reverse()) {
      const i = queue.indexOf(path);
      if (i > 0) queue.unshift(...queue.splice(i,1));
    }
  };
  const visible = new Set();
  // A hidden method panel can have layout for its first draw without being on screen.
  const onStage = element => visible.has(element) && !element.closest('[hidden]');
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
    if (entrance.isConnected) return false;
    if (onScreen && (pendingPlay || (!demo.paused && lowBuffer(demo)))) return true;
    if (inView && grid && !grid.error && (restoring || (!grid.paused && lowBuffer(grid)))) return true;
    if (!trialMovie.paused && lowBuffer(trialMovie)) return true;
    for (const element of visible) {
      if (!onStage(element)) continue;
      if (element === model && model.getAttribute('aria-busy') === 'true') return true;
      if (element === workspaceFrame && workspaceFrame.hasAttribute('src') && !workspaceFrame.matches('[height], [data-loaded]')) return true;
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
    if (timer || paused || document.hidden || !navigator.onLine) return;
    // Advance only when the current round has finished, including in-flight
    // transfers. A click still bypasses this queue and requests the tail.
    while (!queue.length && !running && round<6) {
      round++;
      for (const path of assets) {
        if (!openingFiles.has(path) && !cached.has(path) && (through.get(path)||0)<round) queue.push(path);
      }
    }
    if (!queue.length) return refresh();
    if (buffering()) return defer(250);
    // Give active first-round transfers the spare bandwidth, but don't wait
    // on a silent connection. User selections bypass this pump.
    if (running && !openingFiles.has(queue[0]) && !pendingFinals.has(queue[0]) &&
        performance.now()-lastOpeningPacket<750) {
      return defer(200);
    }
    const watching = !demo.paused || (inView && grid && !grid.paused) || !trialMovie.paused;
    // Submit the small Final byte ranges together. The browser schedules them at
    // low priority, while the default has a separate high-priority transfer.
    const openingLimit = pendingFinals.has(queue[0]) ? pendingFinals.size : fetchingDefault ? 1 : 5;
    const limit = entrance.isConnected ? openingLimit : watching ? 1 : parallel;
    while (queue.length && running < limit) {
      if (entrance.isConnected && !openingFiles.has(queue[0]) && !pendingFinals.has(queue[0])) return;
      const path = queue.shift();
      running++;
      const partial = round<6 && !openingFiles.has(path) && path!==gridURL;
      const message=openingFiles.has(path) ? {opening:path} : partial ? {grid:path,seconds:round} : path;
      request(message).then(saved => {
        running--;
        if (typeof saved==='number') {
          pendingFinals.delete(path);
          through.set(path,saved);
          failures=0;
        } else if (saved === true) {
          pendingFinals.delete(path);
          cached.add(path);
          failures = 0;
          prepare(path).catch(openingFailed);
        } else if (saved === 'interrupted') {
          queue.unshift(path);
        } else if (openingFiles.has(path)) {
          // A failed cache write needn't block actual image, model or video readiness.
          if (saved === false) prepare(path).catch(openingFailed);
          else if (!retried.has(path)) {
            // Background clips cannot run until entry, so never retry behind them.
            retried.add(path);
            queue.unshift(path);
          } else openingFailed(path);
        } else {
          queue.push(path);
          if (!paused && (saved === false || ++failures >= 3)) {
            paused = true;
            // A full cache can stop the Final queue before the panels have started.
            if (pendingFinals.has(path)) prepareWithoutCache();
          }
        }
        pump();
        refresh();
      });
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
    }
    if (buffering()) yieldNetwork(onStage(model) ? panels[1] :
      onStage(workspaceFrame) ? panels[0] : inView ? gridURL :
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
    if (target && !cached.has(target)) {
      yieldNetwork(target);
      prepare(target).catch(openingFailed);
    }
  },true);
  for (const media of [demo,trialMovie]) {
    for (const name of ['play','waiting','seeking']) {
      media.addEventListener(name,()=>yieldNetwork(media===trialMovie ? trialFile : null));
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
  if (!entrance.isConnected) prioritize(nearGallery ? [gridURL,...stageSheets.keys()] : [gridURL]);
  refresh();
  startBackground = pump;
  pump();
}
function prepareWithoutCache() {
  if (restricted || !navigator.onLine || location.protocol==='file:') return;
  for (const path of warmFiles) prepare(path).catch(openingFailed);
}
if (canCache) warmGallery().catch(prepareWithoutCache);
else prepareWithoutCache();

// All ten crops share a single decoder and timeline, as in the grasp gallery.
const trialTiles = [...trialMovie.parentElement.querySelectorAll('.frame')].map((frame,i) => {
  const canvas = frame.querySelector('canvas');
  const button = frame.querySelector('button');
  const tile = {
    canvas, button, ctx:canvas.getContext('2d',{alpha:false}), cover:frame.querySelector('.still'),
    label:button.getAttribute('aria-label').slice(5), paused:restricted || motion.matches,
    col:i%5, row:Math.floor(i/5)
  };
  button.hidden = !canDrawFrames;
  button.onclick = () => {
    if (trialMovie.error) {
      trialMovie.load();
      tile.paused = false;
    } else tile.paused = !tile.paused;
    syncTrials();
  };
  return tile;
});
let trialsVisible = false;
function loadTrials() {
  if (trialMovie.hasAttribute('src') && !trialMovie.error) return;
  trialMovie.preload = 'auto';
  trialMovie.src = trialFile;
}
function trialControls() {
  for (const {button,label,paused} of trialTiles) {
    const playing = !paused && !trialMovie.paused && !trialMovie.error;
    button.classList.toggle('playing',playing);
    button.setAttribute('aria-label',(trialMovie.error?'Retry ':playing?'Pause ':'Play ')+label);
  }
}
function syncTrials() {
  if (!trialsVisible || document.hidden || !trialTiles.some(t=>!t.paused)) {
    trialMovie.pause();
  } else if (trialMovie.paused && !trialMovie.error) {
    loadTrials();
    trialMovie.play().catch(error=>{
      if (error.name==='AbortError') return;
      trialTiles.forEach(t=>t.paused=true);
      trialControls();
    });
  }
  trialControls();
}
function paintTrials(first) {
  const tileSize = trialMovie.videoWidth/5;
  const side = first ? tileSize : Math.min(tileSize,Math.ceil(trialTiles[0].canvas.clientWidth*devicePixelRatio));
  if (!side) return;
  for (const t of trialTiles) {
    if (first ? !t.cover : t.paused) continue;
    if (t.canvas.width!==side) t.canvas.height=t.canvas.width=side;
    t.ctx.drawImage(trialMovie,t.col*tileSize,t.row*tileSize,tileSize,tileSize,0,0,side,side);
    if (t.cover) {
      t.cover.remove();
      t.cover=null;
    }
  }
}
function drawTrials() {
  if (trialsVisible && !document.hidden && trialMovie.readyState>=2) paintTrials(false);
  trialMovie.requestVideoFrameCallback(drawTrials);
}
if (canDrawFrames) {
  watchPlayback(trialMovie);
  trialMovie.addEventListener('loadeddata',()=>paintTrials(true),{once:true});
  trialMovie.addEventListener('error',trialControls);
  trialMovie.requestVideoFrameCallback(drawTrials);
  new IntersectionObserver(entries=>{
    trialsVisible=entries[entries.length-1].isIntersecting;
    syncTrials();
  }).observe(trialMovie.parentElement);
  document.addEventListener('visibilitychange',syncTrials);
}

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
