// src/grid.js — 6×6 战术网格数据结构、BFS 移动寻路与射线检测

export const GRID_SIZE = 6;

export const TILE = {
  FLOOR: 0,
  BEDROCK: 1,
  CRACKED: 2,
  COVER: 3,
  BARREL: 4,
  CHASM: 5,
};

export const DIRS = [
  { dx: 0, dy: -1, name: 'N' },
  { dx: 1, dy: 0, name: 'E' },
  { dx: 0, dy: 1, name: 'S' },
  { dx: -1, dy: 0, name: 'W' },
];

export function inBounds(x, y) {
  return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE;
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function createGrid(layoutRows) {
  const tiles = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const ch = layoutRows[y][x];
      let type = TILE.FLOOR;
      let hp = 0;
      let maxHp = 0;
      if (ch === '#') {
        type = TILE.BEDROCK;
      } else if (ch === 'W') {
        type = TILE.CRACKED;
        hp = 2;
        maxHp = 2;
      } else if (ch === 'C') {
        type = TILE.COVER;
        hp = 2;
        maxHp = 2;
      } else if (ch === 'B') {
        type = TILE.BARREL;
        hp = 1;
        maxHp = 1;
      } else if (ch === 'X') {
        type = TILE.CHASM;
      }
      row.push({
        x,
        y,
        type,
        hp,
        maxHp,
        variant: (x * 7 + y * 13) % 2,
        prop: ch === 'O' ? 'ore' : ch === 'R' ? 'crystal' : null,
      });
    }
    tiles.push(row);
  }
  return tiles;
}

export function isWalkable(grid, x, y) {
  if (!inBounds(x, y)) return false;
  return grid[y][x].type === TILE.FLOOR;
}

export function blocksProjectile(grid, x, y) {
  if (!inBounds(x, y)) return true;
  const t = grid[y][x].type;
  return t === TILE.BEDROCK || t === TILE.CRACKED || t === TILE.COVER || t === TILE.BARREL;
}

export function blocksMovement(grid, x, y) {
  if (!inBounds(x, y)) return true;
  const t = grid[y][x].type;
  return t !== TILE.FLOOR;
}

export function getUnitAt(state, x, y) {
  for (const u of state.squad) {
    if (u.hp > 0 && u.placed && u.x === x && u.y === y) return u;
  }
  for (const e of state.enemies) {
    if (e.hp > 0 && e.x === x && e.y === y) return e;
  }
  return null;
}

export function computeReachableTiles(state, unit) {
  const result = new Map();
  if (!unit || unit.hp <= 0) return result;
  const queue = [{ x: unit.x, y: unit.y, dist: 0 }];
  const visited = new Set([`${unit.x},${unit.y}`]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.dist > 0) {
      result.set(`${cur.x},${cur.y}`, cur.dist);
    }
    if (cur.dist >= unit.moveRange) continue;

    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const key = `${nx},${ny}`;
      if (!inBounds(nx, ny) || visited.has(key)) continue;
      if (!isWalkable(state.grid, nx, ny)) continue;
      const occupant = getUnitAt(state, nx, ny);
      if (occupant) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
    }
  }
  return result;
}

// 沿 BFS 距离回溯，移动动画逐格绕过矿壁。
export function movementPath(reachable, unit, x, y) {
  const path = [{ x, y }];
  for (let distance = reachable.get(`${x},${y}`); distance > 1; distance--) {
    const step = DIRS.find(d => reachable.get(`${x + d.dx},${y + d.dy}`) === distance - 1);
    x += step.dx;
    y += step.dy;
    path.unshift({ x, y });
  }
  path.unshift({ x: unit.x, y: unit.y });
  return path;
}

// 沿正交方向发射射线，返回经过的格子及最终命中点（单位或阻挡地形）
export function traceRay(state, startX, startY, dx, dy, maxRange = GRID_SIZE) {
  const path = [];
  let cx = startX + dx;
  let cy = startY + dy;
  let steps = 0;

  while (inBounds(cx, cy) && steps < maxRange) {
    steps++;
    const unit = getUnitAt(state, cx, cy);
    if (unit) {
      path.push({ x: cx, y: cy });
      return { path, hitType: 'unit', hitUnit: unit, hitTile: state.grid[cy][cx], endX: cx, endY: cy };
    }
    if (blocksProjectile(state.grid, cx, cy)) {
      path.push({ x: cx, y: cy });
      return { path, hitType: 'tile', hitUnit: null, hitTile: state.grid[cy][cx], endX: cx, endY: cy };
    }
    path.push({ x: cx, y: cy });
    cx += dx;
    cy += dy;
  }

  return {
    path,
    hitType: 'edge',
    hitUnit: null,
    hitTile: null,
    endX: path.length ? path[path.length - 1].x : startX,
    endY: path.length ? path[path.length - 1].y : startY,
  };
}

// 冲撞路径：遇到墙体、掩体、矿桶、深渊或单位即停
export function traceCharge(state, startX, startY, dx, dy, maxRange = GRID_SIZE) {
  const path = [];
  let cx = startX + dx;
  let cy = startY + dy;
  let lastWalkable = { x: startX, y: startY };
  let steps = 0;

  while (inBounds(cx, cy) && steps < maxRange) {
    steps++;
    const unit = getUnitAt(state, cx, cy);
    if (unit) {
      return {
        path,
        stopX: lastWalkable.x,
        stopY: lastWalkable.y,
        hitType: 'unit',
        hitUnit: unit,
        hitTile: state.grid[cy][cx],
        impactX: cx,
        impactY: cy,
      };
    }
    const tile = state.grid[cy][cx];
    if (tile.type === TILE.CHASM) {
      path.push({ x: cx, y: cy });
      return {
        path,
        stopX: cx,
        stopY: cy,
        hitType: 'chasm',
        hitUnit: null,
        hitTile: tile,
        impactX: cx,
        impactY: cy,
      };
    }
    if (tile.type !== TILE.FLOOR) {
      return {
        path,
        stopX: lastWalkable.x,
        stopY: lastWalkable.y,
        hitType: 'tile',
        hitUnit: null,
        hitTile: tile,
        impactX: cx,
        impactY: cy,
      };
    }
    path.push({ x: cx, y: cy });
    lastWalkable = { x: cx, y: cy };
    cx += dx;
    cy += dy;
  }

  return {
    path,
    stopX: lastWalkable.x,
    stopY: lastWalkable.y,
    hitType: 'edge',
    hitUnit: null,
    hitTile: null,
    impactX: lastWalkable.x,
    impactY: lastWalkable.y,
  };
}
