// Paper Ski: on-screen touch buttons (left / right, tuck / brake, jump), shown when touch is detected or ?mobile=1.
export function isMobile(params = new URLSearchParams(location.search)) {
  if (params.get('mobile') === '1') return true;
  if (params.get('mobile') === '0') return false;
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
}

/** held tracks continuous controls. onJump, onFlip and onTap capture taps between physics steps. */
export function createMobile({ root = document.body, held, onJump, onFlip, onTap }) {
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
        <button data-a="tuck" class="small" aria-label="Tuck or mute grab">${arrow(90)}<span class="on-snow">TUCK</span><span class="in-air">GRAB</span></button>
        <button data-a="brake" class="small" aria-label="Brake or tail grab">${arrow(270)}<span class="on-snow">BRAKE</span><span class="in-air">TAIL</span></button>
      </div>
      <div class="trick-buttons">
        <button data-a="flip" class="flip" aria-label="Front flip"><span>FLIP</span></button>
        <button data-a="jump" class="jump" aria-label="Jump or pop off a rail"><span class="off-rail">JUMP</span><span class="on-rail">POP</span></button>
      </div>
    </div>`;
  root.appendChild(el);
  for (const b of el.querySelectorAll('button')) {
    const a = b.dataset.a;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      b.classList.add('on');
      if (a === 'jump') onJump();
      else if (a === 'flip' && onFlip) onFlip();
      else held.add(a);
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
