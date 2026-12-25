const demo = document.querySelector('#demo');
const start = document.querySelector('.start');
const chapters = [...document.querySelectorAll('[data-time]')];
start.hidden = false;
demo.controls = false;
demo.tabIndex = -1;

function playDemo(time) {
  start.hidden = true;
  demo.controls = true;
  demo.removeAttribute('tabindex');
  demo.currentTime = time;
  demo.play().catch(() => demo.focus());
}
start.onclick = () => {
  playDemo(0);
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
let grid, gridURL, preview, previewURL, selectedSeries, selectedPhase, prioritize;
let inView = false, resumeAt = 0, restoring = false;
const restricted = navigator.connection?.saveData || navigator.connection?.type === 'cellular' ||
  ['slow-2g','2g'].includes(navigator.connection?.effectiveType);

// A whole stage fits in a single small WebP. Decode these during the first visit,
// so even a cold video can be shown at the correct pose in the click handler.
const atlases = new Map();
for (const link of document.querySelectorAll('link[data-atlas]')) {
  const phase = link.dataset.atlas;
  const image = new Image();
  image.src = link.href;
  image.decode().then(() => {
    atlases.set(phase,image);
    if (phase === selectedPhase && !hands.classList.contains('has-preview')) showAtlas();
  }).catch(() => {}); // The individual sheet and movie load independently.
}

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
  image.src = previewURL;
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
    updateRotation();
  };
  video.src = gridURL;
  video.requestVideoFrameCallback(draw);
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
  hands.setAttribute('aria-busy',String(active && play && !grid?.error && (!grid || restoring)));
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
  releaseGrid();
  selectedSeries = series;
  selectedPhase = phase;
  gridURL = gridPath(series,phase);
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
  if (inView) loadPreview();
  updateRotation();
  // Stage switches usually follow object selection. Move this set ahead of unrelated clips.
  if (inView) prioritize?.([...stages.querySelectorAll('button')].reverse()
    .filter(b=>b.dataset.phase!==phase).map(b=>gridPath(series,b.dataset.phase)));
}

// Start likely selections before the click without flooding the network during a sweep.
function onIntent(button,path) {
  let timer;
  const hint = () => prioritize?.([path()],true);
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
  inView = entries[entries.length-1].isIntersecting;
  if (inView) loadPreview();
  updateRotation();
});
visibility.observe(hands);
const nearby = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting) {
    loadPreview();
    nearby.disconnect();
  }
}, {rootMargin:'450px'});
nearby.observe(hands);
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
function galleryAssets() {
  const objects = [...document.querySelectorAll('[data-object]')].map(b => b.dataset.series);
  const phases = [...stages.querySelectorAll('button')].map(b => b.dataset.phase).reverse();
  const real = clips.map(video=>video.getAttribute('src'));
  const list = [gridPath(objects[0],'final')];
  // Interleave real clips with the default grid, before intermediate stages.
  for (const [i,id] of objects.entries()) {
    if (i) list.push(gridPath(id,'final'));
    if (real[i]) list.push(real[i]);
    if (i === 2) list.push('assets/objects.js','workspace/hand.js');
  }
  // Keep the 18 MB demo out of the initial burst. Playing it always takes priority.
  list.push(demo.getAttribute('src'));
  for (const phase of phases.slice(1)) {
    for (const id of objects) list.push(gridPath(id,phase));
  }
  for (const phase of phases) for (const id of objects) list.push(previewPath(id,phase));
  return list;
}

