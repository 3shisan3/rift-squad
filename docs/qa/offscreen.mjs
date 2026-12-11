// Headless fallback: production HTML, modules and PNGs from http.server, rendered by Skia.
// Requires Node 24, happy-dom 20 and @napi-rs/canvas 1. See PLAN for measurement scope.
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { setImmediate as yieldFrame, setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { Window } = require('happy-dom');
const { createCanvas, Image: NativeImage } = require('@napi-rs/canvas');
const base = new URL(process.argv[2] || 'http://127.0.0.1:8271/');
const fixture = JSON.parse(await readFile(new URL('fixture.json', import.meta.url)));
const fetchHTTP = globalThis.fetch;
const requests = new Set();
async function request(path) {
  const url = new URL(path, base);
  assert.equal(url.origin, base.origin);
  requests.add(url.pathname);
  const res = await fetchHTTP(url);
  assert.equal(res.status, 200, url.href);
  return res;
}

const sources = new Map();
async function preload(path) {
  const url = new URL(path, base);
  if (sources.has(url.href)) return;
  const js = await (await request(url)).text();
  sources.set(url.href, js);
  for (const match of js.matchAll(/^import .*? from '([^']+)'/gm)) await preload(new URL(match[1], url));
}
await preload('src/main.js');
registerHooks({
  resolve(id, ctx, next) {
    if (!String(ctx.parentURL).startsWith(base.href) && !sources.has(id)) return next(id, ctx);
    return { url: new URL(id, ctx.parentURL).href, shortCircuit: true };
  },
  load(url, ctx, next) {
    return sources.has(url) ? { format: 'module', source: sources.get(url), shortCircuit: true } : next(url, ctx);
  },
});

const win = new Window({ url: base.href, width: 390, height: 844, settings: {
  disableJavaScriptFileLoading: true, disableCSSFileLoading: true, handleDisabledFileLoadingAsSuccess: true,
} });
const doc = win.document;
doc.write(await (await request(base)).text());
const $ = selector => doc.querySelector(selector);
const board = $('#gameCanvas');
const surface = createCanvas(300, 150);
for (const prop of ['width', 'height']) {
  Object.defineProperty(board, prop, { get: () => surface[prop], set: n => { surface[prop] = n; } });
}
Object.defineProperties(board, {
  clientWidth: { get: () => parseFloat(board.style.width) - 4 },
  clientHeight: { get: () => parseFloat(board.style.height) - 4 },
  clientLeft: { value: 2 }, clientTop: { value: 2 },
});
board.getContext = type => surface.getContext(type);
board.setPointerCapture = () => {};
const createElement = doc.createElement.bind(doc);
doc.createElement = (tag, ...args) => tag === 'canvas' ? createCanvas(300, 150) : createElement(tag, ...args);
// Match a browser's bounded per-origin connection pool on Python's local server.
let nextImage = 0;
const imageLoads = Array(4).fill(Promise.resolve());
class HTTPImage extends NativeImage {
  set src(path) {
    const slot = nextImage++ % imageLoads.length;
    imageLoads[slot] = imageLoads[slot].then(async () => {
      const res = await request(path);
      super.src = Buffer.from(await res.arrayBuffer());
    });
  }
}
Object.defineProperty(win, 'devicePixelRatio', { value: 2 });
let frame;
Object.assign(globalThis, { window: win, document: doc, Image: HTTPImage, fetch: request,
  requestAnimationFrame: callback => { frame = callback; } });
async function until(check) {
  const end = performance.now()+8000;
  while (!check()) {
    if (performance.now() > end) throw Error('Timed out: ' + check);
    await sleep(5);
  }
}
const redraw = () => frame(performance.now());
function click(selector) {
  const button = $(selector);
  assert.ok(button && !button.disabled && !button.closest('.hidden'), selector);
  button.click();
}
function key(code, key = code) {
  win.dispatchEvent(new win.KeyboardEvent('keydown', { code, key, cancelable: true }));
}
function pointer(type, [x, y], dx = 0, pointerType = 'touch') {
  const pad = game.renderer.pad, size = game.renderer.boardSize;
  const css = board.clientWidth;
  const loc = n => 2 + (pad + (n+.5) * (size-2*pad)/6) * css/size;
  board.dispatchEvent(new win.PointerEvent(type, { clientX: loc(x)+dx, clientY: loc(y),
    pointerType, pointerId: 1, button: 0, isPrimary: true, cancelable: true }));
}
function tap(pos, device = 'touch') {
  pointer('pointerdown', pos, 0, device);
  pointer('pointerup', pos, 0, device);
}
async function cell(pos, device) {
  tap(pos, device);
  await until(() => !game.pendingTap);
  redraw();
}
async function enemyTurn() {
  while (game.state.busy) {
    await sleep(15);
    redraw();
  }
}

await import(new URL('src/main.js', base).href);
const game = win.__riftSquad;
const { audio } = await import(new URL('src/audio.js', base).href);
audio.setMuted(true); // No sound device in a raster-only run.
await until(() => frame && game.guideOpen);
click('#btnGuideClose');
assert.equal(game.save.seenGuide, true);
const squad = ['vanguard','marksman','demolisher'];
const deploy = [[1,4],[3,5],[4,4]];
const select = n => click('[data-unit="' + squad[n] + '"]');

async function play(width, height) {
  win.happyDOM.setWindowSize({ width, height });
  click(game.state.phase === 'START' ? '#btnStartPlay' : '#btnResRetry');
  await until(() => game.state.phase === 'DEPLOY');
  for (let i=0; i<3; i++) { select(i); await cell(deploy[i]); }
  assert.equal(game.state.phase, 'PLAY');
  for (const [t, actions] of fixture.route.entries()) {
    for (const [n, move, target] of actions) {
      if (t === 0 && n === 2) await cell(deploy[n]);
      else select(n);
      if (move) await cell(move);
      click('#btnSkill0');
      await cell(target);
    }
    if (t < fixture.route.length-1) { click('#btnEndTurn'); await enemyTurn(); }
  }
  assert.equal(game.state.phase, 'RESULT');
  assert.equal($('#overlayResult').dataset.outcome, 'win');
  console.log(width+'x'+height, 'DOM pointer events, turn', game.state.turn, 'win, score', game.state.score);
}

async function edges() {
  click('#btnResRetry');
  await until(() => game.state.phase === 'DEPLOY');
  click('#btnQuickDeploy');
  select(2);
  click('#btnSkill0');
  const pos = [4,2];
  tap(pos); tap(pos);
  await sleep(280);
  assert.equal(game.uiCtx.mode, 'INSPECT');
  key('Digit3', '3'); key('KeyQ', 'q');
  pointer('pointerdown', pos); pointer('pointermove', pos, 28); pointer('pointerup', pos, 28);
  assert.equal(game.uiCtx.mode, 'INSPECT');
  key('KeyQ', 'q');
  pointer('pointerdown', pos);
  win.happyDOM.setWindowSize({width:390, height:844});
  win.dispatchEvent(new win.Event('resize'));
  pointer('pointerup', pos);
  await sleep(280);
  assert.equal($('#hudAp').textContent, '6/6');
  key('Digit2','2'); key('KeyQ','q'); await cell([3,2], 'mouse');
  assert.equal($('#hudAp').textContent, '5/6');
  click('#btnEndTurn'); key('Space');
  Object.defineProperty(doc,'hidden',{value:true,configurable:true});
  doc.dispatchEvent(new win.Event('visibilitychange'));
  assert.equal(game.paused,true);
  const snapshot = JSON.stringify(game.state);
  for (let i=0; i<8; i++) { await sleep(50); redraw(); }
  assert.equal(JSON.stringify(game.state),snapshot);
  delete doc.hidden;
  doc.dispatchEvent(new win.Event('visibilitychange'));
  click('#btnPauseResume'); key('KeyR'); click('#btnRestart'); click('#btnRestart');
  await until(() => game.state.phase === 'DEPLOY' && !game.loading);
  click('#btnQuickDeploy');
  for (let i=0; i<20; i++) { await sleep(17); redraw(); }
  assert.equal(game.state.turn,1); assert.equal(game.state.score,0);
  for (let i=0; i<5 && game.state.phase==='PLAY'; i++) { click('#btnEndTurn'); await enemyTurn(); }
  assert.equal($('#overlayResult').dataset.outcome, 'lose');
  console.log('PASS cancel, rotate, mixed input, background freeze, repeated end/restart, defeat');
}

async function sample(width,height) {
  win.happyDOM.setWindowSize({width,height});
  win.dispatchEvent(new win.Event('resize'));
  const { createEnemies } = await import(new URL('src/ai.js',base).href);
  const { planAllIntents } = await import(new URL('src/intent.js',base).href);
  game.state.enemies = createEnemies(fixture.stressEnemies.map(([type,x,y]) => ({type,x,y})));
  planAllIntents(game.state); select(2); click('#btnSkill0');
  assert.equal(game.state.grid.flat().length,36);
  assert.equal(game.state.enemies.filter(e => e.intent).length,9);
  assert.equal(game.state.squad.filter(u => u.placed && u.hp>0).length,3);
  const context = board.getContext('2d');
  function raster() {
    redraw();
    context.getImageData(0, 0, surface.width, surface.height); // Force a full pixel readback per frame.
  }
  for (let i=0; i<15; i++) raster();
  const buckets = Array(10).fill(0), intervals = [], costs = [];
  const start = performance.now();
  let previous = start, due = start;
  while (performance.now()-start < 10000) {
    const begin = performance.now();
    raster();
    const done = performance.now();
    if (done-start >= 10000) break;
    buckets[Math.floor((done-start)/1000)]++;
    if (costs.length) intervals.push(done-previous);
    costs.push(done-begin);
    previous = done;
    due = Math.max(due + 1000/60, done);
    await sleep(Math.max(0,due-performance.now()));
  }
  const percentile = (xs,p) => xs[Math.ceil(xs.length*p)-1];
  intervals.sort((a,b)=>a-b); costs.sort((a,b)=>a-b);
  const result = { viewport:[width,height], pixels:[surface.width,surface.height], units:12, intents:9,
    frames:costs.length, fps:costs.length/10, fps_p05:+(1000/percentile(intervals,.95)).toFixed(1),
    fps_p50:+(1000/percentile(intervals,.5)).toFixed(1), fps_p95:+(1000/percentile(intervals,.05)).toFixed(1),
    windows:buckets, raster_p95_ms:+percentile(costs,.95).toFixed(2), raster_max_ms:+Math.max(...costs).toFixed(2),
    raster_over_50ms:costs.filter(t=>t>=50).length };
  console.log('Skia CPU + full readback',JSON.stringify(result));
  assert.ok(Math.min(...buckets)>=45 && result.raster_over_50ms===0);
  // Measure unpaced throughput separately from Windows' timer-driven 60 Hz cadence.
  const raw = [], begin = performance.now();
  let last = begin;
  while (performance.now() - begin < 3000) {
    raster();
    await yieldFrame();
    const end = performance.now();
    raw.push(end - last);
    last = end;
  }
  raw.sort((a,b) => a-b);
  const sustained = { viewport:[width,height], frames:raw.length, duration_ms:Math.round(last-begin),
    fps_mean:+(1000*raw.length/(last-begin)).toFixed(1), fps_p05:+(1000/percentile(raw,.95)).toFixed(1),
    fps_p50:+(1000/percentile(raw,.5)).toFixed(1), fps_p95:+(1000/percentile(raw,.05)).toFixed(1),
    longest_interval_ms:+Math.max(...raw).toFixed(2), intervals_over_50ms:raw.filter(t=>t>=50).length };
  console.log('Skia uncapped + full readback',JSON.stringify(sustained));
  assert.ok(sustained.fps_p05>=45 && sustained.intervals_over_50ms===0);
}

try {
  await play(390,844); await play(844,390);
  await edges();
  click('#btnResRetry'); await until(() => game.state.phase === 'DEPLOY'); click('#btnQuickDeploy');
  await sample(390,844); await sample(844,390);
  console.log('HTTP same-origin resources', requests.size);
} finally {
  await win.happyDOM.abort();
  win.close();
}
