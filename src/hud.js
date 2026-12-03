// Paper Ski: the paper-card HUD (DOM). Time, speed, gates, score; the title card, countdown flash cards, toasts and the
// finish sheet. Crisp offset shadows only (no blur anywhere, as the brief demands).
import { formatTime, gatesFor, gradeShortfall, railCue, RULES } from './game/game.js';
import { kmh, PHYS } from './game/physics.js';
import { HERO, CHIP, createHeroQueue, streakText } from './callouts.js';
import { THEMES } from './themes.js';

const ICON = {
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="8" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 9v5l3 2M9.5 2.5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  speed: '<svg viewBox="0 0 24 24"><path d="M3.5 17a9 9 0 1 1 17 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M12 16l4.5-6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
  gate: '<svg viewBox="0 0 24 24"><path d="M5 21V4M19 21V4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M5 5h14v7H5z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6-5.9-3.3-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="currentColor"/></svg>',
};

/** The cards' inks as CSS, straight from the tested table in callouts.js. */
function calloutCss() {
  const hero = Object.entries(HERO).map(([k, c]) => `.hero.k-${k}{--face:${c.face};--ink:${c.ink};--under:${c.under};--edge:${c.edge}}`);
  const chip = Object.entries(CHIP).map(([k, c]) => `.chip.k-${k}{--face:${c.face};--ink:${c.ink};--tab:${c.tab}}`);
  return [...hero, ...chip].join('\n');
}

/**
 * The turbo starburst: hard-edged shards of white and yellow card round the edge of the frame, every one of them
 * inside the outer `band` (a fifth of the frame on each side), so the middle 60 % stays clear. Pure numbers:
 * [{ pts: [[x, y] x 3] in % of the frame, ink, dx, dy (the way it flies out, in % of the frame) }].
 */
export function burstShards(band = 12) {
  const inks = ['#ffffff', '#ffd23f', '#fff3c4', '#ffb21f', '#ffffff', '#ffe27a'], out = [];
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const push = (pts, dx, dy) => out.push({ pts, ink: inks[out.length % inks.length], dx, dy });
  // along the top and the bottom: wide teeth pointing in; along the sides: fewer, taller
  for (const [edge, n] of [['top', 8], ['bottom', 8], ['left', 4], ['right', 4]]) {
    for (let i = 0; i < n; i++) {
      const a = (i + 0.08 + rnd() * 0.1) / n * 100, b = (i + 0.9 - rnd() * 0.1) / n * 100, m = a + (b - a) * (0.25 + rnd() * 0.5), depth = band * (0.5 + rnd() * 0.45);
      if (edge === 'top') push([[a, 0], [b, 0], [m, depth]], (m - 50) * 0.5, -band * 1.5);
      else if (edge === 'bottom') push([[a, 100], [b, 100], [m, 100 - depth]], (m - 50) * 0.5, band * 1.5);
      else if (edge === 'left') push([[0, a], [0, b], [depth, m]], -band * 1.5, (m - 50) * 0.5);
      else push([[100, a], [100, b], [100 - depth, m]], band * 1.5, (m - 50) * 0.5);
    }
  }
  // the four corners: one big shard each
  for (const [cx, cy] of [[0, 0], [100, 0], [0, 100], [100, 100]]) { const sx = cx ? -1 : 1, sy = cy ? -1 : 1; push([[cx, cy], [cx + sx * band * 1.05, cy], [cx, cy + sy * band * 1.05]], -sx * band * 1.4, -sy * band * 1.4); }
  return out;
}

/**
 * What the HUD may draw in a phase. A card that holds the middle of the frame (the PAPER SKI title / run-select card,
 * the finish card) owns the screen: while it is open, none of the gameplay HUD (clock, speed, gates, score, combo,
 * sector strip, turbo, callouts, hints) is drawn. { card: 'title' | 'finish' | '', gameplay: boolean }.
 */
export function hudLayers(phase) {
  const card = phase === 'title' ? 'title' : phase === 'finished' ? 'finish' : '';
  return { card, gameplay: !card && ['countdown', 'run', 'crashed'].includes(phase) };
}
/** How long a card takes to fold away (ms): the CSS transition of .sheet, plus a frame. */
export const CARD_FOLD_MS = 320;
/**
 * How a card leaves when the phase changes: 'fold' (into the countdown: it folds away over CARD_FOLD_MS, and the
 * gameplay HUD waits for it), 'cut' (straight into live play, as a review script or a landing-on-arrival can do: it
 * is gone on that very frame, so a title card can never sit over a live run), or '' (no card was open, or another
 * card takes its place).
 */
export function cardExit(from, to) {
  const was = hudLayers(from).card, now = hudLayers(to);
  if (!was || now.card) return '';
  return to === 'countdown' ? 'fold' : 'cut';
}

/** The cue on the sector card for what the skier can do right now ('' for nothing). */
export function actionCue({ wideFinish = false, charging = false, charge = 0, onRail = false, railAhead = false, mobile = false } = {}) {
  if (wideFinish) return 'STEER BETWEEN FINISH FLAGS';
  if (charging) return `POP CHARGE  ${Math.round(charge * 100)}%`;
  if (onRail) return mobile ? '◀ ▶ SWITCH · POP NEAR END' : 'A / D SWITCH · POP NEAR END';
  if (railAhead) return mobile ? 'RAIL AHEAD · JUMP ON' : 'RAIL AHEAD · SPACE JUMPS ON';
  return '';
}

