// shots.js — staged screenshot scenes behind ?shot=menu|play|goal|end, plus
// the autopilot bot that main.js uses for ?autoplay=1.
// Every scene plays the real rules forward from a fresh world for a fixed
// number of steps, so the frame is what a real game looks like and the same
// seed always gives the same frame.
import { PITCH, STEP, PLAYER } from './config.js';
import { clamp, dist } from './random.js';
import {
  createWorld, stepWorld, startMatch,
  PHASE_PLAY, PHASE_GOAL, PHASE_FULLTIME,
} from './world.js';
import { Particles } from './particles.js';
import { pushCommentary } from './commentary.js';
import { SCREEN_MENU, SCREEN_PLAY, SCREEN_FULLTIME } from './render.js';

const GOAL_LIMIT_SECONDS = 100;
const END_LIMIT_SECONDS = 400;

/**
 * The autopilot: the same brain the headless autoplay uses. It drives the
 * controlled player — chase the ball, dribble at goal, pass under pressure,
 * shoot in range — through the exact input object a human produces.
 * It charges power shots (holds X ~0.35 s) and slides in when close behind
 * the carrier, so the autoplay exercises the depth mechanics too.
 */
let botChargeFrames = 0;

export function botInput(state) {
  const ctrl = state.controlled;
  const b = state.ball;
  const input = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, shootHold: false, tackle: false, aimX: 0, aimY: 0, hasAim: false };
  if (!ctrl || state.phase !== PHASE_PLAY) return input;
  const gx = PITCH.x + PITCH.w; // home attacks right
  const gy = PITCH.y + PITCH.h / 2;

  const moveToward = (tx, ty, sprint) => {
    const d = dist(ctrl.x, ctrl.y, tx, ty);
    if (d < 6) return;
    input.mx = (tx - ctrl.x) / d;
    input.my = (ty - ctrl.y) / d;
    input.sprint = !!sprint;
  };

  if (b.owner === ctrl) {
    const dGoal = dist(ctrl.x, ctrl.y, gx, gy);
    const goalAngle = Math.atan2(75, Math.max(60, dGoal));
    let press = Infinity, presser = null;
    for (const p of state.players) {
      if (p.team === 0) continue;
      const d = dist(p.x, p.y, ctrl.x, ctrl.y);
      if (d < press) { press = d; presser = p; }
    }
    if (dGoal < 340 && goalAngle > 0.15) {
      // Charge the shot: hold for ~0.35 s, then release for a power shot.
      if (botChargeFrames < 21) {
        input.shootHold = true;
        botChargeFrames++;
      } else {
        botChargeFrames = 0;
      }
      input.aimX = gx;
      input.aimY = gy + (ctrl.y > gy ? -1 : 1) * 55;
      input.hasAim = true;
    } else if (press < 55) {
      // Tight pressure: lay it off to a team-mate.
      input.pass = true;
      input.aimX = gx;
      input.aimY = gy;
      input.hasAim = true;
    } else if (press < 130 && presser) {
      // A defender is closing: dribble away from him, toward goal.
      const away = Math.atan2(ctrl.y - presser.y, ctrl.x - presser.x);
      const tx = ctrl.x + Math.cos(away) * 160 + 140;
      const ty = clamp(ctrl.y + Math.sin(away) * 160, PITCH.y + 40, PITCH.y + PITCH.h - 40);
      moveToward(tx, ty, true);
    } else {
      moveToward(gx, gy + (ctrl.y > gy ? -50 : 50), dGoal > 480);
    }
    return input;
  }
  // No ball: chase it, cutting off where it is going. Slide in when close
  // behind the carrier and the tackle is off cooldown.
  if (b.owner && b.owner.team !== 0) {
    const dCarrier = dist(ctrl.x, ctrl.y, b.owner.x, b.owner.y);
    if (dCarrier < 55 && ctrl.tackleCd <= 0) input.tackle = true;
  }
  const t = clamp(dist(ctrl.x, ctrl.y, b.x, b.y) / 520, 0, 0.45);
  moveToward(b.x + b.vx * t, b.y + b.vy * t, dist(ctrl.x, ctrl.y, b.x, b.y) > 200);
  return input;
}

