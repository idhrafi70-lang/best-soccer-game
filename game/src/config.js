// config.js — every tuning number, colour and team fact in one place.
// The pitch is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The pitch itself, centred, with stands drawn around it.
export const PITCH = { x: 110, y: 96, w: 1060, h: 528 };
export const GOAL = { mouth: 150, depth: 30, barHeight: 48 };

export const STEP = 1 / 60;

/** A real match is 2 minutes of play; the clock counts down from 02:00. */
export const MATCH_SECONDS = 120;

/** Team facts. Home (Azure) attacks to the right, Away (Crimson) to the left. */
export const TEAMS = [
  {
    name: 'AZURE FC', short: 'AZU', kit: '#2f7fe0', kitTrim: '#bfe0ff',
    shorts: '#123a6e', socks: '#2f7fe0', gkKit: '#ffd23f',
  },
  {
    name: 'CRIMSON FC', short: 'CRI', kit: '#e03a3a', kitTrim: '#ffd0d0',
    shorts: '#5e1010', socks: '#e03a3a', gkKit: '#39d353',
  },
];

/** 5-a-side formation anchors, in pitch coordinates, home side (defends left). */
export const FORMATION = [
  { role: 'GK', x: 150, y: 360, num: 1, name: 'Raka' },
  { role: 'DF', x: 350, y: 220, num: 2, name: 'Dimas' },
  { role: 'DF', x: 350, y: 500, num: 3, name: 'Bimo' },
  { role: 'FW', x: 560, y: 280, num: 9, name: 'Arka' },
  { role: 'FW', x: 560, y: 440, num: 10, name: 'Seno' },
];
export const AWAY_NAMES = ['Timo', 'Reno', 'Fajar', 'Ilham', 'Bagas'];

/** Selectable home shapes (menu, keys 3/4/5). Anchors for the four outfield
    slots [DF, DF, FW, FW]; the goalkeeper never moves. Balanced is the
    classic 2-2, Attack pushes a defender into midfield (1-2-1), Defend
    drops a forward back to shield the box (3-1). */
export const FORMATIONS = {
  balanced: {
    label: '2-2 BALANCED',
    anchors: [[350, 220], [350, 500], [560, 280], [560, 440]],
  },
  attack: {
    label: '1-2-1 ATTACK',
    anchors: [[330, 360], [520, 210], [520, 510], [650, 360]],
  },
  defend: {
    label: '3-1 DEFEND',
    anchors: [[320, 200], [320, 520], [430, 360], [620, 360]],
  },
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 235,
  sprintSpeed: 325,
  dribbleFactor: 0.94,
  accel: 2400,
  friction: 6.5,
  staminaMax: 100,
  staminaDrain: 26, // per second while sprinting
  staminaRegen: 15, // per second while not sprinting
  staminaMinSprint: 18,
  trapRadius: 30, // how close the ball must be to trap it
  stealRadius: 24,
  stealCooldown: 0.55,
  stealChance: 0.42, // per attempt, when close and facing the carrier
  kickCooldown: 0.28,
};

export const BALL = {
  radius: 8,
  friction: 1.05, // exponential damping per second while rolling
  stopSpeed: 12,
  passSpeed: 540,
  passLead: 0.28, // seconds of target motion led by a pass
  shootSpeed: 820,
  shootRise: 240, // upward velocity of a shot, so it visibly lifts
  clearSpeed: 640,
  maxSpeed: 980,
  bounce: 0.45, // vertical bounce damping
  gravity: 980,
};

export const AI = {
  thinkEvery: 0.14, // seconds between AI decisions
  pressCount: 2, // defenders who chase the carrier
  shootRange: 430, // px from goal centre where AI starts shooting
  shootAngle: 0.62, // radians of goal angle needed to shoot
  passPressure: 70, // px: nearest defender closer than this triggers a pass
  gkRushRange: 210, // px: ball closer than this and GK comes out
  gkSaveRadius: 26,
  difficulty: {
    friendly: { speed: 0.95, reaction: 1.35, error: 0.16, gkSave: 0.5, press: 1 },
    pro: { speed: 1.0, reaction: 1.0, error: 0.08, gkSave: 0.65, press: 2 },
  },
};

export const PALETTE = {
  backdrop: '#0b1f14',
  stand: '#12291b',
  standEdge: '#1d3a28',
  pitchA: '#3da35a',
  pitchB: '#35924f',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.75)',
  post: '#f5f5f5',
  text: '#f2f6f2',
  muted: '#9db8a6',
  panel: 'rgba(8,20,12,0.82)',
  panelEdge: 'rgba(255,255,255,0.18)',
  gold: '#ffd23f',
  danger: '#ff5d5d',
  banner: '#ffd23f',
  skin: '#e8b98a',
  hair: '#23262b',
  adBoardA: '#0d2b52',
  adBoardB: '#4d1010',
  adBoardC: '#6b5313',
  speckleLight: 'rgba(255,255,255,0.05)',
  speckleDark: 'rgba(0,0,0,0.06)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'striker-cup.best';
export const CROWD_COUNT = 420;