/** A little cut-paper picture of a run's light for its card on the run-select row (inline SVG, hard edges). */
function runSwatch(light) {
  const t = THEMES[light] || THEMES.morning;
  const flakes = t.flakes ? [[14, 8], [34, 15], [52, 6], [70, 13], [86, 7], [24, 24], [62, 23]].map(([x, y]) => `<path d="M${x} ${y - 3}L${x + 2.6} ${y + 1.5}L${x - 2.6} ${y + 1.5}ZM${x} ${y + 3}L${x + 2.6} ${y - 1.5}L${x - 2.6} ${y - 1.5}Z" fill="#fff"/>`).join('') : '';
  const sunX = light === 'golden' ? 26 : 78, sunY = light === 'golden' ? 30 : 13, sunR = light === 'golden' ? 11 : 7;
  return `<svg viewBox="0 0 100 50" preserveAspectRatio="none"><rect width="100" height="50" fill="${t.sky}"/><circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${t.sun.disc}" stroke="${t.sun.rim}" stroke-width="2.5"/>
    <path d="M0 50L0 33L16 17L30 31L44 12L62 34L76 21L100 38L100 50Z" fill="${t.ridges[1]}"/><path d="M44 12L50 20L45 19L41 23L37 21Z M16 17L21 22L15 23L11 22Z" fill="${t.caps[0]}"/>
    <path d="M0 50L0 40L30 34L58 41L100 33L100 50Z" fill="#f6f4ee"/><path d="M58 41L100 33L100 50L48 50Z" fill="${t.shadow}" opacity="0.45"/>
    <path d="M8 40l3-9 3 9zM86 37l3.4-10 3.4 10z" fill="#2f6b45"/>${flakes}</svg>`;
}

/** The key-art poster's two crops: beside the card the art under the lettering (the card has its own logo), above
 *  it (a phone held upright, where the card drops its logo) the lettering and the skier. Width / height of the box. */
export const POSTER_CROP = { side: 0.85, top: 1.12 };
/**
 * Where the key-art poster goes on the title screen (pure: CSS px, the box before its small tilt). W, H: the
 * viewport; sheet { w, h }: the title card, centred; top, bottom: insets to keep clear (safe area, touch buttons).
 * Landscape: in the gutter left of the card (the skier stands in the right one), when a print at least 130 px wide
 * fits with `margin` all round. Portrait: in the space above the card, when a strip at least 120 px tall fits.
 * Otherwise mode '' (no poster). Never overlaps the card, never leaves the screen.
 */
export function posterLayout({ W, H, sheet, margin = 22, top = 0, bottom = 0 }) {
  if (W >= H) {
    const gutter = (W - sheet.w) / 2, room = H - top - bottom - 2 * margin;
    const w = Math.min(gutter - 2 * margin, gutter * 0.8, room * 0.78 * POSTER_CROP.side, 320), h = w / POSTER_CROP.side;
    if (w < 130 || h > room) return { mode: '', x: 0, y: 0, w: 0, h: 0 };
    return { mode: 'side', x: (gutter - w) / 2, y: top + margin + (room - h) / 2, w, h };
  }
  const room = (H - sheet.h) / 2 - top - 2 * margin;
  const w = Math.min(sheet.w * 0.92, room * POSTER_CROP.top), h = w / POSTER_CROP.top;
  if (h < 120) return { mode: '', x: 0, y: 0, w: 0, h: 0 };
  return { mode: 'top', x: (W - w) / 2, y: top + margin + (room - h) / 2, w, h };
}

