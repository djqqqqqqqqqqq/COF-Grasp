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
    tiles.push(tile);
    toggle.onclick = () => {
      if (video.error) video.load();
      tile.paused = !tile.paused;
      if (!tile.paused) align(video);
      updateRotation();
    };
    button.onclick = () => {
      openViewer(video.src, tile.title, true, true);
      player.currentTime = video.currentTime;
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

let inView = false, syncTimer = 0, selectedSeries;
function playingTile(exclude) {
  return tiles.find(t => t.video!==exclude && !t.cell.hidden && !t.paused && !t.video.paused && t.video.readyState>=3 && !t.video.seeking);
}
function align(video, leader = playingTile()) {
  if (!leader || leader.video===video || video.seeking || !video.duration) return;
  const delta = Math.abs(video.currentTime - leader.video.currentTime);
  if (Math.min(delta,video.duration-delta) > .09) video.currentTime = leader.video.currentTime;
}
function updateRotation() {
  const active = inView && !document.hidden && !viewer.open;
  clearInterval(syncTimer);
  let playing = false;
  for (const tile of tiles) {
    const {cell,video,toggle,paused,title} = tile;
    if (cell.hidden) continue;
    toggle.classList.toggle('playing', !paused);
    toggle.classList.toggle('retry', !!video.error);
    toggle.title = video.error ? 'Video unavailable. Retry playback' : '';
    toggle.setAttribute('aria-label', (video.error?'Retry ':paused?'Play ':'Pause ') + title);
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
    video.pause();
    cell.hidden = !slot;
    if (cell.hidden) {
      delete button.dataset.slot;
      video.removeAttribute('poster');
      video.removeAttribute('src');
      video.load();
      continue;
    }
    button.dataset.slot = slot;
    const upright = uprightSlots.has([series,hand,slot].join('/'));
    const finish = upright ? 'upright' : hand==='allegrohand' ? 'iris' : 'edge01';
    const base = ['assets',finish,'grasps',series,hand,slot,step.dataset.phase].join('/');
    tile.title = [name,choice.textContent,step.textContent,'row '+(row+1)].join(' · ');
    button.setAttribute('aria-label','Enlarge '+tile.title);
    cell.style.setProperty('--slide',(upright ? -1 : 1)*crop.slide[hand][row]+'%');
    video.muted = true;
    video.poster = base+'.jpg';
    video.preload = offset ? 'auto' : 'none';
    video.src = base+'.mp4';
    if (offset) {
      video.load();
      video.currentTime = offset;
    }
  }
  updateRotation();
}
for (const choice of document.querySelectorAll('[data-object], #grasp-stages button')) {
  choice.onclick = () => {
    if (choice.getAttribute('aria-pressed') === 'true') return;
    selectButton(choice);
    showGrasps();
  };
}
showGrasps();
const visibility = new IntersectionObserver(entries => {
  inView = entries[entries.length-1].isIntersecting;
  updateRotation();
});
visibility.observe(hands);
document.addEventListener('visibilitychange',updateRotation);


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
