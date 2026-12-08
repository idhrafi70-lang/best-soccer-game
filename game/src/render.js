// render.js — all canvas drawing: stands and crowd, the marked pitch, the
// goals and nets, the players and the ball, the scoreboard and clock, the
// menus and the banners. Nothing here touches game state except to read it.
import { FIELD, PITCH, GOAL, TEAMS, PALETTE, FONT } from './config.js';
import { clamp, TAU } from './random.js';
import { PHASE_MENU, PHASE_FULLTIME, PHASE_GOAL, PHASE_RESTART, PHASE_COUNTDOWN } from './world.js';
import { drawCommentary } from './commentary.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_PLAY = 'play';
export const SCREEN_FULLTIME = 'fulltime';

const CX = PITCH.x + PITCH.w / 2;
const CY = PITCH.y + PITCH.h / 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStands(ctx, state) {
  ctx.fillStyle = PALETTE.stand;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Stand tiers: a darker band and a lighter walkway edge around the pitch.
  ctx.fillStyle = PALETTE.standEdge;
  ctx.fillRect(0, 0, FIELD.width, PITCH.y - 14);
  ctx.fillRect(0, PITCH.y + PITCH.h + 14, FIELD.width, FIELD.height - PITCH.y - PITCH.h - 14);
  ctx.fillRect(0, 0, PITCH.x - 14, FIELD.height);
  ctx.fillRect(PITCH.x + PITCH.w + 14, 0, FIELD.width - PITCH.x - PITCH.w - 14, FIELD.height);
  // The crowd: dots that bounce when the stadium erupts.
  const excite = state.crowdExcite;
  for (const fan of state.crowd) {
    const bounce = excite > 0
      ? Math.abs(Math.sin(state.time * 9 + fan.phase)) * 7 * excite
      : Math.sin(state.time * 1.4 + fan.phase) * 0.8;
    ctx.fillStyle = fan.color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y - bounce, fan.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
    ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
  }
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 3;
  // Boundary.
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle.
  ctx.beginPath(); ctx.moveTo(CX, PITCH.y); ctx.lineTo(CX, PITCH.y + PITCH.h); ctx.stroke();
  ctx.beginPath(); ctx.arc(CX, CY, 72, 0, TAU); ctx.stroke();
  ctx.fillStyle = PALETTE.line;
  ctx.beginPath(); ctx.arc(CX, CY, 4, 0, TAU); ctx.fill();
  // Penalty boxes, six-yard boxes and arcs, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 132), CY - 118, 132, 236);
    ctx.strokeRect(Math.min(x0, x0 + dir * 52), CY - 62, 52, 124);
    ctx.beginPath();
    ctx.arc(x0 + dir * 132, CY, 58, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95);
    ctx.stroke();
    // Penalty spot.
    ctx.beginPath(); ctx.arc(x0 + dir * 92, CY, 3.5, 0, TAU); ctx.fill();
    // Corner arcs.
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      ctx.beginPath(); ctx.arc(x0, cy, 14, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI); ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? -1 : 1;
    const gx = x0 + dir * GOAL.depth;
    // Net: translucent panel with a mesh.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(x0, gx), CY - GOAL.mouth / 2, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = PALETTE.net;
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.min(x0, gx) + (GOAL.depth / 5) * i, CY - GOAL.mouth / 2);
      ctx.lineTo(Math.min(x0, gx) + (GOAL.depth / 5) * i, CY + GOAL.mouth / 2);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.min(x0, gx), CY - GOAL.mouth / 2 + (GOAL.mouth / 8) * i);
      ctx.lineTo(Math.min(x0, gx) + GOAL.depth, CY - GOAL.mouth / 2 + (GOAL.mouth / 8) * i);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = PALETTE.post;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x0, CY - GOAL.mouth / 2); ctx.lineTo(x0, CY + GOAL.mouth / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, CY - GOAL.mouth / 2); ctx.lineTo(gx, CY - GOAL.mouth / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, CY + GOAL.mouth / 2); ctx.lineTo(gx, CY + GOAL.mouth / 2); ctx.stroke();
  }
}