export function createHUD({ root = document.body, sheetUrl = '', poster = '', mobile = false, onStamp = null, onPickRun = null, onBack = null, onReplay = null, onResume = null, onTurbo = null } = {}) {
  const style = document.createElement('style'); style.textContent = calloutCss(); document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'hud';
  if (sheetUrl) el.style.setProperty('--sheet', `url(${sheetUrl})`);
  el.innerHTML = `
    <div class="race-left">
      <div class="card tag" id="hud-time">${ICON.clock}<b>0:00.00</b></div>
      <div class="card" id="sector">
        <div class="sector-top"><span class="sector-number"></span><span class="distance"></span></div><b></b>
        <div class="route-strip" aria-hidden="true"><i class="covered"></i></div>
        <div class="split"></div>
        <div class="pop-cue" hidden></div>
      </div>
      <div id="guard" class="card" hidden><span></span><i></i></div>
      <div id="toast" class="card" hidden></div>
    </div>
    <div class="stack right">
      <div class="card tag" id="hud-speed">${ICON.speed}<b>0</b><small>km/h</small></div>
      <div class="card tag" id="hud-gates">${ICON.gate}<b>0</b><small>/ 0</small><i class="miss"></i></div>
      <div class="card tag" id="hud-score">${ICON.star}<small>SCORE</small><b>0</b></div>
      <div class="card tag" id="hud-combo"><span class="lab"><i class="grind-name"></i><i class="streak"></i><small class="chain">COMBO</small></span><b>x1</b></div>
      <div id="feed"></div>
    </div>
    <div class="card" id="turbo"><span>TURBO</span><div class="bar"><i></i></div></div>
    <div id="lowstack"><button type="button" id="turbo-prompt"><i class="under"></i><div class="face"><b>TURBO READY</b><small>${mobile ? 'TAP TO FIRE' : 'PRESS SHIFT'}</small></div></button><div id="hint"></div></div>
    <div id="hero"></div>
    <div class="card" id="gate-arrow"><b>◀</b><span>GATE</span></div>
    <div id="flash">${burstShards().map((q) => `<i style="clip-path:polygon(${q.pts.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(',')});background-color:${q.ink};--dx:${q.dx.toFixed(1)}vw;--dy:${q.dy.toFixed(1)}vh"></i>`).join('')}</div>
    <div id="count"></div>
    ${poster ? '<figure id="poster"><img alt="Paper Ski: an origami skier in big air over paper mountains" decoding="async"><i class="tape"></i><i class="tape b"></i></figure>' : ''}
    <div class="sheet" id="title">
      <div class="logo"><span>PAPER</span><span class="ski">SKI</span></div>
      <p class="sub" id="title-distance"></p>
      <div class="runs" id="runs"></div>
      <p class="pick">${mobile ? 'TAP A RUN' : '<kbd>◀</kbd><kbd>▶</kbd> CHOOSE A RUN'}</p>
      <div class="keys">
        <div><kbd>◀</kbd><kbd>▶</kbd><span>carve</span></div>
        <div><kbd>▲</kbd><span>tuck</span></div>
        <div><kbd class="wide">${mobile ? 'JUMP' : 'SPACE'}</kbd><span>charge / pop</span></div>
        <div><kbd>▼</kbd><span>brake</span></div>
        <div class="span"><b>IN THE AIR</b> <kbd>◀</kbd><kbd>▶</kbd><span>spin</span> <kbd>${mobile ? 'FLIP' : 'Q'}</kbd><span>flip</span> <kbd>${mobile ? '▲' : 'E'}</kbd><span>grab</span></div>
        <div class="span"><b>ON A RAIL</b> <kbd>◀</kbd><kbd>▶</kbd><span>switch stance</span> <kbd class="wide">${mobile ? 'JUMP' : 'SPACE'}</kbd><span>pop off</span></div>
        ${mobile ? '' : '<div class="span holds" id="title-holds"><kbd class="wide">SHIFT</kbd><span>turbo</span> <b>HOLD</b> <kbd>R</kbd><span>restart</span> <b>HOLD</b> <kbd class="esc">ESC</kbd><span>menu</span></div>'}
      </div>
      <p class="go">${mobile ? 'TAP HERE TO START' : 'ENTER / SPACE / R TO START'}</p>
      <p class="tiny">Release at the lip for big air. Jump onto rails and pop near the end. A hop banks your combo.${mobile ? '' : ' M mutes.'}</p>
    </div>
    <div class="sheet" id="finish">
      <div class="logo small"><span class="ski">FINISH!</span></div>
      <p class="sub" id="f-run"></p>
      <div class="stamp" id="f-grade"><small>GRADE</small><b>A</b></div>
      <table>
        <tr><td>${ICON.clock} TIME</td><td id="f-time"></td></tr>
        <tr><td colspan="2"><div id="f-splits" aria-label="Sector split times"></div></td></tr>
        <tr><td>${ICON.gate} GATES</td><td id="f-gates"></td></tr>
        <tr><td>BIGGEST AIR</td><td id="f-air"></td></tr>
        <tr><td>TRICKS</td><td id="f-spin"></td></tr>
        <tr><td>BEST COMBO</td><td id="f-combo"></td></tr>
        <tr><td>NEAR MISSES</td><td id="f-near"></td></tr>
        <tr class="total"><td>${ICON.star} SCORE</td><td id="f-score"></td></tr>
        <tr class="best"><td>BEST</td><td id="f-best"></td></tr>
      </table>
      <p class="tip" id="f-tip"></p>
      <p class="ribbon" id="f-new">NEW BEST!</p>
      <div class="finish-actions">
        <button type="button" id="f-replay" class="back" disabled>${mobile ? 'REPLAY' : 'ENTER · REPLAY'}</button>
        <button type="button" id="f-back" class="back" disabled>CHOOSE A RUN</button>
      </div>
    </div>
    <div id="pause" class="card" hidden><b>PAUSED</b><button type="button" class="back">RESUME</button></div>
    <div class="card tag" id="mute">MUTED</div>`;
  root.appendChild(el);
  const $ = (q) => el.querySelector(q);
  const replay = $('#f-replay'), back = $('#f-back'), pause = $('#pause');
  replay.addEventListener('click', () => onReplay?.());
  back.addEventListener('click', () => onBack?.());
  pause.querySelector('button').addEventListener('click', () => onResume?.());
  $('#turbo-prompt').addEventListener('click', () => onTurbo?.());
  const guard = $('#guard'), guardLabel = $('#guard span'), guardFill = $('#guard i'), toast = $('#toast');
  let toastT = 0, railHints = 0, cardT = 0;
  const distance = $('#sector .distance'), popCue = $('#sector .pop-cue'), chain = $('#hud-combo .chain');
  const time = $('#hud-time b'), speed = $('#hud-speed b'), gates = $('#hud-gates b'), gatesOf = $('#hud-gates small'), miss = $('#hud-gates .miss'), score = $('#hud-score b');
  const title = $('#title'), finish = $('#finish'), count = $('#count'), mute = $('#mute'), gatesTag = $('#hud-gates'), speedTag = $('#hud-speed');
  const streakEl = $('#hud-combo .streak');
  const grindName = $('#hud-combo .grind-name'), sector = $('#sector'), sectorName = $('#sector b');
  const sectorNumber = $('#sector .sector-number'), strip = $('#sector .route-strip'), covered = $('#sector .covered'), split = $('#sector .split'), titleDistance = $('#title-distance');
  let brokenT = 0;
  const combo = $('#hud-combo'), comboB = $('#hud-combo b'), turbo = $('#turbo'), turboBar = $('#turbo i');
  const heroBox = $('#hero'), feed = $('#feed'), hint = $('#hint'), arrow = $('#gate-arrow'), flashEl = $('#flash'), stamp = $('#f-grade');
  const prompt = $('#turbo-prompt'), runsBox = $('#runs');
  // the key-art poster (Ashe's print): an <img> that is shown once it has loaded, and simply goes away if it fails
  let posterEl = $('#poster'), posterMode = '', posterLoaded = false;
  if (posterEl) {
    const img = posterEl.querySelector('img');
    img.addEventListener('error', () => { posterEl.remove(); posterEl = null; posterMode = ''; title.classList.remove('poster-top'); });
    img.addEventListener('load', () => { posterLoaded = true; last.posterKey = ''; });
    img.src = poster;
  }
  /** Lay the poster out for this viewport (cached on the viewport and the card's width). */
  function placePoster() {
    const W = window.innerWidth || 1, H = window.innerHeight || 1, key = `${W}x${H}:${title.offsetWidth}`;
    if (last.posterKey === key) return;
    last.posterKey = key;
    // the touch buttons along the bottom are kept clear in landscape (in portrait the poster is above the card)
    const pad = document.querySelector('#touch .pad'), bottom = pad && W >= H ? Math.max(0, H - pad.getBoundingClientRect().top) : 0;
    // portrait: the card hands its logo to the poster (the poster has the lettering), and is measured without it
    title.classList.toggle('poster-top', W < H);
    const p = posterLayout({ W, H, sheet: { w: title.offsetWidth, h: title.offsetHeight }, bottom });
    if (p.mode !== 'top') title.classList.remove('poster-top');
    posterMode = p.mode;
    posterEl.classList.toggle('side', p.mode === 'side'); posterEl.classList.toggle('top', p.mode === 'top');
    if (p.mode) Object.assign(posterEl.style, { left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px`, width: `${p.w.toFixed(1)}px`, height: `${p.h.toFixed(1)}px` });
  }
  /** Every frame: the poster stands with the title card (laid out again only when the viewport changes). */
  function updatePoster(ph) {
    if (!posterEl) return;
    if (ph === 'title' && posterLoaded) placePoster();
    const on = ph === 'title' && posterLoaded && !!posterMode;
    if (last.posterOn !== on) { last.posterOn = on; posterEl.classList.toggle('show', on); }
  }
  let last = {}, shownScore = 0, clock = 0, heroEl = null, heroCard = null, finishRun = 0, flashT = 0, runName = '';
  const queue = createHeroQueue();
  const set = (node, key, v) => { if (last[key] !== v) { last[key] = v; node.textContent = v; } };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bump = (node, cls = 'bump') => { node.classList.remove('bump', 'bad'); void node.offsetWidth; node.classList.add(cls); };
  /** Put the card the queue says is on show into the one hero slot (the old one folds away). */
  let slotFreeAt = 0;
  function clearCallouts() {
    queue.clear(); showHero(null); feed.replaceChildren(); hint.replaceChildren();
    brokenT++; combo.classList.remove('broken'); comboB.textContent = `x${last.mult || 1}`;
  }
  function showHero(card) {
    if (card === heroCard) return;
    heroCard = card;
    const old = heroEl, now = performance.now(); heroEl = null;
    if (old && old.isConnected) { old.classList.add('out'); slotFreeAt = now + 165; setTimeout(() => old.remove(), 160); }
    if (!card) return;
    const next = heroEl = document.createElement('div'); next.className = `hero k-${card.kind}`;
    next.style.setProperty('--tilt', `${(card.tilt ?? (Math.random() * 5 - 2.5)).toFixed(1)}deg`);
    next.innerHTML = `<i class="under"></i><div class="face"><b>${esc(card.text)}</b>${card.sub ? `<small>${esc(card.sub)}</small>` : ''}</div>`;
    // the next card goes up only once the last one has folded away: never two in the slot, not even for a frame
    const put = () => { if (heroEl === next && !heroBox.querySelector('.hero')) heroBox.appendChild(next); else if (heroEl === next) setTimeout(put, 30); };
    if (slotFreeAt > now) setTimeout(put, slotFreeAt - now); else put();
  }
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  return {
    el, clearCallouts,
    update(g, dt) {
      const s = g.skier;
      clock += dt; showHero(queue.tick(clock));
      const zones = g.course.zones;
      if (last.course !== g.course) {
        last.course = g.course;
        titleDistance.textContent = `${(g.course.length / 1000).toFixed(2)} km · ${zones.length} alpine sectors`;
        strip.querySelectorAll('.checkpoint').forEach((tick) => tick.remove());
        for (const zone of zones.slice(1)) {
          const tick = document.createElement('i');
          tick.className = 'checkpoint'; tick.style.left = `${100 * zone.d / g.course.length}%`;
          strip.appendChild(tick);
        }
      }
      const index = Math.min(g.checkpointIndex, zones.length - 1), zone = zones[index];
      set(sectorNumber, 'sectorNumber', `SECTOR ${index + 1} / ${zones.length}`);
      set(sectorName, 'zone', zone.name);
      set(distance, 'distance', `${(Math.min(s.d, g.course.length) / 1000).toFixed(1)} / ${(g.course.length / 1000).toFixed(1)} km`);
      const wideFinish = s.d >= g.course.length && g.phase === 'run';
      // the approach cue: the next rail is close ahead and lined up (rails are only mounted by jumping onto them)
      const ahead = g.phase === 'run' ? railCue(g.course, s) : null;
      const cue = actionCue({ wideFinish, charging: s.charging, charge: s.jumpCharge, onRail: !!s.rail, railAhead: !!ahead, mobile });
      set(popCue, 'cue', cue);
      popCue.hidden = !cue;
      if (last.cueRail !== ahead) {
        last.cueRail = ahead;
        popCue.classList.toggle('rail', !!ahead);
        // the first two rails of a session also get the how-to line above the turbo gauge
        if (ahead && railHints < 2) { railHints++; this.hint(mobile ? 'RAIL AHEAD · JUMP ONTO IT' : 'RAIL AHEAD · SPACE TO JUMP ONTO IT', 2200); }
      }
      const progress = Math.round(100 * Math.min(1, s.d / g.course.length));
      if (last.progress !== progress) { last.progress = progress; covered.style.width = `${progress}%`; }
      const crossing = g.splits.at(-1);
      if (last.crossing !== crossing) {
        last.crossing = crossing;
        split.textContent = crossing ? `LAST SPLIT  ${formatTime(crossing.split)}` : '';
        if (crossing) bump(sector);
      }
      const riding = s.rail ? 'grind' : s.airborne ? 'air' : 'snow';
      if (last.riding !== riding) { last.riding = riding; el.dataset.riding = riding; }
      set(grindName, 'grind', s.rail ? s.grindName : '');
      set(time, 't', formatTime(g.time));
      set(speed, 'v', String(kmh(s.speed)));
      const boost = s.boostT > 0 || s.turboT > 0;
      if (last.boost !== boost) { last.boost = boost; speedTag.classList.toggle('boost', boost); }
      set(gates, 'g', String(g.gatesPassed)); set(gatesOf, 'go', `/ ${g.course.gates.length}`);
      set(miss, 'm', g.gatesMissed ? `${g.gatesMissed} missed` : '');   // spelled out: a bare x2 here read as a second multiplier
      shownScore += (g.score - shownScore) * Math.min(1, dt * 10); if (Math.abs(g.score - shownScore) < 1) shownScore = g.score;
      if (g.phase !== 'finished') set(score, 's', fmt(shownScore));
      const mult = g.mult, tb = Math.round((s.turboT > 0 ? s.turboT / PHYS.turboTime : g.turbo) * 50) * 2, on = s.turboT > 0, full = g.turbo >= 1 && !on;
      combo.classList.toggle('show', g.chainPoints > 0);
      set(chain, 'chain', g.chainPoints ? `${fmt(g.chainPoints)} UNBANKED` : 'COMBO');
      if (last.mult !== mult) {
        last.mult = mult; combo.dataset.mult = String(mult);
        if (!combo.classList.contains('broken')) comboB.textContent = `x${mult}`;
        bump(combo);
      }
      const streak = combo.classList.contains('broken') ? last.streak || '' : streakText(g.streak);
      if (last.streak !== streak) { const grew = g.streak > (last.streakN || 0); last.streak = streak; last.streakN = g.streak; streakEl.textContent = streak; if (grew && streak) { streakEl.classList.remove('bump'); void streakEl.offsetWidth; streakEl.classList.add('bump'); } }
      if (last.tb !== tb) { last.tb = tb; turboBar.style.width = `${tb}%`; }
      if (last.on !== on || last.full !== full) { last.on = on; last.full = full; turbo.classList.toggle('on', on); turbo.classList.toggle('full', full); prompt.classList.toggle('show', full); }
      const ph = g.phase;
      if (last.phase !== ph) {
        // A card owns the screen while it is open (hudLayers): data-card hides every piece of the gameplay HUD. Into
        // the countdown the card folds away first and the HUD waits for it; straight into live play it is cut on
        // this frame, so the PAPER SKI card can never be seen stacked on a running clock, a landing or a crash.
        const exit = cardExit(last.phase, ph), layers = hudLayers(ph), leaving = hudLayers(last.phase).card;
        last.phase = ph;
        el.dataset.phase = ph;
        const hold = ++cardT;
        el.dataset.card = layers.card || (exit === 'fold' ? leaving : '');
        if (exit === 'fold') setTimeout(() => { if (hold === cardT) el.dataset.card = ''; }, CARD_FOLD_MS);
        // live play (a run, a crash) cuts both cards outright, including one still folding away from a countdown that
        // was skipped: whatever the route into play, no card is on screen on its first frame
        const live = ph === 'run' || ph === 'crashed';
        title.classList.toggle('cut', live); finish.classList.toggle('cut', live);
        title.classList.toggle('show', ph === 'title');
        finish.classList.toggle('show', ph === 'finished');
        if (ph === 'title' || ph === 'finished' || ph === 'countdown') { toast.hidden = true; toastT++; }
        if (ph !== 'countdown' && count.textContent !== 'GO') count.innerHTML = '';
        if (ph === 'countdown' || ph === 'title' || ph === 'finished') clearCallouts();
        if (ph !== 'title') last.posterKey = '';   // lay it out afresh next time the title shows
        if (ph !== 'finished') {
          // the finish card folds away, and what was stamped on it goes with it (a row or the grade left marked
          // "in" would stay visible, edge-on, across the next run)
          const run = ++finishRun;
          setTimeout(() => { if (run !== finishRun) return; for (const n of finish.querySelectorAll('.in')) n.classList.remove('in'); finish.classList.remove('thud'); }, 320);
        }
      }
      updatePoster(ph);
    },
    guard(active, progress) {
      guard.hidden = !active;
      if (!active) return;
      set(guardLabel, 'guard', active.action === 'restart' ? 'HOLD R · RESTART' : `HOLD ${active.key === 'Escape' ? 'ESC' : 'BACKSPACE'} · MENU`);
      guardFill.style.transform = `scaleX(${progress})`;
    },
    paused(on) { pause.hidden = !on; el.classList.toggle('paused', on); },
    /** A short note beside the clock (a tapped hold key: "Hold R to restart"). It replaces the last one. */
    toast(text, ms = 1900) {
      const run = ++toastT;
      toast.textContent = text; toast.hidden = false;
      toast.classList.remove('in'); void toast.offsetWidth; toast.classList.add('in');
      setTimeout(() => { if (run === toastT) toast.hidden = true; }, ms);
    },
    finishReady(ready) {
      const disabled = !ready;
      if (replay.disabled !== disabled) replay.disabled = back.disabled = disabled;
    },
    comboLost() {
      const timer = ++brokenT;
      combo.classList.add('broken'); comboB.textContent = 'LOST';
      setTimeout(() => {
        if (timer !== brokenT) return;
        combo.classList.remove('broken'); comboB.textContent = `x${last.mult}`;
      }, 750);
    },
    count(n) { count.innerHTML = `<div class="flash ${n === 'GO' ? 'go' : ''}">${n}</div>`; if (n === 'GO') setTimeout(() => { if (count.textContent === 'GO') count.innerHTML = ''; }, 900); },
    /** The one big shout in the middle of the frame: { kind, text, sub }. One at a time; the rest wait or are dropped. */
    hero(card) { queue.push(card, clock); showHero(queue.tick(clock)); },
    /** A small line in the strip under the score card: { kind, text }. */
    chip({ kind, text }) {
      const c = document.createElement('div'); c.className = `chip k-${kind}`; c.innerHTML = `<i></i><span>${esc(text)}</span>`;
      feed.prepend(c);
      while (feed.children.length > 2) feed.lastChild.remove();
      setTimeout(() => { c.classList.add('out'); setTimeout(() => c.remove(), 180); }, 1700);
    },
    /** A quiet how-to line above the turbo gauge. */
    hint(text, ms = 2600) { hint.innerHTML = `<div class="card">${esc(text)}</div>`; const h = hint.firstChild; setTimeout(() => h.remove(), ms); },
    /** A gate went by: the gates tag jumps (passed) or shakes red (missed). */
    gate(passed) { bump(gatesTag, passed ? 'bump' : 'bad'); },
    /** The next gate is off the side of the frame: dir -1 (left) | 1 (right) | 0 (in view). */
    gateArrow(dir, color = 'red') {
      const key = `${dir}:${color}`;
      if (last.arrow === key) return;
      last.arrow = key; arrow.className = `card ${dir ? 'show' : ''} ${dir > 0 ? 'right' : 'left'} ${color}`; arrow.firstChild.textContent = dir > 0 ? '▶' : '◀';
    },
    /**
     * Turbo fires: a starburst of cut-paper shards round the edge of the frame (white and yellow card, hard edges), on
     * for one frame, then flying outward and gone in about 150 ms. The middle 60 % of the frame is never covered.
     * hold (ms) keeps the shards in place first (review stills and the centre-pixel check).
     */
    flash(hold = 0) {
      const run = ++flashT;
      flashEl.classList.remove('on', 'hold'); void flashEl.offsetWidth; flashEl.classList.add('on'); if (hold > 0) flashEl.classList.add('hold');
      const fly = () => { if (run !== flashT) return; flashEl.classList.remove('hold'); setTimeout(() => { if (run === flashT) flashEl.classList.remove('on'); }, 190); };
      if (hold > 0) setTimeout(fly, hold); else fly();
    },
    /** The run-select row on the title card, with each run's high score and fastest time. */
    runs(list, picked) {
      runName = (list.find((r) => r.id === picked) || {}).name || '';
      runsBox.innerHTML = list.map((r) => `<button class="run${r.id === picked ? ' sel' : ''}" data-run="${r.id}" tabindex="-1"><span class="no">${r.id}</span>${runSwatch(r.light)}<b>${esc(r.name)}</b><small>${esc(r.blurb)}</small><em>${r.best ? `★ ${fmt(r.best.score)} · ${formatTime(r.best.fastest)}` : 'NO RUN YET'}</em></button>`).join('');
      for (const b of runsBox.querySelectorAll('.run')) b.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (onPickRun) onPickRun(Number(b.dataset.run)); });
      $('#f-run').textContent = runName;
    },
    /** Every HUD piece on screen now as a rectangle: [{ name, x, y, w, h }] (the layout check: all on screen, none overlapping). */
    layout() {
      const out = [];
      const add = (name, node) => {
        if (!node || !node.isConnected) return;
        const cs = getComputedStyle(node); if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = node.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
        out.push({ name, x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
      };
      add('time', $('#hud-time')); add('sector', sector); add('hold', guard); add('toast', toast); add('speed', $('#hud-speed')); add('gates', gatesTag); add('score', $('#hud-score')); add('combo', combo);
      [...feed.children].forEach((c, i) => add(`chip${i}:${c.textContent}`, c));
      add('turbo', turbo); add('hint', hint.firstChild);
      if (prompt.classList.contains('show') && getComputedStyle(prompt).visibility !== 'hidden') {   // the whole card: the red face and the yellow sheet under it
        const a = $('#turbo-prompt .face').getBoundingClientRect(), b = $('#turbo-prompt .under').getBoundingClientRect(), x0 = Math.min(a.left, b.left), y0 = Math.min(a.top, b.top);
        if (a.width > 2) out.push({ name: 'prompt', x: Math.round(x0 * 10) / 10, y: Math.round(y0 * 10) / 10, w: Math.round((Math.max(a.right, b.right) - x0) * 10) / 10, h: Math.round((Math.max(a.bottom, b.bottom) - y0) * 10) / 10 });
      }
      if (heroEl) { add(`hero:${heroCard ? heroCard.text : ''}`, heroEl.querySelector('.under')); }
      add('arrow', arrow); add('mute', mute);
      if (title.classList.contains('show')) { add('title', title); if (posterEl && posterEl.classList.contains('show')) add('poster', posterEl); }
      return out;
    },
    /** What is on screen now (the test hook reads this). */
    get state() { return { card: el.dataset.card || '', toast: toast.hidden ? '' : toast.textContent, cue: popCue.hidden ? '' : popCue.textContent, guard: guard.hidden ? '' : guardLabel.textContent,
      titleShown: getComputedStyle(title).visibility !== 'hidden', gameplayShown: getComputedStyle($('#hud-time')).visibility !== 'hidden' && getComputedStyle(sector).visibility !== 'hidden',
      holds: $('#title-holds') ? $('#title-holds').textContent.replace(/\s+/g, ' ').trim() : '',
      hero: heroCard ? { kind: heroCard.kind, text: heroCard.text } : null, heroes: heroBox.querySelectorAll('.hero').length, chips: feed.children.length, arrow: last.arrow || '0:red', grade: stamp.dataset.grade || '',
      flash: flashEl.classList.contains('on'), prompt: prompt.classList.contains('show'), run: runName, streak: streakEl.textContent, comboBroken: combo.classList.contains('broken'),
      distance: distance.textContent, zone: sectorName.textContent, split: split.textContent, grind: grindName.textContent, mult: last.mult,
      ribbon: $('#f-new').style.display === 'none' ? '' : $('#f-new').textContent, tip: $('#f-tip').classList.contains('on') ? $('#f-tip').textContent : '', tricks: $('#f-spin').textContent }; },
    /**
     * Where the skier should stand while a card (title, finish) holds the middle of the frame: the middle of the clear
     * gutter to the right of the card, as a fraction of the half-width of the frame (0 = centre, 1 = the right edge).
     * 0 when the gutter is too narrow for a skier (a phone held upright): they stay behind the card.
     */
    aside() {
      const sheet = title.classList.contains('show') ? title : finish, W = window.innerWidth || 1;
      const key = `${sheet.id}:${W}:${window.innerHeight}`;
      if (last.asideKey !== key) {
        last.asideKey = key;
        const edge = W / 2 + sheet.offsetWidth / 2 + (sheet === finish ? stamp.offsetWidth * 0.3 : 0), gutter = W - edge;
        last.aside = gutter >= Math.max(170, W * 0.14) ? (edge + gutter * 0.46) / (W / 2) - 1 : 0;
      }
      return last.aside;
    },
    finish(res, best) {
      const run = ++finishRun, rows = [...finish.querySelectorAll('tr')], total = $('#f-score');
      $('#f-time').innerHTML = `${res.bonus ? `<small>TIME BONUS +${fmt(res.bonus)}</small>` : ''}${formatTime(res.time)}`;
      const times = new Map(res.splits.map(({ index, split }) => [index - 1, split]));
      const zones = last.course.zones;
      times.set(zones.length - 1, res.finalSplit);
      $('#f-splits').innerHTML = zones.map((zone, i) => `<span title="${esc(zone.name)}"><small>SPLIT ${i + 1}</small><b>${times.has(i) ? formatTime(times.get(i)) : '—'}</b></span>`).join('');
      // gates are the spine of the run: the row says when they held the grade down, and what the next stamp asks for
      $('#f-gates').innerHTML = `${res.bestStreak >= 2 ? `<small>BEST STREAK x${res.bestStreak}</small>` : ''}${res.gatesPassed} / ${res.gates}`;
      // (capped = the score had earned a better stamp; short = too few gates for the next stamp up, whatever the score)
      const order = ['C', 'B', 'A', 'S'], up = order[order.indexOf(res.grade) + 1] || '', want = up ? gatesFor(up, res.gates) : 0, short = !!up && res.gatesPassed < want;
      $('#f-gates').parentNode.classList.toggle('cap', !!res.capped || short);
      const tip = $('#f-tip');
      // what the next stamp up still asks for, in the order the grade checks it (game.js gradeShortfall)
      const why = up ? gradeShortfall(up, res) : '';
      let nextTarget = '';
      if (short || why === 'gates') nextTarget = `GRADE ${up} NEEDS ${want} OF ${res.gates} GATES`;
      else if (why === 'score') nextTarget = `GRADE ${up} · ${fmt(RULES.grades.find(row => row[0] === up)[1])} POINTS`;
      else if (why === 'time') nextTarget = `GRADE ${up} · FINISH BY ${formatTime(RULES.sTime)}`;
      else if (why === 'crashes') nextTarget = `GRADE ${up} · AT MOST ${RULES.maxCrashes[up]} CRASHES`;
      else if (why === 'tricks') nextTarget = `GRADE ${up} · BANK ${fmt(RULES.skillBank[up])} IN TRICKS IN ONE CHAIN`;
      tip.textContent = nextTarget;
      tip.classList.toggle('on', !!nextTarget);
      $('#f-air').textContent = `${(res.bestAir || 0).toFixed(1)} s`;
      // the best single trick of the run by name (1080 MUTE + TAIL GRAB), and how many were landed in all
      const tricks = (res.spins || 0) + (res.grabs || 0) + (res.flips || 0) + (res.grinds || 0), bestTrick = res.bestTrick || [res.bestSpin ? `${res.bestSpin * 360}` : '', res.grabs ? 'GRAB' : ''].filter(Boolean).join(' ');
      $('#f-spin').innerHTML = bestTrick ? `${tricks > 1 ? `<small>BEST OF ${tricks}</small>` : ''}${esc(bestTrick)}` : 'none';
      $('#f-combo').textContent = `×${res.bestMult || 1}${res.finishBank ? ` · BANKED +${fmt(res.finishBank)} AT FINISH` : ''}`;
      $('#f-near').textContent = String(res.nearMisses || 0);
      $('#f-best').textContent = best ? `${best.score.toLocaleString('en-US')} · ${formatTime(best.fastest)}` : '-';
      total.textContent = '0';
      const fresh = $('#f-new');
      // a record is a record only when it beats one: the first run on a course goes on the board without the ribbon
      // (unless it earned a real grade), and a run the gates held down to a C gets the tip above instead
      const beat = !res.first && (res.isBest || res.isFastest), firstGood = res.first && !res.capped && res.grade !== 'C';
      fresh.style.display = !res.debugRun && (beat || firstGood) ? '' : 'none';
      fresh.textContent = firstGood ? 'FIRST RUN ON THE BOARD!' : res.isBest && res.isFastest ? 'NEW RECORDS!' : res.isBest ? 'NEW BEST SCORE!' : 'NEW FASTEST TIME!';
      fresh.classList.remove('in');
      stamp.className = `stamp g-${res.grade}`; stamp.dataset.grade = res.grade; stamp.querySelector('b').textContent = res.grade;
      rows.forEach((r) => r.classList.remove('in'));
      // one row at a time, then the score counts up, then the grade is stamped on with a thump
      const at = (ms, fn) => setTimeout(() => { if (run === finishRun) fn(); }, ms);
      const T0 = 610, STEP = 105, scoreAt = T0 + (rows.length - 2) * STEP, COUNT = 420;
      rows.forEach((r, i) => at(T0 + (i < rows.length - 1 ? i : i + 4.5) * STEP, () => r.classList.add('in')));
      const t0 = performance.now() + scoreAt;
      const tick = () => {
        if (run !== finishRun) return;
        const k = Math.min(1, Math.max(0, (performance.now() - t0) / COUNT));
        total.textContent = fmt(res.score * (1 - (1 - k) ** 2));
        if (k < 1) requestAnimationFrame(tick);
      };
      at(scoreAt, tick);
      at(scoreAt + COUNT + 40, () => { total.textContent = fmt(res.score); stamp.classList.add('in'); finish.classList.remove('thud'); void finish.offsetWidth; finish.classList.add('thud'); if (onStamp) onStamp(res.grade); });
      at(scoreAt + COUNT + 260, () => fresh.classList.add('in'));
    },
    muted(m) { mute.classList.toggle('show', m); },
    /** Where the key-art poster stands on the title screen: 'side', 'top', or '' (not shown / no room / no file). */
    posterShown() { return posterEl && posterEl.classList.contains('show') ? posterMode : ''; },
  };
}
