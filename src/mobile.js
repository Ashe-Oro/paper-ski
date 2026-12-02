// Paper Ski: on-screen touch buttons (left / right, tuck / brake, jump), shown when touch is detected or ?mobile=1.
export function isMobile(params = new URLSearchParams(location.search)) {
  if (params.get('mobile') === '1') return true;
  if (params.get('mobile') === '0') return false;
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
}

/** held: a Set of action names ('left', 'right', 'tuck', 'brake'); onJump / onTap fire once per press. */
export function createMobile({ root = document.body, held, onJump, onTap }) {
  const el = document.createElement('div');
  el.id = 'touch';
  const arrow = (rot) => `<svg viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><path d="M5 12l11-8v16z" fill="currentColor"/></svg>`;
  el.innerHTML = `
    <div class="pad l">
      <button data-a="left" aria-label="steer left">${arrow(0)}</button>
      <button data-a="right" aria-label="steer right">${arrow(180)}</button>
    </div>
    <div class="pad r">
      <div class="col">
        <button data-a="tuck" class="small" aria-label="tuck">${arrow(90)}<span>TUCK</span></button>
        <button data-a="brake" class="small" aria-label="brake">${arrow(270)}<span>BRAKE</span></button>
      </div>
      <button data-a="jump" class="jump" aria-label="jump"><span>JUMP</span></button>
    </div>`;
  root.appendChild(el);
  for (const b of el.querySelectorAll('button')) {
    const a = b.dataset.a;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      b.classList.add('on');
      if (a === 'jump') onJump(); else held.add(a);
    };
    const up = (e) => { e.preventDefault(); b.classList.remove('on'); held.delete(a); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // a tap anywhere else starts / restarts
  addEventListener('pointerdown', (e) => { if (!e.target.closest('#touch button')) onTap(); });
  return { el };
}
