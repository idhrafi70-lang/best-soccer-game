#!/usr/bin/env node
/* Headless playtest for Striker Cup.
   System Chromium + raw CDP over Node's built-in WebSocket (no deps).
   Usage: node tools/playtest.mjs [--shots menu,play,goal,end] [--autoplay] [--match 60]
   Screenshots land in screenshots/ as JPEG. Exits non-zero on JS errors. */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = resolve(ROOT, 'screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });
const CHROME = '/opt/meta-chromium/chrome';
const PORT = 9334;
const POLICY = '/tmp/sc-webgl-policy.txt';
writeFileSync(POLICY, 'hatch-webgl-all-origins-v1\n');
const POLICY_SHA = createHash('sha256').update(readFileSync(POLICY)).digest('hex');
// ES modules from file:// need this flag, and HTTP to 127.0.0.1 is blocked by
// this Chromium build's local-network checks — so test from file://.
const BASE = 'file://' + ROOT + '/game/index.html';

const args = process.argv.slice(2);
const shotsArg = (args.find((a) => a.startsWith('--shots=')) || '--shots=menu,play,goal,end').split('=')[1].split(',');
const doAutoplay = args.includes('--autoplay');
const matchArg = (args.find((a) => a.startsWith('--match=')) || '--match=60').split('=')[1];
const seedArg = (args.find((a) => a.startsWith('--seed=')) || '--seed=7').split('=')[1];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('Chromium DevTools did not come up');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method) {
        if (m.method === 'Runtime.exceptionThrown') {
          const d = m.params.exceptionDetails;
          this.errors.push((d.exception?.description || d.text || 'exception').split('\n')[0]);
        }
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
          this.errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
        }
      }
    };
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }
  async shot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
    return statSync(path).size;
  }
}

async function main() {
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/sc-chrome-profile',
    `--hatch-webgl-allowed-domains-file=${POLICY}`, `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA}`,
    '--window-size=1280,720', '--mute-audio', 'about:blank',
  ], { stdio: 'ignore' });
  const report = { shots: {}, autoplay: null, errors: [] };
  try {
    const ws = new WebSocket(await getWsUrl());
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const shotNames = { menu: '2-menu.jpg', play: '1-action.jpg', goal: '3-goal.jpg', end: '4-end.jpg' };
    for (const shot of shotsArg) {
      cdp.errors = [];
      await cdp.send('Page.navigate', { url: `${BASE}?shot=${shot}&seed=1` });
      let ready = false;
      for (let i = 0; i < 120; i++) {
        await sleep(250);
        try { if (await cdp.eval('document.title') === 'SHOT-READY') { ready = true; break; } } catch {}
      }
      await sleep(400);
      const file = resolve(SHOTS_DIR, shotNames[shot] || `shot-${shot}.jpg`);
      const bytes = await cdp.shot(file);
      const state = await cdp.eval('JSON.stringify({phase: __game.state.phase, score: __game.state.score, clock: +__game.state.clockLeft.toFixed(1), banner: __game.state.banner})');
      const errs = [...cdp.errors, ...(await cdp.eval('window.__errors || []'))];
      report.shots[shot] = { ready, file: 'screenshots/' + (shotNames[shot] || `shot-${shot}.jpg`), bytes, state: JSON.parse(state), errors: errs };
      console.log(`shot ${shot}: ready=${ready} bytes=${bytes} state=${state} errors=${errs.length}`);
    }

    if (doAutoplay) {
      cdp.errors = [];
      await cdp.send('Page.navigate', { url: `${BASE}?autoplay=1&seed=${seedArg}&match=${matchArg}` });
      let done = null;
      for (let i = 0; i < 960; i++) { // up to ~240 s wall: headless runs slower than real time under load
        await sleep(250);
        try {
          if (await cdp.eval('document.title') === 'AUTOPLAY-DONE') { done = await cdp.eval('window.__autoplay'); break; }
        } catch {}
      }
      await cdp.shot(resolve(SHOTS_DIR, 'autoplay-end.jpg'));
      const errs = [...cdp.errors, ...(await cdp.eval('window.__errors || []'))];
      report.autoplay = { done, errors: errs };
      console.log('autoplay:', JSON.stringify(done), 'errors=', errs.length);
    }
  } finally {
    chrome.kill('SIGKILL');
  }
  report.errors = Object.values(report.shots).flatMap((s) => s.errors).concat(report.autoplay?.errors || []);
  writeFileSync(resolve(ROOT, 'PLAYTEST-REPORT.json'), JSON.stringify(report, null, 2));
  console.log('Total JS errors:', report.errors.length);
  if (report.errors.length) { console.log(report.errors.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(2); });