async function warmGallery() {
  const installed = await navigator.serviceWorker.register('./media-sw.js?v=7');
  const next = installed.installing || installed.waiting;
  if (next && next.state!=='activated') {
    await new Promise(resolve => next.addEventListener('statechange', () => {
      if (next.state==='activated' || next.state==='redundant') resolve();
    }));
  }
  const registration = await navigator.serviceWorker.ready;
  function request(path,urgent = false) {
    return new Promise(resolve => {
      const {port1,port2} = new MessageChannel();
      port1.onmessage = ({data}) => {
        port1.close();
        resolve(data);
      };
      registration.active.postMessage(urgent ? {ahead:path} : path,[port2]);
    });
  }
  const inventory = await request('inventory');
  if (!inventory) return;
  const workspaceFrame = document.getElementById('finger-workspace');
  const images = [...document.querySelectorAll('img[loading="lazy"]')].filter(img => !img.complete);
  // Leave offscreen figures lazy until the first videos have started arriving.
  function warmFigure() {
    const image = images.shift();
    if (image) {
      image.fetchPriority = 'low';
      image.loading = 'eager';
    }
  }
  if (!restricted && inventory.includes('workspace/hand.js')) workspaceFrame.loading = 'eager';
  const cached = new Set(inventory);
  const assets = galleryAssets();
  const queue = assets.filter(path => !cached.has(path));
  if (!queue.length) {
    if (!restricted) while (images.length) warmFigure();
    return;
  }
  const status = document.querySelector('#gallery-cache');
  const progress = status.querySelector('progress');
  const toggle = status.querySelector('button');
  const label = status.querySelector('span');
  let paused = restricted;
  const link = navigator.connection;
  const slow = link?.effectiveType === '3g' || link?.downlink < 3 || link?.rtt > 180;
  const parallel = slow ? 2 : link?.downlink >= 8 ? 6 : 4;
  let running = 0, failures = 0;
  progress.max = assets.length;
  progress.value = assets.length - queue.length;
  function refresh() {
    status.hidden = progress.value === progress.max;
    toggle.textContent = paused ? 'Resume' : 'Pause';
    label.textContent = (paused ? 'Cache paused' : 'Caching media') + ' · ' +
      Math.floor(progress.value*100/progress.max)+'%';
  }
  function buffering() {
    return (!demo.paused && demo.readyState < 3) ||
      (inView && grid && !grid.paused && (restoring || grid.readyState < 3)) ||
      (trialsVisible && clips.some(v => !v.paused && v.readyState < 3));
  }
  function pump(urgent) {
    if (paused || !navigator.onLine) return;
    // Leave capacity for media the visitor is actually watching.
    const busy = !demo.paused || trialsVisible || buffering();
    const limit = urgent ? Math.min(running + 1, parallel + 1) : busy ? 1 : parallel;
    while (queue.length && running < limit) {
      if (!demo.paused && queue[0] === demo.getAttribute('src')) {
        if (queue.length === 1) break;
        queue.push(queue.shift());
      }
      const path = queue.shift();
      running++;
      request(path,path===urgent).then(saved => {
        running--;
        if (saved) {
          progress.value++;
          failures = 0;
          if (path === 'workspace/hand.js') workspaceFrame.loading = 'eager';
          if (progress.value === progress.max) {
            while (images.length) warmFigure();
          } else if (progress.value >= 2 && !buffering()) warmFigure();
        } else {
          queue.push(path);
          if (saved === false || ++failures >= 3) paused = true;
        }
        refresh();
        pump();
      });
    }
  }
  toggle.onclick = () => {
    paused = !paused;
    failures = 0;
    refresh();
    pump();
  };
  prioritize = (paths,urgent=false) => {
    if (paused) return;
    for (let j=paths.length-1;j>=0;j--) {
      const path = paths[j];
      const i = queue.indexOf(path);
      if (i >= 0) queue.unshift(...queue.splice(i,1));
    }
    if (urgent && queue[0]===paths[0]) pump(queue[0]);
  };
  window.addEventListener('online',()=>pump());
  demo.addEventListener('pause',()=>pump());
  refresh();
  pump();
}
if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
  warmGallery().catch(() => { document.querySelector('#gallery-cache').hidden = true; });
}

// Each real-world trial keeps its own timeline and the visitor's pause choice.
// Start the group together in view, and release decoding work off screen.
const trials = document.querySelector('.real-clips');
// Move the trials to the front shortly before they come into view.
const nearTrials = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && prioritize) {
    prioritize(clips.map(v=>v.getAttribute('src')));
    nearTrials.disconnect();
  }
}, {rootMargin:'800px'});
nearTrials.observe(trials);
const stopped = new Set(motion.matches || restricted ? clips : []);
let trialsVisible = false;
function playTrial(video) {
  video.play().catch(error => {
    if (error.name !== 'AbortError') stopped.add(video);
  });
}
function syncTrials() {
  for (const video of clips) {
    if (trialsVisible && !document.hidden && !stopped.has(video)) playTrial(video);
    else video.pause();
  }
}
for (const video of clips) {
  const button = video.nextElementSibling;
  video.controls = false;
  video.muted = true;
  button.hidden = false;
  onIntent(button, () => video.getAttribute('src'));
  button.onclick = () => {
    if (video.paused) {
      stopped.delete(video);
      if (video.error) video.load();
      playTrial(video);
    } else {
      stopped.add(video);
      video.pause();
    }
  };
  video.onplay = video.onpause = () => {
    button.classList.toggle('playing',!video.paused);
    button.setAttribute('aria-label',(video.paused?'Play ':'Pause ')+video.getAttribute('aria-label'));
  };
}
new IntersectionObserver(entries => {
  trialsVisible = entries[entries.length-1].isIntersecting;
  syncTrials();
}).observe(trials);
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
