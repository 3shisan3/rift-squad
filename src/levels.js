// src/levels.js — 3 个矿区层关卡定义与难度曲线（浅层 / 断层 / 裂隙核心）
// 符号说明: . 空地, # 不可破坏岩壁, W 可爆破矿壁, C 战术掩体, B 高爆矿桶, X 裂隙深渊

export const SECTORS = [
  {
    id: 1,
    pack: 'sector1',
    name: '第一层 · 浅层矿区',
    shortName: '浅层矿区',
    subtitle: '爆破开道 · 掩体截击',
    turnLimit: 5,
    ambientTint: '#1b263b',
    accent: '#38bdf8',
    tip: '提示：爆破手可炸穿裂纹矿壁给狙击开线，也能部署掩体挡住冲撞与炮火！',
    layout: [
      '..#...',
      '.W.BW.',
      '..W...',
      '.C..W.',
      '......',
      '......',
    ],
    deployZone: [
      { x: 0, y: 4 }, { x: 1, y: 4 }, { x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 }, { x: 5, y: 4 },
      { x: 0, y: 5 }, { x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 },
    ],
    quickDeploy: [
      { role: 'vanguard', x: 1, y: 4 },
      { role: 'marksman', x: 3, y: 5 },
      { role: 'demolisher', x: 4, y: 4 },
    ],
    enemies: [
      { type: 'charger', x: 1, y: 0 },
      { type: 'gunner', x: 4, y: 0 },
      { type: 'bomber', x: 3, y: 2 },
    ],
  },
  {
    id: 2,
    pack: 'sector2',
    name: '第二层 · 断层矿道',
    shortName: '断层矿道',
    subtitle: '裂隙深渊 · 推落秒杀',
    turnLimit: 5,
    ambientTint: '#2b1e1a',
    accent: '#f59e0b',
    tip: '提示：把敌人推进紫色裂隙深渊可直接秒杀！小心重炮坦克的高伤直线火力。',
    layout: [
      '.X..#.',
      '.W.W..',
      'B..XW.',
      '.W.C..',
      '.....X',
      '......',
    ],
    deployZone: [
      { x: 0, y: 4 }, { x: 1, y: 4 }, { x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 },
      { x: 0, y: 5 }, { x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 },
    ],
    quickDeploy: [
      { role: 'vanguard', x: 2, y: 4 },
      { role: 'marksman', x: 0, y: 5 },
      { role: 'demolisher', x: 4, y: 4 },
    ],
    enemies: [
      { type: 'charger', x: 0, y: 1 },
      { type: 'siege', x: 5, y: 0 },
      { type: 'bomber', x: 2, y: 1 },
      { type: 'gunner', x: 4, y: 2 },
    ],
  },
  {
    id: 3,
    pack: 'sector3',
    name: '第三层 · 裂隙核心',
    shortName: '裂隙核心',
    subtitle: '链爆破阵 · 极限清场',
    turnLimit: 6,
    ambientTint: '#172621',
    accent: '#a855f7',
    tip: '提示：引爆矿桶与自爆工兵制造敌方内讧！6 回合内清空裂隙核心守卫。',
    layout: [
      'X.#..X',
      '.BWWB.',
      '.W..W.',
      '..XX..',
      '.C..C.',
      '......',
    ],
    deployZone: [
      { x: 0, y: 4 }, { x: 2, y: 4 }, { x: 3, y: 4 }, { x: 5, y: 4 },
      { x: 0, y: 5 }, { x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 },
    ],
    quickDeploy: [
      { role: 'vanguard', x: 2, y: 4 },
      { role: 'marksman', x: 0, y: 5 },
      { role: 'demolisher', x: 3, y: 4 },
    ],
    enemies: [
      { type: 'juggernaut', x: 3, y: 0 },
      { type: 'siege', x: 1, y: 0 },
      { type: 'sapper', x: 2, y: 2 },
      { type: 'gunner', x: 4, y: 0 },
      { type: 'bomber', x: 3, y: 2 },
    ],
  },
];

export function getSectorById(id) {
  return SECTORS.find((s) => s.id === id) || SECTORS[0];
}
