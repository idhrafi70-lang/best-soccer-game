// commentary.js — the live match ticker: every event becomes one line of
// commentary, shown at the bottom of the screen while the match runs.
// Pure text: it reads events and state, never touches the simulation.
import { TEAMS, FIELD, FONT } from './config.js';
import { clamp } from './random.js';

const MAX_LINES = 3;

function minuteOf(state) {
  const sec = Math.max(0, state.matchSeconds - state.clockLeft);
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
}

function lineFor(state, ev) {
  const team = TEAMS[ev.team];
  switch (ev.type) {
    case 'goal':
      return `GOAL! ${ev.name ? ev.name.toUpperCase() + ' scores' : team.name + ' score'} — ${state.score[0]} : ${state.score[1]}`;
    case 'shoot':
      return ev.power > 0.5
        ? `${ev.name ? ev.name.toUpperCase() : team.name} unleashes a POWER SHOT!`
        : `${ev.name ? ev.name.toUpperCase() : team.name} shoots!`;
    case 'save':
      return `SAVE! ${ev.name ? ev.name.toUpperCase() : 'The keeper'} parries it away`;
    case 'post':
      return 'OFF THE POST! Inches away!';
    case 'tackle':
      return `${ev.name ? ev.name.toUpperCase() : team.name} wins it back with a tackle`;
    case 'lunge':
      return `${ev.name ? ev.name.toUpperCase() : team.name} slides in!`;
    case 'restart':
      return `${ev.kind} — ${team.name} ball`;
    case 'whistle':
      return 'The referee blows — play resumes';
    case 'fulltime':
      return `FULL TIME — ${state.score[0]} : ${state.score[1]}`;
    default:
      return null;
  }
}

/** Turn one world event into a ticker line on the state. */
export function pushCommentary(state, ev) {
  const text = lineFor(state, ev);
  if (!text) return;
  if (!state.commentary) state.commentary = [];
  state.commentary.push({ text, minute: minuteOf(state), at: state.time });
  if (state.commentary.length > MAX_LINES) state.commentary.shift();
}

/** Draw the latest ticker line as a broadcast bar at the bottom-left. */
export function drawCommentary(ctx, state) {
  const lines = state.commentary;
  if (!lines || !lines.length) return;
  const last = lines[lines.length - 1];
  const age = state.time - last.at;
  // The latest line stays readable for a while, then fades but never
  // vanishes entirely while the match runs.
  const alpha = clamp(1 - Math.max(0, age - 8) / 2, 0.55, 1);
  const label = `${last.minute}  ${last.text}`;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 15px ' + FONT;
  const w = Math.min(620, ctx.measureText(label).width + 28);
  const x = 16, y = FIELD.height - 48;
  ctx.fillStyle = 'rgba(8,20,12,0.78)';
  ctx.beginPath();
  ctx.moveTo(x + 8, y);
  ctx.arcTo(x + w, y, x + w, y + 30, 8);
  ctx.arcTo(x + w, y + 30, x, y + 30, 8);
  ctx.arcTo(x, y + 30, x, y, 8);
  ctx.arcTo(x, y, x + w, y, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(x, y, 4, 30);
  ctx.fillStyle = '#f2f6f2';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 14, y + 16);
  ctx.restore();
}