/** Feed the bot into the world for `seconds` of play (or until `stopAt`). */
function simulate(state, seconds, stopAt, stopOnEvent) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    const input = botInput(state);
    // Mirror main.js: the aim guide reads state.aim, so staged frames can
    // show the dotted aim line the human player sees.
    if (input.hasAim) state.aim = { x: input.aimX, y: input.aimY, at: Date.now() };
    const events = stepWorld(state, input, STEP);
    for (const ev of events) {
      if (ev.type === 'goal') Particles.confetti(ev.x, ev.y);
      pushCommentary(state, ev); // staged shots skip main.js, so feed the ticker here
      if (stopOnEvent && stopOnEvent(state, ev)) return;
    }
    if (stopAt && stopAt(state)) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * menu: title screen over the untouched pitch.
 * play: ~32 s of bot play, mid-match.
 * goal: play until a goal, then a few frames into the celebration.
 * end: a whole match, ending on the full-time screen.
 */
export function stageShot(name, world) {
  Particles.clear();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    return { screen: SCREEN_MENU };
  }
  startMatch(world);
  if (name === 'play') {
    // A live action frame, first choice: the controlled striker charging a
    // power shot in the attacking third — aim guide, charge ring, pass
    // target and name labels all read in one frame. It is a real moment of
    // bot play, not a posed scene; the shot-in-flight hunt below is the
    // fallback if no charge moment turns up.
    simulate(world, 105, (s) => {
      const c = s.controlled;
      return s.phase === PHASE_PLAY && c && s.ball.owner === c
        && (c.shotCharge || 0) >= 0.45
        && c.x > PITCH.x + PITCH.w * 0.55 && c.x < PITCH.x + PITCH.w * 0.86
        && s.clockLeft < s.matchSeconds - 25
        && s.stats.shots[0] + s.stats.shots[1] >= 2;
    });
    if (world.phase === PHASE_PLAY && world.ball.owner === world.controlled
        && (world.controlled.shotCharge || 0) >= 0.45) {
      Particles.clear();
      return { screen: SCREEN_PLAY };
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      simulate(world, 60, null, (s, ev) => {
        if (ev.type !== 'shoot') return false;
        const b = s.ball;
        return !b.owner && Math.hypot(b.vx, b.vy) > 500;
      });
      simulate(world, 0.22, null);
      if (world.phase === PHASE_PLAY && !world.ball.owner) break;
      simulate(world, 8, (s) => s.phase === PHASE_PLAY && !s.ball.owner);
    }
    // A clean mid-match frame: no celebration confetti left over.
    Particles.clear();
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    // Play until the home side scores (or the limit), so the celebration
    // shows Azure's goal; the fallback below tees one up if it never comes.
    simulate(world, GOAL_LIMIT_SECONDS, (s) => s.phase === PHASE_GOAL && s.scoreTeamLastScored === 0);
    if (world.phase !== PHASE_GOAL || world.scoreTeamLastScored !== 0) {
      // The bot did not score in time: end any celebration, tee a shot up
      // by hand and let it fly.
      world.phase = PHASE_PLAY;
      world.banner = ''; world.bannerSub = '';
      const b = world.ball;
      const shooter = world.players.find((p) => p.team === 0 && p.role === 'FW' && p.num === 9);
      b.owner = null;
      b.x = PITCH.x + PITCH.w - 150; b.y = PITCH.y + PITCH.h / 2 - 20;
      b.vx = 760; b.vy = 30; b.vz = 120;
      b.lastTouch = 0; b.lastTouchPlayer = shooter;
      simulate(world, 2, (s) => s.phase === PHASE_GOAL);
    }
    // A few frames into the celebration so the banner and confetti read.
    simulate(world, 0.35, null);
    return { screen: SCREEN_PLAY };
  }
  // end: the whole match.
  simulate(world, END_LIMIT_SECONDS, (s) => s.phase === PHASE_FULLTIME);
  Particles.clear();
  return { screen: SCREEN_FULLTIME };
}

export { createWorld, PLAYER };
