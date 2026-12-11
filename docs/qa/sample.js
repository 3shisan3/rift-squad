async specs => {
  const { createEnemies } = await import(new URL('src/ai.js', document.baseURI));
  const { planAllIntents } = await import(new URL('src/intent.js', document.baseURI));
  const game = window.__riftSquad;
  const { state, renderer } = game;
  const originalEnemies = state.enemies;
  state.enemies = createEnemies(specs.map(([type, x, y]) => ({ type, x, y })));
  planAllIntents(state);
  game.selectUnit('demolisher');
  game.selectSkill(0);
  const restore = renderer.render;
  let observer;
  try {
    if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('longtask unavailable');
    await new Promise(resolve => setTimeout(resolve, 1000));
    const stamps = [], tasks = [];
    observer = new PerformanceObserver(list => tasks.push(...list.getEntries()));
    observer.observe({ type: 'longtask' });
    const start = performance.now();
    renderer.render = function (board, ui) {
      restore.call(this, board, ui);
      stamps.push(document.timeline.currentTime);
    };
    await new Promise(resolve => setTimeout(resolve, 10300));
    const stop = performance.now();
    tasks.push(...observer.takeRecords());
    const count = stamps.length;
    if (count < 2 || document.hidden || game.paused) throw Error('board did not render');
    const windows = Array(10).fill(0);
    for (const t of stamps) {
      const i = Math.floor((t - stamps[0]) / 1000);
      if (i < windows.length) windows[i]++;
    }
    return {
      viewport: [innerWidth, innerHeight], dpr: renderer.dpr, cells: state.grid.flat().length,
      units: state.enemies.length + state.squad.filter(u => u.placed && u.hp > 0).length,
      intents: state.enemies.filter(e => e.intent && e.hp > 0).length,
      duration_ms: Math.round(stamps[count-1] - stamps[0]), fps_windows: windows,
      long_tasks: tasks.filter(t => t.startTime >= start && t.startTime < stop).length,
      intervals: stamps.slice(1).map((t, i) => t - stamps[i]),
    };
  } finally {
    observer?.disconnect();
    renderer.render = restore;
    state.enemies = originalEnemies;
    game.selectUnit('vanguard');
  }
}
