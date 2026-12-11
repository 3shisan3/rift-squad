// src/terrain.js — 地形改造系统（爆破拆墙、部署掩体、矿桶链爆、击退撞墙/坠落）

import { TILE, DIRS, inBounds, getUnitAt } from './grid.js';

export function emitFx(state, fx) {
  if (!state.fxQueue) state.fxQueue = [];
  state.fxQueue.push(fx);
}

export function moveUnit(state, unit, x, y, path = [{ x: unit.x, y: unit.y }, { x, y }]) {
  if (unit.x === x && unit.y === y) return;
  emitFx(state, { type: 'move', unitId: unit.id, path });
  unit.x = x;
  unit.y = y;
}

export function addLog(state, text, tone = 'info') {
  state.logs.unshift({ text, tone, ts: Date.now() });
  if (state.logs.length > 12) state.logs.length = 12;
}

export function damageUnit(state, unit, amount, sourceLabel = '') {
  if (!unit || unit.hp <= 0 || amount <= 0) return 0;

  let remaining = amount;
  if (unit.shield && unit.shield > 0) {
    const blocked = Math.min(unit.shield, remaining);
    unit.shield -= blocked;
    remaining -= blocked;
    emitFx(state, { type: 'floatText', x: unit.x, y: unit.y, text: `护盾-${blocked}`, color: '#38bdf8' });
  }

  if (remaining > 0) {
    unit.hp = Math.max(0, unit.hp - remaining);
    emitFx(state, { type: 'hit', unitId: unit.id, x: unit.x, y: unit.y, color: unit.team === 'player' ? '#f87171' : '#fbbf24' });
    emitFx(state, { type: 'floatText', x: unit.x, y: unit.y, text: `-${remaining}`, color: '#f87171' });
    emitFx(state, { type: 'sfx', key: unit.team === 'player' ? 'damage' : 'impact' });
  } else {
    emitFx(state, { type: 'sfx', key: 'shield_bash' });
  }

  if (unit.hp <= 0) {
    emitFx(state, { type: 'explosion', x: unit.x, y: unit.y, radius: 0.7, color: unit.team === 'player' ? '#ef4444' : '#f97316' });
    if (unit.team === 'enemy') emitFx(state, { type: 'sfx', key: 'enemy_down' });
    if (unit.team === 'enemy') {
      state.score += unit.scoreValue || 120;
      state.stats.kills += 1;
      addLog(state, `击破 ${unit.name}${sourceLabel ? `（${sourceLabel}）` : ''} +${unit.scoreValue || 120}`, 'good');
    } else {
      addLog(state, `${unit.name} 阵亡！任务失败`, 'danger');
    }
  }
  return remaining;
}

export function damageTile(state, x, y, amount, isExplosive = false) {
  if (!inBounds(x, y)) return false;
  const tile = state.grid[y][x];

  if (tile.type === TILE.BARREL) {
    detonateBarrel(state, x, y);
    return true;
  }

  if (tile.type === TILE.CRACKED) {
    state.terrainRevision = (state.terrainRevision || 0) + 1;
    tile.hp -= isExplosive ? tile.hp : amount;
    if (tile.hp <= 0) {
      tile.type = TILE.FLOOR;
      tile.hp = 0;
      tile.maxHp = 0;
      state.score += 35;
      state.stats.wallsBroken += 1;
      emitFx(state, { type: 'rubble', x, y });
      emitFx(state, { type: 'floatText', x, y, text: '破墙 +35', color: '#fbbf24' });
      emitFx(state, { type: 'sfx', key: 'wall_break' });
      addLog(state, `爆破打通矿壁 (${x + 1},${y + 1})`, 'accent');
      return true;
    } else {
      emitFx(state, { type: 'hit', x, y, color: '#cbd5e1' });
      emitFx(state, { type: 'floatText', x, y, text: '裂痕', color: '#e2e8f0' });
      return true;
    }
  }

  if (tile.type === TILE.COVER) {
    state.terrainRevision = (state.terrainRevision || 0) + 1;
    tile.hp -= amount;
    if (tile.hp <= 0) {
      tile.type = TILE.FLOOR;
      tile.hp = 0;
      tile.maxHp = 0;
      emitFx(state, { type: 'rubble', x, y });
      emitFx(state, { type: 'floatText', x, y, text: '掩体损毁', color: '#94a3b8' });
      emitFx(state, { type: 'sfx', key: 'wall_break' });
      return true;
    } else {
      emitFx(state, { type: 'hit', x, y, color: '#38bdf8' });
      emitFx(state, { type: 'floatText', x, y, text: `掩体 -${amount}`, color: '#7dd3fc' });
      return true;
    }
  }

  return false;
}

