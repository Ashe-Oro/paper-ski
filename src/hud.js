// Paper Ski: the paper-card HUD (DOM). Time, speed, gates, score; the title card, countdown flash cards, toasts and the
// finish sheet. Crisp offset shadows only (no blur anywhere, as the brief demands).
import { formatTime } from './game/game.js';

const ICON = {
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="8" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 9v5l3 2M9.5 2.5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  speed: '<svg viewBox="0 0 24 24"><path d="M3.5 17a9 9 0 1 1 17 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M12 16l4.5-6" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
  gate: '<svg viewBox="0 0 24 24"><path d="M5 21V4M19 21V4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M5 5h14v7H5z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6-5.9-3.3-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="currentColor"/></svg>',
};

export function createHUD({ root = document.body, sheetUrl = '', mobile = false } = {}) {
  const el = document.createElement('div');
  el.id = 'hud';
  if (sheetUrl) el.style.setProperty('--sheet', `url(${sheetUrl})`);
  el.innerHTML = `
    <div class="card tag left" id="hud-time">${ICON.clock}<b>0:00.00</b></div>
    <div class="stack right">
      <div class="card tag" id="hud-speed">${ICON.speed}<b>0</b><small>km/h</small></div>
      <div class="card tag" id="hud-gates">${ICON.gate}<b>0</b><small>/ 0</small><i class="miss"></i></div>
      <div class="card tag" id="hud-score">${ICON.star}<small>SCORE</small><b>0</b><i class="plus"></i></div>
      <div class="card tag" id="hud-combo"><small>COMBO</small><b>x1</b></div>
    </div>
    <div class="card" id="turbo"><span>TURBO</span><div class="bar"><i></i></div><em>FULL! TUCK TO FIRE ▲</em></div>
    <div id="toasts"></div>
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
      <p class="tiny">speed, carves, gates, near misses and tricks fill TURBO: tuck to fire it · R restart · M mute</p>
    </div>
    <div class="sheet" id="finish">
      <div class="logo small"><span class="ski">FINISH!</span></div>
      <table>
        <tr><td>${ICON.clock} TIME</td><td id="f-time"></td></tr>
        <tr><td>${ICON.gate} GATES</td><td id="f-gates"></td></tr>
        <tr><td>${ICON.speed} BEST TRICK</td><td id="f-trick"></td></tr>
        <tr><td>${ICON.star} SCORE</td><td id="f-score"></td></tr>
        <tr class="best"><td>BEST</td><td id="f-best"></td></tr>
      </table>
      <p class="ribbon" id="f-new">NEW BEST!</p>
      <p class="go">${mobile ? 'TAP TO SKI AGAIN' : 'ENTER OR R TO SKI AGAIN'}</p>
    </div>
    <div class="card tag" id="mute">MUTED</div>`;
  root.appendChild(el);
  const $ = (q) => el.querySelector(q);
  const time = $('#hud-time b'), speed = $('#hud-speed b'), gates = $('#hud-gates b'), gatesOf = $('#hud-gates small'), miss = $('#hud-gates .miss'), score = $('#hud-score b');
  const title = $('#title'), finish = $('#finish'), count = $('#count'), toasts = $('#toasts'), mute = $('#mute');
  const plus = $('#hud-score .plus'), combo = $('#hud-combo'), comboB = $('#hud-combo b'), turbo = $('#turbo'), turboBar = $('#turbo i');
  let last = {}, shownScore = 0, prevScore = 0, gain = 0, gainT = 0;
  const set = (node, key, v) => { if (last[key] !== v) { last[key] = v; node.textContent = v; } };

  return {
    el,
    update(g, dt) {
      const s = g.skier;
      set(time, 't', formatTime(g.time));
      set(speed, 'v', String(Math.round(s.speed * 3.6)));
      set(gates, 'g', String(g.gatesPassed)); set(gatesOf, 'go', `/ ${g.course.gates.length}`);
      set(miss, 'm', g.gatesMissed ? `${g.gatesMissed} missed` : '');   // spelled out: a bare x2 here read as a second multiplier
      // a little green +N chip under the score: what came in over the last moment (live air, speed and carve points)
      if (g.score > prevScore && g.phase !== 'finished') { gain += g.score - prevScore; gainT = 0.9; } else if (g.score < prevScore) gain = 0;
      prevScore = g.score; gainT -= dt; if (gainT <= 0) gain = 0;
      set(plus, 'p', gain >= 5 ? `+${Math.round(gain).toLocaleString('en-US')}` : '');
      shownScore += (g.score - shownScore) * Math.min(1, dt * 10); if (Math.abs(g.score - shownScore) < 1) shownScore = g.score;
      set(score, 's', Math.round(shownScore).toLocaleString('en-US'));
      const mult = g.mult, tb = Math.round((s.turboT > 0 ? s.turboT / 2.6 : g.turbo) * 50) * 2, on = s.turboT > 0, full = g.turbo >= 1 && !on;
      if (last.mult !== mult) { last.mult = mult; comboB.textContent = `x${mult}`; combo.classList.toggle('show', mult > 1); combo.classList.remove('bump'); void combo.offsetWidth; combo.classList.add('bump'); }
      if (last.tb !== tb) { last.tb = tb; turboBar.style.width = `${tb}%`; }
      if (last.on !== on || last.full !== full) { last.on = on; last.full = full; turbo.classList.toggle('on', on); turbo.classList.toggle('full', full); }
      const ph = g.phase;
      if (last.phase !== ph) {
        last.phase = ph;
        el.dataset.phase = ph;
        title.classList.toggle('show', ph === 'title');
        finish.classList.toggle('show', ph === 'finished');
        if (ph !== 'countdown' && count.textContent !== 'GO') count.innerHTML = '';
      }
    },
    count(n) { count.innerHTML = `<div class="flash ${n === 'GO' ? 'go' : ''}">${n}</div>`; if (n === 'GO') setTimeout(() => { if (count.textContent === 'GO') count.innerHTML = ''; }, 900); },
    toast(text, kind = '') {
      const t = document.createElement('div'); t.className = `toast ${kind}`; t.innerHTML = `<span>${text}</span>`;
      t.style.setProperty('--tilt', `${(Math.random() * 6 - 3).toFixed(1)}deg`);
      toasts.appendChild(t);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      if (kind.includes('hint')) { setTimeout(() => t.remove(), 2200); return; }
      setTimeout(() => t.remove(), 1500);
    },
    finish(res, best) {
      $('#f-time').textContent = formatTime(res.time);
      $('#f-gates').textContent = `${res.gatesPassed} / ${res.gates}`;
      $('#f-score').textContent = res.score.toLocaleString('en-US');
      $('#f-trick').textContent = `${res.bestSpin ? `${res.bestSpin * 360} · ` : ''}${(res.bestAir || 0).toFixed(1)}s air · x${Math.min(5, 1 + Math.floor((res.bestCombo || 0) / 2))}`;
      $('#f-best').textContent = best ? `${best.score.toLocaleString('en-US')} · ${formatTime(best.time)}` : '-';
      $('#f-new').style.display = res.isBest ? '' : 'none';
    },
    muted(m) { mute.classList.toggle('show', m); },
  };
}
