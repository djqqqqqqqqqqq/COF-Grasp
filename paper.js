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
const viewer = document.querySelector('#viewer');
const enlarged = viewer.querySelector('img');
const player = viewer.querySelector('video');
const hands = document.querySelector('.hands');
const stages = document.querySelector('#grasp-stages');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const tiles = [];
let grid, gridURL, preview, previewURL, selectedSeries, resumeWarmup, startTimer;
let inView = false, resumeAt = 0, restoring = false;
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
    button.style.setProperty('--row',row*50+'%');
    tiles.push(tile);
    toggle.onclick = () => {
      if (grid?.error) releaseGrid();
      else tile.paused = !tile.paused;
      updateRotation();
      resumeWarmup?.();
    };
    button.onclick = () => {
      openViewer(tile.original,tile.title,true,true);
      player.currentTime = tile.time;
    };
  }
}

function gridPath(series,phase) {
  return 'assets/grid30/'+series+'-'+phase+'.mp4';
}
function clipPath(series,hand,slot,phase) {
  const upright = uprightSlots.has([series,hand,slot].join('/'));
  const finish = upright ? 'upright' : hand==='allegrohand' ? 'iris' : 'edge01';
  return ['assets',finish,'grasps',series,hand,slot,phase+'.mp4'].join('/');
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
    hands.style.setProperty('--sheet','url("'+previewURL+'")');
    hands.classList.add('has-preview');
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
  video.onloadeddata = video.onseeked = restore;
  video.oncanplay = () => {
    restore();
    resumeWarmup?.();
  };
  video.onerror = () => {
    if (grid!==video) return;
    updateRotation();
    resumeWarmup?.();
  };
  video.src = gridURL;
  video.requestVideoFrameCallback(draw);
}
function updateRotation() {
  for (const {toggle,paused,title} of tiles) {
    toggle.classList.toggle('playing', !paused && !grid?.error);
    toggle.classList.toggle('retry', !!grid?.error);
    toggle.title = grid?.error ? 'Video unavailable. Retry playback' : '';
    toggle.setAttribute('aria-label',(grid?.error?'Retry ':paused?'Play ':'Pause ')+title);
  }
  const active = inView && !startTimer && !document.hidden && !viewer.open;
  const play = tiles.some(tile=>!tile.paused);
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
    resumeWarmup?.();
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
  clearTimeout(startTimer);
  gridURL = gridPath(series,phase);
  preview = null;
  previewURL = previewPath(series,phase);
  hands.classList.remove('has-preview');
  hands.style.removeProperty('--sheet');
  if (inView) loadPreview();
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
    button.setAttribute('aria-label','Enlarge '+tile.title);
    cell.style.setProperty('--slide',(upright ? -1 : 1)*crop.slide[hand][row]+'%');
    tile.original = clipPath(series,hand,slot,phase);
  }
  startTimer = setTimeout(() => {
    startTimer = 0;
    updateRotation();
  },60);
  updateRotation();
}

for (const choice of document.querySelectorAll('[data-object], #grasp-stages button')) {
  choice.onfocus = choice.onpointerenter = () => {
    if (choice.getAttribute('aria-pressed') === 'true' || navigator.connection?.saveData) return;
    const image = new Image();
    image.src = previewPath(choice.dataset.series || selectedSeries,
      choice.dataset.phase || stages.querySelector('[aria-pressed="true"]').dataset.phase);
  };
  choice.onclick = () => {
    if (choice.getAttribute('aria-pressed') === 'true') return;
    selectButton(choice);
    showGrasps();
  };
}
showGrasps();
const visibility = new IntersectionObserver(entries => {
  inView = entries[entries.length-1].isIntersecting;
  if (inView) loadPreview();
  updateRotation();
  if (!inView) resumeWarmup?.();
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

function galleryAssets() {
  const objects = [...document.querySelectorAll('[data-object]')].map(b => b.dataset.series);
  const phases = [...stages.querySelectorAll('button')].map(b => b.dataset.phase).reverse();
  const list = [];
  list.push(previewPath(objects[0],'final'),gridPath(objects[0],'final'));
  for (const id of objects.slice(1)) list.push(previewPath(id,'final'));
  list.push('assets/objects.js','workspace/hand.js');
  for (const id of objects.slice(1)) list.push(gridPath(id,'final'));
  for (const phase of phases.slice(1)) {
    for (const id of objects) list.push(previewPath(id,phase),gridPath(id,phase));
  }
  return list;
}

async function warmGallery() {
  const installed = await navigator.serviceWorker.register('./media-sw.js?v=3');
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
  if (!inventory) return;
  const cached = new Set(inventory);
  const assets = galleryAssets();
  const queue = assets.filter(path => !cached.has(path));
  if (!queue.length) return;
  const status = document.querySelector('#gallery-cache');
  const progress = status.querySelector('progress');
  const toggle = status.querySelector('button');
  const label = status.querySelector('span');
  const net = navigator.connection;
  let paused = net?.saveData || net?.type === 'cellular' || ['slow-2g','2g'].includes(net?.effectiveType);
  let running = 0, failures = 0;
  progress.max = assets.length;
  progress.value = assets.length - queue.length;
  function refresh() {
    status.hidden = progress.value === progress.max;
    toggle.textContent = paused ? 'Resume' : 'Pause';
    label.textContent = (paused ? 'Cache paused' : 'Caching gallery') + ' · ' +
      Math.floor(progress.value*100/progress.max)+'%';
  }
  function pump() {
    if (paused || !navigator.onLine) return;
    const playing = !demo.paused || viewer.open;
    if ((!demo.paused && demo.readyState < 4) || (viewer.open && !player.hidden && player.readyState < 4)) return;
    if (inView && !grid?.error && tiles.some(t => !t.paused) && (!grid || grid.readyState<3)) return;
    while (queue.length && running < (playing ? 1 : 2)) {
      const path = queue.shift();
      running++;
      request(path).then(saved => {
        running--;
        if (saved) {
          progress.value++;
          failures = 0;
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
  resumeWarmup = pump;
  window.addEventListener('online',pump);
  demo.addEventListener('canplaythrough',pump);
  player.addEventListener('canplaythrough',pump);
  demo.addEventListener('pause',pump);
  viewer.addEventListener('close',pump);
  refresh();
  pump();
}
if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
  warmGallery().catch(() => { document.querySelector('#gallery-cache').hidden = true; });
}

function openViewer(url, title, isMovie, loop = false) {
  viewer.querySelector('strong').textContent = title;
  viewer.querySelector('a').href = url;
  player.hidden = !isMovie;
  enlarged.hidden = isMovie;
  if (isMovie) {
    player.loop = loop;
    player.src = url;
  } else {
    enlarged.src = url;
    enlarged.alt = title;
  }
  demo.pause();
  viewer.showModal();
  updateRotation();
  if (isMovie) player.play().catch(() => player.focus());
}
for (const link of document.querySelectorAll('[data-image], [data-movie]')) {
  link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const title = link.dataset.caption || link.querySelector('img').alt;
    openViewer(link.href, title, link.hasAttribute('data-movie'));
  };
}
viewer.querySelector('button').onclick = () => viewer.close();
viewer.onclick = event => { if (event.target === viewer) viewer.close(); };
viewer.addEventListener('close', () => {
  if (player.hasAttribute('src')) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  updateRotation();
});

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
