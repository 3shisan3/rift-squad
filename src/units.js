// src/units.js — 3 人战术小队定义、技能目标计算、预览与执行

import { TILE, DIRS, GRID_SIZE, inBounds, manhattan, getUnitAt, traceRay } from './grid.js';
import { emitFx, addLog, damageUnit, damageTile, pushUnit, deployBarricade, executeBreachBlast } from './terrain.js';

export const SQUAD_TEMPLATES = [
  {
    id: 'vanguard',
    role: 'vanguard',
    name: '先锋 · 铁壁',
    shortName: '先锋',
    tag: '近战击退',
    sprite: 'unit_vanguard',
    accent: '#38bdf8',
    maxHp: 5,
    moveRange: 3,
    skills: [
      {
        id: 'shield_bash',
        name: '盾击突刺',
        short: '伤2+推1',
        rangeText: '近战 1 格',
        desc: '对相邻目标造成 2 伤害并击退 1 格（撞墙/互撞 +1 伤，推入深渊秒杀）',
        icon: 'icon_target',
      },
      {
        id: 'aegis_brace',
        name: '铁壁固守',
        short: '护盾+2',
        rangeText: '自身',
        desc: '立即获得 2 点护盾抵挡敌方冲撞或炮击，适合前排卡位',
        icon: 'icon_star',
      },
    ],
  },
  {
    id: 'marksman',
    role: 'marksman',
    name: '狙击 · 鹰眼',
    shortName: '狙击',
    tag: '直线狙杀',
    sprite: 'unit_marksman',
    accent: '#22d3ee',
    maxHp: 3,
    moveRange: 2,
    skills: [
      {
        id: 'rail_shot',
        name: '穿甲磁轨',
        short: '直线3伤',
        rangeText: '直线 5 格',
        desc: '沿直线发射磁轨弹（被墙/掩体阻挡），命中首位目标造成 3 伤害并击退 1 格',
        icon: 'icon_target',
      },
      {
        id: 'pull_shot',
        name: '磁钩牵引',
        short: '越墙拉1',
        rangeText: '2-4 格',
        desc: '越过掩体精准点射敌人，造成 1 伤害并将其向自己拉近 1 格',
        icon: 'icon_warning',
      },
    ],
  },
  {
    id: 'demolisher',
    role: 'demolisher',
    name: '爆破 · 火药',
    shortName: '爆破',
    tag: '拆墙/造掩体',
    sprite: 'unit_demolisher',
    accent: '#f59e0b',
    maxHp: 4,
    moveRange: 2,
    skills: [
      {
        id: 'breach_blast',
        name: '定向爆破',
        short: '拆墙+震退',
        rangeText: '抛射 1-3 格',
        desc: '炸毁中心与十字相邻裂纹矿壁，对中心造成 2 伤、震退周围 4 格单位（可引爆矿桶）',
        icon: 'icon_warning',
      },
      {
        id: 'deploy_barricade',
        name: '部署掩体',
        short: '建2血掩体',
        rangeText: '空地 1-2 格',
        desc: '在空地立起 2 HP 战术掩体，直接截断敌方冲撞路线或远程炮火',
        icon: 'icon_build',
      },
    ],
  },
];

export function createSquad() {
  return SQUAD_TEMPLATES.map((tpl) => ({
    ...tpl,
    team: 'player',
    hp: tpl.maxHp,
    shield: 0,
    x: -1,
    y: -1,
    placed: false,
    moved: false,
    acted: false,
    selectedSkill: 0,
  }));
}

