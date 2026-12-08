// world.js — the match itself: players, ball physics, team AI, and the laws
// of this game (kick-off, goals, throw-ins, corners, goal kicks, full time).
// Pure simulation: no drawing, no sound here. main.js turns the events this
// file returns into whistles, cheers and confetti.
import {
  FIELD, PITCH, GOAL, PLAYER, BALL, AI, TEAMS, FORMATION, AWAY_NAMES,
  MATCH_SECONDS, CROWD_COUNT, FORMATIONS,
} from './config.js';
import { makeRng, clamp, dist, angleTo, angleLerp, TAU } from './random.js';

export const PHASE_MENU = 'menu';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_RESTART = 'restart';
export const PHASE_FULLTIME = 'fulltime';

const goalX = (team) => (team === 0 ? PITCH.x + PITCH.w : PITCH.x); // goal a team ATTACKS
const ownGoalX = (team) => (team === 0 ? PITCH.x : PITCH.x + PITCH.w);
const goalY = () => PITCH.y + PITCH.h / 2;

function makePlayer(id, team, slot, mirror, rng) {
  const f = FORMATION[slot];
  const px = mirror ? PITCH.x + PITCH.w - (f.x - PITCH.x) : f.x;
  const py = f.y;
  return {
    id, team, role: f.role, num: f.num,
    name: team === 0 ? f.name : AWAY_NAMES[slot],
    x: px, y: py, vx: 0, vy: 0,
    face: team === 0 ? 0 : Math.PI,
    anchorX: px, anchorY: py,
    stamina: PLAYER.staminaMax,
    kickCd: 0, stealCd: 0, deflectCd: 0, saveCd: 0, shootCd: 0,
    aiThink: rng.range(0, AI.thinkEvery),
    aiTx: px, aiTy: py, aiShoot: false, aiPass: false, aiLunge: false,
    isControlled: false, sprinting: false,
    shotCharge: 0, // 0..1 while the human holds a power shot
    lungeT: 0, recoverT: 0, tackleCd: 0, // slide-tackle state
    runPhase: rng.range(0, TAU),
  };
}

export function createWorld(seed, difficulty, matchSeconds) {
  const rng = makeRng(seed || 1);
  const diff = AI.difficulty[difficulty] || AI.difficulty.friendly;
  const state = {
    seed, difficulty, diff,
    matchSeconds: matchSeconds || MATCH_SECONDS,
    rng,
    phase: PHASE_MENU,
    phaseT: 0,
    clockLeft: matchSeconds || MATCH_SECONDS,
    score: [0, 0],
    players: [],
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, lastTouchPlayer: null },
    controlled: null,
    kickoffTeam: 0,
    banner: '',
    bannerSub: '',
    crowdExcite: 0,
    crowd: [],
    stats: {
      shots: [0, 0], passes: [0, 0], passesDone: [0, 0],
      possession: [0, 0], saves: [0, 0], tackles: [0, 0],
      shotMap: [], // { x, y, team, scored } — every shot, for the full-time map
    },
    result: null, // 'win' | 'draw' | 'lose' for the home side, at full time
    formation: 'balanced', // home shape chosen on the menu (FORMATIONS)
    goldenGoal: false, // true once a drawn match goes to golden-goal time
    scorers: [], // { name, team, minute } in goal order, for the full-time card
    lastScorer: null,
    goalFlash: 0,
    time: 0,
  };
  for (let team = 0; team < 2; team++) {
    for (let slot = 0; slot < 5; slot++) {
      state.players.push(makePlayer(team * 5 + slot, team, slot, team === 1, rng));
    }
  }
  // The crowd in the stands: seeded dots around the pitch.
  const palette = ['#c9b458', '#d8d8d8', '#5f87a8', '#a85f5f', '#6f9a72', '#b08a5a'];
  for (let i = 0; i < CROWD_COUNT; i++) {
    const side = rng.int(0, 3);
    let x, y;
    if (side === 0) { x = rng.range(20, FIELD.width - 20); y = rng.range(14, PITCH.y - 22); }
    else if (side === 1) { x = rng.range(20, FIELD.width - 20); y = rng.range(PITCH.y + PITCH.h + 22, FIELD.height - 34); }
    else if (side === 2) { x = rng.range(14, PITCH.x - 22); y = rng.range(20, FIELD.height - 20); }
    else { x = rng.range(PITCH.x + PITCH.w + 22, FIELD.width - 14); y = rng.range(20, FIELD.height - 20); }
    state.crowd.push({ x, y, color: palette[i % palette.length], phase: rng.range(0, TAU), size: 1.5 + rng.range(0, 1.5) });
  }
  resetKickoff(state, 0, true);
  return state;
}

/** Switch the home shape: move the four outfield anchors (and the players
    themselves while still on the menu, so the menu pitch shows the shape). */
export function applyFormation(state, id) {
  const shape = FORMATIONS[id];
  if (!shape) return;
  state.formation = id;
  const outfield = state.players.filter((p) => p.team === 0 && p.role !== 'GK');
  outfield.forEach((p, i) => {
    p.anchorX = shape.anchors[i][0];
    p.anchorY = shape.anchors[i][1];
    if (state.phase === PHASE_MENU) { p.x = p.anchorX; p.y = p.anchorY; }
  });
}

