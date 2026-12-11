// src/ui.js — HUD、四态界面（开始/部署/对局/结算）、暂停、静音与首次引导控制

import { SECTORS } from './levels.js';

export class UIController {
  constructor(handlers) {
    this.handlers = handlers;
    this.els = {
      screenStart: document.getElementById('screenStart'),
      screenGame: document.getElementById('screenGame'),
      overlayResult: document.getElementById('overlayResult'),
      overlayPause: document.getElementById('overlayPause'),
      overlayGuide: document.getElementById('overlayGuide'),

      sectorGrid: document.getElementById('sectorGrid'),
      startBestScore: document.getElementById('startBestScore'),
      btnStartPlay: document.getElementById('btnStartPlay'),
      btnStartGuide: document.getElementById('btnStartGuide'),

      hudSector: document.getElementById('hudSector'),
      hudTurn: document.getElementById('hudTurn'),
      hudEnemies: document.getElementById('hudEnemies'),
      hudAp: document.getElementById('hudAp'),
      hudScore: document.getElementById('hudScore'),
      hudBest: document.getElementById('hudBest'),
      phaseBanner: document.getElementById('phaseBanner'),

      btnHelp: document.getElementById('btnHelp'),
      btnMute: document.getElementById('btnMute'),
      iconMute: document.getElementById('iconMute'),
      btnPause: document.getElementById('btnPause'),
      btnRestart: document.getElementById('btnRestart'),

      squadList: document.getElementById('squadList'),
      actionPanel: document.getElementById('actionPanel'),
      deployPanel: document.getElementById('deployPanel'),
      deployHint: document.getElementById('deployHint'),
      btnQuickDeploy: document.getElementById('btnQuickDeploy'),
      btnResetDeploy: document.getElementById('btnResetDeploy'),

      btnMoveMode: document.getElementById('btnMoveMode'),
      btnSkill0: document.getElementById('btnSkill0'),
      btnSkill1: document.getElementById('btnSkill1'),
      skillDesc: document.getElementById('skillDesc'),
      btnEndTurn: document.getElementById('btnEndTurn'),
      tacticalLog: document.getElementById('tacticalLog'),

      resTitle: document.getElementById('resTitle'),
      resReason: document.getElementById('resReason'),
      resStars: document.getElementById('resStars'),
      resScore: document.getElementById('resScore'),
      resBest: document.getElementById('resBest'),
      resBreakdown: document.getElementById('resBreakdown'),
      btnResNext: document.getElementById('btnResNext'),
      btnResRetry: document.getElementById('btnResRetry'),
      btnResMenu: document.getElementById('btnResMenu'),

      btnPauseResume: document.getElementById('btnPauseResume'),
      btnPauseRestart: document.getElementById('btnPauseRestart'),
      btnPauseMute: document.getElementById('btnPauseMute'),
      btnPauseMenu: document.getElementById('btnPauseMenu'),

      btnGuideClose: document.getElementById('btnGuideClose'),
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.els.btnStartPlay.addEventListener('click', () => this.handlers.onStartSector());
    this.els.btnStartGuide.addEventListener('click', () => this.handlers.onToggleGuide(true));

    this.els.btnHelp.addEventListener('click', () => this.handlers.onToggleGuide(true));
    this.els.btnMute.addEventListener('click', () => this.handlers.onToggleMute());
    this.els.btnPause.addEventListener('click', () => this.handlers.onTogglePause());
    this.els.btnRestart.addEventListener('click', () => this.handlers.onRestart());

    this.els.btnQuickDeploy.addEventListener('click', () => this.handlers.onQuickDeploy());
    this.els.btnResetDeploy.addEventListener('click', () => this.handlers.onResetDeploy());

    this.els.btnMoveMode.addEventListener('click', () => this.handlers.onSelectMove());
    this.els.btnSkill0.addEventListener('click', () => this.handlers.onSelectSkill(0));
    this.els.btnSkill1.addEventListener('click', () => this.handlers.onSelectSkill(1));
    this.els.btnEndTurn.addEventListener('click', () => this.handlers.onEndTurn());

    this.els.btnResNext.addEventListener('click', () => this.handlers.onNextSector());
    this.els.btnResRetry.addEventListener('click', () => this.handlers.onRestart());
    this.els.btnResMenu.addEventListener('click', () => this.handlers.onBackToStart());

    this.els.btnPauseResume.addEventListener('click', () => this.handlers.onTogglePause(false));
    this.els.btnPauseRestart.addEventListener('click', () => {
      this.handlers.onTogglePause(false);
      this.handlers.onRestart();
    });
    this.els.btnPauseMute.addEventListener('click', () => this.handlers.onToggleMute());
    this.els.btnPauseMenu.addEventListener('click', () => {
      this.handlers.onTogglePause(false);
      this.handlers.onBackToStart();
    });

    this.els.btnGuideClose.addEventListener('click', () => this.handlers.onToggleGuide(false));
  }

  renderStartScreen(selectedSectorId, save) {
    this.els.startBestScore.textContent = String(save.bestScore || 0);
    this.els.sectorGrid.innerHTML = '';

    for (const sec of SECTORS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `sector-card${sec.id === selectedSectorId ? ' active' : ''}`;
      card.dataset.sector = String(sec.id);

      const stars = save.sectorStars[sec.id] || 0;
      const best = save.sectorBest[sec.id] || 0;
      let starHtml = '';
      for (let i = 1; i <= 3; i++) {
        starHtml += `<img class="star-ic${i <= stars ? ' lit' : ''}" src="assets/packs/core/icon_star.png" alt="">`;
      }

      card.innerHTML = `
        <div class="sector-head">
          <span class="sector-tag">第 ${sec.id} 层</span>
          <span class="sector-stars">${starHtml}</span>
        </div>
        <div class="sector-name">${sec.shortName}</div>
        <div class="sector-sub">${sec.subtitle}</div>
        <div class="sector-meta">
          <span>限 ${sec.turnLimit} 回合</span>
          <span>敌军 ${sec.enemies.length}</span>
          <span>最高 ${best}</span>
        </div>
      `;
      card.addEventListener('click', () => this.handlers.onChooseSector(sec.id));
      this.els.sectorGrid.appendChild(card);
    }
  }

  showLoadError(phase) {
    const message = '矿区资源载入失败，点此重试';
    if (phase === 'START') this.els.btnStartPlay.querySelector('span').textContent = message;
    else if (phase === 'RESULT') this.els.resReason.textContent = '矿区资源载入失败，请再选一次关卡';
    else this.els.phaseBanner.textContent = '矿区资源载入失败，点重开可重试';
  }

  setScreen(phase) {
    const isStart = phase === 'START';
    this.els.screenStart.classList.toggle('hidden', !isStart);
    this.els.screenGame.classList.toggle('hidden', isStart);
    this.els.overlayResult.classList.toggle('hidden', phase !== 'RESULT');
    this._syncModal();
  }

  setPauseVisible(visible) {
    this.els.overlayPause.classList.toggle('hidden', !visible);
    this._syncModal();
  }

  setGuideVisible(visible) {
    this.els.overlayGuide.classList.toggle('hidden', !visible);
    this._syncModal();
  }

  _syncModal() {
    const dialogs = [this.els.overlayGuide, this.els.overlayPause, this.els.overlayResult];
    const top = dialogs.find(el => !el.classList.contains('hidden'));
    this.els.screenGame.inert = this.els.screenStart.inert = Boolean(top);
    for (const dialog of dialogs) dialog.inert = dialog !== top;
    if (top && !top.contains(document.activeElement)) {
      top.querySelector('button:not(.hidden)').focus({ preventScroll: true });
    }
  }

  updateMuteButton(muted) {
    this.els.iconMute.src = muted ? 'assets/packs/core/icon_audio_off.png' : 'assets/packs/core/icon_audio_on.png';
    this.els.btnMute.title = muted ? '取消静音' : '静音';
    this.els.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.els.btnPauseMute.textContent = muted ? '开启音效' : '静音';
  }

  renderHud(state, uiCtx, save) {
    if (!state.sector) return;
    const aliveEnemies = state.enemies.filter((e) => e.hp > 0).length;
    const aliveSquad = state.squad.filter((u) => u.hp > 0);
    const maxAp = aliveSquad.length * 2;
    const curAp = aliveSquad.reduce((sum, u) => sum + (u.moved ? 0 : 1) + (u.acted ? 0 : 1), 0);

    this.els.hudSector.textContent = state.sector.shortName;
    this.els.hudTurn.textContent = `${state.turn}/${state.sector.turnLimit}`;
    this.els.hudEnemies.textContent = String(aliveEnemies);
    this.els.hudAp.textContent = `${curAp}/${maxAp}`;
    this.els.hudScore.textContent = String(state.score);
    this.els.hudBest.textContent = String(Math.max(save.bestScore || 0, state.score));

    // 阶段横幅
    if (state.phase === 'DEPLOY') {
      const placed = state.squad.filter((u) => u.placed).length;
      this.els.phaseBanner.textContent = `部署阶段 (${placed}/3)：点击下方队员与蓝色高亮部署格，或一键快速部署`;
      this.els.phaseBanner.className = 'phase-banner deploy';
    } else if (state.busy) {
      this.els.phaseBanner.textContent = '敌方执行预告行动中…';
      this.els.phaseBanner.className = 'phase-banner enemy';
    } else if (state.phase === 'PLAY') {
      const dangerCount = state.enemies.filter((e) => e.hp > 0 && e.intent).length;
      this.els.phaseBanner.textContent = `我方回合 · ${dangerCount} 个敌方意图已标在网格上（先看红线再拆墙/造掩体）`;
      this.els.phaseBanner.className = 'phase-banner player';
    }

    // 切换部署区 / 技能区
    const isDeploy = state.phase === 'DEPLOY';
    this.els.deployPanel.classList.toggle('hidden', !isDeploy);
    this.els.actionPanel.classList.toggle('hidden', isDeploy);

    if (isDeploy) {
      const curUnit = state.squad.find((u) => u.id === uiCtx.selectedUnitId) || state.squad.find((u) => !u.placed);
      if (curUnit) {
        this.els.deployHint.textContent = `当前部署：${curUnit.name}（${curUnit.tag}）— 点击蓝色部署格放置`;
      } else {
        this.els.deployHint.textContent = '全部队员已就位，即将进入作战！';
      }
    }

    // 渲染 3 名队员卡片
    this.els.squadList.innerHTML = '';
    for (const u of state.squad) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const selected = uiCtx.selectedUnitId === u.id;
      btn.className = `unit-card${selected ? ' selected' : ''}${u.hp <= 0 ? ' dead' : ''}${state.phase === 'PLAY' && u.moved && u.acted ? ' done' : ''}`;
      btn.dataset.unit = u.id;
      btn.disabled = state.busy || u.hp <= 0;
      btn.setAttribute('aria-pressed', String(selected));

      const hpPct = Math.round((u.hp / u.maxHp) * 100);
      const statusHtml = state.phase === 'DEPLOY'
        ? `<span class="u-badge ${u.placed ? 'ok' : 'wait'}">${u.placed ? '已部署' : '待部署'}</span>`
        : `<span class="ap-dots">
             <i class="dot move${u.moved ? ' spent' : ''}" title="移动"></i>
             <i class="dot act${u.acted ? ' spent' : ''}" title="技能"></i>
           </span>`;

      btn.innerHTML = `
        <img class="unit-avatar" src="assets/packs/core/${u.sprite}.png" alt="${u.shortName}">
        <div class="unit-info">
          <div class="unit-row">
            <span class="unit-name">${u.shortName}</span>
            ${statusHtml}
          </div>
          <div class="unit-hp-bar"><span style="width:${hpPct}%"></span></div>
          <div class="unit-sub">HP ${u.hp}/${u.maxHp}${u.shield > 0 ? ` · 盾+${u.shield}` : ` · ${u.tag}`}</div>
        </div>
      `;
      btn.addEventListener('click', () => this.handlers.onSelectUnit(u.id));
      this.els.squadList.appendChild(btn);
    }

    // 技能按钮状态
    if (!isDeploy) {
      const unit = state.squad.find((u) => u.id === uiCtx.selectedUnitId && u.hp > 0);
      if (unit) {
        this.els.btnMoveMode.disabled = unit.moved || state.busy;
        this.els.btnMoveMode.classList.toggle('active', uiCtx.mode === 'MOVE' && !unit.moved);
        this.els.btnMoveMode.innerHTML = `
          <span class="act-title">移动（${unit.moveRange}格）</span>
          <span class="act-sub">${unit.moved ? '已移动' : '选青色格'}</span>
        `;

        const s0 = unit.skills[0];
        const s1 = unit.skills[1];
        this._renderSkillBtn(this.els.btnSkill0, s0, unit.acted || state.busy, uiCtx.mode === 'SKILL' && unit.selectedSkill === 0);
        this._renderSkillBtn(this.els.btnSkill1, s1, unit.acted || state.busy, uiCtx.mode === 'SKILL' && unit.selectedSkill === 1);

        if (uiCtx.mode === 'SKILL') {
          const curS = unit.skills[unit.selectedSkill];
          this.els.skillDesc.textContent = `${curS.name}（${curS.rangeText}）：${curS.desc}`;
        } else {
          this.els.skillDesc.textContent = uiCtx.mode === 'INSPECT'
            ? '已取消。点队员、移动或技能可重新选择目标。'
            : `${unit.shortName} · 点青格移动，或先选技能再点橙格。拖开或双点取消。`;
        }
      } else {
        this.els.btnMoveMode.disabled = true;
        this.els.btnSkill0.disabled = true;
        this.els.btnSkill1.disabled = true;
      }

      this.els.btnEndTurn.disabled = state.busy || state.phase !== 'PLAY';
      this.els.btnEndTurn.classList.toggle('pulse', curAp === 0 && !state.busy);
    }

    // 战报条（最新 2 条）
    this.els.tacticalLog.innerHTML = state.logs
      .slice(0, 2)
      .map((l) => `<div class="log-line ${l.tone}">${l.text}</div>`)
      .join('');
  }

