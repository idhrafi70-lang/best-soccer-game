// input.js — keyboard + mouse + touch, in ES-module form.
// One object per frame: movement axis, sprint, edge-triggered pass/shoot,
// and the aim point (mouse / touch) in canvas pixels.
const keys = {};
let pressed = {};
const mouse = { x: 640, y: 360, down: false, clicked: false, rightClicked: false, rightDown: false };
const touch = { active: false, x: 0, y: 0 };
let canvas = null;

function code(e) { return e.code || e.key; }

window.addEventListener('keydown', (e) => {
  const c = code(e);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(c)) e.preventDefault();
  if (!keys[c]) pressed[c] = true;
  keys[c] = true;
});
window.addEventListener('keyup', (e) => { keys[code(e)] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  mouse.down = false; touch.active = false;
});

function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (canvas.width / r.width),
    y: (e.clientY - r.top) * (canvas.height / r.height),
  };
}

export const Input = {
  bind(c) {
    canvas = c;
    canvas.addEventListener('mousemove', (e) => {
      const p = toCanvas(e); mouse.x = p.x; mouse.y = p.y;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { mouse.down = true; mouse.clicked = true; }
      if (e.button === 2) { mouse.rightClicked = true; mouse.rightDown = true; }
    });
    window.addEventListener('mouseup', () => { mouse.down = false; mouse.rightDown = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Touch: drag to move; two on-screen buttons (PASS / SHOOT) handle actions.
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const p = toCanvas(e.touches[0]);
      touch.active = true; touch.x = p.x; touch.y = p.y;
      mouse.x = p.x; mouse.y = p.y; mouse.down = true;
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const p = toCanvas(e.touches[0]);
      touch.x = p.x; touch.y = p.y; mouse.x = p.x; mouse.y = p.y;
    }, { passive: false });
    canvas.addEventListener('touchend', (e) => {
      e.preventDefault(); touch.active = false; mouse.down = false;
    }, { passive: false });
  },
  down(c) { return !!keys[c]; },
  wasPressed(c) { return !!pressed[c]; },
  axis() {
    let x = 0, y = 0;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyW || keys.ArrowUp) y -= 1;
    if (keys.KeyS || keys.ArrowDown) y += 1;
    if (touch.active) {
      // Drag anywhere: move toward the finger relative to the controlled player.
      const dx = touch.x - 640, dy = touch.y - 360;
      const d = Math.hypot(dx, dy);
      if (d > 30) { x = dx / d; y = dy / d; }
    }
    if (x !== 0 && y !== 0) { const inv = 1 / Math.SQRT2; x *= inv; y *= inv; }
    return { x, y };
  },
  get mouse() { return mouse; },
  get touch() { return touch; },
  /** Buttons the renderer draws for touch play; main.js reads these. */
  touchButtons: { pass: false, shoot: false, sprint: false },
  endFrame() {
    pressed = {};
    mouse.clicked = false;
    mouse.rightClicked = false;
  },
};
