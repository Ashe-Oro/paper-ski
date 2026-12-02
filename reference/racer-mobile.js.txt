import { MobileInput, tiltLocks, touchEnabled } from '../../src/game/mobile-input';
import { TiltSensor } from '../../src/render/tilt-sensor';
import { ITEMS } from './items.js';
import './ui.css';

export function createMobile(params, itemsEnabled, clearKeys, restart) {
  if (!touchEnabled(params.get('mobile'))) return null;
  document.body.classList.add('paper-mobile');
  document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1, viewport-fit=cover';
  const root = document.createElement('div');
  root.id = 'paper-controls';
  root.innerHTML = `
    <div class="thumbs">
      <button class="thumb use" data-thumb="item"><b>◇</b>Use item</button>
      <div class="arrows" hidden><button class="thumb" data-thumb="left" aria-label="Steer left">◀</button><button class="thumb" data-thumb="right" aria-label="Steer right">▶</button></div>
      <div class="pedals">
        <button class="thumb reverse" data-thumb="reverse">Reverse</button>
        <button class="thumb gas" data-thumb="gas">Gas</button>
      </div>
    </div>
    <output class="motion-status" hidden></output>
    <button class="paper-pause" aria-label="Pause race">Ⅱ</button>
    <section class="veil start"><div class="ticket"><h1>Tabletop Grand Prix</h1><p>Tilt to steer · Hold Gas to drive · Hold Reverse to brake and back up</p><button class="action">Tap to start</button></div></section>
    <section class="veil menu" hidden><div class="ticket"><h2>Race paused</h2>
      <label>Tilt sensitivity <select></select></label>
      <button class="centre">Re-centre tilt</button><button class="full">Full screen</button>
      <button class="action resume">Resume race</button></div></section>
    <section class="veil rotate" hidden><div class="ticket"><i aria-hidden="true">↻</i><h2>Rotate your phone</h2><p>Race in landscape</p></div></section>
    <button class="again action" hidden>Race again</button>`;
  document.body.append(root);
  const get = selector => root.querySelector(selector);
  const input = new MobileInput();
  const debugTilt = params.get('debug') === 'tilt';
  const sensor = new TiltSensor(input, message => {
    get('.arrows').hidden = !input.fallback;
    get('output').hidden = !message;
    get('output').textContent = message;
  }, debugTilt);
  const debug = debugTilt && root.appendChild(document.createElement('pre'));
  const select = get('select');
  for (const key of Object.keys(tiltLocks)) select.add(new Option(key[0].toUpperCase() + key.slice(1), key));
  try {
    const saved = localStorage.getItem('racer_tilt_sensitivity');
    if (Object.hasOwn(tiltLocks, saved)) input.sensitivity = saved;
  } catch { /* private storage */ }
  select.value = input.sensitivity;
  select.onchange = () => {
    input.sensitivity = select.value;
    try { localStorage.setItem('racer_tilt_sensitivity', select.value); } catch { /* session only */ }
  };
  let lastItem;
  let started = false, menu = false, portrait = innerHeight > innerWidth, finished = false;
  const paused = () => !started || menu || portrait || document.hidden;
  const release = () => {
    input.clear();
    clearKeys();
    root.querySelectorAll('.held').forEach(el => el.classList.remove('held'));
  };
  function panels() {
    get('.rotate').hidden = !portrait;
    get('.start').hidden = portrait || started;
    get('.menu').hidden = portrait || !menu;
    get('.thumbs').hidden = get('.paper-pause').hidden = paused() || finished;
    get('.again').hidden = paused() || !finished;
    root.classList.toggle('playing', !paused() && !finished);
  }
  function showMenu(open) {
    release();
    menu = open;
    panels();
    (open ? get('.resume') : get('.paper-pause')).focus();
  }
  const start = () => {
    if (started || portrait) return;
    sensor.start(); // Request permission synchronously in the trusted gesture.
    started = true;
    panels();
  };
  const startButton = get('.start button');
  startButton.addEventListener(window.PointerEvent ? 'pointerup' : 'touchend', start);
  startButton.addEventListener('click', start);
  get('.paper-pause').onclick = () => showMenu(true);
  get('.resume').onclick = () => showMenu(false);
  get('.centre').onclick = () => { sensor.recenter(); showMenu(false); };
  get('.full').hidden = !document.fullscreenEnabled;
  get('.full').onclick = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      await screen.orientation?.lock?.('landscape');
    } catch { /* windowed landscape also works */ }
  };
  get('.again').onclick = restart;
  get('.use').hidden = !itemsEnabled;
  root.oncontextmenu = e => e.preventDefault();
  for (const el of root.querySelectorAll('[data-thumb]')) {
    const key = el.dataset.thumb;
    el.onpointerdown = e => {
      if (paused()) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      input.press(e.pointerId, key);
      el.classList.add('held');
    };
    const up = e => {
      input.release(e.pointerId);
      el.classList.toggle('held', input.held(key));
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = up;
  }
  window.addEventListener('resize', () => {
    const next = innerHeight > innerWidth;
    if (next !== portrait) release();
    portrait = next;
    panels();
  });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); panels(); });
  panels();
  return {
    input, get paused() { return paused(); },
    reset() { release(); input.resetDriveSource(); sensor.calibrating = true; finished = false; panels(); },
    draw(state) {
      sensor.calibrating = state.phase === 'intro';
      if (finished !== state.player.finished) { finished = state.player.finished; panels(); }
      const held = ITEMS[state.player.item];
      const button = get('.use');
      if (lastItem !== state.player.item) {
        button.classList.toggle('loaded', !!held);
        button.firstElementChild.textContent = held?.icon ?? '◇';
        button.setAttribute('aria-label', held ? 'Use ' + held.name : 'Item slot empty');
        lastItem = state.player.item;
      }
      if (debug) debug.textContent = sensor.debugText();
    },
  };
}