/** Put everyone on their formation spots and the ball at the centre spot. */
export function resetKickoff(state, teamWithBall, first) {
  for (const p of state.players) {
    p.x = p.anchorX; p.y = p.anchorY; p.vx = 0; p.vy = 0;
    p.face = p.team === 0 ? 0 : Math.PI;
    p.kickCd = 0; p.stealCd = 0;
    p.aiTx = p.anchorX; p.aiTy = p.anchorY;
  }
  const cx = PITCH.x + PITCH.w / 2, cy = goalY();
  const b = state.ball;
  b.x = cx; b.y = cy; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.lastTouch = teamWithBall;
  // The kick-off taker stands just behind the ball.
  const taker = state.players.find((p) => p.team === teamWithBall && p.role === 'FW' && p.num === 9)
    || state.players.find((p) => p.team === teamWithBall && p.role === 'FW');
  taker.x = cx + (teamWithBall === 0 ? -26 : 26);
  taker.y = cy;
  b.owner = taker;
  b.lastTouchPlayer = taker;
  state.kickoffTeam = teamWithBall;
  state.controlled = null;
  pickControlled(state, true);
  if (!first) { state.phase = PHASE_COUNTDOWN; state.phaseT = 1.1; state.banner = 'KICK-OFF'; state.bannerSub = ''; }
}

/** The human always controls the home outfield player nearest the ball. */
function pickControlled(state, force) {
  const ball = state.ball;
  let best = null, bestD = Infinity;
  for (const p of state.players) {
    if (p.team !== 0 || p.role === 'GK') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) return;
  const cur = state.controlled;
  if (!cur || force || best !== cur) {
    // Hysteresis: only switch when the new player is clearly closer.
    if (!cur || force || bestD < dist(cur.x, cur.y, ball.x, ball.y) - 46 || ball.owner === cur || ball.owner === best) {
      if (cur) cur.isControlled = false;
      state.controlled = best;
      best.isControlled = true;
    }
  }
}

function teamHasBall(state, team) {
  return state.ball.owner && state.ball.owner.team === team;
}

