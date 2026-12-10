// src/main.js — 裂隙小队核心状态机、输入协调、分包懒加载与主循环

import { assets } from './assets.js';
import { audio } from './audio.js';
import { loadSave, persistSave, recordVictory } from './storage.js';
import { createGrid, computeReachableTiles, getUnitAt } from './grid.js';
import { createSquad, getSkillTargets, getSkillPreview, executeUnitSkill } from './units.js';
import { createEnemies, executeSingleEnemyIntent, repositionEnemies } from './ai.js';
import { planAllIntents, refreshAllIntents } from './intent.js';
import { emitFx, addLog } from './terrain.js';
import { SECTORS, getSectorById } from './levels.js';
import { TacticalRenderer } from './renderer.js';
import { UIController } from './ui.js';

const APP_VERSION = '0.2.0';

class RiftSquadGame {
  constructor() {
    this.save = loadSave();
    audio.setMuted(this.save.muted);

    this.selectedSectorId = 1;
    this.paused = false;
    this.guideOpen = false;
    this.lastFrame = 0;

    this.state = {
      phase: 'START', // START | DEPLOY | PLAY | RESULT
      sector: null,
      grid: [],
      squad: [],
      enemies: [],
      turn: 1,
      score: 0,
      busy: false,
      logs: [],
      fxQueue: [],
      stats: { kills: 0, wallsBroken: 0, barricadesBuilt: 0 },
    };

    this.uiCtx = {
      selectedUnitId: null,
      mode: 'MOVE', // MOVE | SKILL
      reachable: new Map(),
      skillTargets: [],
      hoverCell: null,
      skillPreview: null,
    };

    this.canvas = document.getElementById('gameCanvas');
    this.boardWrap = document.getElementById('boardWrap');
    this.renderer = new TacticalRenderer(this.canvas);
    this.ui = new UIController({
      onChooseSector: (id) => this.chooseSector(id),
      onStartSector: () => this.startSector(this.selectedSectorId),
      onSelectUnit: (id) => this.selectUnit(id),
      onQuickDeploy: () => this.quickDeploy(),
      onResetDeploy: () => this.resetDeploy(),
      onSelectMove: () => this.setActionMode('MOVE'),
      onSelectSkill: (idx) => this.selectSkill(idx),
      onEndTurn: () => this.endPlayerTurn(),
      onRestart: () => this.startSector(this.state.sector ? this.state.sector.id : this.selectedSectorId),
      onNextSector: () => {
        const nextId = Math.min(SECTORS.length, (this.state.sector?.id || 1) + 1);
        this.selectedSectorId = nextId;
        this.startSector(nextId);
      },
      onBackToStart: () => this.goToStart(),
      onTogglePause: (force) => this.togglePause(force),
      onToggleMute: () => this.toggleMute(),
      onToggleGuide: (open) => this.toggleGuide(open),
    });

    this._bindGlobalEvents();
    this._boot();
  }

