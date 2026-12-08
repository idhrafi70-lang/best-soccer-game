// particles.js — pooled particles, floating text, confetti, screen shake.
// Adapted from the game-starter-v2 particle system, reworked for soccer:
// goal confetti bursts, grass kicks, and a crowd-wave pulse.
import { TAU, clamp } from './random.js';

const parts = [];
const texts = [];
let shakeMag = 0, shakeT = 0;
let crowdPulse = 0;

function push(p) {
  if (parts.length > 420) parts.shift();
  parts.push(p);
}

export const Particles = {
  spawn(x, y, opts) {
    opts = opts || {};
    const n = opts.n || 10;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = (opts.spMin || 40) + Math.random() * ((opts.spMax || 220) - (opts.spMin || 40));
      const life = 0.25 + Math.random() * ((opts.life || 0.7) - 0.25);
      push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life, maxLife: opts.life || 0.7,
        size: 1.5 + Math.random() * ((opts.size || 3.5) - 1.5),
        color: opts.color || '#ffd76a',
        drag: opts.drag ?? 0.92, grav: opts.grav || 0,
        shape: opts.shape || 'dot',
      });
    }
  },
  ring(x, y, color) {
    push({ x, y, vx: 0, vy: 0, life: 0.45, maxLife: 0.45, size: 6,
      color: color || '#ffffff', drag: 1, grav: 0, shape: 'ring' });
  },
  /** Goal confetti: coloured rectangles that flutter down. */
  confetti(x, y, colors) {
    const palette = colors || ['#ffd23f', '#2f7fe0', '#e03a3a', '#ffffff', '#39d353'];
    for (let i = 0; i < 90; i++) {
      if (parts.length > 420) parts.shift();
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 180 + Math.random() * 320;
      parts.push({
        x: x + (Math.random() - 0.5) * 120, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 1.2 + Math.random() * 1.1, maxLife: 2.3,
        size: 3 + Math.random() * 4,
        color: palette[i % palette.length],
        drag: 0.985, grav: 320, shape: 'rect', spin: (Math.random() - 0.5) * 9,
      });
    }
  },
  text(x, y, str, color, big) {
    if (texts.length > 24) texts.shift();
    texts.push({ x, y, str, color: color || '#ffd23f', life: 1.2, maxLife: 1.2, big: !!big });
  },
  shake(mag, dur) { shakeMag = Math.max(shakeMag, mag); shakeT = Math.max(shakeT, dur || 0.3); },
  crowdWave() { crowdPulse = 1; },
  get crowdExcite() { return crowdPulse; },
  update(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60); p.vy *= Math.pow(p.drag, dt * 60);
      p.vy += p.grav * dt;
      if (p.spin) p.spin += p.spin * dt;
    }
    for (let j = texts.length - 1; j >= 0; j--) {
      texts[j].life -= dt; texts[j].y -= 30 * dt;
      if (texts[j].life <= 0) texts.splice(j, 1);
    }
    if (shakeT > 0) { shakeT -= dt; if (shakeT <= 0) shakeMag = 0; }
    if (crowdPulse > 0) crowdPulse = Math.max(0, crowdPulse - dt * 0.45);
  },
  offset() {
    if (shakeMag <= 0) return { x: 0, y: 0 };
    const k = shakeT / 0.3;
    return { x: (Math.random() * 2 - 1) * shakeMag * k, y: (Math.random() * 2 - 1) * shakeMag * k };
  },
  draw(ctx) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size + (1 - a) * 52, 0, TAU); ctx.stroke();
      } else if (p.shape === 'rect') {
        ctx.fillStyle = p.color;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((p.spin || 0) * (1 - a));
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.5, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (let j = 0; j < texts.length; j++) {
      const t = texts[j];
      ctx.globalAlpha = clamp(t.life / t.maxLife, 0, 1);
      ctx.font = t.big ? 'bold 26px system-ui, sans-serif' : 'bold 15px system-ui, sans-serif';
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  },
  clear() { parts.length = 0; texts.length = 0; shakeMag = 0; shakeT = 0; crowdPulse = 0; },
};