function drawPlayer(ctx, state, p) {
  const team = TEAMS[p.team];
  const kit = p.role === 'GK' ? team.gkKit : team.kit;
  const bob = Math.sin(p.runPhase) * 1.5 * clamp(Math.hypot(p.vx, p.vy) / 240, 0, 1);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 12, 12, 4.5, 0, 0, TAU); ctx.fill();
  // Controlled-player ring + arrow.
  if (p.isControlled) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 20, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 30 - Math.sin(state.time * 5) * 3);
    ctx.lineTo(p.x - 6, p.y - 40 - Math.sin(state.time * 5) * 3);
    ctx.lineTo(p.x + 6, p.y - 40 - Math.sin(state.time * 5) * 3);
    ctx.closePath(); ctx.fill();
  }
  // Body: kit circle, trim ring, number.
  ctx.fillStyle = kit;
  ctx.beginPath(); ctx.arc(p.x, p.y + bob * 0.4, 13, 0, TAU); ctx.fill();
  ctx.strokeStyle = p.role === 'GK' ? '#222222' : team.kitTrim;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, p.y + bob * 0.4, 13, 0, TAU); ctx.stroke();
  // Facing tick.
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(p.x + Math.cos(p.face) * 8, p.y + bob * 0.4 + Math.sin(p.face) * 8);
  ctx.lineTo(p.x + Math.cos(p.face) * 14, p.y + bob * 0.4 + Math.sin(p.face) * 14);
  ctx.stroke();
  // Number.
  ctx.fillStyle = p.role === 'GK' ? '#222222' : '#ffffff';
  ctx.font = 'bold 11px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + bob * 0.4 + 0.5);
  ctx.textBaseline = 'alphabetic';
  // Name + stamina under the controlled player.
  if (p.isControlled) {
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(p.name.toUpperCase(), p.x, p.y + 32);
    const w = 44, h = 5;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(p.x - w / 2, p.y + 38, w, h);
    ctx.fillStyle = p.stamina > 30 ? '#7dff8a' : '#ffb347';
    ctx.fillRect(p.x - w / 2, p.y + 38, w * clamp(p.stamina / 100, 0, 1), h);
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  const speed = Math.hypot(b.vx, b.vy);
  // Motion trail when it travels fast.
  if (speed > 380) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Shadow shrinks and fades as the ball rises.
  const lift = clamp(b.z / 120, 0, 1);
  ctx.fillStyle = `rgba(0,0,0,${0.32 - lift * 0.2})`;
  ctx.beginPath(); ctx.ellipse(b.x, b.y + 7, 9 - lift * 3, 3.5 - lift * 1.2, 0, 0, TAU); ctx.fill();
  const by = b.y - b.z;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(b.x, by, 8, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(b.x, by, 8, 0, TAU); ctx.stroke();
  // Pentagon dots, spinning with travel.
  const spin = state.time * (2 + speed / 160);
  ctx.fillStyle = '#222222';
  for (let i = 0; i < 5; i++) {
    const a = spin + (i * TAU) / 5;
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 4.6, by + Math.sin(a) * 4.6, 1.7, 0, TAU); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(b.x, by, 1.8, 0, TAU); ctx.fill();
}

function drawScoreboard(ctx, state) {
  const w = 430, h = 52, x = (FIELD.width - w) / 2, y = 10;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = 'bold 22px ' + FONT;
  ctx.fillStyle = TEAMS[0].kitTrim;
  ctx.fillText(TEAMS[0].short, x + 62, y + 34);
  ctx.fillStyle = TEAMS[1].kitTrim;
  ctx.fillText(TEAMS[1].short, x + w - 62, y + 34);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 26px ' + FONT;
  ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, x + w / 2, y + 35);
  // The clock, under the score.
  ctx.font = 'bold 15px ' + FONT;
  ctx.fillStyle = state.clockLeft <= 10 && state.phase === 'play' ? '#ff8080' : PALETTE.muted;
}

/** Clock text drawn under the scoreboard (kept separate so tests can read it). */
export function clockText(state) {
  const s = Math.max(0, Math.ceil(state.clockLeft));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function drawClockUnder(ctx, state) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px ' + FONT;
  ctx.fillStyle = state.clockLeft <= 10 && state.phase === 'play' ? '#ff8080' : PALETTE.muted;
  ctx.fillText(clockText(state), FIELD.width / 2, 82);
}

