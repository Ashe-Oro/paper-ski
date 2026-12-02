// Paper Ski: the paper-card HUD (DOM). Time, speed, gates, score; the title card, countdown flash cards, toasts and the
// finish sheet. Crisp offset shadows only (no blur anywhere, as the brief demands).
import { formatTime } from './game/game.js';
import { kmh, PHYS } from './game/physics.js';
import { HERO, CHIP, createHeroQueue } from './callouts.js';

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

export function createHUD({ root = document.body, sheetUrl = '', mobile = false, onStamp = null } = {}) {
  const style = document.createElement('style'); style.textContent = calloutCss(); document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'hud';
  if (sheetUrl) el.style.setProperty('--sheet', `url(${sheetUrl})`);
  el.innerHTML = `
    <div class="card tag left" id="hud-time">${ICON.clock}<b>0:00.00</b></div>
    <div class="stack right">
      <div class="card tag" id="hud-speed">${ICON.speed}<b>0</b><small>km/h</small></div>
      <div class="card tag" id="hud-gates">${ICON.gate}<b>0</b><small>/ 0</small><i class="miss"></i></div>
      <div class="card tag" id="hud-score">${ICON.star}<small>SCORE</small><b>0</b></div>
      <div class="card tag" id="hud-combo"><small>COMBO</small><b>x1</b></div>
      <div id="feed"></div>
    </div>
    <div class="card" id="turbo"><span>TURBO</span><div class="bar"><i></i></div><em>FULL! TUCK TO FIRE ▲</em></div>
    <div id="hero"></div>
    <div id="hint"></div>
    <div class="card" id="gate-arrow"><b>◀</b><span>GATE</span></div>
    <div id="flash"></div>
    <div id="count"></div>
    <div class="sheet" id="title">
      <div class="logo"><span>PAPER</span><span class="ski">SKI</span></div>
      <p class="sub">a handmade downhill run</p>
      <div class="keys">
        <div><kbd>◀</kbd><kbd>▶</kbd> or <kbd>A</kbd><kbd>D</kbd><span>carve</span></div>
        <div><kbd>▲</kbd> / <kbd>W</kbd><span>tuck, go faster</span></div>
        <div><kbd>▼</kbd> / <kbd>S</kbd><span>snowplough, brake</span></div>
        <div><kbd class="wide">SPACE</kbd><span>jump: pop the ramps for BIG AIR</span></div>
        <div><kbd>◀</kbd><kbd>▶</kbd> in the air<span>spin: 360, 720...</span></div>
      </div>
      <p class="go">${mobile ? 'TAP TO START' : 'PRESS ENTER OR SPACE'}</p>
      <p class="tiny">follow the chevrons through the gates · gates, close shaves and tricks chain the COMBO and fill TURBO: tuck to fire it · R restart · M mute</p>
    </div>
    <div class="sheet" id="finish">
      <div class="logo small"><span class="ski">FINISH!</span></div>
      <div class="stamp" id="f-grade"><small>GRADE</small><b>A</b></div>
      <table>
        <tr><td>${ICON.clock} TIME</td><td id="f-time"></td></tr>
        <tr><td>${ICON.gate} GATES</td><td id="f-gates"></td></tr>
        <tr><td>BIGGEST AIR</td><td id="f-air"></td></tr>
        <tr><td>BEST SPIN</td><td id="f-spin"></td></tr>
        <tr><td>BEST COMBO</td><td id="f-combo"></td></tr>
        <tr><td>NEAR MISSES</td><td id="f-near"></td></tr>
        <tr class="total"><td>${ICON.star} SCORE</td><td id="f-score"></td></tr>
        <tr class="best"><td>BEST</td><td id="f-best"></td></tr>
      </table>
      <p class="ribbon" id="f-new">NEW BEST!</p>
      <p class="go">${mobile ? 'TAP TO SKI AGAIN' : 'ENTER OR R TO SKI AGAIN'}</p>
    </div>
    <div class="card tag" id="mute">MUTED</div>`;
  root.appendChild(el);
  const $ = (q) => el.querySelector(q);
  const time = $('#hud-time b'), speed = $('#hud-speed b'), gates = $('#hud-gates b'), gatesOf = $('#hud-gates small'), miss = $('#hud-gates .miss'), score = $('#hud-score b');
  const title = $('#title'), finish = $('#finish'), count = $('#count'), mute = $('#mute'), gatesTag = $('#hud-gates');
  const combo = $('#hud-combo'), comboB = $('#hud-combo b'), turbo = $('#turbo'), turboBar = $('#turbo i');
  const heroBox = $('#hero'), feed = $('#feed'), hint = $('#hint'), arrow = $('#gate-arrow'), flashEl = $('#flash'), stamp = $('#f-grade');
  let last = {}, shownScore = 0, clock = 0, heroEl = null, heroCard = null, finishRun = 0;
  const queue = createHeroQueue();
  const set = (node, key, v) => { if (last[key] !== v) { last[key] = v; node.textContent = v; } };
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const bump = (node, cls = 'bump') => { node.classList.remove('bump', 'bad'); void node.offsetWidth; node.classList.add(cls); };
  /** Put the card the queue says is on show into the one hero slot (the old one folds away). */
  let slotFreeAt = 0;
  function showHero(card) {
    if (card === heroCard) return;
    heroCard = card;
    const old = heroEl, now = performance.now(); heroEl = null;
    if (old && old.isConnected) { old.classList.add('out'); slotFreeAt = now + 165; setTimeout(() => old.remove(), 160); }
    if (!card) return;
    const next = heroEl = document.createElement('div'); next.className = `hero k-${card.kind}`;
    next.style.setProperty('--tilt', `${(card.tilt ?? (Math.random() * 7 - 3.5)).toFixed(1)}deg`);
    next.innerHTML = `<i class="under"></i><div class="face"><b>${esc(card.text)}</b>${card.sub ? `<small>${esc(card.sub)}</small>` : ''}</div>`;
    // the next card goes up only once the last one has folded away: never two in the slot, not even for a frame
    const put = () => { if (heroEl === next && !heroBox.querySelector('.hero')) heroBox.appendChild(next); else if (heroEl === next) setTimeout(put, 30); };
    if (slotFreeAt > now) setTimeout(put, slotFreeAt - now); else put();
  }
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  return {
    el,
    update(g, dt) {
      const s = g.skier;
      clock += dt; showHero(queue.tick(clock));
      set(time, 't', formatTime(g.time));
      set(speed, 'v', String(kmh(s.speed)));
      set(gates, 'g', String(g.gatesPassed)); set(gatesOf, 'go', `/ ${g.course.gates.length}`);
      set(miss, 'm', g.gatesMissed ? `${g.gatesMissed} missed` : '');   // spelled out: a bare x2 here read as a second multiplier
      shownScore += (g.score - shownScore) * Math.min(1, dt * 10); if (Math.abs(g.score - shownScore) < 1) shownScore = g.score;
      if (g.phase !== 'finished') set(score, 's', fmt(shownScore));
      const mult = g.mult, tb = Math.round((s.turboT > 0 ? s.turboT / PHYS.turboTime : g.turbo) * 50) * 2, on = s.turboT > 0, full = g.turbo >= 1 && !on;
      if (last.mult !== mult) { last.mult = mult; comboB.textContent = `x${mult}`; combo.classList.toggle('show', mult > 1); combo.dataset.mult = String(mult); bump(combo); }
      if (last.tb !== tb) { last.tb = tb; turboBar.style.width = `${tb}%`; }
      if (last.on !== on || last.full !== full) { last.on = on; last.full = full; turbo.classList.toggle('on', on); turbo.classList.toggle('full', full); }
      const ph = g.phase;
      if (last.phase !== ph) {
        last.phase = ph;
        el.dataset.phase = ph;
        title.classList.toggle('show', ph === 'title');
        finish.classList.toggle('show', ph === 'finished');
        if (ph !== 'countdown' && count.textContent !== 'GO') count.innerHTML = '';
        if (ph === 'countdown' || ph === 'title' || ph === 'finished') { queue.clear(); showHero(null); feed.innerHTML = ''; hint.innerHTML = ''; }
        if (ph !== 'finished') finishRun++;
      }
    },
    count(n) { count.innerHTML = `<div class="flash ${n === 'GO' ? 'go' : ''}">${n}</div>`; if (n === 'GO') setTimeout(() => { if (count.textContent === 'GO') count.innerHTML = ''; }, 900); },
    /** The one big shout in the middle of the frame: { kind, text, sub }. One at a time; the rest wait or are dropped. */
    hero(card) { queue.push(card, clock); showHero(queue.tick(clock)); },
    /** A small line in the strip under the score card: { kind, text }. */
    chip({ kind, text }) {
      const c = document.createElement('div'); c.className = `chip k-${kind}`; c.innerHTML = `<i></i><span>${esc(text)}</span>`;
      feed.prepend(c);
      while (feed.children.length > 4) feed.lastChild.remove();
      setTimeout(() => { c.classList.add('out'); setTimeout(() => c.remove(), 180); }, 1700);
    },
    /** A quiet how-to line above the turbo gauge. */
    hint(text, ms = 2200) { hint.innerHTML = `<div class="card">${esc(text)}</div>`; const h = hint.firstChild; setTimeout(() => h.remove(), ms); },
    /** A gate went by: the gates tag jumps (passed) or shakes red (missed). */
    gate(passed) { bump(gatesTag, passed ? 'bump' : 'bad'); },
    /** The next gate is off the side of the frame: dir -1 (left) | 1 (right) | 0 (in view). */
    gateArrow(dir, color = 'red') {
      const key = `${dir}:${color}`;
      if (last.arrow === key) return;
      last.arrow = key; arrow.className = `card ${dir ? 'show' : ''} ${dir > 0 ? 'right' : 'left'} ${color}`; arrow.firstChild.textContent = dir > 0 ? '▶' : '◀';
    },
    /** Turbo fires: a white paper card over the whole frame for two frames (a flash card, never a fade or a blur). */
    flash(ms = 70) { flashEl.classList.add('on'); setTimeout(() => flashEl.classList.remove('on'), ms); },
    /** What is on screen now (the test hook reads this). */
    get state() { return { hero: heroCard ? { kind: heroCard.kind, text: heroCard.text } : null, heroes: heroBox.querySelectorAll('.hero').length, chips: feed.children.length, arrow: last.arrow || '0:red', grade: stamp.dataset.grade || '' }; },
    finish(res, best) {
      const run = ++finishRun, rows = [...finish.querySelectorAll('tr')], total = $('#f-score');
      $('#f-time').textContent = formatTime(res.time);
      $('#f-gates').textContent = `${res.gatesPassed} / ${res.gates}`;
      $('#f-air').textContent = `${(res.bestAir || 0).toFixed(1)} s`;
      $('#f-spin').textContent = res.bestSpin ? `${res.bestSpin * 360}` : 'none';
      $('#f-combo').textContent = `x${res.bestMult || 1}`;
      $('#f-near').textContent = String(res.nearMisses || 0);
      $('#f-best').textContent = best ? `${best.score.toLocaleString('en-US')} · ${formatTime(best.time)}` : '-';
      total.textContent = '0';
      const fresh = $('#f-new'); fresh.style.display = res.isBest ? '' : 'none'; fresh.classList.remove('in');
      stamp.className = `stamp g-${res.grade}`; stamp.dataset.grade = res.grade; stamp.querySelector('b').textContent = res.grade;
      rows.forEach((r) => r.classList.remove('in'));
      // one row at a time, then the score counts up, then the grade is stamped on with a thump
      const at = (ms, fn) => setTimeout(() => { if (run === finishRun) fn(); }, ms);
      const T0 = 260, STEP = 105, scoreAt = T0 + (rows.length - 2) * STEP, COUNT = 420;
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
  };
}