export function getSkillTargets(state, unit, skillIndex = unit.selectedSkill) {
  const targets = [];
  if (!unit || unit.hp <= 0 || unit.acted) return targets;
  const skill = unit.skills[skillIndex];
  if (!skill) return targets;

  if (skill.id === 'shield_bash') {
    for (const d of DIRS) {
      const nx = unit.x + d.dx;
      const ny = unit.y + d.dy;
      if (!inBounds(nx, ny)) continue;
      const u = getUnitAt(state, nx, ny);
      const t = state.grid[ny][nx];
      if (u || t.type === TILE.BARREL || t.type === TILE.CRACKED || t.type === TILE.COVER) {
        targets.push({ x: nx, y: ny, dx: d.dx, dy: d.dy });
      }
    }
    return targets;
  }

  if (skill.id === 'aegis_brace') {
    targets.push({ x: unit.x, y: unit.y });
    return targets;
  }

  if (skill.id === 'rail_shot') {
    for (const d of DIRS) {
      const ray = traceRay(state, unit.x, unit.y, d.dx, d.dy, 5);
      for (const cell of ray.path) {
        targets.push({ x: cell.x, y: cell.y, dx: d.dx, dy: d.dy, ray });
      }
    }
    return targets;
  }

  if (skill.id === 'pull_shot') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const dist = manhattan(unit.x, unit.y, x, y);
        if (dist < 2 || dist > 4) continue;
        // 同行或同列方便明确拉拽方向，或任意目标沿主轴拉近
        const u = getUnitAt(state, x, y);
        if (u && u.team === 'enemy') {
          targets.push({ x, y });
        }
      }
    }
    return targets;
  }

  if (skill.id === 'breach_blast') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const dist = manhattan(unit.x, unit.y, x, y);
        if (dist < 1 || dist > 3) continue;
        if (state.grid[y][x].type === TILE.BEDROCK) continue;
        targets.push({ x, y });
      }
    }
    return targets;
  }

  if (skill.id === 'deploy_barricade') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const dist = manhattan(unit.x, unit.y, x, y);
        if (dist < 1 || dist > 2) continue;
        if (state.grid[y][x].type !== TILE.FLOOR) continue;
        if (getUnitAt(state, x, y)) continue;
        targets.push({ x, y });
      }
    }
    return targets;
  }

  return targets;
}

export function getSkillPreview(state, unit, skillIndex, tx, ty) {
  const skill = unit?.skills[skillIndex];
  if (!skill) return null;

  if (skill.id === 'breach_blast') {
    const cells = [{ x: tx, y: ty, kind: 'center' }];
    for (const d of DIRS) {
      const ax = tx + d.dx;
      const ay = ty + d.dy;
      if (inBounds(ax, ay)) {
        cells.push({ x: ax, y: ay, kind: 'push', dx: d.dx, dy: d.dy });
      }
    }
    return { kind: 'aoe', cells };
  }

  if (skill.id === 'rail_shot') {
    const dx = Math.sign(tx - unit.x);
    const dy = Math.sign(ty - unit.y);
    if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) return null;
    const ray = traceRay(state, unit.x, unit.y, dx, dy, 5);
    return { kind: 'ray', from: { x: unit.x, y: unit.y }, path: ray.path, endX: ray.endX, endY: ray.endY };
  }

  if (skill.id === 'shield_bash') {
    const dx = Math.sign(tx - unit.x);
    const dy = Math.sign(ty - unit.y);
    return { kind: 'push', x: tx, y: ty, dx, dy };
  }

  if (skill.id === 'deploy_barricade') {
    return { kind: 'build', x: tx, y: ty };
  }

  return { kind: 'single', x: tx, y: ty };
}