function drawHints(ctx, state) {
  ctx.textAlign = 'left';
  ctx.font = '13px ' + FONT;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const diff = state.difficulty === 'pro' ? 'PRO' : 'FRIENDLY';
  ctx.fillText(`WASD move · SHIFT sprint · SPACE pass · X hold = power shot · C slide tackle · P pause · M mute · ${diff}`, 16, FIELD.height - 12);
  ctx.textAlign = 'right';
  ctx.fillText('STRIKER CUP', FIELD.width - 16, FIELD.height - 12);
}

/** Charged-shot arc: a gold ring that fills around the carrier while the
    human holds a power shot, so the charge is visible before it fires. */
function drawShotCharge(ctx, state) {
  const ctrl = state.controlled;
  if (!ctrl || !state.ball.owner || state.ball.owner !== ctrl) return;
  const charge = ctrl.shotCharge || 0;
  if (charge <= 0) return;
  ctx.strokeStyle = 'rgba(255,210,63,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(ctrl.x, ctrl.y, 24, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(ctrl.x, ctrl.y, 24, -Math.PI / 2, -Math.PI / 2 + charge * TAU); ctx.stroke();
  if (charge > 0.85) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 13px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('MAX POWER', ctrl.x, ctrl.y - 34);
  }
}

function drawTouchButtons(ctx, state) {
  if (!state.showTouch) return;
  const btns = [
    { id: 'pass', label: 'PASS', x: FIELD.width - 250, y: FIELD.height - 96, w: 100, h: 52 },
    { id: 'shoot', label: 'SHOOT', x: FIELD.width - 138, y: FIELD.height - 96, w: 100, h: 52 },
    { id: 'sprint', label: 'SPRINT', x: FIELD.width - 250, y: FIELD.height - 152, w: 100, h: 44 },
  ];
  ctx.textAlign = 'center';
  for (const b of btns) {
    ctx.fillStyle = 'rgba(8,20,12,0.7)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 6);
  }
  state.touchButtonRects = btns;
}

function drawBanner(ctx, state) {
  if (!state.banner) return;
  const big = state.phase === PHASE_GOAL;
  ctx.textAlign = 'center';
  ctx.font = `bold ${big ? 84 : 54}px ` + FONT;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(state.banner, CX + 3, CY + 4);
  ctx.fillStyle = big ? PALETTE.banner : PALETTE.text;
  ctx.fillText(state.banner, CX, CY);
  if (state.bannerSub) {
    ctx.font = 'bold 24px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(state.bannerSub, CX, CY + 44);
  }
}