function nearestPlayer(state, team, x, y, includeGk) {
  let best = null, bestD = Infinity;
  for (const p of state.players) {
    if (p.team !== team) continue;
    if (!includeGk && p.role === 'GK') continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function opponentsNear(state, x, y, team, radius) {
  let n = 0, nearest = Infinity;
  for (const p of state.players) {
    if (p.team === team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < radius) n++;
    if (d < nearest) nearest = d;
  }
  return { count: n, nearest };
}

/** Kick the ball from `player` toward (tx, ty) at `speed`, optionally lifted. */
function kickBall(state, player, tx, ty, speed, rise) {
  const b = state.ball;
  const a = angleTo(player.x, player.y, tx, ty);
  b.vx = Math.cos(a) * speed;
  b.vy = Math.sin(a) * speed;
  b.vz = rise || 0;
  b.x = player.x + Math.cos(a) * (PLAYER.radius + BALL.radius + 2);
  b.y = player.y + Math.sin(a) * (PLAYER.radius + BALL.radius + 2);
  b.owner = null;
  b.lastTouch = player.team;
  b.lastTouchPlayer = player;
  player.kickCd = PLAYER.kickCooldown;
  player.face = a;
}

/** Choose the best team-mate to pass to, given an aim point. */
function choosePassTarget(state, player, aimX, aimY) {
  const mates = state.players.filter((p) => p.team === player.team && p !== player);
  let best = null, bestScore = -Infinity;
  for (const m of mates) {
    const toMate = angleTo(player.x, player.y, m.x, m.y);
    const toAim = angleTo(player.x, player.y, aimX, aimY);
    let da = Math.abs(toMate - toAim);
    while (da > Math.PI) da -= Math.PI * 2;
    const align = Math.cos(da); // 1 = straight at the aim
    const d = dist(player.x, player.y, m.x, m.y);
    const opp = opponentsNear(state, m.x, m.y, player.team, 90);
    const openness = 1 - Math.min(1, opp.count * 0.45);
    const forward = player.team === 0 ? (m.x - player.x) : (player.x - m.x);
    const score = align * 2.2 + openness * 1.6 + clamp(forward / 500, -0.5, 1) * 0.8 - d / 1400;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

function doPass(state, player, aimX, aimY, events) {
  const target = choosePassTarget(state, player, aimX, aimY);
  if (!target) return false;
  const leadX = target.x + target.vx * BALL.passLead;
  const leadY = target.y + target.vy * BALL.passLead;
  const d = dist(player.x, player.y, leadX, leadY);
  const speed = clamp(360 + d * 0.55, 380, BALL.passSpeed + 120);
  const rise = d > 320 ? 150 : 0;
  kickBall(state, player, leadX, leadY, speed, rise);
  state.stats.passes[player.team]++;
  events.push({ type: 'pass', team: player.team, name: player.name, x: player.x, y: player.y });
  return true;
}

function doShoot(state, player, aimX, aimY, events, power) {
  const gx = goalX(player.team);
  const gy = goalY();
  // Aim inside the mouth: the mouse (or the far post) picks the corner.
  const targetY = clamp(aimY, gy - GOAL.mouth / 2 + 12, gy + GOAL.mouth / 2 - 12);
  const d = dist(player.x, player.y, gx, gy);
  const err = (state.rng.next() - 0.5) * 2 * (player.isControlled ? 14 : 26) * (1 + state.diff.error * 4);
  const p = power || 0; // 0 = placed shot, 1 = fully charged power shot
  const speed = clamp(BALL.shootSpeed * (0.85 + d / 1400) * (1 + 0.35 * p), 640, BALL.maxSpeed);
  kickBall(state, player, gx, targetY + err, speed, BALL.shootRise * (0.8 + state.rng.next() * 0.5) * (1 + 0.6 * p));
  state.stats.shots[player.team]++;
  state.stats.shotMap.push({ x: player.x, y: player.y, team: player.team, scored: false });
  events.push({ type: 'shoot', team: player.team, name: player.name, power: p, x: player.x, y: player.y });
  return true;
}

/** Launch a slide tackle: a committed lunge with a bigger steal window,
    then a recovery beat where the tackler is slow. Missing hurts. */
function startLunge(state, p, tx, ty) {
  const a = angleTo(p.x, p.y, tx, ty);
  p.lungeT = 0.32;
  p.lungeDx = Math.cos(a);
  p.lungeDy = Math.sin(a);
  p.tackleCd = 1.4;
  p.aiLunge = false;
}

/** Move a player toward (tx, ty) at up to `speed`, with acceleration. */
function steerPlayer(p, tx, ty, speed, dt, sprint) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 4) { p.vx *= Math.pow(0.2, dt * 10); p.vy *= Math.pow(0.2, dt * 10); return; }
  const a = angleTo(p.x, p.y, tx, ty);
  const want = sprint ? speed * 1.22 : speed;
  p.vx += Math.cos(a) * PLAYER.accel * dt;
  p.vy += Math.sin(a) * PLAYER.accel * dt;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > want) { p.vx *= want / sp; p.vy *= want / sp; }
  p.face = angleLerp(p.face, a, clamp(dt * 10, 0, 1));
}

function clampToPitch(p, margin) {
  p.x = clamp(p.x, PITCH.x - 6 + margin, PITCH.x + PITCH.w + 6 - margin);
  p.y = clamp(p.y, PITCH.y - 6 + margin, PITCH.y + PITCH.h + 6 - margin);
}

/** One AI decision tick for a single player. */
function aiThink(state, p, dt) {
  const b = state.ball;
  const rng = state.rng;
  const diff = state.diff;
  const myGoal = ownGoalX(p.team);
  const theirGoal = goalX(p.team);
  const gy = goalY();
  const hasBall = b.owner === p;
  const myTeamHas = teamHasBall(state, p.team);
  const oppHas = b.owner && b.owner.team !== p.team;

  // Goalkeeper: hold the line, rush out when the ball gets close.
  if (p.role === 'GK') {
    const gx = myGoal + (p.team === 0 ? 20 : -20);
    const ballClose = dist(b.x, b.y, gx, p.y) < AI.gkRushRange && Math.abs(b.x - myGoal) < 320;
    const looseClose = !b.owner && dist(b.x, b.y, p.x, p.y) < 170;
    if ((ballClose && oppHas) || looseClose) {
      // Rush the ball's predicted spot.
      const t = clamp(dist(p.x, p.y, b.x, b.y) / 500, 0, 0.5);
      p.aiTx = b.x + b.vx * t; p.aiTy = b.y + b.vy * t;
    } else {
      // Track the ball along the line, covering the angle: the closer the
      // ball gets, the further the keeper shades toward it, so a placed
      // shot has to beat him rather than find an empty far post.
      const gx = myGoal + (p.team === 0 ? 20 : -20);
      const k = clamp(1 - dist(b.x, b.y, myGoal, gy) / 520, 0.35, 0.85);
      p.aiTx = gx;
      p.aiTy = clamp(gy + (b.y - gy) * k, gy - 62, gy + 62);
    }
    p.aiShoot = false; p.aiPass = false;
    return;
  }

  // I have the ball: dribble, pass under pressure, shoot in range.
  // In range, shooting comes first — only a double press talks the
  // carrier out of it. Otherwise the attack fizzles into sideways passes.
  if (hasBall) {
    const dGoal = dist(p.x, p.y, theirGoal, gy);
    const goalAngle = Math.atan2(GOAL.mouth / 2, Math.max(60, dGoal));
    const press = opponentsNear(state, p.x, p.y, p.team, AI.passPressure);
    if (dGoal < AI.shootRange * (state.goldenGoal ? 1.4 : 1) && goalAngle > 0.12 && p.shootCd <= 0
      && (press.count < 2 || rng.next() < 0.45)) {
      p.aiShoot = true;
      return;
    }
    if (press.count > 0 && rng.next() < 0.7) { p.aiPass = true; return; }
    // Dribble at goal, steering around the nearest defender — but only
    // when he is really close; otherwise run straight at the goal.
    let tx = theirGoal, ty = gy + (p.y > gy ? -40 : 40);
    const near = opponentsNear(state, p.x, p.y, p.team, 90);
    if (near.nearest < 80) {
      // Sidestep: aim 90px to the open side.
      const opps = state.players.filter((q) => q.team !== p.team);
      let closest = null, cd = Infinity;
      for (const q of opps) { const dd = dist(p.x, p.y, q.x, q.y); if (dd < cd) { cd = dd; closest = q; } }
      if (closest) {
        const side = p.y < closest.y ? -1 : 1;
        ty = clamp(p.y + side * 90, PITCH.y + 30, PITCH.y + PITCH.h - 30);
        tx = p.x + (p.team === 0 ? 130 : -130);
      }
    }
    p.aiTx = tx; p.aiTy = ty;
    p.aiShoot = false; p.aiPass = false;
    return;
  }

  // My team has the ball: support — push up, offer a lane.
  if (myTeamHas) {
    const carrier = b.owner;
    const dir = p.team === 0 ? 1 : -1;
    let ax = p.anchorX + (b.x - (PITCH.x + PITCH.w / 2)) * 0.32;
    let ay = p.anchorY + (b.y - gy) * 0.3;
    if (p.role === 'FW') ax += dir * 110;
    if (p.role === 'DF') ax += dir * 30;
    if (state.goldenGoal) ax += dir * 90; // golden goal: everybody pushes up
    // Spread away from the carrier so a pass lane stays open.
    if (carrier && dist(p.x, p.y, carrier.x, carrier.y) < 130) {
      const a = angleTo(carrier.x, carrier.y, p.x, p.y);
      ax = p.x + Math.cos(a) * 90; ay = p.y + Math.sin(a) * 90;
    }
    p.aiTx = clamp(ax, PITCH.x + 24, PITCH.x + PITCH.w - 24);
    p.aiTy = clamp(ay, PITCH.y + 24, PITCH.y + PITCH.h - 24);
    p.aiShoot = false; p.aiPass = false;
    return;
  }

  // Opponent has the ball: press with the nearest, cover with the rest.
  if (oppHas) {
    const carrier = b.owner;
    const pressers = state.players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
    const rank = pressers.indexOf(p);
    if (rank < (state.diff.press ?? AI.pressCount) + (state.goldenGoal ? 1 : 0)) {
      const t = clamp(dist(p.x, p.y, carrier.x, carrier.y) / 480, 0, 0.45);
      p.aiTx = carrier.x + carrier.vx * t;
      p.aiTy = carrier.y + carrier.vy * t;
      // Close enough and facing him: commit to a slide tackle sometimes.
      // A mistimed lunge leaves the presser behind, so it stays rare.
      if (dist(p.x, p.y, carrier.x, carrier.y) < 60 && p.tackleCd <= 0 && rng.next() < 0.12) {
        p.aiLunge = true;
      }
    } else {
      // Goal-side cover: between the ball and our goal.
      const gx = myGoal + (p.team === 0 ? 60 : -60);
      p.aiTx = clamp(p.anchorX * 0.55 + b.x * 0.3 + gx * 0.15, PITCH.x + 24, PITCH.x + PITCH.w - 24);
      p.aiTy = clamp(p.anchorY * 0.5 + b.y * 0.5, PITCH.y + 24, PITCH.y + PITCH.h - 24);
    }
    p.aiShoot = false; p.aiPass = false;
    return;
  }

  // Loose ball: the nearest outfield player chases it.
  const nearest = nearestPlayer(state, p.team, b.x, b.y, false);
  if (nearest === p) {
    const t = clamp(dist(p.x, p.y, b.x, b.y) / 520, 0, 0.5);
    p.aiTx = b.x + b.vx * t; p.aiTy = b.y + b.vy * t;
  } else {
    p.aiTx = clamp(p.anchorX + (b.x - (PITCH.x + PITCH.w / 2)) * 0.25, PITCH.x + 24, PITCH.x + PITCH.w - 24);
    p.aiTy = clamp(p.anchorY + (b.y - gy) * 0.25, PITCH.y + 24, PITCH.y + PITCH.h - 24);
  }
  p.aiShoot = false; p.aiPass = false;
}

/** A goal was scored by `team`. */
function onGoal(state, team, events) {
  state.score[team]++;
  const scorer = state.ball.lastTouchPlayer;
  if (scorer) {
    state.scorers.push({
      name: scorer.name, num: scorer.num, team,
      minute: state.goldenGoal ? state.matchSeconds + (30 - state.clockLeft) : Math.max(0, state.matchSeconds - state.clockLeft),
    });
    state.lastScorer = state.scorers[state.scorers.length - 1];
    // Mark the scorer's latest unmarked shot as the goal on the shot map.
    for (let i = state.stats.shotMap.length - 1; i >= 0; i--) {
      const sh = state.stats.shotMap[i];
      if (sh.team === team && !sh.scored) { sh.scored = true; break; }
    }
  } else {
    state.lastScorer = null;
  }
  state.phase = PHASE_GOAL;
  state.phaseT = 2.4;
  state.banner = 'GOAL!';
  state.bannerSub = `${TEAMS[team].name} — ${state.score[0]} : ${state.score[1]}`;
  state.crowdExcite = 1;
  state.goalFlash = 1;
  events.push({ type: 'goal', team, name: state.ball.lastTouchPlayer ? state.ball.lastTouchPlayer.name : null, x: state.ball.x, y: state.ball.y });
  // The ball dribbles into the net and stops.
  state.ball.vx *= 0.15; state.ball.vy *= 0.15; state.ball.vz = 0;
}

/** Ball left the pitch somewhere that is not a goal. */
function onOutOfBounds(state, events) {
  const b = state.ball;
  const cy = goalY();
  let kind, team, bx, by;
  if (b.x < PITCH.x || b.x > PITCH.x + PITCH.w) {
    // Crossed a goal line outside the mouth (or over the bar).
    const attackingRight = b.x > PITCH.x + PITCH.w;
    const defending = attackingRight ? 1 : 0; // team defending that goal
    const overBar = Math.abs(b.y - cy) < GOAL.mouth / 2 && b.z >= GOAL.barHeight;
    if (!overBar && b.lastTouch === defending) {
      kind = 'CORNER'; team = 1 - defending;
      bx = attackingRight ? PITCH.x + PITCH.w - 14 : PITCH.x + 14;
      by = b.y < cy ? PITCH.y + 16 : PITCH.y + PITCH.h - 16;
    } else {
      kind = 'GOAL KICK'; team = defending;
      bx = attackingRight ? PITCH.x + PITCH.w - 190 : PITCH.x + 190;
      by = cy + (b.y < cy ? -70 : 70);
    }
  } else {
    // Crossed a touchline: throw-in for the team that did not touch it last.
    kind = 'THROW-IN'; team = 1 - b.lastTouch;
    bx = clamp(b.x, PITCH.x + 30, PITCH.x + PITCH.w - 30);
    by = b.y < PITCH.y ? PITCH.y + 16 : PITCH.y + PITCH.h - 16;
  }
  state.phase = PHASE_RESTART;
  state.phaseT = 1.0;
  state.banner = kind;
  state.bannerSub = TEAMS[team].name + ' ball';
  events.push({ type: 'restart', kind, team });
  // Place the ball and give it to the nearest player of that team.
  b.x = bx; b.y = by; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  const taker = nearestPlayer(state, team, bx, by, kind === 'GOAL KICK');
  b.owner = taker;
  b.lastTouch = team;
  b.lastTouchPlayer = taker;
  if (taker) { taker.x = bx; taker.y = by; taker.vx = 0; taker.vy = 0; }
  // Opponents must stand off the restart.
  for (const p of state.players) {
    if (p.team === team || p === taker) continue;
    const d = dist(p.x, p.y, bx, by);
    if (d < 80) {
      const a = angleTo(bx, by, p.x, p.y);
      p.x = bx + Math.cos(a) * 80; p.y = by + Math.sin(a) * 80;
      clampToPitch(p, PLAYER.radius);
    }
  }
  state.controlled = null;
  pickControlled(state, true);
}

function endMatch(state, events) {
  state.phase = PHASE_FULLTIME;
  state.phaseT = 0;
  const [h, a] = state.score;
  state.result = h > a ? 'win' : h < a ? 'lose' : 'draw';
  state.banner = h > a ? 'FULL TIME — YOU WIN!' : h < a ? 'FULL TIME — YOU LOSE' : 'FULL TIME — DRAW';
  state.bannerSub = `${TEAMS[0].name} ${h} : ${a} ${TEAMS[1].name}`;
  events.push({ type: 'fulltime', result: state.result, score: [...state.score] });
}

/** Advance the simulation one fixed step. Returns this step's events. */
export function stepWorld(state, input, dt) {
  const events = [];
  const b = state.ball;
  state.time += dt;

  // --- phase timers -------------------------------------------------------
  if (state.phase === PHASE_COUNTDOWN) {
    state.phaseT -= dt;
    if (state.phaseT <= 0) {
      state.phase = PHASE_PLAY; state.banner = ''; state.bannerSub = '';
      events.push({ type: 'whistle', long: false });
    }
  } else if (state.phase === PHASE_GOAL) {
    state.phaseT -= dt;
    state.goalFlash = Math.max(0, state.goalFlash - dt * 0.8);
    if (state.phaseT <= 0) {
      state.banner = '';
      if (state.goldenGoal && state.score[0] !== state.score[1]) {
        endMatch(state, events);
      } else {
        resetKickoff(state, 1 - state.scoreTeamLastScored, false);
      }
    }
  } else if (state.phase === PHASE_RESTART) {
    state.phaseT -= dt;
    if (state.phaseT <= 0) {
      state.phase = PHASE_PLAY; state.banner = ''; state.bannerSub = '';
    }
  }
  if (state.phase !== PHASE_PLAY) {
    // Frozen phases: only the ball drifting into the net keeps moving.
    if (state.phase === PHASE_GOAL) updateBallDrift(state, dt);
    return events;
  }

  // --- the clock ----------------------------------------------------------
  if (state.phase === PHASE_PLAY) {
    state.clockLeft -= dt;
    if (state.clockLeft <= 0) {
      // A cup tie cannot end level: a draw goes to 30 seconds of golden
      // goal — the next goal wins the cup outright.
      if (state.score[0] === state.score[1] && !state.goldenGoal) {
        state.goldenGoal = true;
        state.clockLeft = 30;
        resetKickoff(state, 0, false);
        state.banner = 'GOLDEN GOAL';
        state.bannerSub = 'Next goal wins the cup';
        state.phaseT = 1.6;
        events.push({ type: 'restart', kind: 'GOLDEN GOAL', team: 0 });
        return events;
      }
      state.clockLeft = 0;
      endMatch(state, events);
      return events;
    }
  }

  // --- possession time ----------------------------------------------------
  if (b.owner) state.stats.possession[b.owner.team] += dt;

  // --- AI decisions -------------------------------------------------------
  for (const p of state.players) {
    p.aiThink -= dt * state.diff.reaction;
    if (p.aiThink <= 0) {
      p.aiThink = AI.thinkEvery * (0.8 + state.rng.next() * 0.5);
      if (!p.isControlled) aiThink(state, p, dt);
    }
  }

  // --- movement -----------------------------------------------------------
  for (const p of state.players) {
    p.kickCd = Math.max(0, p.kickCd - dt);
    p.stealCd = Math.max(0, p.stealCd - dt);
    p.deflectCd = Math.max(0, p.deflectCd - dt);
    p.saveCd = Math.max(0, p.saveCd - dt);
    p.shootCd = Math.max(0, p.shootCd - dt);
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.recoverT = Math.max(0, p.recoverT - dt);
    // A slide tackle starts on the trigger, then carries the player forward.
    if (p.isControlled && input.tackle && p.tackleCd <= 0 && b.owner && b.owner.team !== p.team) {
      startLunge(state, p, b.x, b.y);
      events.push({ type: 'lunge', team: p.team, name: p.name, x: p.x, y: p.y });
    } else if (!p.isControlled && p.aiLunge && p.tackleCd <= 0 && b.owner && b.owner.team !== p.team) {
      startLunge(state, p, b.x, b.y);
      events.push({ type: 'lunge', team: p.team, name: p.name, x: p.x, y: p.y });
    }
    // Stamina: sprint drains, everything else regens.
    const wantSprint = p.isControlled
      ? (input.sprint && (input.mx !== 0 || input.my !== 0))
      : (p.role !== 'GK' && dist(p.x, p.y, p.aiTx, p.aiTy) > 120 && p.stamina > 30
        && ((b.owner && b.owner.team !== p.team) || (!b.owner && nearestPlayer(state, p.team, b.x, b.y, false) === p)));
    p.sprinting = wantSprint && p.stamina > 0;
    if (p.sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);

    const speed = PLAYER.walkSpeed * (b.owner === p ? PLAYER.dribbleFactor : 1)
      * (p.team === 1 ? state.diff.speed : 1)
      * (p.stamina < 20 ? 0.88 : 1)
      * (p.recoverT > 0 ? 0.55 : 1); // spent after a mistimed lunge
    if (p.lungeT > 0) {
      // Mid-lunge: committed to the line, too fast to turn.
      p.lungeT -= dt;
      p.vx = p.lungeDx * PLAYER.sprintSpeed * 1.85;
      p.vy = p.lungeDy * PLAYER.sprintSpeed * 1.85;
      p.face = Math.atan2(p.lungeDy, p.lungeDx);
      if (p.lungeT <= 0) p.recoverT = 0.6;
    } else if (p.isControlled) {
      const mx = input.mx || 0, my = input.my || 0;
      if (mx !== 0 || my !== 0) {
        const a = Math.atan2(my, mx);
        p.vx += Math.cos(a) * PLAYER.accel * dt;
        p.vy += Math.sin(a) * PLAYER.accel * dt;
        const sp = Math.hypot(p.vx, p.vy);
        const want = (p.sprinting ? PLAYER.sprintSpeed : speed);
        if (sp > want) { p.vx *= want / sp; p.vy *= want / sp; }
        p.face = angleLerp(p.face, a, clamp(dt * 12, 0, 1));
      } else {
        p.vx *= Math.pow(0.12, dt * 8); p.vy *= Math.pow(0.12, dt * 8);
      }
    } else {
      steerPlayer(p, p.aiTx, p.aiTy, speed, dt, p.sprinting);
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToPitch(p, PLAYER.radius);
    p.runPhase += dt * (4 + Math.hypot(p.vx, p.vy) / 60);
  }

  // --- player separation (no stacking) ------------------------------------
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i], c = state.players[j];
      const dx = c.x - a.x, dy = c.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        c.x += nx * push; c.y += ny * push;
      }
    }
  }

  // --- human actions ------------------------------------------------------
  const ctrl = state.controlled;
  if (ctrl && b.owner === ctrl && state.phase === PHASE_PLAY) {
    // Hold X (or the right mouse button) to charge a power shot; releasing
    // fires it. A quick tap still shoots at normal power, so the old
    // tap-to-shoot never breaks.
    if (input.shootHold && ctrl.kickCd <= 0) {
      ctrl.shotCharge = Math.min(1, ctrl.shotCharge + dt / 0.6);
    } else if (ctrl.shotCharge > 0 && ctrl.kickCd <= 0) {
      const power = ctrl.shotCharge;
      ctrl.shotCharge = 0;
      const gx = goalX(ctrl.team);
      const farPost = goalY() + (ctrl.y > goalY() ? -1 : 1) * (GOAL.mouth / 2 - 26);
      const ax = input.hasAim ? input.aimX : gx;
      const ay = input.hasAim ? input.aimY : farPost;
      doShoot(state, ctrl, ax, ay, events, power);
    } else if (input.shoot && ctrl.kickCd <= 0) {
      const gx = goalX(ctrl.team);
      const farPost = goalY() + (ctrl.y > goalY() ? -1 : 1) * (GOAL.mouth / 2 - 26);
      const ax = input.hasAim ? input.aimX : gx;
      const ay = input.hasAim ? input.aimY : farPost;
      doShoot(state, ctrl, ax, ay, events, 0);
    } else if (input.pass && ctrl.kickCd <= 0) {
      const ax = input.hasAim ? input.aimX : ctrl.x + Math.cos(ctrl.face) * 220;
      const ay = input.hasAim ? input.aimY : ctrl.y + Math.sin(ctrl.face) * 220;
      doPass(state, ctrl, ax, ay, events);
    }
    if (ctrl.kickCd > 0) ctrl.shotCharge = 0;
  }
  // A charge fizzles the moment the ball is lost.
  if (ctrl && b.owner !== ctrl) ctrl.shotCharge = 0;

  // --- AI carrier actions ---------------------------------------------------
  for (const p of state.players) {
    if (p.isControlled || p.role === 'GK') continue;
    if (b.owner === p && p.kickCd <= 0) {
      if (p.aiShoot) {
        const gx = goalX(p.team);
        const gy = goalY();
        const aimY = clamp(gy + (p.y > gy ? -1 : 1) * (GOAL.mouth / 2 - 30) + (state.rng.next() - 0.5) * 40,
          gy - GOAL.mouth / 2 + 10, gy + GOAL.mouth / 2 - 10);
        // Long-range efforts get a charged boot; close ones stay placed.
        const dGoal = dist(p.x, p.y, gx, gy);
        const power = dGoal > 300 ? 0.3 + state.rng.next() * 0.4 : 0;
        doShoot(state, p, gx, aimY, events, power);
        p.aiShoot = false;
        p.shootCd = 2.4; // one shot, then shape the next move instead of blasting again
      } else if (p.aiPass) {
        const gx = goalX(p.team);
        doPass(state, p, gx, goalY() + (state.rng.next() - 0.5) * 200, events);
        p.aiPass = false;
      }
    }
    // GK distribution: a caught ball goes out to a defender after a beat.
    if (p.role === 'GK' && b.owner === p && p.kickCd <= 0) {
      p.kickCd = 0.8; // think once, then distribute
      const mate = state.players.find((q) => q.team === p.team && q.role === 'DF');
      if (mate) doPass(state, p, mate.x, mate.y, events);
    }
  }

  // --- ball ---------------------------------------------------------------
  if (b.owner) {
    const o = b.owner;
    b.x = o.x + Math.cos(o.face) * 17;
    b.y = o.y + Math.sin(o.face) * 17;
    b.z = 0; b.vx = o.vx; b.vy = o.vy; b.vz = 0;
  } else {
    b.x += b.vx * dt; b.y += b.vy * dt;
    const damp = Math.exp(-BALL.friction * dt);
    b.vx *= damp; b.vy *= damp;
    if (Math.hypot(b.vx, b.vy) < BALL.stopSpeed) { b.vx = 0; b.vy = 0; }
    // Vertical: rise, fall, bounce.
    if (b.z > 0 || b.vz !== 0) {
      b.z += b.vz * dt;
      b.vz -= BALL.gravity * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 90) { b.vz = -b.vz * BALL.bounce; events.push({ type: 'bounce', x: b.x, y: b.y }); }
        else b.vz = 0;
      }
    }
    // Goal posts: small circles that ping the ball away.
    for (const gx of [PITCH.x, PITCH.x + PITCH.w]) {
      for (const py of [goalY() - GOAL.mouth / 2, goalY() + GOAL.mouth / 2]) {
        const d = dist(b.x, b.y, gx, py);
        if (d < BALL.radius + 5 && b.z < GOAL.barHeight) {
          const a = angleTo(gx, py, b.x, b.y);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(a) * Math.max(sp * 0.7, 120);
          b.vy = Math.sin(a) * Math.max(sp * 0.7, 120);
          b.x = gx + Math.cos(a) * (BALL.radius + 6);
          b.y = py + Math.sin(a) * (BALL.radius + 6);
          events.push({ type: 'post', x: b.x, y: b.y });
        }
      }
    }
    // Trapping and saves.
    let trapped = false;
    for (const p of state.players) {
      const d = dist(p.x, p.y, b.x, b.y);
      const speed = Math.hypot(b.vx, b.vy);
      if (p.role === 'GK' && d < AI.gkSaveRadius && b.z < GOAL.barHeight && p.saveCd <= 0) {
        // A keeper smothers a slow ball; a hard shot is parried away — or
        // beats him outright when he guesses wrong (gkSave = save chance).
        const towardOwnGoal = p.team === 0 ? b.vx < -80 : b.vx > 80;
        if (speed > 430 && towardOwnGoal) {
          if (state.rng.next() < state.diff.gkSave) {
            const a = angleTo(p.x, p.y, b.x, b.y) + (state.rng.next() - 0.5) * 1.2;
            b.vx = Math.cos(a) * 420; b.vy = Math.sin(a) * 420; b.vz = 130;
            b.lastTouch = p.team; b.lastTouchPlayer = p;
            state.stats.saves[p.team]++;
            events.push({ type: 'save', team: p.team, name: p.name, x: b.x, y: b.y });
            p.saveCd = 0.5;
          } else {
            // Beaten: the keeper dives the wrong way and the ball flies on.
            p.saveCd = 0.8;
            p.vx += (p.team === 0 ? -1 : 1) * 60;
          }
        } else {
          b.owner = p; b.lastTouch = p.team; b.lastTouchPlayer = p;
          b.vx = 0; b.vy = 0; b.vz = 0;
          state.stats.saves[p.team]++;
          events.push({ type: 'trap', team: p.team, x: b.x, y: b.y, gk: true });
          p.saveCd = 0.3;
        }
        trapped = true;
        break;
      }
      if (p.role !== 'GK' && d < PLAYER.trapRadius && b.z < 18) {
        if (speed < 300) {
          b.owner = p; b.lastTouch = p.team; b.lastTouchPlayer = p;
          b.vx = 0; b.vy = 0; b.vz = 0;
          if (b.lastTouchPlayer && state.stats.passesDone) {
            // A completed pass: the receiver is a team-mate of the passer.
          }
          events.push({ type: 'trap', team: p.team, x: b.x, y: b.y });
          trapped = true;
          break;
        } else if (p.deflectCd <= 0) {
          // A hard ball skids off a player instead of being trapped.
          const a = angleTo(p.x, p.y, b.x, b.y);
          b.vx = Math.cos(a) * speed * 0.35; b.vy = Math.sin(a) * speed * 0.35;
          p.deflectCd = 0.4;
        }
      }
    }
    void trapped;

    // Goals and out-of-bounds.
    const cy = goalY();
    const inMouth = Math.abs(b.y - cy) < GOAL.mouth / 2;
    if (b.x < PITCH.x - 4 && inMouth && b.z < GOAL.barHeight) {
      state.scoreTeamLastScored = 1; // away attacks left
      onGoal(state, 1, events);
      return events;
    }
    if (b.x > PITCH.x + PITCH.w + 4 && inMouth && b.z < GOAL.barHeight) {
      state.scoreTeamLastScored = 0; // home attacks right
      onGoal(state, 0, events);
      return events;
    }
    if (b.x < PITCH.x - 2 || b.x > PITCH.x + PITCH.w + 2
      || b.y < PITCH.y - 2 || b.y > PITCH.y + PITCH.h + 2) {
      // A ball over the bar still counts as out, not a goal.
      onOutOfBounds(state, events);
      return events;
    }
  }

  // --- tackles: a defender shoulder-to-shoulder with the carrier ----------
  if (b.owner) {
    const carrier = b.owner;
    for (const p of state.players) {
      if (p.team === carrier.team || p.role === 'GK' || p.stealCd > 0) continue;
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      // A lunging tackler reaches further and wins more often — the price
      // is the recovery beat afterwards if he misses.
      const reach = PLAYER.stealRadius * (p.lungeT > 0 ? 1.45 : 1);
      const chance = p.lungeT > 0 ? 0.55 : PLAYER.stealChance;
      if (d < reach) {
        const facing = Math.cos(angleTo(p.x, p.y, carrier.x, carrier.y) - p.face) > 0.2;
        if (facing && state.rng.next() < chance) {
          b.owner = p; b.lastTouch = p.team; b.lastTouchPlayer = p;
          b.vx = p.vx; b.vy = p.vy;
          state.stats.tackles[p.team]++;
          events.push({ type: 'tackle', team: p.team, name: p.name, x: p.x, y: p.y });
          p.stealCd = PLAYER.stealCooldown;
          break;
        }
        p.stealCd = PLAYER.stealCooldown * 0.5;
      }
    }
  }

  // --- control switching + crowd ------------------------------------------
  pickControlled(state, false);
  state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.35);
  return events;
}

/** During the goal celebration the ball just drifts into the net. */
function updateBallDrift(state, dt) {
  const b = state.ball;
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.vx *= Math.exp(-2.4 * dt); b.vy *= Math.exp(-2.4 * dt);
}

/** Start a fresh match from the menu. */
export function startMatch(state) {
  state.score = [0, 0];
  state.clockLeft = state.matchSeconds;
  state.stats = {
    shots: [0, 0], passes: [0, 0], passesDone: [0, 0],
    possession: [0, 0], saves: [0, 0], tackles: [0, 0],
    shotMap: [],
  };
  state.result = null;
  state.goldenGoal = false;
  state.scorers = [];
  state.lastScorer = null;
  state.crowdExcite = 0;
  state.goalFlash = 0;
  resetKickoff(state, 0, true);
  state.phase = PHASE_COUNTDOWN;
  state.phaseT = 1.2;
  state.banner = 'KICK-OFF';
  state.bannerSub = `${TEAMS[0].name} vs ${TEAMS[1].name}`;
}