  async _boot() {
    const verEl = document.getElementById('appVersion');
    if (verEl) verEl.textContent = `v${APP_VERSION}`;

    this.ui.updateMuteButton(this.save.muted);
    await assets.loadPack('core');
    // 后台预加载第 1 层与音效包，其余矿区层在进入时懒加载
    assets.loadPack('sector1').catch(() => {});

    this.ui.renderStartScreen(this.selectedSectorId, this.save);
    this.ui.setScreen('START');

    if (!this.save.seenGuide) {
      this.toggleGuide(true);
    }

    this._resizeBoard();
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _bindGlobalEvents() {
    window.addEventListener('resize', () => this._resizeBoard());

    // 切后台 / 失焦自动暂停（P1 要求）
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        audio.suspendForBackground();
        if ((this.state.phase === 'PLAY' || this.state.phase === 'DEPLOY') && !this.paused) {
          this.togglePause(true, true);
        }
      } else {
        audio.resumeFromBackground();
      }
    });
    window.addEventListener('blur', () => {
      if ((this.state.phase === 'PLAY' || this.state.phase === 'DEPLOY') && !this.paused) {
        this.togglePause(true, true);
      }
    });

    // 指针（鼠标 + 触屏统一）交互
    this.canvas.addEventListener('pointermove', (ev) => {
      if (this.paused || this.guideOpen || this.state.busy) return;
      const cell = this.renderer.screenToCell(ev.clientX, ev.clientY);
      this._setHoverCell(cell);
    });
    this.canvas.addEventListener('pointerleave', () => {
      this._setHoverCell(null);
    });
    this.canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      audio.unlock();
      if (this.paused || this.guideOpen || this.state.busy) return;
      const cell = this.renderer.screenToCell(ev.clientX, ev.clientY);
      if (cell) this._handleCellTap(cell.x, cell.y);
    });

    // 键盘快捷键（1/2/3 选人，Q/E 切技能，M 移动，Space/Enter 结束回合，P/Esc 暂停，R 重开）
    window.addEventListener('keydown', (ev) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
        ev.preventDefault();
      }
      if (this.guideOpen) {
        if (ev.code === 'Escape' || ev.code === 'Enter' || ev.code === 'Space') {
          this.toggleGuide(false);
        }
        return;
      }
      if (ev.code === 'KeyP' || ev.code === 'Escape') {
        if (this.state.phase === 'PLAY' || this.state.phase === 'DEPLOY') {
          this.togglePause();
        }
        return;
      }
      if (this.paused) return;

      if (this.state.phase === 'DEPLOY') {
        if (ev.code === 'Space' || ev.code === 'Enter') {
          this.quickDeploy();
        } else if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
          const u = this.state.squad[Number(ev.key) - 1];
          if (u) this.selectUnit(u.id);
        }
        return;
      }

      if (this.state.phase === 'PLAY' && !this.state.busy) {
        if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
          const u = this.state.squad[Number(ev.key) - 1];
          if (u && u.hp > 0) this.selectUnit(u.id);
        } else if (ev.code === 'KeyM') {
          this.setActionMode('MOVE');
        } else if (ev.code === 'KeyQ') {
          this.selectSkill(0);
        } else if (ev.code === 'KeyE') {
          this.selectSkill(1);
        } else if (ev.code === 'Space' || ev.code === 'Enter') {
          this.endPlayerTurn();
        } else if (ev.code === 'KeyR') {
          this.startSector(this.state.sector.id);
        }
      }
    });
  }

  _resizeBoard() {
    if (!this.boardWrap) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let maxBoard;
    if (vw >= 900 && vh >= 560) {
      // 桌面端
      maxBoard = Math.min(vw - 370, vh - 132, 540);
    } else if (vw > vh && vh <= 480) {
      // 手机横屏 (如 844×390)
      maxBoard = Math.min(vh - 54, vw * 0.44, 340);
    } else {
      // 手机竖屏 (如 390×844)
      maxBoard = Math.min(vw - 18, vh - 335, 420);
    }
    this.renderer.resize(Math.max(240, maxBoard));
  }

  chooseSector(id) {
    audio.unlock();
    audio.play('ui_select', 0.45);
    this.selectedSectorId = id;
    this.ui.renderStartScreen(this.selectedSectorId, this.save);
  }

  goToStart() {
    audio.play('ui_click', 0.4);
    this.paused = false;
    this.state.phase = 'START';
    this.state.busy = false;
    this.ui.setPauseVisible(false);
    this.ui.renderStartScreen(this.selectedSectorId, this.save);
    this.ui.setScreen('START');
  }

  toggleMute() {
    audio.unlock();
    this.save.muted = !this.save.muted;
    audio.setMuted(this.save.muted);
    persistSave(this.save);
    this.ui.updateMuteButton(this.save.muted);
    if (!this.save.muted) audio.play('ui_click', 0.45);
  }

  togglePause(force, silent = false) {
    const next = typeof force === 'boolean' ? force : !this.paused;
    this.paused = next;
    this.ui.setPauseVisible(next);
    if (!silent) audio.play('pause', 0.45);
  }

  toggleGuide(open) {
    this.guideOpen = open;
    this.ui.setGuideVisible(open);
    if (!open && !this.save.seenGuide) {
      this.save.seenGuide = true;
      persistSave(this.save);
    }
    if (open) audio.play('ui_select', 0.35);
    else audio.play('ui_click', 0.35);
  }

  async startSector(sectorId) {
    audio.unlock();
    audio.play('turn_start', 0.5);
    const sector = getSectorById(sectorId);
    this.selectedSectorId = sector.id;
    this.paused = false;
    this.ui.setPauseVisible(false);

    // 懒加载对应矿区层素材包与音效包
    await Promise.all([
      assets.loadPack('core'),
      assets.loadPack(sector.pack),
      audio.ensureLoaded(),
    ]);

    this.state = {
      phase: 'DEPLOY',
      sector,
      grid: createGrid(sector.layout),
      squad: createSquad(),
      enemies: createEnemies(sector.enemies),
      turn: 1,
      score: 0,
      busy: false,
      logs: [{ text: `进入 ${sector.name}：请部署 3 名队员或点击一键部署`, tone: 'accent' }],
      fxQueue: [],
      stats: { kills: 0, wallsBroken: 0, barricadesBuilt: 0 },
    };

    this.uiCtx = {
      selectedUnitId: this.state.squad[0].id,
      mode: 'MOVE',
      reachable: new Map(),
      skillTargets: [],
      hoverCell: null,
      skillPreview: null,
    };

    this.ui.setScreen('DEPLOY');
    this._resizeBoard();
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  resetDeploy() {
    if (this.state.phase !== 'DEPLOY') return;
    audio.play('ui_click', 0.4);
    for (const u of this.state.squad) {
      u.placed = false;
      u.x = -1;
      u.y = -1;
    }
    this.uiCtx.selectedUnitId = this.state.squad[0].id;
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  quickDeploy() {
    if (this.state.phase !== 'DEPLOY') return;
    audio.unlock();
    audio.play('deploy', 0.55);
    for (const slot of this.state.sector.quickDeploy) {
      const u = this.state.squad.find((s) => s.role === slot.role);
      if (u) {
        u.x = slot.x;
        u.y = slot.y;
        u.placed = true;
      }
    }
    this._beginCombat();
  }

  _beginCombat() {
    this.state.phase = 'PLAY';
    this.state.turn = 1;
    planAllIntents(this.state);
    addLog(this.state, '作战开始！敌人下一步意图已标在棋盘上', 'accent');
    emitFx(this.state, { type: 'sfx', key: 'turn_start' });
    this.selectUnit(this.state.squad[0].id, true);
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  selectUnit(unitId, silent = false) {
    const unit = this.state.squad.find((u) => u.id === unitId);
    if (!unit) return;
    if (this.state.phase === 'PLAY' && unit.hp <= 0) return;

    this.uiCtx.selectedUnitId = unit.id;
    if (!silent) audio.play('ui_select', 0.4);

    if (this.state.phase === 'PLAY') {
      if (!unit.moved) {
        this.uiCtx.mode = 'MOVE';
      } else if (!unit.acted) {
        this.uiCtx.mode = 'SKILL';
      } else {
        this.uiCtx.mode = 'MOVE';
      }
      this._recalcOverlays();
    }
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  setActionMode(mode) {
    if (this.state.phase !== 'PLAY' || this.state.busy) return;
    const unit = this._getSelectedUnit();
    if (!unit) return;
    if (mode === 'MOVE' && unit.moved) return;
    this.uiCtx.mode = mode;
    audio.play('ui_click', 0.35);
    this._recalcOverlays();
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  selectSkill(skillIdx) {
    if (this.state.phase !== 'PLAY' || this.state.busy) return;
    const unit = this._getSelectedUnit();
    if (!unit || unit.acted) return;
    unit.selectedSkill = skillIdx;
    this.uiCtx.mode = 'SKILL';
    audio.play('ui_select', 0.4);

    // 自身释放技能（如铁壁固守）点击或再次点自身即可释放
    this._recalcOverlays();
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  _getSelectedUnit() {
    return this.state.squad.find((u) => u.id === this.uiCtx.selectedUnitId && u.hp > 0) || null;
  }

  _recalcOverlays() {
    const unit = this._getSelectedUnit();
    if (!unit || this.state.phase !== 'PLAY') {
      this.uiCtx.reachable = new Map();
      this.uiCtx.skillTargets = [];
      this.uiCtx.skillPreview = null;
      return;
    }
    this.uiCtx.reachable = unit.moved ? new Map() : computeReachableTiles(this.state, unit);
    this.uiCtx.skillTargets = unit.acted ? [] : getSkillTargets(this.state, unit, unit.selectedSkill);
    this._updateSkillPreview();
  }

  _setHoverCell(cell) {
    this.uiCtx.hoverCell = cell;
    this._updateSkillPreview();
  }

  _updateSkillPreview() {
    const cell = this.uiCtx.hoverCell;
    const unit = this._getSelectedUnit();
    if (!cell || !unit || this.uiCtx.mode !== 'SKILL' || unit.acted) {
      this.uiCtx.skillPreview = null;
      return;
    }
    const valid = this.uiCtx.skillTargets.some((t) => t.x === cell.x && t.y === cell.y);
    if (!valid) {
      this.uiCtx.skillPreview = null;
      return;
    }
    this.uiCtx.skillPreview = getSkillPreview(this.state, unit, unit.selectedSkill, cell.x, cell.y);
  }

  _handleCellTap(gx, gy) {
    if (this.state.phase === 'DEPLOY') {
      this._handleDeployTap(gx, gy);
      return;
    }
    if (this.state.phase !== 'PLAY' || this.state.busy) return;

    const unit = this._getSelectedUnit();
    const clickedUnit = getUnitAt(this.state, gx, gy);

    // 若当前在技能模式，且点中了有效技能目标（包含点自己放护盾）
    if (unit && this.uiCtx.mode === 'SKILL' && !unit.acted) {
      const valid = this.uiCtx.skillTargets.some((t) => t.x === gx && t.y === gy);
      if (valid) {
        const ok = executeUnitSkill(this.state, unit, unit.selectedSkill, gx, gy);
        if (ok) {
          refreshAllIntents(this.state);
          this.uiCtx.skillPreview = null;
          if (!this._checkEndConditions()) {
            this._autoAdvanceUnit();
            this._recalcOverlays();
            this.ui.renderHud(this.state, this.uiCtx, this.save);
          }
          return;
        }
      }
    }

    // 点中我方其他队员 -> 切换选中
    if (clickedUnit && clickedUnit.team === 'player') {
      this.selectUnit(clickedUnit.id);
      return;
    }

    // 移动模式 -> 移动过去并自动切到技能模式方便连续操作
    if (unit && this.uiCtx.mode === 'MOVE' && !unit.moved) {
      if (this.uiCtx.reachable.has(`${gx},${gy}`)) {
        unit.x = gx;
        unit.y = gy;
        unit.moved = true;
        audio.play('step', 0.5);
        refreshAllIntents(this.state);
        if (!unit.acted) {
          this.uiCtx.mode = 'SKILL';
        }
        this._recalcOverlays();
        this.ui.renderHud(this.state, this.uiCtx, this.save);
        return;
      }
    }

    // 点中非有效目标，提示音效
    audio.play('ui_error', 0.28);
  }

  _handleDeployTap(gx, gy) {
    const isDeployTile = this.state.sector.deployZone.some((p) => p.x === gx && p.y === gy);
    const existing = this.state.squad.find((u) => u.placed && u.x === gx && u.y === gy);
    if (existing) {
      this.selectUnit(existing.id);
      return;
    }
    if (!isDeployTile) {
      audio.play('ui_error', 0.3);
      return;
    }

    let unit = this.state.squad.find((u) => u.id === this.uiCtx.selectedUnitId);
    if (!unit) unit = this.state.squad.find((u) => !u.placed);
    if (!unit) return;

    unit.x = gx;
    unit.y = gy;
    unit.placed = true;
    audio.play('deploy', 0.55);
    emitFx(this.state, { type: 'ring', x: gx, y: gy, color: '#38bdf8' });

    const nextUnplaced = this.state.squad.find((u) => !u.placed);
    if (nextUnplaced) {
      this.uiCtx.selectedUnitId = nextUnplaced.id;
      this.ui.renderHud(this.state, this.uiCtx, this.save);
    } else {
      this._beginCombat();
    }
  }

  _autoAdvanceUnit() {
    const cur = this._getSelectedUnit();
    if (cur && (!cur.moved || !cur.acted)) {
      if (cur.acted && !cur.moved) this.uiCtx.mode = 'MOVE';
      return;
    }
    const next = this.state.squad.find((u) => u.hp > 0 && (!u.moved || !u.acted));
    if (next) {
      this.uiCtx.selectedUnitId = next.id;
      this.uiCtx.mode = next.moved ? 'SKILL' : 'MOVE';
    }
  }

  async endPlayerTurn() {
    if (this.state.phase !== 'PLAY' || this.state.busy) return;
    audio.unlock();
    audio.play('ui_click', 0.45);
    this.state.busy = true;
    this.uiCtx.reachable = new Map();
    this.uiCtx.skillTargets = [];
    this.uiCtx.skillPreview = null;
    this.ui.renderHud(this.state, this.uiCtx, this.save);

    const activeEnemies = this.state.enemies.filter((e) => e.hp > 0);
    for (const enemy of activeEnemies) {
      if (this.state.phase !== 'PLAY') return;
      if (enemy.hp <= 0) continue;

      await this._wait(220);
      if (this.state.phase !== 'PLAY') return;

      executeSingleEnemyIntent(this.state, enemy);
      refreshAllIntents(this.state);
      this.ui.renderHud(this.state, this.uiCtx, this.save);

      if (this._checkEndConditions()) {
        this.state.busy = false;
        return;
      }
    }

    await this._wait(220);
    if (this.state.phase !== 'PLAY') return;

    // 检查回合上限
    if (this.state.turn >= this.state.sector.turnLimit) {
      this.state.busy = false;
      this._finishGame(false, `超过 ${this.state.sector.turnLimit} 回合未能清场，裂隙能量失控！`);
      return;
    }

    // 敌方重定位并规划下一回合意图
    repositionEnemies(this.state);
    this.state.turn += 1;
    for (const u of this.state.squad) {
      if (u.hp > 0) {
        u.moved = false;
        u.acted = false;
        u.shield = 0;
      }
    }
    planAllIntents(this.state);
    addLog(this.state, `第 ${this.state.turn} 回合开始 — 敌人新意图已锁定`, 'accent');
    emitFx(this.state, { type: 'sfx', key: 'turn_start' });

    this.state.busy = false;
    const firstAlive = this.state.squad.find((u) => u.hp > 0);
    if (firstAlive) {
      this.selectUnit(firstAlive.id, true);
    }
    this.ui.renderHud(this.state, this.uiCtx, this.save);
  }

  _checkEndConditions() {
    const anyDead = this.state.squad.some((u) => u.hp <= 0);
    if (anyDead) {
      const dead = this.state.squad.find((u) => u.hp <= 0);
      this._finishGame(false, `${dead.name} 阵亡，小队被迫紧急撤离！`);
      return true;
    }
    const aliveEnemies = this.state.enemies.filter((e) => e.hp > 0).length;
    if (aliveEnemies === 0) {
      this._finishGame(true, `第 ${this.state.turn} 回合全歼敌军，${this.state.sector.shortName}已肃清！`);
      return true;
    }
    return false;
  }

  _finishGame(win, reason) {
    this.state.phase = 'RESULT';
    this.state.busy = false;

    let stars = 0;
    if (win) {
      const turnsLeft = Math.max(0, this.state.sector.turnLimit - this.state.turn);
      const hpRatio = this.state.squad.reduce((s, u) => s + u.hp, 0) /
                      this.state.squad.reduce((s, u) => s + u.maxHp, 0);
      const turnBonus = turnsLeft * 120;
      const hpBonus = Math.round(hpRatio * 200);
      this.state.score += turnBonus + hpBonus;
      stars = 1 + (turnsLeft >= 1 ? 1 : 0) + (hpRatio >= 0.85 ? 1 : 0);
      this.save = recordVictory(this.save, this.state.sector.id, this.state.score, stars);
      audio.play('victory', 0.6);
    } else {
      audio.play('defeat', 0.55);
    }

    this.ui.renderHud(this.state, this.uiCtx, this.save);
    this.ui.renderResult(
      {
        win,
        reason,
        stars,
        score: this.state.score,
        sectorId: this.state.sector.id,
        turnsUsed: this.state.turn,
        turnLimit: this.state.sector.turnLimit,
        stats: { ...this.state.stats },
      },
      this.save
    );
    this.ui.setScreen('RESULT');
  }

  _wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  _loop(now) {
    const dt = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;

    if (!this.paused && (this.state.phase === 'DEPLOY' || this.state.phase === 'PLAY' || this.state.phase === 'RESULT')) {
      this.renderer.consumeFxQueue(this.state, audio);
      this.renderer.update(dt);
    }

    if (this.state.phase !== 'START' && this.state.grid.length > 0) {
      this.renderer.render(this.state, this.uiCtx);
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.__riftSquad = new RiftSquadGame();
