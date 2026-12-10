// src/storage.js — 本地存档与最高分持久化（安全包裹 try/catch）

const STORAGE_KEY = 'rift_squad_save_v1';

const DEFAULT_SAVE = {
  bestScore: 0,
  sectorBest: { 1: 0, 2: 0, 3: 0 },
  sectorStars: { 1: 0, 2: 0, 3: 0 },
  unlockedSector: 1,
  muted: false,
  seenGuide: false,
  totalWins: 0,
};

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      sectorBest: { ...DEFAULT_SAVE.sectorBest, ...(parsed.sectorBest || {}) },
      sectorStars: { ...DEFAULT_SAVE.sectorStars, ...(parsed.sectorStars || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 隐私模式或存储受限时静默降级
  }
}

export function recordVictory(save, sectorId, score, stars) {
  const next = {
    ...save,
    sectorBest: { ...save.sectorBest },
    sectorStars: { ...save.sectorStars },
  };
  if (score > (next.sectorBest[sectorId] || 0)) {
    next.sectorBest[sectorId] = score;
  }
  if (stars > (next.sectorStars[sectorId] || 0)) {
    next.sectorStars[sectorId] = stars;
  }
  const totalBest = Object.values(next.sectorBest).reduce((a, b) => a + b, 0);
  if (totalBest > next.bestScore) {
    next.bestScore = totalBest;
  }
  if (score > next.bestScore) {
    next.bestScore = score;
  }
  next.unlockedSector = Math.max(next.unlockedSector || 1, Math.min(3, sectorId + 1));
  next.totalWins = (next.totalWins || 0) + 1;
  persistSave(next);
  return next;
}
