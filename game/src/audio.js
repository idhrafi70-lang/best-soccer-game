// audio.js — every sound is synthesised with WebAudio. No audio files.
// SFX: kick thump, pass click, referee whistle, goal horn, crowd roar.
// Music: a small upbeat step-sequencer (bass + chant-ish arp), M mutes.
let ctx = null, master = null, sfxGain = null, musicGain = null;
let muted = false, musicOn = false, musicTimer = null, step = 0;
let noiseBuf = null;
let cheerNodes = null;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.13; musicGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  } catch (e) { return false; }
}

function tone(freq, dur, type, vol, slideTo, delay, dest) {
  if (!ctx || muted) return;
  delay = delay || 0;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || 'square';
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(dest || sfxGain);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur, vol, filterFreq, delay, dest) {
  if (!ctx || muted) return;
  delay = delay || 0;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filterFreq || 1200; f.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol || 0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(dest || sfxGain);
  src.start(t0); src.stop(t0 + dur + 0.02);
}

const SFX = {
  kick() { noise(0.07, 0.35, 500); tone(150, 0.09, 'triangle', 0.3, 70); },
  pass() { tone(620, 0.06, 'sine', 0.2, 880); },
  trap() { noise(0.04, 0.14, 900); },
  bounce() { tone(220, 0.05, 'triangle', 0.12, 160); },
  whistle(short) {
    // A referee whistle: two fast warbles, or one long blast.
    const blasts = short ? [0.28] : [0.28, 0.28, 0.7];
    blasts.forEach((dur, i) => {
      const delay = i * 0.36;
      for (let k = 0; k < Math.max(2, dur * 22); k++) {
        tone(2350 + (k % 2) * 260, 0.05, 'square', 0.1, 0, delay + k * 0.045);
      }
    });
  },
  whistleShort() { SFX.whistle(true); },
  horn() { // goal horn: low brass swell
    tone(196, 0.9, 'sawtooth', 0.28, 196);
    tone(294, 0.9, 'sawtooth', 0.2, 294, 0.02);
    tone(392, 0.7, 'triangle', 0.18, 392, 0.05);
  },
  cheer() { // crowd roar: filtered noise swell that fades over ~2.5 s
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.6);
    src.connect(f); f.connect(g); g.connect(sfxGain);
    src.start(t0); src.stop(t0 + 2.7);
    // A few scattered whistles in the crowd.
    for (let i = 0; i < 3; i++) tone(2600 + Math.random() * 800, 0.12, 'sine', 0.05, 0, 0.4 + i * 0.5);
  },
  click() { tone(880, 0.05, 'sine', 0.16); },
  power() { // charged shot: a deeper thump plus a rising whistle
    noise(0.12, 0.4, 380); tone(120, 0.14, 'triangle', 0.35, 55);
    tone(700, 0.18, 'sine', 0.12, 1500);
  },
  denied() { tone(160, 0.14, 'square', 0.16, 110); },
  post() { tone(1180, 0.16, 'triangle', 0.25, 900); noise(0.06, 0.2, 3000); },
  tackle() { noise(0.09, 0.22, 700); },
};

/* Music: 16-step loop, bright major feel. Bass on the beat, simple arp. */
const BASS = [131, 0, 0, 131, 0, 0, 98, 0, 131, 0, 0, 131, 0, 147, 0, 0];
const ARP = [523, 659, 784, 659, 587, 659, 880, 784, 659, 784, 880, 784, 659, 587, 659, 523];
function musicStep() {
  if (!ctx || muted || !musicOn) return;
  const b = BASS[step % 16], a = ARP[step % 16];
  if (b) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = b;
    g.gain.setValueAtTime(0.5, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    o.connect(g); g.connect(musicGain); o.start(); o.stop(ctx.currentTime + 0.24);
  }
  if (step % 2 === 0 && a) {
    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.type = 'sine'; o2.frequency.value = a;
    g2.gain.setValueAtTime(0.22, ctx.currentTime);
    g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    o2.connect(g2); g2.connect(musicGain); o2.start(); o2.stop(ctx.currentTime + 0.18);
  }
  step++;
}

export const Audio = {
  unlock() { ensure(); },
  sfx(name) { if (ensure() && SFX[name]) SFX[name](); },
  startMusic() {
    if (!ensure() || musicOn) return;
    musicOn = true; step = 0;
    musicTimer = setInterval(musicStep, 165);
  },
  stopMusic() { musicOn = false; if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } },
  toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  },
  isMuted() { return muted; },
  /** A low crowd bed that swells while a goal is celebrated. */
  startCheerBed() {
    if (!ensure() || cheerNodes) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 800; f.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.0001;
    g.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.4);
    src.connect(f); f.connect(g); g.connect(sfxGain);
    src.start();
    cheerNodes = { src, g };
  },
  stopCheerBed() {
    if (!cheerNodes) return;
    const { src, g } = cheerNodes; cheerNodes = null;
    try {
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
      src.stop(ctx.currentTime + 0.6);
    } catch (e) { /* already stopped */ }
  },
};
