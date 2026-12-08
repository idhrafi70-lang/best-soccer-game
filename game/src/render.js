// render.js — all canvas drawing: stands and crowd, the marked pitch, the
// goals and nets, the players and the ball, the scoreboard and clock, the
// menus and the banners. Nothing here touches game state except to read it.
import { FIELD, PITCH, GOAL, TEAMS, PALETTE, FONT, FORMATIONS } from './config.js';
import { clamp, TAU } from './random.js';
import { PHASE_MENU, PHASE_PLAY, PHASE_FULLTIME, PHASE_GOAL, PHASE_RESTART, PHASE_COUNTDOWN } from './world.js';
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

/** Fixed grass speckles, so the pitch texture is identical every frame. */
const SPECKLES = (() => {
  let s = 20261208;
  const next = () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [];
  for (let i = 0; i < 260; i++) {
    out.push({
      x: PITCH.x + next() * PITCH.w, y: PITCH.y + next() * PITCH.h,
      r: 0.8 + next() * 1.8, light: next() < 0.5,
    });
  }
  return out;
})();

/** A little shield crest for a team, drawn on the menu and full-time cards. */
function drawCrest(ctx, x, y, size, team) {
  const w = size, h = size * 1.15;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h / 2);
  ctx.lineTo(x + w / 2, y - h / 2);
  ctx.lineTo(x + w / 2, y + h * 0.12);
  ctx.quadraticCurveTo(x + w / 2, y + h / 2, x, y + h / 2);
  ctx.quadraticCurveTo(x - w / 2, y + h / 2, x - w / 2, y + h * 0.12);
  ctx.closePath();
  ctx.fillStyle = team.kit;
  ctx.fill();
  ctx.strokeStyle = team.kitTrim;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(size * 0.42)}px ` + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(team.short, x, y - size * 0.02);
  ctx.textBaseline = 'alphabetic';
}

/** LED ad boards ringing the pitch, top and bottom. */
function drawAdBoards(ctx) {
  const boards = ['STRIKER CUP', 'AZURE FC', 'TOP CORNER', 'CRIMSON FC', 'MAKE.FUN', 'STRIKER CUP'];
  const colors = [PALETTE.adBoardA, PALETTE.adBoardB, PALETTE.adBoardC];
  const segW = PITCH.w / boards.length;
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px ' + FONT;
  for (const y of [PITCH.y - 13, PITCH.y + PITCH.h + 1]) {
    for (let i = 0; i < boards.length; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(PITCH.x + segW * i + 1, y, segW - 2, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(boards[i], PITCH.x + segW * (i + 0.5), y + 9);
    }
  }
}

/** Corner flags at the four corners of the pitch. */
function drawCornerFlags(ctx) {
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 1.5;
  for (const cx of [PITCH.x, PITCH.x + PITCH.w]) {
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      const dir = cx === PITCH.x ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 16); ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 16);
      ctx.lineTo(cx + dir * 11, cy - 13);
      ctx.lineTo(cx, cy - 10);
      ctx.closePath(); ctx.fill();
    }
  }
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
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(fan.x, fan.y - bounce, fan.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floodlight glow from the four corners, so the stadium reads as lit.
  for (const [gx, gy] of [[0, 0], [FIELD.width, 0], [0, FIELD.height], [FIELD.width, FIELD.height]]) {
    const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, 320);
    grad.addColorStop(0, 'rgba(255,250,220,0.10)');
    grad.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(gx === 0 ? 0 : FIELD.width - 320, gy === 0 ? 0 : FIELD.height - 320, 320, 320);
  }
  // Stand tiers: faint row lines so the crowd sits in a stadium, and a
  // home/away banner down each side stand.
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let y = 18; y < PITCH.y - 18; y += 14) {
    ctx.beginPath(); ctx.moveTo(8, y); ctx.lineTo(FIELD.width - 8, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, FIELD.height - y); ctx.lineTo(FIELD.width - 8, FIELD.height - y); ctx.stroke();
  }
  ctx.font = 'bold 15px ' + FONT;
  ctx.textAlign = 'center';
  for (const [x, label, color] of [[42, 'AZURE FC', TEAMS[0].kitTrim], [FIELD.width - 42, 'CRIMSON FC', TEAMS[1].kitTrim]]) {
    ctx.save();
    ctx.translate(x, FIELD.height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.fillText(label.split('').join(' '), 0, 5);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  drawAdBoards(ctx);
  drawCornerFlags(ctx);
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
    ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
  }
  // Grass grain: fixed speckles so the surface reads as turf, not flat paint.
  for (const s of SPECKLES) {
    ctx.fillStyle = s.light ? PALETTE.speckleLight : PALETTE.speckleDark;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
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
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.font = 'bold 17px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('STRIKER CUP', CX, CY + 96);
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
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 16, 16, 6, 0, 0, TAU); ctx.fill();
  // Controlled-player ring + arrow.
  if (p.isControlled) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 27, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 38 - Math.sin(state.time * 5) * 3);
    ctx.lineTo(p.x - 7, p.y - 49 - Math.sin(state.time * 5) * 3);
    ctx.lineTo(p.x + 7, p.y - 49 - Math.sin(state.time * 5) * 3);
    ctx.closePath(); ctx.fill();
  }
  // Legs: two boots that swing with the run cycle, trailing behind the body.
  const speed = Math.hypot(p.vx, p.vy);
  const runK = clamp(speed / 240, 0, 1);
  const swing = Math.sin(p.runPhase) * 7 * runK;
  const px = Math.cos(p.face), py = Math.sin(p.face);
  const nx = -py, ny = px; // sideways axis
  ctx.fillStyle = '#1d1d1d';
  for (const side of [-1, 1]) {
    const along = -11 + (side < 0 ? swing : -swing);
    ctx.beginPath();
    ctx.ellipse(p.x + px * along + nx * side * 7, p.y + bob * 0.4 + py * along + ny * side * 7, 4.6, 3.2, p.face, 0, TAU);
    ctx.fill();
  }
  // Body: kit circle with a shorts-coloured lower half, so the kit reads
  // as a shirt and shorts instead of a flat coloured disc.
  const by = p.y + bob * 0.4;
  ctx.fillStyle = kit;
  ctx.beginPath(); ctx.arc(p.x, by, 18, 0, TAU); ctx.fill();
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.moveTo(p.x + 18, by);
  ctx.arc(p.x, by, 18, 0, Math.PI, false);
  ctx.closePath(); ctx.fill();
  // Shoulder stripes in the trim colour.
  ctx.strokeStyle = team.kitTrim;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, by, 14, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  ctx.strokeStyle = p.role === 'GK' ? '#222222' : team.kitTrim;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, by, 18, 0, TAU); ctx.stroke();
  // Head: a skin dot with a hair cap, pushed toward the facing direction.
  ctx.fillStyle = PALETTE.skin;
  ctx.beginPath(); ctx.arc(p.x + px * 6, by + py * 6, 7, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.hair;
  ctx.beginPath(); ctx.arc(p.x + px * 6, by + py * 6, 7, Math.PI + p.face - 1.1, Math.PI + p.face + 1.1); ctx.fill();
  // Number, kept on the shirt so the player still reads at a glance.
  ctx.fillStyle = p.role === 'GK' ? '#222222' : '#ffffff';
  ctx.font = 'bold 10px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x - px * 4, by - py * 4 + 0.5);
  ctx.textBaseline = 'alphabetic';
  // Broadcast name label under every player; the controlled player also
  // gets a stamina bar.
  ctx.font = 'bold 11px ' + FONT;
  ctx.textAlign = 'center';
  const label = p.name.toUpperCase();
  const lw = ctx.measureText(label).width + 10;
  ctx.fillStyle = 'rgba(6,18,10,0.55)';
  roundRect(ctx, p.x - lw / 2, p.y + 20, lw, 15, 4); ctx.fill();
  ctx.fillStyle = p.isControlled ? '#ffd23f' : 'rgba(255,255,255,0.92)';
  ctx.fillText(label, p.x, p.y + 31);
  if (p.isControlled) {
    const w = 48, h = 5;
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
  ctx.beginPath(); ctx.arc(b.x, by, 10, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(b.x, by, 10, 0, TAU); ctx.stroke();
  // Pentagon dots, spinning with travel.
  const spin = state.time * (2 + speed / 160);
  ctx.fillStyle = '#222222';
  for (let i = 0; i < 5; i++) {
    const a = spin + (i * TAU) / 5;
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 5.8, by + Math.sin(a) * 5.8, 2.1, 0, TAU); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(b.x, by, 1.8, 0, TAU); ctx.fill();
}

/** Expected goals from shot positions: closer and more central = likelier. */
export function expectedGoals(state) {
  const xg = [0, 0];
  for (const sh of state.stats.shotMap) {
    const gx = sh.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
    const d = Math.hypot(gx - sh.x, CY - sh.y);
    const angle = Math.atan2(GOAL.mouth / 2, Math.max(40, Math.abs(gx - sh.x)));
    xg[sh.team] += clamp(0.55 * Math.exp(-d / 300) * (0.35 + angle), 0.01, 0.75);
  }
  return xg;
}

function drawScoreboard(ctx, state) {
  const w = 560, h = 76, x = (FIELD.width - w) / 2, y = 6;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = state.goalFlash > 0 ? PALETTE.gold : PALETTE.panelEdge;
  ctx.lineWidth = state.goalFlash > 0 ? 2.5 : 1.5;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
  ctx.textAlign = 'center';
  for (const [tx, team] of [[x + 30, TEAMS[0]], [x + w - 30, TEAMS[1]]]) {
    ctx.fillStyle = team.kit;
    roundRect(ctx, tx - 16, y + 10, 32, 26, 5); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px ' + FONT;
    ctx.fillText(team.short, tx, y + 28);
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 30px ' + FONT;
  ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, x + w / 2, y + 34);
  ctx.font = 'bold 16px ' + FONT;
  ctx.fillStyle = state.goldenGoal ? PALETTE.gold
    : state.clockLeft <= 10 && state.phase === 'play' ? '#ff8080' : PALETTE.muted;
  ctx.fillText((state.goldenGoal ? 'GOLDEN GOAL  ' : '') + clockText(state), x + w / 2 + 128, y + 32);
  // Live broadcast strip: shots, expected goals and possession so far.
  const xg = expectedGoals(state);
  const poss = Math.max(1, state.stats.possession[0] + state.stats.possession[1]);
  const possH = Math.round((state.stats.possession[0] / poss) * 100);
  ctx.font = 'bold 14px ' + FONT;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(
    `SHOTS ${state.stats.shots[0]}–${state.stats.shots[1]}   ·   xG ${xg[0].toFixed(1)}–${xg[1].toFixed(1)}   ·   POSSESSION ${possH}%–${100 - possH}%`,
    x + w / 2, y + 62);
}

/** Clock text drawn under the scoreboard (kept separate so tests can read it). */
export function clockText(state) {
  const s = Math.max(0, Math.ceil(state.clockLeft));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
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

/** Mouse-aim guide: a dotted line from the ball carrier to the aim point,
    a reticle at the aim, and a ring under the team-mate the pass would pick. */
function drawAimGuide(ctx, state) {
  if (state.phase !== PHASE_PLAY) return;
  const ctrl = state.controlled;
  const aim = state.aim;
  if (!ctrl || !aim || !state.ball.owner || state.ball.owner !== ctrl) return;
  if (Date.now() - aim.at > 4000) return;
  const dx = aim.x - ctrl.x, dy = aim.y - ctrl.y;
  const d = Math.hypot(dx, dy);
  if (d < 30) return;
  // Dotted aim line.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 9]);
  ctx.beginPath(); ctx.moveTo(ctrl.x, ctrl.y); ctx.lineTo(aim.x, aim.y); ctx.stroke();
  ctx.setLineDash([]);
  // Reticle at the aim point.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(aim.x, aim.y, 10, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.arc(aim.x, aim.y, 2.5, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  // Pass-target ring: the team-mate most in line with the aim.
  let best = null, bestAlign = 0.55;
  for (const m of state.players) {
    if (m.team !== ctrl.team || m === ctrl) continue;
    const a = Math.atan2(m.y - ctrl.y, m.x - ctrl.x);
    const align = Math.cos(a - Math.atan2(dy, dx));
    if (align > bestAlign) { bestAlign = align; best = m; }
  }
  if (best) {
    ctx.strokeStyle = 'rgba(125,255,138,0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(best.x, best.y, 25, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Broadcast lower-third during the goal celebration: who scored, and when. */
function drawGoalLowerThird(ctx, state) {
  if (state.phase !== PHASE_GOAL || !state.lastScorer) return;
  const s = state.lastScorer;
  const mins = Math.floor(s.minute / 60);
  const secs = String(Math.floor(s.minute % 60)).padStart(2, '0');
  const team = TEAMS[s.team];
  const label = `GOAL  ·  ${s.name.toUpperCase()}  #${s.num}  ·  ${mins}:${secs}`;
  ctx.font = 'bold 22px ' + FONT;
  const w = ctx.measureText(label).width + 56;
  const x = (FIELD.width - w) / 2, y = FIELD.height - 108;
  ctx.fillStyle = 'rgba(8,20,12,0.85)';
  roundRect(ctx, x, y, w, 44, 8); ctx.fill();
  ctx.fillStyle = team.kit;
  ctx.fillRect(x, y, 8, 44);
  ctx.fillStyle = PALETTE.gold;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 22, y + 30);
  ctx.textAlign = 'center';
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
  ctx.beginPath(); ctx.arc(ctrl.x, ctrl.y, 31, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(ctrl.x, ctrl.y, 31, -Math.PI / 2, -Math.PI / 2 + charge * TAU); ctx.stroke();
  if (charge > 0.85) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 13px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('MAX POWER', ctrl.x, ctrl.y - 42);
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
  if (big) {
    // Radial celebration flash: bright centre, darkened edges.
    const flash = ctx.createRadialGradient(CX, CY, 60, CX, CY, 620);
    flash.addColorStop(0, 'rgba(255,230,140,0.20)');
    flash.addColorStop(0.55, 'rgba(255,210,63,0.05)');
    flash.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = flash;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  }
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
  ctx.fillStyle = 'rgba(6,16,10,0.66)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = 'rgba(7,18,11,0.88)';
  roundRect(ctx, FIELD.width / 2 - 480, 56, 960, 592, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,63,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, FIELD.width / 2 - 480, 56, 960, 592, 18); ctx.stroke();
  ctx.textAlign = 'center';
  const titleGrad = ctx.createLinearGradient(0, 84, 0, 140);
  titleGrad.addColorStop(0, '#ffe98a');
  titleGrad.addColorStop(0.55, '#ffd23f');
  titleGrad.addColorStop(1, '#d99a16');
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.font = 'bold 72px ' + FONT;
  ctx.fillText('STRIKER CUP', FIELD.width / 2 + 3, 141);
  ctx.fillStyle = titleGrad;
  ctx.fillText('STRIKER CUP', FIELD.width / 2, 138);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 23px ' + FONT;
  ctx.fillText('5-a-side arcade soccer — pass, press, shoot, win the cup.', FIELD.width / 2, 178);
  drawCrest(ctx, FIELD.width / 2 - 305, 232, 56, TEAMS[0]);
  drawCrest(ctx, FIELD.width / 2 + 305, 232, 56, TEAMS[1]);
  ctx.font = 'bold 30px ' + FONT;
  ctx.fillStyle = TEAMS[0].kitTrim;
  ctx.fillText('AZURE FC', FIELD.width / 2 - 155, 242);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('vs', FIELD.width / 2, 242);
  ctx.fillStyle = TEAMS[1].kitTrim;
  ctx.fillText('CRIMSON FC', FIELD.width / 2 + 155, 242);
  ctx.font = '16px ' + FONT;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('2-minute match · level at the whistle? Golden goal decides the cup.', FIELD.width / 2, 278);
  // Difficulty buttons.
  const btns = [
    { id: 'friendly', label: 'FRIENDLY — relaxed', x: FIELD.width / 2 - 270, y: 298, w: 250, h: 48 },
    { id: 'pro', label: 'PRO — sharp pressing', x: FIELD.width / 2 + 20, y: 298, w: 250, h: 48 },
  ];
  for (const b of btns) {
    const active = state.difficulty === b.id;
    ctx.fillStyle = active ? 'rgba(255,210,63,0.92)' : 'rgba(255,255,255,0.10)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = active ? '#ffd23f' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
    ctx.fillStyle = active ? '#1a1a1a' : PALETTE.text;
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 30);
  }
  state.menuButtonRects = btns;
  // Formation picker: three home shapes, each with its mini pitch diagram.
  ctx.font = 'bold 14px ' + FONT;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('YOUR FORMATION', FIELD.width / 2, 374);
  const shapes = Object.entries(FORMATIONS);
  const fw = 196, gap = 18, fx0 = FIELD.width / 2 - (fw * 3 + gap * 2) / 2;
  state.formationButtonRects = shapes.map(([id, shape], i) => {
    const bx = fx0 + i * (fw + gap), by = 386;
    const active = (state.formation || 'balanced') === id;
    ctx.fillStyle = active ? 'rgba(47,127,224,0.85)' : 'rgba(255,255,255,0.08)';
    roundRect(ctx, bx, by, fw, 66, 12); ctx.fill();
    ctx.strokeStyle = active ? '#7ec8ff' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    roundRect(ctx, bx, by, fw, 66, 12); ctx.stroke();
    // Mini pitch with the four outfield dots + keeper.
    const mx = bx + 14, my = by + 10, mw = 62, mh = 46;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx, my, mw, mh);
    ctx.beginPath(); ctx.moveTo(mx + mw / 2, my); ctx.lineTo(mx + mw / 2, my + mh); ctx.stroke();
    const dot = (px, py, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx + ((px - PITCH.x) / PITCH.w) * mw, my + ((py - PITCH.y) / PITCH.h) * mh, 4, 0, TAU);
      ctx.fill();
    };
    dot(150, 360, '#ffd23f');
    for (const [ax, ay] of shape.anchors) dot(ax, ay, '#ffffff');
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 15px ' + FONT;
    ctx.textAlign = 'left';
    const words = shape.label.split(' ');
    ctx.fillText(words[0], bx + 88, by + 30);
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillStyle = active ? '#d8ecff' : PALETTE.muted;
    ctx.fillText(words.slice(1).join(' '), bx + 88, by + 50);
    ctx.textAlign = 'center';
    return { id, x: bx, y: by, w: fw, h: 66 };
  });
  // Kick-off button.
  const kx = FIELD.width / 2 - 140, ky = 470, kw = 280, kh = 58;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, kx, ky, kw, kh, 14); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 26px ' + FONT;
  ctx.fillText('KICK OFF', FIELD.width / 2, ky + 39);
  state.kickoffButtonRect = { x: kx, y: ky, w: kw, h: kh };
  ctx.fillStyle = PALETTE.text;
  ctx.font = '16px ' + FONT;
  ctx.fillText('WASD / arrows — move    SHIFT — sprint    SPACE — pass    X or click — shoot', FIELD.width / 2, 562);
  ctx.fillText('Hold X — power shot    C — slide tackle    1/2 difficulty    3/4/5 formation', FIELD.width / 2, 588);
  ctx.fillText('Mouse aim: pass and shoot go where you point.    P — pause    M — mute', FIELD.width / 2, 614);
  if (state.best) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText(state.best, FIELD.width / 2, 638);
  }
}

