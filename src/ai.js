// src/ai.js — 敌人模板、移动寻路与意图执行（冲撞/远程/自爆/重炮/重甲/工兵）

import { TILE, DIRS, inBounds, manhattan, isWalkable, getUnitAt, traceRay, traceCharge } from './grid.js';
import { moveUnit, emitFx, addLog, damageUnit, damageTile, pushUnit } from './terrain.js';
import { recomputeEnemyIntent } from './intent.js';

export const ENEMY_TEMPLATES = {
  charger: {
    type: 'charger',
    name: '冲撞机甲',
    shortName: '冲撞',
    intentKind: 'charge',
    sprite: 'enemy_charger',
    maxHp: 3,
    moveRange: 1,
    damage: 2,
    range: 5,
    scoreValue: 130,
    badgeColor: '#f97316',
  },
  gunner: {
    type: 'gunner',
    name: '裂隙炮手',
    shortName: '炮手',
    intentKind: 'shoot',
    sprite: 'enemy_gunner',
    maxHp: 3,
    moveRange: 1,
    damage: 2,
    range: 5,
    scoreValue: 140,
    badgeColor: '#ef4444',
  },
  bomber: {
    type: 'bomber',
    name: '自爆工蜂',
    shortName: '自爆',
    intentKind: 'explode',
    sprite: 'enemy_bomber',
    maxHp: 2,
    moveRange: 2,
    damage: 3,
    blastRadius: 1,
    scoreValue: 150,
    badgeColor: '#e11d48',
  },
  siege: {
    type: 'siege',
    name: '重炮坦克',
    shortName: '重炮',
    intentKind: 'shoot',
    sprite: 'enemy_siege',
    maxHp: 4,
    moveRange: 1,
    damage: 3,
    range: 5,
    scoreValue: 180,
    badgeColor: '#dc2626',
  },
  juggernaut: {
    type: 'juggernaut',
    name: '重甲冲城车',
    shortName: '重甲',
    intentKind: 'charge',
    sprite: 'enemy_juggernaut',
    maxHp: 5,
    moveRange: 1,
    damage: 3,
    range: 5,
    scoreValue: 220,
    badgeColor: '#ea580c',
  },
  sapper: {
    type: 'sapper',
    name: '裂隙爆兵',
    shortName: '爆兵',
    intentKind: 'explode',
    sprite: 'enemy_sapper',
    maxHp: 3,
    moveRange: 2,
    damage: 3,
    blastRadius: 2,
    scoreValue: 190,
    badgeColor: '#be123c',
  },
};

export function createEnemies(specs) {
  return specs.map((spec, idx) => {
    const tpl = ENEMY_TEMPLATES[spec.type] || ENEMY_TEMPLATES.charger;
    return {
      ...tpl,
      id: `enemy_${idx + 1}_${spec.type}`,
      team: 'enemy',
      hp: tpl.maxHp,
      shield: 0,
      x: spec.x,
      y: spec.y,
      order: idx + 1,
      intent: null,
    };
  });
}

