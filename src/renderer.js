// src/renderer.js — Canvas 2D 战术棋盘、真实贴图、敌人意图预告与特效粒子渲染器

import { GRID_SIZE, TILE } from './grid.js';
import { assets } from './assets.js';

export class TacticalRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.boardSize = 480;
    this.pad = 18;
    this.cellSize = 74;
    this.particles = [];
    this.beams = [];
    this.rings = [];
    this.floatTexts = [];
    this.shakeTime = 0;
    this.shakePower = 0;
    this.time = 0;
    this.spriteBounds = new WeakMap();
    this.moves = new Map();
    this.hits = new Map();
    this.terrainLayer = document.createElement('canvas');
    this.cachedGrid = null;
    this.animatedTiles = [];
  }

  clearEffects() {
    this.moves.clear();
    this.hits.clear();
    this.beams.length = this.rings.length = this.particles.length = this.floatTexts.length = 0;
    this.shakeTime = this.shakePower = 0;
  }

  _getSpriteBounds(img) {
    if (this.spriteBounds.has(img)) return this.spriteBounds.get(img);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const fallback = { x: 0, y: 0, w, h };
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h).data;
      let minX = w, minY = h, maxX = 0, maxY = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 24) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX && maxY >= minY) {
        const res = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
        this.spriteBounds.set(img, res);
        return res;
      }
    } catch {
      // ignore
    }
    this.spriteBounds.set(img, fallback);
    return fallback;
  }

  resize(cssSize) {
    const size = Math.max(240, Math.floor(cssSize));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.boardSize = size;
    this.pad = Math.max(12, Math.floor(size * 0.036));
    this.cellSize = (size - this.pad * 2) / GRID_SIZE;
    this.clearEffects();
    this.cachedGrid = null;
    this.canvas.width = Math.round(size * this.dpr);
    this.canvas.height = Math.round(size * this.dpr);
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
  }

  screenToCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.canvas.clientLeft) * this.boardSize / this.canvas.clientWidth - this.pad;
    const y = (clientY - rect.top - this.canvas.clientTop) * this.boardSize / this.canvas.clientHeight - this.pad;
    const gx = Math.floor(x / this.cellSize);
    const gy = Math.floor(y / this.cellSize);
    if (gx < 0 || gx >= GRID_SIZE || gy < 0 || gy >= GRID_SIZE) return null;
    return { x: gx, y: gy };
  }

  cellCenter(gx, gy) {
    return {
      x: this.pad + (gx + 0.5) * this.cellSize,
      y: this.pad + (gy + 0.5) * this.cellSize,
    };
  }

  cellRect(gx, gy) {
    return {
      x: this.pad + gx * this.cellSize,
      y: this.pad + gy * this.cellSize,
      w: this.cellSize,
      h: this.cellSize,
    };
  }

  consumeFxQueue(state, audio) {
    if (!state.fxQueue || state.fxQueue.length === 0) return;
    while (state.fxQueue.length > 0) {
      const fx = state.fxQueue.shift();
      if (fx.type === 'move') {
        const motion = this.moves.get(fx.unitId);
        // 同一轮重定位可能连续走两格。
        const path = motion?.start === this.time ? motion.path.concat(fx.path.slice(1)) : fx.path;
        this.moves.set(fx.unitId, { path, start: this.time, duration: 0.10 * (path.length - 1) });
      } else if (fx.type === 'sfx') {
        audio.play(fx.key, fx.volume ?? 0.55);
      } else if (fx.type === 'shake') {
        this.shakePower = Math.max(this.shakePower, fx.power || 6);
        this.shakeTime = Math.max(this.shakeTime, 0.24);
      } else if (fx.type === 'floatText') {
        const c = this.cellCenter(fx.x, fx.y);
        this.floatTexts.push({
          x: c.x,
          y: c.y - this.cellSize * 0.22,
          text: fx.text,
          color: fx.color || '#ffffff',
          life: 1.0,
          maxLife: 1.0,
        });
      } else if (fx.type === 'beam') {
        const p1 = this.cellCenter(fx.x1, fx.y1);
        const p2 = this.cellCenter(fx.x2, fx.y2);
        this.beams.push({
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          color: fx.color || '#22d3ee',
          life: 0.28,
          maxLife: 0.28,
        });
      } else if (fx.type === 'ring' || fx.type === 'slash') {
        const c = this.cellCenter(fx.x, fx.y);
        this.rings.push({
          x: c.x,
          y: c.y,
          maxR: this.cellSize * 0.65,
          color: fx.color || '#38bdf8',
          life: 0.32,
          maxLife: 0.32,
        });
      } else if (fx.type === 'explosion') {
        const c = this.cellCenter(fx.x, fx.y);
        const r = (fx.radius || 1.1) * this.cellSize;
        this.rings.push({
          x: c.x,
          y: c.y,
          maxR: r,
          color: fx.color || '#f97316',
          life: 0.38,
          maxLife: 0.38,
        });
        this.rings.push({ x: c.x, y: c.y, maxR: r * 0.55, color: '#fff1b2',
          life: 0.16, maxLife: 0.16, flare: true });
        for (let i = 0; i < 18; i++) {
          const ang = (Math.PI * 2 * i) / 18 + Math.random() * 0.3;
          const spd = (60 + Math.random() * 110) * (this.cellSize / 74);
          this.particles.push({
            x: c.x,
            y: c.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 3 + Math.random() * 4,
            color: i % 2 === 0 ? '#fbbf24' : (fx.color || '#f97316'),
            life: 0.42 + Math.random() * 0.2,
            maxLife: 0.62,
          });
        }
      } else if (fx.type === 'rubble' || fx.type === 'hit') {
        const c = this.cellCenter(fx.x, fx.y);
        if (fx.unitId) this.hits.set(fx.unitId, this.time + 0.20);
        const count = fx.type === 'rubble' ? 14 : 8;
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = (40 + Math.random() * 85) * (this.cellSize / 74);
          this.particles.push({
            x: c.x,
            y: c.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.5 + Math.random() * 3.5,
            color: fx.color || (i % 2 === 0 ? '#cbd5e1' : '#94a3b8'),
            life: 0.35 + Math.random() * 0.2,
            maxLife: 0.55,
          });
        }
      }
    }
  }

  update(dt) {
    this.time += dt;
    for (const [id, motion] of this.moves) {
      if (this.time >= motion.start + motion.duration) this.moves.delete(id);
    }
    for (const [id, until] of this.hits) {
      if (this.time >= until) this.hits.delete(id);
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakePower = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life -= dt;
      if (this.rings[i].life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      f.y -= 28 * dt;
      if (f.life <= 0) this.floatTexts.splice(i, 1);
    }
  }

  render(state, uiCtx) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 背景底板
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, this.boardSize, this.boardSize);

    // 震屏偏移
    if (this.shakeTime > 0) {
      const mag = this.shakePower * (this.shakeTime / 0.24);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    if (this.cachedGrid !== state.grid || this.cachedRevision !== state.terrainRevision) {
      this._cacheTerrain(state);
    }
    ctx.drawImage(this.terrainLayer, 0, 0, this.boardSize, this.boardSize);
    for (const { type, r } of this.animatedTiles) {
      if (type === TILE.BARREL) {
        ctx.strokeStyle = `rgba(249,115,22,${0.72 + 0.16 * Math.sin(this.time * 5)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
      } else {
        ctx.fillStyle = `rgba(147,51,234,${0.18 + 0.10 * Math.sin(this.time * 3)})`;
        ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      }
    }

    // 4. 部署区高亮（部署阶段）
    if (state.phase === 'DEPLOY' && state.sector) {
      const deployMarker = assets.getImage('marker_deploy', 'core');
      const pulse = 0.22 + 0.12 * Math.sin(this.time * 4.5);
      for (const pos of state.sector.deployZone) {
        const occupied = state.squad.some((u) => u.placed && u.x === pos.x && u.y === pos.y);
        if (occupied) continue;
        const r = this.cellRect(pos.x, pos.y);
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        if (deployMarker) {
          const s = r.w * 0.34;
          ctx.drawImage(deployMarker, r.x + (r.w - s) * 0.5, r.y + (r.h - s) * 0.5, s, s);
        }
      }
    }

    // 5. 我方可移动 / 技能目标高亮（对局阶段）
    if (state.phase === 'PLAY' && uiCtx) {
      if (uiCtx.mode === 'MOVE' && uiCtx.reachable) {
        for (const key of uiCtx.reachable.keys()) {
          const [gx, gy] = key.split(',').map(Number);
          const r = this.cellRect(gx, gy);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        }
      }

      if (uiCtx.mode === 'SKILL' && uiCtx.skillTargets) {
        for (const t of uiCtx.skillTargets) {
          const r = this.cellRect(t.x, t.y);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.26)';
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.88)';
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        }
      }

      // 悬停技能预览
      if (uiCtx.mode === 'SKILL' && uiCtx.skillPreview) {
        this._drawSkillPreview(ctx, uiCtx.skillPreview);
      }
    }

    // 6. 敌人意图全可见（底层危险格 + 连线箭头 + 落点警告）
    this._drawEnemyIntents(ctx, state);

    // 7. 渲染小队与敌方单位（真实 Retina 精灵 + 血条 + 状态）
    for (const e of state.enemies) {
      if (e.hp > 0) this._drawUnit(ctx, e, state, uiCtx);
    }
    for (const u of state.squad) {
      if (u.hp > 0 && u.placed) this._drawUnit(ctx, u, state, uiCtx);
    }

    // 8. 悬停格框
    if (uiCtx && uiCtx.hoverCell) {
      const r = this.cellRect(uiCtx.hoverCell.x, uiCtx.hoverCell.y);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    }

    // 9. 特效层（光束 / 冲击环 / 粒子 / 浮字）
    this._drawFx(ctx);

    ctx.restore();
  }

  _cacheTerrain(state) {
    this.cachedGrid = state.grid;
    this.cachedRevision = state.terrainRevision;
    this.animatedTiles = [];
    this.terrainLayer.width = this.canvas.width;
    this.terrainLayer.height = this.canvas.height;
    const ctx = this.terrainLayer.getContext('2d');
    ctx.scale(this.dpr, this.dpr);
    const sectorPack = state.sector ? state.sector.pack : 'sector1';

    // 1. 棋盘外框装饰
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(this.pad - 3, this.pad - 3, this.cellSize * GRID_SIZE + 6, this.cellSize * GRID_SIZE + 6);

    // 2. 坐标刻度
    ctx.fillStyle = '#64748b';
    ctx.font = `600 ${Math.max(9, Math.floor(this.pad * 0.62))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
    for (let i = 0; i < GRID_SIZE; i++) {
      const cx = this.pad + (i + 0.5) * this.cellSize;
      const cy = this.pad + (i + 0.5) * this.cellSize;
      ctx.fillText(cols[i], cx, this.pad * 0.45);
      ctx.fillText(String(i + 1), this.pad * 0.45, cy);
    }

    // 3. 地形格子渲染（真实贴图）
    const floorA = assets.getImage('floor_a', sectorPack);
    const floorB = assets.getImage('floor_b', sectorPack);
    const wallBedrock = assets.getImage('wall_sector', sectorPack, true) || assets.getImage('wall_bedrock', 'core');
    const wallCracked = assets.getImage('wall_cracked', 'core');
    const coverBarricade = assets.getImage('cover_barricade', 'core');
    const coverRubble = assets.getImage('cover_rubble', 'core');
    const barrelImg = assets.getImage('prop_explosive', 'core');
    const chasmImg = assets.getImage('tile_chasm', 'core');
    const riftCrystal = assets.getImage('prop_rift_crystal', 'core');

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y][x];
        const r = this.cellRect(x, y);

        // 地板底图
        const baseFloor = tile.variant === 0 ? floorA : floorB;
        if (baseFloor) {
          ctx.drawImage(baseFloor, r.x, r.y, r.w, r.h);
          // 压暗一点提高前景角色与意图对比度
          ctx.fillStyle = 'rgba(10, 15, 28, 0.30)';
          ctx.fillRect(r.x, r.y, r.w, r.h);
        } else {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#1e293b' : '#182234';
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }

        // 特殊地形
        if (tile.type === TILE.CHASM) {
          if (chasmImg) {
            ctx.drawImage(chasmImg, r.x + 1, r.y + 1, r.w - 2, r.h - 2);
          }
          this.animatedTiles.push({ type: tile.type, r });
          if (riftCrystal) {
            const s = r.w * 0.42;
            ctx.globalAlpha = 0.7;
            ctx.drawImage(riftCrystal, r.x + (r.w - s) * 0.5, r.y + (r.h - s) * 0.5, s, s);
            ctx.globalAlpha = 1;
          }
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
        } else if (tile.type === TILE.BEDROCK) {
          if (wallBedrock) {
            ctx.drawImage(wallBedrock, r.x + 1, r.y + 1, r.w - 2, r.h - 2);
          }
          ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
          ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        } else if (tile.type === TILE.CRACKED) {
          if (wallCracked) {
            ctx.drawImage(wallCracked, r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          }
          // 可爆破标识角标
          this._drawTileHpPips(ctx, r, tile.hp, tile.maxHp, '#f59e0b');
        } else if (tile.type === TILE.COVER) {
          const img = tile.deployed ? coverBarricade : (coverRubble || coverBarricade);
          if (img) {
            ctx.drawImage(img, r.x + 4, r.y + 4, r.w - 8, r.h - 8);
          }
          this._drawTileHpPips(ctx, r, tile.hp, tile.maxHp, '#38bdf8');
        } else if (tile.type === TILE.BARREL) {
          if (barrelImg) {
            ctx.drawImage(barrelImg, r.x + 4, r.y + 4, r.w - 8, r.h - 8);
          }
          this.animatedTiles.push({ type: tile.type, r });
        }

        // 精细网格线
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
      }
    }
  }

  _drawTileHpPips(ctx, r, hp, maxHp, color) {
    if (!maxHp) return;
    const w = 10;
    const h = 4;
    const gap = 3;
    const total = maxHp * w + (maxHp - 1) * gap;
    const sx = r.x + (r.w - total) * 0.5;
    const sy = r.y + r.h - 9;
    for (let i = 0; i < maxHp; i++) {
      ctx.fillStyle = i < hp ? color : 'rgba(15, 23, 42, 0.75)';
      ctx.fillRect(sx + i * (w + gap), sy, w, h);
    }
  }

  _drawSkillPreview(ctx, preview) {
    if (preview.kind === 'aoe') {
      for (const c of preview.cells) {
        const r = this.cellRect(c.x, c.y);
        ctx.fillStyle = c.kind === 'center' ? 'rgba(249, 115, 22, 0.50)' : 'rgba(251, 191, 36, 0.32)';
        ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        if (c.kind === 'push' && (c.dx || c.dy)) {
          const center = this.cellCenter(c.x, c.y);
          this._drawArrowHead(ctx, center.x + c.dx * r.w * 0.25, center.y + c.dy * r.h * 0.25, c.dx, c.dy, '#fde047', 7);
        }
      }
    } else if (preview.kind === 'ray') {
      const p1 = this.cellCenter(preview.from.x, preview.from.y);
      const p2 = this.cellCenter(preview.endX, preview.endY);
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.92)';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    } else if (preview.kind === 'build') {
      const r = this.cellRect(preview.x, preview.y);
      const img = assets.getImage('cover_barricade', 'core');
      if (img) {
        ctx.save();
        ctx.globalAlpha = 0.65;
        ctx.drawImage(img, r.x + 5, r.y + 5, r.w - 10, r.h - 10);
        ctx.restore();
      }
    } else if (preview.kind === 'push') {
      const r = this.cellRect(preview.x, preview.y);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
      const c = this.cellCenter(preview.x, preview.y);
      this._drawArrowHead(ctx, c.x + preview.dx * r.w * 0.28, c.y + preview.dy * r.h * 0.28, preview.dx, preview.dy, '#38bdf8', 8);
    }
  }

  _drawEnemyIntents(ctx, state) {
    const pulse = 0.55 + 0.35 * Math.sin(this.time * 5.2);
    const dangerMarker = assets.getImage('marker_danger', 'core');

    for (const e of state.enemies) {
      if (e.hp <= 0 || !e.intent) continue;
      const it = e.intent;

      if (it.kind === 'explode') {
        for (const c of it.cells || []) {
          const r = this.cellRect(c.x, c.y);
          ctx.fillStyle = `rgba(225, 29, 72, ${0.20 + pulse * 0.18})`;
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          ctx.strokeStyle = `rgba(251, 113, 133, ${0.55 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        }
      } else if (it.kind === 'charge') {
        // 冲撞路线高亮
        for (const c of it.path || []) {
          const r = this.cellRect(c.x, c.y);
          ctx.fillStyle = `rgba(249, 115, 22, ${0.16 + pulse * 0.14})`;
          ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        }
        const from = this.cellCenter(e.x, e.y);
        const to = this.cellCenter(it.impactX, it.impactY);
        if (from.x !== to.x || from.y !== to.y) {
          ctx.save();
          ctx.strokeStyle = `rgba(251, 146, 60, ${0.65 + pulse * 0.3})`;
          ctx.lineWidth = Math.max(3, this.cellSize * 0.08);
          ctx.lineCap = 'round';
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = -this.time * 28;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.restore();
          this._drawArrowHead(ctx, to.x, to.y, it.dx, it.dy, '#fb923c', Math.max(7, this.cellSize * 0.14));
        }
        // 撞击点预警框
        const ir = this.cellRect(it.impactX, it.impactY);
        ctx.strokeStyle = `rgba(249, 115, 22, ${0.7 + pulse * 0.3})`;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(ir.x + 4, ir.y + 4, ir.w - 8, ir.h - 8);
      } else if (it.kind === 'shoot') {
        for (const c of it.path || []) {
          const r = this.cellRect(c.x, c.y);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + pulse * 0.12})`;
          ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
        }
        const from = this.cellCenter(e.x, e.y);
        const to = this.cellCenter(it.endX, it.endY);
        if (from.x !== to.x || from.y !== to.y) {
          ctx.save();
          ctx.strokeStyle = `rgba(248, 113, 113, ${0.7 + pulse * 0.28})`;
          ctx.lineWidth = Math.max(2.5, this.cellSize * 0.055);
          ctx.setLineDash([5, 5]);
          ctx.lineDashOffset = -this.time * 36;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.restore();
          if (dangerMarker) {
            const s = this.cellSize * 0.34;
            ctx.drawImage(dangerMarker, to.x - s * 0.5, to.y - s * 0.5, s, s);
          }
          const er = this.cellRect(it.endX, it.endY);
          ctx.strokeStyle = `rgba(239, 68, 68, ${0.75 + pulse * 0.25})`;
          ctx.lineWidth = 2.4;
          ctx.strokeRect(er.x + 4, er.y + 4, er.w - 8, er.h - 8);
        }
      }
    }
  }

  _drawArrowHead(ctx, tipX, tipY, dx, dy, color, size = 8) {
    const angle = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size * 1.4, -size * 0.85);
    ctx.lineTo(-size * 1.0, 0);
    ctx.lineTo(-size * 1.4, size * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawUnit(ctx, unit, state, uiCtx) {
    const r = this.cellRect(unit.x, unit.y);
    const motion = this.moves.get(unit.id);
    if (motion) {
      const t = Math.min((this.time - motion.start) / motion.duration, 1) * (motion.path.length - 1);
      const i = Math.min(Math.floor(t), motion.path.length - 2);
      const from = motion.path[i], to = motion.path[i + 1];
      r.x = this.pad + (from.x + (to.x - from.x) * (t - i)) * r.w;
      r.y = this.pad + (from.y + (to.y - from.y) * (t - i)) * r.h;
    }
    const isSelected = uiCtx && uiCtx.selectedUnitId === unit.id;
    const isPlayer = unit.team === 'player';

    // 脚底团队光环
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.56;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r.h * 0.16, r.w * 0.31, r.h * 0.13, 0, 0, Math.PI * 2);
    ctx.fillStyle = isPlayer ? 'rgba(56, 189, 248, 0.36)' : 'rgba(239, 68, 68, 0.38)';
    ctx.fill();
    ctx.restore();

    // 选中框（真实素材角框）
    if (isSelected) {
      const selImg = assets.getImage('marker_select', 'core');
      if (selImg) {
        ctx.drawImage(selImg, r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      } else {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
      }
    }

    // 单位真实精灵图（自动裁去透明留白，保持清晰统一视觉比例 + 轻微呼吸动画）
    const sprite = assets.getImage(unit.sprite, state.sector?.pack) || assets.getImage(unit.sprite, 'core');
    const bob = Math.sin(this.time * 3.5 + unit.x * 1.7 + unit.y) * 1.4;
    if (sprite) {
      const b = this._getSpriteBounds(sprite);
      const targetBox = r.w * 0.68;
      const scale = Math.min(targetBox / b.w, targetBox / b.h);
      const dw = b.w * scale;
      const dh = b.h * scale;
      const dx = r.x + (r.w - dw) * 0.5;
      const dy = r.y + (r.h - dh) * 0.48 + bob;
      ctx.save();
      if (isPlayer && unit.moved && unit.acted) {
        ctx.globalAlpha = 0.72;
      }
      const hitLeft = this.hits.get(unit.id) - this.time;
      if (hitLeft > 0) {
        ctx.translate(Math.sin(hitLeft * 65) * hitLeft * 16, -hitLeft * 8);
        ctx.filter = 'brightness(1.75)';
      }
      ctx.drawImage(sprite, b.x, b.y, b.w, b.h, dx, dy, dw, dh);
      ctx.restore();
    }

    // 顶角标签：敌人显示行动顺序 + 意图伤害；我方显示护盾/行动点
    if (!isPlayer && unit.intent) {
      const tagText = `${unit.order}·${unit.intent.label}`;
      ctx.font = `700 ${Math.max(9, Math.floor(this.cellSize * 0.155))}px system-ui, sans-serif`;
      const tw = ctx.measureText(tagText).width + 8;
      const th = Math.max(14, Math.floor(this.cellSize * 0.23));
      const bx = r.x + r.w - tw - 2;
      const by = r.y + 2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeStyle = unit.badgeColor || '#ef4444';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx, by, tw, th);
      ctx.fillStyle = '#fef2f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, bx + tw * 0.5, by + th * 0.52);
    }

    if (isPlayer) {
      // 右上角行动点圆点（青=可移动，橙=可放技能）
      const dotR = Math.max(3.5, this.cellSize * 0.06);
      ctx.beginPath();
      ctx.arc(r.x + r.w - dotR * 3.4, r.y + dotR * 2, dotR, 0, Math.PI * 2);
      ctx.fillStyle = unit.moved ? 'rgba(100,116,139,0.5)' : '#38bdf8';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(r.x + r.w - dotR * 1.5, r.y + dotR * 2, dotR, 0, Math.PI * 2);
      ctx.fillStyle = unit.acted ? 'rgba(100,116,139,0.5)' : '#fbbf24';
      ctx.fill();

      if (unit.shield > 0) {
        ctx.font = `700 ${Math.max(9, Math.floor(this.cellSize * 0.16))}px system-ui, sans-serif`;
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(r.x + 2, r.y + 2, 24, 15);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${unit.shield}`, r.x + 14, r.y + 10);
      }
    }

    // 底部血条格
    const totalPips = unit.maxHp;
    const pipGap = 2;
    const maxW = r.w - 10;
    const pipW = Math.min(11, (maxW - (totalPips - 1) * pipGap) / totalPips);
    const pipH = Math.max(4, Math.floor(this.cellSize * 0.075));
    const barW = totalPips * pipW + (totalPips - 1) * pipGap;
    const bx = r.x + (r.w - barW) * 0.5;
    const by = r.y + r.h - pipH - 4;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(bx - 2, by - 1.5, barW + 4, pipH + 3);
    for (let i = 0; i < totalPips; i++) {
      ctx.fillStyle = i < unit.hp ? (isPlayer ? '#34d399' : '#f87171') : '#334155';
      ctx.fillRect(bx + i * (pipW + pipGap), by, pipW, pipH);
    }
  }

  _drawFx(ctx) {
    // 激光 / 轨迹
    for (const b of this.beams) {
      const a = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 6 * a + 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 冲击波环
    for (const ring of this.rings) {
      const p = 1 - ring.life / ring.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 3.5 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(4, ring.maxR * Math.sqrt(p)), 0, Math.PI * 2);
      if (ring.flare) {
        ctx.fillStyle = ring.color;
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
    }

    // 碎片粒子
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    // 战斗浮字
    for (const f of this.floatTexts) {
      const a = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `800 ${Math.max(12, Math.floor(this.cellSize * 0.22))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }
}
