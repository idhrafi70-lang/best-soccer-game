// main.js — game loop (fixed 60 Hz timestep), screen state machine, input
// mapping, event-to-sound/effect wiring, menu clicks, autoplay bot hook-up
// and the ?shot= staging entry point used for submission screenshots.
import { FIELD, STEP, MATCH_SECONDS, BEST_KEY } from './config.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Particles } from './particles.js';
import {
  createWorld, stepWorld, startMatch, applyFormation,
  PHASE_MENU, PHASE_PLAY, PHASE_FULLTIME,
} from './world.js';
import { render, SCREEN_MENU, SCREEN_PLAY, SCREEN_FULLTIME } from './render.js';
import { stageShot, botInput } from './shots.js';
import { pushCommentary } from './commentary.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);
const matchSeconds = Number(params.get('match') || MATCH_SECONDS);
const difficulty = params.get('difficulty') === 'pro' ? 'pro' : 'friendly';
const autoplay = params.get('autoplay') === '1';
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = FIELD.width;
canvas.height = FIELD.height;
Input.bind(canvas);

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason)));

const state = createWorld(seed, difficulty, matchSeconds);
state.best = localStorage.getItem(BEST_KEY) || '';
state.showTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

let screen = SCREEN_MENU;
let paused = false;
let autoplayDone = false;
let lastMouseMove = 0;

window.__game = { state, startMatch, stepWorld };