// 执行单个敌人当前已预告的意图
export function executeSingleEnemyIntent(state, enemy) {
  if (!enemy || enemy.hp <= 0 || !enemy.intent) return;
  recomputeEnemyIntent(state, enemy);
  const it = enemy.intent;

  if (it.kind === 'charge') {
    const res = traceCharge(state, enemy.x, enemy.y, it.dx, it.dy, it.range || 5);
    const sx = enemy.x;
    const sy = enemy.y;
    moveUnit(state, enemy, res.stopX, res.stopY);

    if (sx !== enemy.x || sy !== enemy.y) {
      emitFx(state, { type: 'beam', x1: sx, y1: sy, x2: enemy.x, y2: enemy.y, color: '#fb923c' });
    }

    if (res.hitType === 'chasm') {
      emitFx(state, { type: 'shake', power: 8 });
      emitFx(state, { type: 'floatText', x: enemy.x, y: enemy.y, text: '冲入深渊!', color: '#c084fc' });
      damageUnit(state, enemy, 99, '冲入裂隙');
      return;
    }

    if (res.hitType === 'unit' && res.hitUnit) {
      emitFx(state, { type: 'shake', power: 8 });
      emitFx(state, { type: 'sfx', key: 'impact' });
      damageUnit(state, res.hitUnit, it.damage, `${enemy.shortName}冲撞`);
      if (res.hitUnit.hp > 0) {
        pushUnit(state, res.hitUnit, it.dx, it.dy, '撞飞');
      }
      addLog(state, `${enemy.name} 冲撞命中 ${res.hitUnit.name}！`, res.hitUnit.team === 'player' ? 'danger' : 'good');
    } else if (res.hitType === 'tile') {
      emitFx(state, { type: 'shake', power: 6 });
      emitFx(state, { type: 'sfx', key: 'impact' });
      damageTile(state, res.impactX, res.impactY, 1, false);
      // 撞上障碍或掩体自损 1 点（奖励玩家卡位造掩体！）
      if (res.hitTile && (res.hitTile.type === TILE.COVER || res.hitTile.type === TILE.BEDROCK || res.hitTile.type === TILE.CRACKED)) {
        emitFx(state, { type: 'floatText', x: enemy.x, y: enemy.y, text: '撞停 -1', color: '#38bdf8' });
        damageUnit(state, enemy, 1, '撞障自损');
        addLog(state, `${enemy.name} 撞上障碍自损 1 点！`, 'good');
      }
    }
    return;
  }

  if (it.kind === 'shoot') {
    const ray = traceRay(state, enemy.x, enemy.y, it.dx, it.dy, it.range || 5);
    emitFx(state, { type: 'beam', x1: enemy.x, y1: enemy.y, x2: ray.endX, y2: ray.endY, color: '#ef4444' });
    emitFx(state, { type: 'sfx', key: 'enemy_shot' });
    emitFx(state, { type: 'shake', power: 5 });

    if (ray.hitType === 'unit' && ray.hitUnit) {
      damageUnit(state, ray.hitUnit, it.damage, `${enemy.shortName}炮击`);
      addLog(state, `${enemy.name} 炮火击中 ${ray.hitUnit.name}！`, ray.hitUnit.team === 'player' ? 'danger' : 'good');
    } else if (ray.hitType === 'tile') {
      damageTile(state, ray.endX, ray.endY, 1, false);
      addLog(state, `${enemy.name} 的炮击被障碍 (${ray.endX + 1},${ray.endY + 1}) 挡下！`, 'good');
    }
    return;
  }

  if (it.kind === 'explode') {
    const cells = it.cells || [{ x: enemy.x, y: enemy.y }];
    emitFx(state, { type: 'explosion', x: enemy.x, y: enemy.y, radius: it.radius >= 2 ? 1.85 : 1.4, color: '#ef4444' });
    emitFx(state, { type: 'shake', power: 11 });
    emitFx(state, { type: 'sfx', key: 'blast' });

    // 先标记自毁，避免重复触发
    const cx = enemy.x;
    const cy = enemy.y;
    enemy.hp = 0;
    state.stats.kills += 1;
    state.score += Math.round((enemy.scoreValue || 150) * 0.6);
    addLog(state, `${enemy.name} 在 (${cx + 1},${cy + 1}) 引爆！`, 'warn');

    for (const c of cells) {
      if (c.x === cx && c.y === cy) continue;
      const u = getUnitAt(state, c.x, c.y);
      if (u && u.hp > 0) {
        damageUnit(state, u, it.damage, '自爆波及');
      }
      damageTile(state, c.x, c.y, 2, true);
    }
  }
}

// 敌人在新回合开始前向最近小队成员移动 1-2 步以准备下回合意图
export function repositionEnemies(state) {
  const aliveSquad = state.squad.filter((u) => u.hp > 0 && u.placed);
  if (aliveSquad.length === 0) return;

  for (const e of state.enemies) {
    if (e.hp <= 0) continue;

    // 找最近队员
    let nearest = aliveSquad[0];
    let minDist = manhattan(e.x, e.y, nearest.x, nearest.y);
    for (const u of aliveSquad) {
      const d = manhattan(e.x, e.y, u.x, u.y);
      if (d < minDist) {
        minDist = d;
        nearest = u;
      }
    }

    // 远程炮手如果已经与某队员同行/同列且有视线，保持架炮位
    if (e.intentKind === 'shoot') {
      let hasLine = false;
      for (const d of DIRS) {
        const ray = traceRay(state, e.x, e.y, d.dx, d.dy, e.range || 5);
        if (ray.hitType === 'unit' && ray.hitUnit?.team === 'player') {
          hasLine = true;
          break;
        }
      }
      if (hasLine) continue;
    }

    const steps = e.moveRange || 1;
    for (let s = 0; s < steps; s++) {
      let bestMove = null;
      let bestScore = -999;

      for (const d of DIRS) {
        const nx = e.x + d.dx;
        const ny = e.y + d.dy;
        if (!inBounds(nx, ny)) continue;
        if (!isWalkable(state.grid, nx, ny)) continue;
        if (getUnitAt(state, nx, ny)) continue;

        const newDist = manhattan(nx, ny, nearest.x, nearest.y);
        let score = -newDist * 10;
        // 炮手/冲撞喜欢对齐行或列
        if ((e.intentKind === 'shoot' || e.intentKind === 'charge') && (nx === nearest.x || ny === nearest.y)) {
          score += 14;
        }
        // 自爆工兵喜欢贴脸
        if (e.intentKind === 'explode' && newDist <= 1) {
          score += 25;
        }
        if (score > bestScore) {
          bestScore = score;
          bestMove = { x: nx, y: ny };
        }
      }

      if (bestMove) {
        const curScore = -manhattan(e.x, e.y, nearest.x, nearest.y) * 10;
        if (bestScore > curScore - 2) {
          moveUnit(state, e, bestMove.x, bestMove.y);
          emitFx(state, { type: 'sfx', key: 'step', volume: 0.35 });
        } else {
          break;
        }
      }
    }
  }
}
