// src/intent.js — 敌人意图全可见：规划、动态重算与网格预告数据

import { TILE, DIRS, GRID_SIZE, inBounds, manhattan, traceRay, traceCharge } from './grid.js';

function pickClosestSquad(state, enemy) {
  let best = null;
  let bestDist = Infinity;
  for (const u of state.squad) {
    if (u.hp <= 0 || !u.placed) continue;
    const d = manhattan(enemy.x, enemy.y, u.x, u.y);
    if (d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  return best;
}

// 为单个敌人锁定本回合意图方向/类型
export function planEnemyIntent(state, enemy) {
  if (!enemy || enemy.hp <= 0) {
    enemy.intent = null;
    return null;
  }

  const target = pickClosestSquad(state, enemy);
  if (!target) {
    enemy.intent = null;
    return null;
  }

  // 自爆型 / 工兵：锁定以自身为中心的爆破区（若离队员很近直接引爆，否则朝队员方向投射小爆区）
  if (enemy.intentKind === 'explode') {
    enemy.intent = {
      kind: 'explode',
      damage: enemy.damage,
      radius: enemy.blastRadius || 1,
      cells: [],
      label: `自爆 ${enemy.damage}`,
    };
    recomputeEnemyIntent(state, enemy);
    return enemy.intent;
  }

  // 冲撞型 / 重甲冲撞：选择朝向最近队员且能命中最优轴线的方向
  if (enemy.intentKind === 'charge') {
    let bestDir = null;
    let bestScore = -999;

    for (const d of DIRS) {
      const res = traceCharge(state, enemy.x, enemy.y, d.dx, d.dy, enemy.range || 5);
      let score = 0;
      if (res.hitType === 'unit' && res.hitUnit?.team === 'player') {
        score = 100 - res.path.length;
      } else if (res.hitType === 'chasm') {
        score = -500; // 不主动冲进深渊
      } else {
        const endDist = manhattan(res.stopX, res.stopY, target.x, target.y);
        const curDist = manhattan(enemy.x, enemy.y, target.x, target.y);
        score = (curDist - endDist) * 12 + (res.path.length > 0 ? 4 : -20);
      }
      if (score > bestScore) {
        bestScore = score;
        bestDir = d;
      }
    }

    if (!bestDir) bestDir = DIRS[2];
    enemy.intent = {
      kind: 'charge',
      dx: bestDir.dx,
      dy: bestDir.dy,
      range: enemy.range || 5,
      damage: enemy.damage,
      path: [],
      impactX: enemy.x,
      impactY: enemy.y,
      hitType: 'edge',
      label: `冲撞 ${enemy.damage}`,
    };
    recomputeEnemyIntent(state, enemy);
    return enemy.intent;
  }

  // 远程炮手 / 重炮坦克：优先锁定能直击小队成员的直线，否则朝主轴方向架炮
  if (enemy.intentKind === 'shoot') {
    let chosenDir = null;
    let bestScore = -999;

    for (const d of DIRS) {
      const ray = traceRay(state, enemy.x, enemy.y, d.dx, d.dy, enemy.range || 5);
      let score = 0;
      if (ray.hitType === 'unit' && ray.hitUnit?.team === 'player') {
        score = 120 - ray.path.length;
      } else if (ray.hitType === 'tile' && ray.hitTile?.type === TILE.COVER) {
        // 即使被掩体挡住，若掩体后有队员也有压迫感
        const align = (d.dx !== 0 && Math.sign(target.x - enemy.x) === d.dx && target.y === enemy.y) ||
                      (d.dy !== 0 && Math.sign(target.y - enemy.y) === d.dy && target.x === enemy.x);
        score = align ? 65 : 5;
      } else {
        const dot = (target.x - enemy.x) * d.dx + (target.y - enemy.y) * d.dy;
        score = dot * 3;
      }
      if (score > bestScore) {
        bestScore = score;
        chosenDir = d;
      }
    }

    if (!chosenDir) chosenDir = DIRS[2];
    enemy.intent = {
      kind: 'shoot',
      dx: chosenDir.dx,
      dy: chosenDir.dy,
      range: enemy.range || 5,
      damage: enemy.damage,
      path: [],
      endX: enemy.x,
      endY: enemy.y,
      hitType: 'edge',
      label: `炮击 ${enemy.damage}`,
    };
    recomputeEnemyIntent(state, enemy);
    return enemy.intent;
  }

  return null;
}

// 玩家改地形或击退敌人后，立即动态刷新每个敌人的落点与危险格！
export function recomputeEnemyIntent(state, enemy) {
  if (!enemy || enemy.hp <= 0 || !enemy.intent) return;
  const intent = enemy.intent;

  if (intent.kind === 'explode') {
    const cells = [{ x: enemy.x, y: enemy.y }];
    for (const d of DIRS) {
      const ax = enemy.x + d.dx;
      const ay = enemy.y + d.dy;
      if (inBounds(ax, ay)) cells.push({ x: ax, y: ay });
    }
    if (intent.radius >= 2) {
      // 对角 4 格构成 3x3 爆破区
      for (const ox of [-1, 1]) {
        for (const oy of [-1, 1]) {
          const ax = enemy.x + ox;
          const ay = enemy.y + oy;
          if (inBounds(ax, ay)) cells.push({ x: ax, y: ay });
        }
      }
    }
    intent.cells = cells;
    return;
  }

  if (intent.kind === 'charge') {
    const res = traceCharge(state, enemy.x, enemy.y, intent.dx, intent.dy, intent.range || 5);
    intent.path = res.path;
    intent.stopX = res.stopX;
    intent.stopY = res.stopY;
    intent.impactX = res.impactX;
    intent.impactY = res.impactY;
    intent.hitType = res.hitType;
    intent.hitUnitId = res.hitUnit ? res.hitUnit.id : null;
    return;
  }

  if (intent.kind === 'shoot') {
    const ray = traceRay(state, enemy.x, enemy.y, intent.dx, intent.dy, intent.range || 5);
    intent.path = ray.path;
    intent.endX = ray.endX;
    intent.endY = ray.endY;
    intent.hitType = ray.hitType;
    intent.hitUnitId = ray.hitUnit ? ray.hitUnit.id : null;
  }
}

export function planAllIntents(state) {
  state.enemies.forEach((e, idx) => {
    e.order = idx + 1;
    if (e.hp > 0) planEnemyIntent(state, e);
    else e.intent = null;
  });
}

export function refreshAllIntents(state) {
  let order = 1;
  for (const e of state.enemies) {
    if (e.hp > 0) {
      e.order = order++;
      if (!e.intent) planEnemyIntent(state, e);
      else recomputeEnemyIntent(state, e);
    } else {
      e.intent = null;
    }
  }
}

// 统计当前哪些格子处于敌方意图危险中（用于战术高亮与提示）
export function getDangerCellSet(state) {
  const danger = new Set();
  for (const e of state.enemies) {
    if (e.hp <= 0 || !e.intent) continue;
    const it = e.intent;
    if (it.kind === 'explode') {
      for (const c of it.cells || []) danger.add(`${c.x},${c.y}`);
    } else if (it.kind === 'charge') {
      for (const c of it.path || []) danger.add(`${c.x},${c.y}`);
      if (it.impactX != null && it.impactY != null) danger.add(`${it.impactX},${it.impactY}`);
    } else if (it.kind === 'shoot') {
      for (const c of it.path || []) danger.add(`${c.x},${c.y}`);
    }
  }
  return danger;
}
