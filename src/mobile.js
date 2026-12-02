// Paper Ski: on-screen touch buttons (left / right, tuck / brake, jump), shown when touch is detected or ?mobile=1.
export function isMobile(params = new URLSearchParams(location.search)) {
  if (params.get('mobile') === '1') return true;
  if (params.get('mobile') === '0') return false;
  return 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
}

/** held tracks continuous controls. The action is chosen on contact, so holding tuck through takeoff never starts a grab. */
export function createMobile({ root = document.body, held, airborne, onJump, onRelease, onCancel, onFlip }) {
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
  const contacts = new Map();
  function clearButton(b) {
    held.delete(contacts.get(b).action);
    contacts.delete(b); b.classList.remove('on');
  }
  for (const b of el.querySelectorAll('button')) {
    const a = b.dataset.a;
    const down = (e) => {
      if (contacts.has(b)) return;
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      b.classList.add('on');
      const action = airborne() && a === 'brake' ? 'tail' : airborne() && a === 'tuck' ? 'grab' : a;
      contacts.set(b, { action, pointerId: e.pointerId });
      held.add(action);
      if (action === 'jump') onJump();
      if (action === 'flip') onFlip();
    };
    const up = (e) => {
      const contact = contacts.get(b);
      if (!contact || contact.pointerId !== e.pointerId) return;
      e.preventDefault(); clearButton(b);
      if (contact.action === 'jump') {
        if (e.type === 'pointerup') onRelease();
        else onCancel();
      }
    };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  return { el, clear(action) {
    for (const [b, contact] of contacts) if (!action || contact.action === action) clearButton(b);
  } };
}