export function executeUnitSkill(state, unit, skillIndex, tx, ty) {
  const skill = unit.skills[skillIndex];
  if (!skill || unit.acted || unit.hp <= 0) return false;

  if (skill.id === 'shield_bash') {
    const dx = Math.sign(tx - unit.x);
    const dy = Math.sign(ty - unit.y);
    if (manhattan(unit.x, unit.y, tx, ty) !== 1) return false;

    emitFx(state, { type: 'slash', x: tx, y: ty, color: '#38bdf8' });
    emitFx(state, { type: 'sfx', key: 'shield_bash' });
    const target = getUnitAt(state, tx, ty);
    if (target) {
      damageUnit(state, target, 2, '盾击');
      if (target.hp > 0) {
        pushUnit(state, target, dx, dy, '击退');
      }
      addLog(state, `${unit.shortName} 盾击 ${target.name}！`, 'accent');
    } else {
      damageTile(state, tx, ty, 2, false);
      addLog(state, `${unit.shortName} 撞击前方障碍 (${tx + 1},${ty + 1})`, 'accent');
    }
    unit.acted = true;
    return true;
  }

  if (skill.id === 'aegis_brace') {
    unit.shield = Math.min(4, (unit.shield || 0) + 2);
    emitFx(state, { type: 'ring', x: unit.x, y: unit.y, color: '#38bdf8' });
    emitFx(state, { type: 'floatText', x: unit.x, y: unit.y, text: '护盾 +2', color: '#38bdf8' });
    emitFx(state, { type: 'sfx', key: 'build_cover' });
    addLog(state, `${unit.shortName} 展开铁壁护盾 (+2)`, 'accent');
    unit.acted = true;
    return true;
  }

  if (skill.id === 'rail_shot') {
    const dx = Math.sign(tx - unit.x);
    const dy = Math.sign(ty - unit.y);
    if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) return false;
    const ray = traceRay(state, unit.x, unit.y, dx, dy, 5);
    emitFx(state, {
      type: 'beam',
      x1: unit.x,
      y1: unit.y,
      x2: ray.endX,
      y2: ray.endY,
      color: '#22d3ee',
    });
    emitFx(state, { type: 'sfx', key: 'sniper_shot' });
    emitFx(state, { type: 'shake', power: 5 });

    if (ray.hitType === 'unit' && ray.hitUnit) {
      damageUnit(state, ray.hitUnit, 3, '磁轨狙杀');
      if (ray.hitUnit.hp > 0) {
        pushUnit(state, ray.hitUnit, dx, dy, '穿透击退');
      }
      addLog(state, `${unit.shortName} 磁轨命中 ${ray.hitUnit.name}！`, 'accent');
    } else if (ray.hitType === 'tile') {
      damageTile(state, ray.endX, ray.endY, 1, false);
      addLog(state, `${unit.shortName} 磁轨弹击中障碍 (${ray.endX + 1},${ray.endY + 1})`, 'info');
    } else {
      addLog(state, `${unit.shortName} 磁轨射击落空`, 'info');
    }
    unit.acted = true;
    return true;
  }

  if (skill.id === 'pull_shot') {
    const target = getUnitAt(state, tx, ty);
    if (!target || target.team !== 'enemy') return false;
    const ddx = unit.x - target.x;
    const ddy = unit.y - target.y;
    const pullX = Math.abs(ddx) >= Math.abs(ddy) ? Math.sign(ddx) : 0;
    const pullY = Math.abs(ddy) > Math.abs(ddx) ? Math.sign(ddy) : 0;

    emitFx(state, { type: 'beam', x1: unit.x, y1: unit.y, x2: tx, y2: ty, color: '#a855f7' });
    emitFx(state, { type: 'sfx', key: 'sniper_shot' });
    damageUnit(state, target, 1, '磁钩牵引');
    if (target.hp > 0) {
      pushUnit(state, target, pullX, pullY, '拉拽');
    }
    addLog(state, `${unit.shortName} 磁钩拉近 ${target.name}！`, 'accent');
    unit.acted = true;
    return true;
  }

  if (skill.id === 'breach_blast') {
    const dist = manhattan(unit.x, unit.y, tx, ty);
    if (dist < 1 || dist > 3) return false;
    if (state.grid[ty][tx].type === TILE.BEDROCK) return false;
    executeBreachBlast(state, tx, ty);
    addLog(state, `${unit.shortName} 在 (${tx + 1},${ty + 1}) 引爆定向炸药！`, 'accent');
    unit.acted = true;
    return true;
  }

  if (skill.id === 'deploy_barricade') {
    const dist = manhattan(unit.x, unit.y, tx, ty);
    if (dist < 1 || dist > 2) return false;
    const ok = deployBarricade(state, tx, ty);
    if (!ok) return false;
    unit.acted = true;
    return true;
  }

  return false;
}
