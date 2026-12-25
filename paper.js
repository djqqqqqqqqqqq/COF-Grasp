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
for (const column of hands.querySelectorAll('figure')) {
  const first = column.querySelector('.hand-media');
  const caption = column.querySelector('figcaption');
  for (let row=0; row<3; row++) {
    const cell = row===0 ? first : first.cloneNode(true);
    if (row) caption.before(cell);
    const button = cell.querySelector('[data-hand]');
    const toggle = cell.querySelector('.play-hand');
    const video = button.querySelector('video');
    const tile = {row, cell, button, toggle, video, name:caption.textContent};
    button.style.setProperty('--row',row*50+'%');
    tiles.push(tile);
    toggle.onclick = () => {
      if (video.error) video.load();
      tile.paused = !tile.paused;
      if (!tile.paused) align(video);
      updateRotation();
    };
    button.onclick = () => {
      openViewer(tile.original, tile.title, true, true);
      player.currentTime = video.currentTime;
    };
    // A changing src or poster can leave the previous decoded frame on screen.
    video.onloadeddata = video.onplaying = () => {
      if (video.currentSrc === video.src && video.readyState >= 2) video.classList.add('decoded');
    };
    video.oncanplay = () => {
      if (cell.hidden || tile.paused) return;
      align(video, playingTile(video));
      if (video.paused) updateRotation();
    };
    video.onerror = () => {
      if (!cell.hidden && video.error) {
        tile.paused = true;
        updateRotation();
      }
    };
  }
}

let resumeWarmup;
let inView = false, syncTimer = 0, selectedSeries, startTimer;
let preview, previewURL;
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
function playingTile(exclude) {
  return tiles.find(t => t.video!==exclude && !t.cell.hidden && !t.paused && !t.video.paused && t.video.readyState>=3 && !t.video.seeking);
}
function align(video, leader = playingTile()) {
  if (!leader || leader.video===video || video.seeking || !video.duration) return;
  // Never seek past the downloaded portion just to follow another tile.
  if (!video.buffered.length || leader.video.currentTime >= video.buffered.end(video.buffered.length-1)) return;
  const delta = Math.abs(video.currentTime - leader.video.currentTime);
  if (Math.min(delta,video.duration-delta) > .09) video.currentTime = leader.video.currentTime;
}
function updateRotation() {
  const active = inView && !startTimer && !document.hidden && !viewer.open;
  clearInterval(syncTimer);
  let playing = false;
  for (const tile of tiles) {
    const {cell,video,toggle,paused,title} = tile;
    if (cell.hidden) continue;
    toggle.classList.toggle('playing', !paused);
    toggle.classList.toggle('retry', !!video.error);
    toggle.title = video.error ? 'Video unavailable. Retry playback' : '';
    toggle.setAttribute('aria-label', (video.error?'Retry ':paused?'Play ':'Pause ') + title);
    if (active && tile.needsSource) {
      video.preload = tile.resumeAt ? 'auto' : 'none';
      video.src = tile.original;
      tile.needsSource = false;
      if (tile.resumeAt) video.currentTime = tile.resumeAt;
    }
    if (!active || paused) {
      video.pause();
      continue;
    }
    playing = true;
    if (!video.paused) continue;
    const source = video.src;
    align(video);
    video.play().catch(error => {
      if (error.name==='AbortError' || source!==video.src || cell.hidden) return;
      tile.paused = true;
      updateRotation();
    });
  }
  if (playing) syncTimer = setInterval(() => {
    for (const t of tiles) if (!t.cell.hidden && !t.paused && t.video.readyState>=3) align(t.video);
  }, 450);
}

function showGrasps() {
  const choice = document.querySelector('[data-object][aria-pressed="true"]');
  const step = stages.querySelector('[aria-pressed="true"]');
  const {series} = choice.dataset;
  const view = graspViews[series];
  const initial = step.dataset.phase === 'init';
  const crop = initial ? view.init : view;
  const changed = selectedSeries !== series;
  const time = playingTile()?.video.currentTime;
  selectedSeries = series;
  clearTimeout(startTimer);
  preview = null;
  previewURL = previewPath(series,step.dataset.phase);
  hands.classList.remove('has-preview');
  hands.style.removeProperty('--sheet');
  if (inView) loadPreview();
  hands.style.setProperty('--zoom',crop.zoom);
  hands.style.setProperty('--ratio',crop.ratio);
  hands.style.gridTemplateColumns = crop.cols || '';
  hands.classList.toggle('initial', initial);
  for (const tile of tiles) {
    const {button,video,cell,name,row} = tile;
    const hand = button.dataset.hand;
    const slot = view[hand][row];
    const offset = changed ? 0 : (tile.paused ? video.currentTime : time ?? video.currentTime);
    if (changed || video.error) tile.paused = motion.matches;
    video.classList.remove('decoded');
    video.pause();
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    cell.hidden = !slot;
    if (cell.hidden) {
      delete button.dataset.slot;
      continue;
    }
    button.dataset.slot = slot;
    const upright = uprightSlots.has([series,hand,slot].join('/'));
    tile.title = [name,choice.textContent,step.textContent,'row '+(row+1)].join(' · ');
    button.setAttribute('aria-label','Enlarge '+tile.title);
    cell.style.setProperty('--slide',(upright ? -1 : 1)*crop.slide[hand][row]+'%');
    video.muted = true;
    tile.original = clipPath(series,hand,slot,step.dataset.phase);
    tile.needsSource = true;
    tile.resumeAt = offset;
  }
  // Avoid starting nine downloads for each intermediate choice during rapid clicks.
  startTimer = setTimeout(() => {
    startTimer = 0;
    updateRotation();
  },100);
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
  function clips(series,phase) {
    for (const {button,row} of tiles) {
      const hand = button.dataset.hand;
      list.push(clipPath(series,hand,graspViews[series][hand][row],phase));
    }
  }
  // First impressions, interactive data and final grasps precede the earlier stages.
  for (const id of objects) list.push(previewPath(id,'final'));
  clips(objects[0],'final');
  list.push('assets/objects.js','workspace/hand.js');
  for (const phase of phases.slice(1)) for (const id of objects) list.push(previewPath(id,phase));
  for (const phase of phases) for (const id of objects) {
    if (phase !== 'final' || id !== objects[0]) clips(id,phase);
  }
  return list;
}

async function warmGallery() {
  await navigator.serviceWorker.register('./media-sw.js');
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
    if (inView && tiles.some(t => !t.paused && t.video.readyState < 3)) return;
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
  for (const {video} of tiles) {
    video.addEventListener('canplay',pump);
    video.addEventListener('error',pump);
  }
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