function drawMenu(ctx, state) {
  ctx.fillStyle = 'rgba(6,16,10,0.72)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = 'bold 78px ' + FONT;
  ctx.fillText('STRIKER CUP', FIELD.width / 2, 168);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 24px ' + FONT;
  ctx.fillText('5-a-side arcade soccer — pass, press, shoot, win the cup.', FIELD.width / 2, 212);
  // The fixture.
  ctx.font = 'bold 30px ' + FONT;
  ctx.fillStyle = TEAMS[0].kitTrim;
  ctx.fillText('AZURE FC', FIELD.width / 2 - 170, 272);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('vs', FIELD.width / 2, 272);
  ctx.fillStyle = TEAMS[1].kitTrim;
  ctx.fillText('CRIMSON FC', FIELD.width / 2 + 170, 272);
  ctx.font = '16px ' + FONT;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('2-minute match · first to the final whistle wins', FIELD.width / 2, 304);
  // Difficulty buttons.
  const btns = [
    { id: 'friendly', label: 'FRIENDLY — relaxed', x: FIELD.width / 2 - 270, y: 340, w: 250, h: 52 },
    { id: 'pro', label: 'PRO — sharp pressing', x: FIELD.width / 2 + 20, y: 340, w: 250, h: 52 },
  ];
  for (const b of btns) {
    const active = state.difficulty === b.id;
    ctx.fillStyle = active ? 'rgba(255,210,63,0.9)' : 'rgba(255,255,255,0.10)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
    ctx.fillStyle = active ? '#1a1a1a' : PALETTE.text;
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 33);
  }
  state.menuButtonRects = btns;
  // Kick-off button.
  const kx = FIELD.width / 2 - 130, ky = 424, kw = 260, kh = 60;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, kx, ky, kw, kh, 14); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 26px ' + FONT;
  ctx.fillText('KICK OFF', FIELD.width / 2, ky + 40);
  state.kickoffButtonRect = { x: kx, y: ky, w: kw, h: kh };
  // Controls.
  ctx.fillStyle = PALETTE.text;
  ctx.font = '17px ' + FONT;
  ctx.fillText('WASD / arrows — move    SHIFT — sprint    SPACE — pass    X or click — shoot', FIELD.width / 2, 528);
  ctx.fillText('Hold X — power shot    C — slide tackle    Mouse aim: pass and shoot go where you point.', FIELD.width / 2, 556);
  ctx.fillText('P — pause    M — mute', FIELD.width / 2, 580);
  if (state.best) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText(state.best, FIELD.width / 2, 614);
  }
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(6,16,10,0.78)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  const title = state.result === 'win' ? 'YOU WIN THE MATCH!' : state.result === 'lose' ? 'CRIMSON TAKE IT' : 'IT ENDS LEVEL';
  ctx.fillStyle = state.result === 'win' ? PALETTE.gold : PALETTE.text;
  ctx.font = 'bold 56px ' + FONT;
  ctx.fillText(title, FIELD.width / 2, 150);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 40px ' + FONT;
  ctx.fillText(`${TEAMS[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${TEAMS[1].name}`, FIELD.width / 2, 214);
  // Stats table.
  const s = state.stats;
  const possTotal = Math.max(1, s.possession[0] + s.possession[1]);
  const rows = [
    ['Shots', s.shots[0], s.shots[1]],
    ['Passes', s.passes[0], s.passes[1]],
    ['Possession', Math.round((s.possession[0] / possTotal) * 100) + '%', Math.round((s.possession[1] / possTotal) * 100) + '%'],
    ['Saves', s.saves[0], s.saves[1]],
    ['Tackles', s.tackles[0], s.tackles[1]],
  ];
  ctx.font = 'bold 20px ' + FONT;
  let y = 288;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('AZURE', FIELD.width / 2 - 150, y);
  ctx.fillText('CRIMSON', FIELD.width / 2 + 150, y);
  y += 34;
  for (const [label, h, a] of rows) {
    ctx.fillStyle = PALETTE.text;
    ctx.font = '20px ' + FONT;
    ctx.fillText(label, FIELD.width / 2, y);
    ctx.font = 'bold 20px ' + FONT;
    ctx.fillText(String(h), FIELD.width / 2 - 150, y);
    ctx.fillText(String(a), FIELD.width / 2 + 150, y);
    y += 32;
  }
  // Play again.
  const kx = FIELD.width / 2 - 140, ky = y + 26, kw = 280, kh = 56;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, kx, ky, kw, kh, 14); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 24px ' + FONT;
  ctx.fillText('PLAY AGAIN  (R)', FIELD.width / 2, ky + 37);
  state.againButtonRect = { x: kx, y: ky, w: kw, h: kh };
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '16px ' + FONT;
  ctx.fillText('Press R or click PLAY AGAIN for a rematch.', FIELD.width / 2, ky + kh + 30);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,16,10,0.6)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 54px ' + FONT;
  ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2);
  ctx.font = '18px ' + FONT;
  ctx.fillText('Press P to resume', FIELD.width / 2, FIELD.height / 2 + 40);
}

/** Draw the whole frame for the current phase. */
export function render(ctx, state, screen) {
  ctx.clearRect(0, 0, FIELD.width, FIELD.height);
  drawStands(ctx, state);
  drawPitch(ctx);
  drawGoals(ctx);
  // Players, sorted so lower ones draw on top.
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  if (screen === SCREEN_MENU || state.phase === PHASE_MENU) {
    drawMenu(ctx, state);
  } else {
    drawScoreboard(ctx, state);
    drawClockUnder(ctx, state);
    drawShotCharge(ctx, state);
    drawCommentary(ctx, state);
    drawHints(ctx, state);
    drawTouchButtons(ctx, state);
    // The full-time screen has its own title; the banner would collide with it.
    if (state.phase !== PHASE_FULLTIME) drawBanner(ctx, state);
    if (state.phase === PHASE_FULLTIME) drawFulltime(ctx, state);
    else if (screen === 'paused') drawPaused(ctx);
  }
}