export function deployBarricade(state, x, y) {
  if (!inBounds(x, y)) return false;
  const tile = state.grid[y][x];
  if (tile.type !== TILE.FLOOR) return false;
  if (getUnitAt(state, x, y)) return false;

  state.terrainRevision = (state.terrainRevision || 0) + 1;
  tile.type = TILE.COVER;
  tile.hp = 2;
  tile.maxHp = 2;
  tile.deployed = true;
  state.stats.barricadesBuilt += 1;
  emitFx(state, { type: 'ring', x, y, color: '#38bdf8' });
  emitFx(state, { type: 'floatText', x, y, text: '部署掩体', color: '#38bdf8' });
  emitFx(state, { type: 'sfx', key: 'build_cover' });
  addLog(state, `在 (${x + 1},${y + 1}) 部署战术掩体`, 'accent');
  return true;
}

export function pushUnit(state, unit, dx, dy, reason = '击退') {
  if (!unit || unit.hp <= 0 || (dx === 0 && dy === 0)) return false;
  const nx = unit.x + dx;
  const ny = unit.y + dy;

  if (!inBounds(nx, ny)) {
    // 撞边缘岩壁
    emitFx(state, { type: 'shake', power: 5 });
    emitFx(state, { type: 'floatText', x: unit.x, y: unit.y, text: '撞墙!', color: '#fb923c' });
    damageUnit(state, unit, 1, '撞壁');
    return false;
  }

  const targetTile = state.grid[ny][nx];
  const blocker = getUnitAt(state, nx, ny);

  if (blocker) {
    emitFx(state, { type: 'shake', power: 6 });
    emitFx(state, { type: 'floatText', x: nx, y: ny, text: '碰撞!', color: '#fb923c' });
    damageUnit(state, unit, 1, '互撞');
    damageUnit(state, blocker, 1, '互撞');
    return false;
  }

  if (targetTile.type === TILE.CHASM) {
    moveUnit(state, unit, nx, ny);
    emitFx(state, { type: 'shake', power: 8 });
    emitFx(state, { type: 'floatText', x: nx, y: ny, text: '坠入裂隙!', color: '#c084fc' });
    unit.shield = 0;
    damageUnit(state, unit, 99, '坠落深渊');
    return true;
  }

  if (targetTile.type === TILE.BARREL) {
    emitFx(state, { type: 'shake', power: 8 });
    damageUnit(state, unit, 1, '撞爆矿桶');
    detonateBarrel(state, nx, ny);
    return false;
  }

  if (targetTile.type !== TILE.FLOOR) {
    emitFx(state, { type: 'shake', power: 5 });
    emitFx(state, { type: 'floatText', x: nx, y: ny, text: '撞墙!', color: '#fb923c' });
    damageUnit(state, unit, 1, '撞墙');
    damageTile(state, nx, ny, 1, false);
    return false;
  }

  moveUnit(state, unit, nx, ny);
  emitFx(state, { type: 'floatText', x: nx, y: ny, text: reason, color: '#fde047' });
  return true;
}

export function detonateBarrel(state, x, y) {
  if (!inBounds(x, y)) return;
  const tile = state.grid[y][x];
  if (tile.type !== TILE.BARREL) return;
  state.terrainRevision = (state.terrainRevision || 0) + 1;

  tile.type = TILE.FLOOR;
  tile.hp = 0;
  tile.maxHp = 0;
  state.score += 50;
  emitFx(state, { type: 'explosion', x, y, radius: 1.45, color: '#f97316' });
  emitFx(state, { type: 'shake', power: 11 });
  emitFx(state, { type: 'sfx', key: 'blast' });
  addLog(state, `高爆矿桶 (${x + 1},${y + 1}) 链式引爆！`, 'warn');

  for (const d of DIRS) {
    const ax = x + d.dx;
    const ay = y + d.dy;
    if (!inBounds(ax, ay)) continue;
    const u = getUnitAt(state, ax, ay);
    if (u) {
      damageUnit(state, u, 2, '矿桶链爆');
      if (u.hp > 0) pushUnit(state, u, d.dx, d.dy, '震退');
    }
    damageTile(state, ax, ay, 2, true);
  }
}

export function executeBreachBlast(state, cx, cy) {
  emitFx(state, { type: 'explosion', x: cx, y: cy, radius: 1.5, color: '#fb923c' });
  emitFx(state, { type: 'shake', power: 10 });
  emitFx(state, { type: 'sfx', key: 'blast' });

  // 中心格：拆墙 / 炸桶 / 伤敌
  const centerUnit = getUnitAt(state, cx, cy);
  if (centerUnit) {
    damageUnit(state, centerUnit, 2, '定向爆破');
  }
  damageTile(state, cx, cy, 2, true);

  // 十字相邻 4 格：拆可爆破矿壁 + 震退单位 + 引爆矿桶
  for (const d of DIRS) {
    const ax = cx + d.dx;
    const ay = cy + d.dy;
    if (!inBounds(ax, ay)) continue;
    const u = getUnitAt(state, ax, ay);
    if (u) {
      damageUnit(state, u, 1, '冲击波');
      if (u.hp > 0) {
        pushUnit(state, u, d.dx, d.dy, '震退');
      }
    }
    const t = state.grid[ay][ax];
    if (t.type === TILE.CRACKED || t.type === TILE.BARREL) {
      damageTile(state, ax, ay, 2, true);
    }
  }
}