/** Top scorer of the match, for the Man of the Match line. */
function manOfTheMatch(state) {
  const goals = {};
  for (const s of state.scorers) goals[s.name] = (goals[s.name] || 0) + 1;
  let best = null, bestN = 0;
  for (const s of state.scorers) {
    if (goals[s.name] > bestN) { bestN = goals[s.name]; best = s; }
  }
  return best ? { name: best.name, num: best.num, team: best.team, goals: bestN } : null;
}

/** Mini-pitch shot map: every shot of the match, gold dots for goals. */
function drawShotMap(ctx, state, x, y, w, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
  // Mini pitch markings.
  const sx = (px) => x + ((px - PITCH.x) / PITCH.w) * w;
  const sy = (py) => y + ((py - PITCH.y) / PITCH.h) * h;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.moveTo(sx(PITCH.x + PITCH.w / 2), y); ctx.lineTo(sx(PITCH.x + PITCH.w / 2), y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(sx(PITCH.x + PITCH.w / 2), y + h / 2, h * 0.16, 0, TAU); ctx.stroke();
  ctx.strokeRect(sx(PITCH.x), sy(CY - 118), (132 / PITCH.w) * w, (236 / PITCH.h) * h);
  ctx.strokeRect(sx(PITCH.x + PITCH.w) - (132 / PITCH.w) * w, sy(CY - 118), (132 / PITCH.w) * w, (236 / PITCH.h) * h);
  for (const sh of state.stats.shotMap) {
    ctx.fillStyle = sh.scored ? PALETTE.gold : (sh.team === 0 ? '#7ec8ff' : '#ff9d9d');
    ctx.beginPath(); ctx.arc(sx(sh.x), sy(sh.y), sh.scored ? 6 : 4, 0, TAU); ctx.fill();
    if (sh.scored) {
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx(sh.x), sy(sh.y), 6, 0, TAU); ctx.stroke();
    }
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '14px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('SHOT MAP', x, y - 8);
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(x + 82, y - 13, 4, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('goal', x + 90, y - 8);
}

/** Goal timeline: a bar of the whole match with a marker per goal. */
function drawGoalTimeline(ctx, state, x, y, w) {
  ctx.fillStyle = PALETTE.muted;
  ctx.font = 'bold 14px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('GOALS', x, y - 8);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(x, y, w, 4);
  const total = Math.max(1, state.matchSeconds + (state.goldenGoal ? 30 : 0));
  let lastLabelX = -100;
  for (const g of state.scorers) {
    const gx = x + (g.minute / total) * w;
    ctx.fillStyle = TEAMS[g.team].kit;
    ctx.beginPath(); ctx.arc(gx, y + 2, 7, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(gx, y + 2, 7, 0, TAU); ctx.stroke();
    // Only label markers spaced far enough apart to stay readable.
    if (gx - lastLabelX >= 52) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = '12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.floor(g.minute / 60)}:${String(Math.floor(g.minute % 60)).padStart(2, '0')}`, gx, y + 24);
      lastLabelX = gx;
    }
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '12px ' + FONT;
  ctx.textAlign = 'left';
  if (!state.scorers.length || state.scorers[0].minute > 12) ctx.fillText('0:00', x, y + 24);
  ctx.textAlign = 'right';
  const lastGoal = state.scorers[state.scorers.length - 1];
  if (!lastGoal || total - lastGoal.minute > 14) {
    ctx.fillText(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`, x + w, y + 24);
  }
  ctx.textAlign = 'center';
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(6,16,10,0.82)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = 'rgba(7,18,11,0.92)';
  roundRect(ctx, 70, 52, FIELD.width - 140, 596, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,63,0.3)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 70, 52, FIELD.width - 140, 596, 18); ctx.stroke();
  ctx.textAlign = 'center';
  const title = state.goldenGoal && state.result !== 'draw'
    ? (state.result === 'win' ? 'GOLDEN GOAL — YOU WIN THE CUP!' : 'GOLDEN GOAL — CRIMSON WIN')
    : state.result === 'win' ? 'YOU WIN THE CUP!' : state.result === 'lose' ? 'CRIMSON TAKE IT' : 'IT ENDS LEVEL';
  ctx.fillStyle = state.result === 'win' ? PALETTE.gold : PALETTE.text;
  ctx.font = 'bold 52px ' + FONT;
  ctx.fillText(title, FIELD.width / 2, 118);
  drawCrest(ctx, FIELD.width / 2 - 330, 172, 50, TEAMS[0]);
  drawCrest(ctx, FIELD.width / 2 + 330, 172, 50, TEAMS[1]);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 38px ' + FONT;
  ctx.fillText(`${TEAMS[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${TEAMS[1].name}`, FIELD.width / 2, 184);
  // Left column: stats as head-to-head comparison bars.
  const s = state.stats;
  const possTotal = Math.max(1, s.possession[0] + s.possession[1]);
  const xg = expectedGoals(state);
  const rows = [
    ['Shots', s.shots[0], s.shots[1]],
    ['xG', +xg[0].toFixed(1), +xg[1].toFixed(1)],
    ['Passes', s.passes[0], s.passes[1]],
    ['Possession', Math.round((s.possession[0] / possTotal) * 100), Math.round((s.possession[1] / possTotal) * 100), '%'],
    ['Saves', s.saves[0], s.saves[1]],
    ['Tackles', s.tackles[0], s.tackles[1]],
  ];
  const colX = 320;
  ctx.font = 'bold 19px ' + FONT;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('AZURE', colX - 150, 246);
  ctx.fillText('CRIMSON', colX + 150, 246);
  let y = 278;
  for (const [label, h, a, suffix] of rows) {
    const unit = suffix === '%' ? 100 : Math.max(h, a, 1);
    const hw = (h / unit) * 76, aw = (a / unit) * 76;
    ctx.fillStyle = TEAMS[0].kit;
    ctx.fillRect(colX - 62 - hw, y - 12, hw, 13);
    ctx.fillStyle = TEAMS[1].kit;
    ctx.fillRect(colX + 62, y - 12, aw, 13);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '19px ' + FONT;
    ctx.fillText(label, colX, y);
    ctx.font = 'bold 19px ' + FONT;
    ctx.fillText(String(h) + (suffix || ''), colX - 150, y);
    ctx.fillText(String(a) + (suffix || ''), colX + 150, y);
    y += 27;
  }
  // Scorers, in goal order, wrapped to stay inside the left column,
  // and the Man of the Match.
  const fmtMinute = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const scorerBits = state.scorers.length
    ? state.scorers.map((g) => `${g.name.toUpperCase()} ${fmtMinute(g.minute)}'`)
    : ['none — a goalless draw'];
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '16px ' + FONT;
  const scorerLines = [];
  for (let i = 0; i < scorerBits.length; i += 3) {
    scorerLines.push((i === 0 ? 'SCORERS: ' : '') + scorerBits.slice(i, i + 3).join('  ·  '));
  }
  scorerLines.forEach((line, i) => ctx.fillText(line, colX, y + 8 + i * 22));
  const motm = manOfTheMatch(state);
  if (motm) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 18px ' + FONT;
    ctx.fillText(`★ MAN OF THE MATCH: ${motm.name.toUpperCase()} #${motm.num} — ${motm.goals} GOAL${motm.goals > 1 ? 'S' : ''}`, colX, y + 8 + scorerLines.length * 22 + 10);
  }
  // Right column: shot map above the goal timeline.
  drawShotMap(ctx, state, 700, 236, 460, 220);
  drawGoalTimeline(ctx, state, 700, 500, 460);
  // Play again.
  const kx = FIELD.width / 2 - 140, ky = 578, kw = 280, kh = 56;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, kx, ky, kw, kh, 14); ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 24px ' + FONT;
  ctx.fillText('PLAY AGAIN  (R)', FIELD.width / 2, ky + 37);
  state.againButtonRect = { x: kx, y: ky, w: kw, h: kh };
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '16px ' + FONT;
  ctx.fillText('Press R or click PLAY AGAIN for a rematch.', FIELD.width / 2, ky + kh + 28);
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
    drawAimGuide(ctx, state);
    drawShotCharge(ctx, state);
    drawCommentary(ctx, state);
    drawHints(ctx, state);
    drawTouchButtons(ctx, state);
    // The full-time screen has its own title; the banner would collide with it.
    if (state.phase !== PHASE_FULLTIME) drawBanner(ctx, state);
    if (state.phase === PHASE_GOAL) drawGoalLowerThird(ctx, state);
    if (state.phase === PHASE_FULLTIME) drawFulltime(ctx, state);
    else if (screen === 'paused') drawPaused(ctx);
  }
  // One subtle vignette over every screen, so all four shots grade alike.
  const vig = ctx.createRadialGradient(CX, CY, 420, CX, CY, 820);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
}