function pointInRect(x, y, r) {
  return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function handleMenuClick(x, y) {
  if (screen === SCREEN_MENU) {
    for (const b of state.menuButtonRects || []) {
      if (pointInRect(x, y, b)) {
        state.difficulty = b.id;
        state.diff = state.difficulty === 'pro'
          ? { speed: 1.0, reaction: 1.0, error: 0.08, gkSave: 0.65, press: 2 }
          : { speed: 0.95, reaction: 1.35, error: 0.16, gkSave: 0.5, press: 1 };
        Audio.sfx('click');
        return;
      }
    }
    for (const b of state.formationButtonRects || []) {
      if (pointInRect(x, y, b)) { applyFormation(state, b.id); Audio.sfx('click'); return; }
    }
    if (pointInRect(x, y, state.kickoffButtonRect)) { kickOff(); return; }
  }
  if (screen === SCREEN_FULLTIME && pointInRect(x, y, state.againButtonRect)) kickOff();
}

function kickOff() {
  Audio.unlock();
  Audio.startMusic();
  Audio.sfx('whistleShort');
  startMatch(state);
  Particles.clear();
  screen = SCREEN_PLAY;
  paused = false;
}

function saveBest() {
  const [h, a] = state.score;
  if (state.result !== 'win') return;
  const line = `Best: beat ${'CRIMSON FC'} ${h}–${a} (${state.difficulty})`;
  const prev = localStorage.getItem(BEST_KEY) || '';
  if (!prev || h - a > 0) {
    localStorage.setItem(BEST_KEY, line);
    state.best = line;
  }
}

function handleEvents(events) {
  for (const ev of events) {
    pushCommentary(state, ev);
    if (ev.type === 'goal') {
      Audio.sfx('horn');
      Audio.sfx('cheer');
      Audio.startCheerBed();
      Particles.confetti(ev.x, ev.y);
      Particles.ring(ev.x, ev.y, '#ffd23f');
      Particles.shake(7, 0.5);
      Particles.crowdWave();
      setTimeout(() => Audio.stopCheerBed(), 2400);
    } else if (ev.type === 'shoot' || ev.type === 'pass') {
      Audio.sfx(ev.type === 'shoot' ? (ev.power > 0.5 ? 'power' : 'kick') : 'pass');
      if (ev.type === 'shoot') {
        Particles.spawn(ev.x, ev.y, { n: 6, color: '#ffffff', spMin: 30, spMax: 120, life: 0.3 });
        if (ev.power > 0.5) {
          Particles.ring(ev.x, ev.y, '#ffd23f');
          Particles.shake(3, 0.25);
        }
      }
    } else if (ev.type === 'lunge') {
      Audio.sfx('tackle');
      Particles.spawn(ev.x, ev.y, { n: 10, color: '#9dffb0', spMin: 40, spMax: 170, life: 0.45 });
    } else if (ev.type === 'trap') {
      Audio.sfx('trap');
    } else if (ev.type === 'tackle') {
      Audio.sfx('tackle');
      Particles.spawn(ev.x, ev.y, { n: 8, color: '#cfe8d8', spMin: 40, spMax: 160, life: 0.4 });
    } else if (ev.type === 'save') {
      Audio.sfx('cheer');
      Particles.text(ev.x, ev.y - 24, 'SAVE!', '#7ec8ff', true);
      Particles.ring(ev.x, ev.y, '#7ec8ff');
    } else if (ev.type === 'post') {
      Audio.sfx('post');
      Particles.spawn(ev.x, ev.y, { n: 8, color: '#ffffff', spMin: 50, spMax: 200, life: 0.35 });
    } else if (ev.type === 'bounce') {
      Audio.sfx('bounce');
    } else if (ev.type === 'whistle') {
      Audio.sfx(ev.long ? 'whistle' : 'whistleShort');
    } else if (ev.type === 'fulltime') {
      Audio.sfx('whistle');
      Particles.clear();
      saveBest();
      screen = SCREEN_FULLTIME;
      if (autoplay && !autoplayDone) {
        autoplayDone = true;
        window.__autoplay = {
          ended: 'fulltime', result: state.result,
          score: [...state.score],
          shots: [...state.stats.shots],
          passes: [...state.stats.passes],
          saves: [...state.stats.saves],
          possession: state.stats.possession.map((v) => +v.toFixed(1)),
          time: +state.time.toFixed(1),
          errors: window.__errors.length,
        };
        document.title = 'AUTOPLAY-DONE';
      }
    }
  }
}

/** Build this frame's world input from the real devices or the bot. */
function buildInput() {
  if (autoplay) return botInput(state);
  const axis = Input.axis();
  const m = Input.mouse;
  const tb = Input.touchButtons;
  const aimFresh = performance.now() - lastMouseMove < 4000;
  // Remember the aim for the on-pitch aim guide (render reads state.aim).
  if (m.clicked || m.rightClicked || Input.mouse.down) {
    state.aim = { x: m.x, y: m.y, at: Date.now() };
  }
  return {
    mx: axis.x, my: axis.y,
    sprint: Input.down('ShiftLeft') || Input.down('ShiftRight') || tb.sprint,
    pass: Input.wasPressed('Space') || Input.wasPressed('KeyJ') || m.clicked || tb.pass,
    shoot: Input.wasPressed('KeyX') || Input.wasPressed('KeyK') || m.rightClicked || tb.shoot,
    shootHold: Input.down('KeyX') || Input.mouse.rightDown,
    tackle: Input.wasPressed('KeyC'),
    aimX: m.x, aimY: m.y,
    hasAim: aimFresh || m.clicked || m.rightClicked,
  };
}

let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;

  // Global keys.
  if (Input.wasPressed('KeyM')) Audio.toggleMute();
  if (Input.wasPressed('KeyP') && (screen === SCREEN_PLAY)) paused = !paused;
  if (Input.wasPressed('Enter') && screen === SCREEN_MENU) kickOff();
  if (Input.wasPressed('KeyR') && screen === SCREEN_FULLTIME) kickOff();
  if (screen === SCREEN_MENU) {
    if (Input.wasPressed('Digit1')) state.difficulty = 'friendly';
    if (Input.wasPressed('Digit2')) state.difficulty = 'pro';
    if (Input.wasPressed('Digit3')) applyFormation(state, 'balanced');
    if (Input.wasPressed('Digit4')) applyFormation(state, 'attack');
    if (Input.wasPressed('Digit5')) applyFormation(state, 'defend');
  }

  // Clicks on menu / full-time buttons and touch action buttons.
  if (Input.mouse.clicked) {
    const m = Input.mouse;
    if (state.showTouch) {
      for (const b of state.touchButtonRects || []) {
        if (pointInRect(m.x, m.y, b)) {
          if (b.id === 'pass') Input.touchButtons.pass = true;
          if (b.id === 'shoot') Input.touchButtons.shoot = true;
          if (b.id === 'sprint') Input.touchButtons.sprint = true;
        }
      }
    }
    handleMenuClick(m.x, m.y);
    lastMouseMove = performance.now();
  }
  if (Input.mouse.down) lastMouseMove = performance.now();

  // Fixed-step simulation.
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    acc -= STEP;
    steps++;
    if (!paused && screen !== SCREEN_MENU) {
      const input = buildInput();
      const events = stepWorld(state, input, STEP);
      handleEvents(events);
    }
    Input.endFrame();
  }
  if (steps === 5) acc = 0;
  Input.touchButtons.pass = false;
  Input.touchButtons.shoot = false;
  Input.touchButtons.sprint = false;

  Particles.update(dt);
  render(ctx, state, paused ? 'paused' : screen);
  Particles.draw(ctx);
}

// --- boot -----------------------------------------------------------------
if (shotName) {
  // Staged screenshot: play the real rules forward, draw once, signal ready.
  const result = stageShot(shotName, state);
  screen = result.screen;
  Particles.update(0.05);
  render(ctx, state, screen);
  Particles.draw(ctx);
  document.title = 'SHOT-READY';
} else {
  if (autoplay) {
    // The bot kicks off by itself so a headless run reaches full time.
    kickOff();
  }
  requestAnimationFrame(frame);
}