  _renderSkillBtn(btn, skill, disabled, active) {
    btn.disabled = disabled;
    btn.classList.toggle('active', active && !disabled);
    btn.innerHTML = `
      <span class="act-title"><img class="btn-ic" src="assets/packs/core/${skill.icon}.png" alt="">${skill.name}</span>
      <span class="act-sub">${disabled ? '已施放' : `${skill.short} · ${skill.rangeText}`}</span>
    `;
  }

  renderResult(result, save) {
    const win = result.win;
    this.els.overlayResult.dataset.outcome = win ? 'win' : 'lose';
    this.els.resTitle.textContent = win ? '矿区肃清 · 行动胜利' : '行动失败 · 撤离重整';
    this.els.resTitle.className = `res-title ${win ? 'win' : 'lose'}`;
    this.els.resReason.textContent = result.reason;

    let starHtml = '';
    for (let i = 1; i <= 3; i++) {
      starHtml += `<img class="res-star${i <= result.stars ? ' lit' : ''}" src="assets/packs/core/icon_star.png" alt="">`;
    }
    this.els.resStars.innerHTML = starHtml;
    this.els.resScore.textContent = String(result.score);
    this.els.resBest.textContent = String(save.bestScore || result.score);

    this.els.resBreakdown.innerHTML = `
      <div><span>击破敌军</span><strong>${result.stats.kills}</strong></div>
      <div><span>破墙改造</span><strong>${result.stats.wallsBroken}</strong></div>
      <div><span>部署掩体</span><strong>${result.stats.barricadesBuilt}</strong></div>
      <div><span>用时回合</span><strong>${result.turnsUsed}/${result.turnLimit}</strong></div>
    `;

    const hasNext = win && result.sectorId < SECTORS.length;
    this.els.btnResNext.classList.toggle('hidden', !hasNext);
  }
}
