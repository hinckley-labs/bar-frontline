// Keyboard + mouse on computers. On touch screens: left half moves, right half fires.
const Input = (() => {
  const keys = new Set();
  const state = {
    move: { x: 0, y: 0 },      // y is world z: negative = up the screen
    aim: { x: 0, y: 0 },       // touch aim direction; zero means auto-aim
    mouse: { x: 0, y: 0 },     // normalised device coordinates
    mouseDown: false,
    touchFire: false,
    touch: false,
    dashQueued: false,
    dgunQueued: false,
    turn: 0,                   // first-person turning, in radians, since last read
    pitch: 0,                  // first-person vertical look; sets artillery range
  };
  const root = document.getElementById('game');
  const movePad = document.getElementById('movePad');
  const firePad = document.getElementById('firePad');
  const sticks = {};           // 'move' | 'aim' -> { id, ox, oy, el }
  const RADIUS = 52;

  function setTouch(on) {
    state.touch = on;
    document.body.classList.toggle('touch', on);
    const rows = on
      ? [['Move', 'Drag your left thumb'], ['Fire', 'Hold the right side. It aims for you, or drag to aim'], ['Dodge', 'Tap DODGE for a burst of speed'], ['Switch', 'Tap SWITCH to jump to another unit'], ['Nuke', 'Each kill charges it 1%. Tap NUKE when it appears'], ['D-Gun', 'Appears while you pilot the commander']]
      : [['Move', 'W A S D or arrow keys'], ['Fire', 'Aim with the mouse, hold click'], ['Dodge', 'Space'], ['Switch', 'Tab, Shift+Tab back'], ['Nuke', 'F, when charged (each kill adds 1%): lands at your cursor'], ['D-Gun', 'G or right click, as the commander'], ['View', 'V for first person'], ['Pause', 'Esc, P or the MENU button; Q quits to the menu']];
    document.getElementById('how').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  }
  setTouch(matchMedia('(pointer: coarse)').matches);

  // Take keyboard focus back on any click. The game runs in a frame, and without this
  // WASD stays dead after the player clicks somewhere outside it.
  const wrap = document.getElementById('wrap');
  state.focus = () => { window.focus(); wrap.focus({ preventScroll: true }); };
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('button, input, label')) state.focus();
    else window.focus();
  }, true);

  function updateMouse(e) {
    const r = root.getBoundingClientRect();
    state.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    state.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  root.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      if (state.touch) setTouch(false);
      updateMouse(e);
      if (e.button === 0) state.mouseDown = true;
      if (e.button === 2) state.dgunQueued = true;
      return;
    }
    if (!state.touch) setTouch(true);
    const r = root.getBoundingClientRect();
    const side = e.clientX - r.left < r.width / 2 ? 'move' : 'aim';
    if (sticks[side]) return;
    const el = document.createElement('div');
    el.className = 'stick';
    el.appendChild(document.createElement('i'));
    el.style.left = e.clientX - r.left + 'px';
    el.style.top = e.clientY - r.top + 'px';
    root.appendChild(el);
    sticks[side] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, el };
    // Touching the right side fires straight away; no drag needed.
    if (side === 'aim') { state.touchFire = true; firePad.classList.add('on'); }
    else movePad.style.opacity = 0.25;
  });

  const firstPerson = () => document.body.classList.contains('fp');
  document.addEventListener('mousemove', (e) => {
    // Without a captured mouse (some browsers refuse), dragging with the button held turns.
    if (firstPerson() && (document.pointerLockElement || e.buttons & 1)) { state.turn += e.movementX * 0.0028; state.pitch += e.movementY; }
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { updateMouse(e); return; }
    for (const side in sticks) {
      const s = sticks[side];
      if (s.id !== e.pointerId) continue;
      // In first person the right thumb drags to look around.
      if (side === 'aim' && firstPerson()) state.turn += (e.clientX - (s.lastX ?? s.ox)) * 0.008;
      if (side === 'aim' && firstPerson()) state.pitch += e.clientY - (s.lastY ?? s.oy);
      s.lastX = e.clientX; s.lastY = e.clientY;
      let dx = (e.clientX - s.ox) / RADIUS, dy = (e.clientY - s.oy) / RADIUS;
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      state[side].x = dx;
      state[side].y = dy;
      s.el.firstChild.style.transform = `translate(${dx * 33}px, ${dy * 33}px)`;
    }
  });

  function drop(side) {
    sticks[side].el.remove();
    delete sticks[side];
    state[side].x = state[side].y = 0;
    if (side === 'aim') { state.touchFire = false; firePad.classList.remove('on'); }
    else movePad.style.opacity = '';
  }
  function release(e) {
    if (e.pointerType === 'mouse') { state.mouseDown = false; return; }
    for (const side in sticks) if (sticks[side].id === e.pointerId) drop(side);
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  document.getElementById('dash').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    state.dashQueued = true;
  });

  const MOVE_KEYS = {
    KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
  };
  const typing = (e) => !!(e.target && e.target.closest && e.target.closest('input, select, textarea'));
  window.addEventListener('keydown', (e) => {
    if (typing(e)) return; // let people type their callsign
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) state.dashQueued = true; }
    if (MOVE_KEYS[e.code] || e.code === 'KeyQ' || e.code === 'KeyE') { e.preventDefault(); keys.add(e.code); }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    // On a Mac, keys released while Cmd is held never send a keyup, so they would stay pressed. Drop them all with Cmd.
    if (e.key === 'Meta' || e.code === 'MetaLeft' || e.code === 'MetaRight') keys.clear();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) state.reset(); });

  state.reset = () => {
    keys.clear();
    state.mouseDown = false;
    state.dashQueued = false;
    state.dgunQueued = false;
    state.turn = 0; state.pitch = 0;
    for (const side in sticks) drop(side);
  };
  window.addEventListener('blur', state.reset);

  // Q and E turn in first person; arrow keys do too, instead of moving.
  state.readTurnKeys = () => (keys.has('KeyQ') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyE') || keys.has('ArrowRight') ? 1 : 0);

  // Movement vector, length 0..1, from whichever control is in use.
  state.readMove = () => {
    let x = 0, y = 0;
    for (const k of keys) {
      if (!MOVE_KEYS[k] || (firstPerson() && (k === 'ArrowLeft' || k === 'ArrowRight'))) continue;
      x += MOVE_KEYS[k][0]; y += MOVE_KEYS[k][1];
    }
    if (!x && !y) { x = state.move.x; y = state.move.y; }
    const len = Math.hypot(x, y);
    return len > 1 ? { x: x / len, y: y / len } : { x, y };
  };
  return state;
})();
