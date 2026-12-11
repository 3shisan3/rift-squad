// src/assets.js — 分包懒加载资源管理器（core / sector1..3 / audio）

class AssetManager {
  constructor() {
    this.manifest = null;
    this.manifestRequest = null;
    this.images = new Map();
    this.audioUrls = new Map();
    this.loadedPacks = new Set();
    this.loadingPromises = new Map();
  }

  async init() {
    if (this.manifest) return this.manifest;
    if (!this.manifestRequest) {
      this.manifestRequest = fetch('assets/packs/manifest.json').then(res => {
        if (!res.ok) throw new Error(`manifest load failed: ${res.status}`);
        return res.json();
      });
    }
    try {
      this.manifest = await this.manifestRequest;
      return this.manifest;
    } finally {
      this.manifestRequest = null;
    }
  }

  async loadPack(packName) {
    if (this.loadedPacks.has(packName)) return;
    if (this.loadingPromises.has(packName)) {
      return this.loadingPromises.get(packName);
    }

    const promise = (async () => {
      await this.init();
      const entries = this.manifest[packName];
      if (!entries) return;

      const jobs = Object.entries(entries).map(([key, url]) => {
        if (url.endsWith('.ogg') || url.endsWith('.wav') || url.endsWith('.mp3')) {
          this.audioUrls.set(key, url);
          return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            this.images.set(`${packName}:${key}`, img);
            this.images.set(key, img);
            resolve();
          };
          img.onerror = () => reject(new Error(`image load failed: ${url}`));
          img.src = url;
        });
      });

      await Promise.all(jobs);
      this.loadedPacks.add(packName);
    })();

    this.loadingPromises.set(packName, promise);
    try {
      await promise;
    } finally {
      this.loadingPromises.delete(packName);
    }
  }

  getImage(key, packName = null, strictPack = false) {
    if (packName) {
      if (this.images.has(`${packName}:${key}`)) {
        return this.images.get(`${packName}:${key}`);
      }
      if (strictPack) return null;
    }
    return this.images.get(key) || null;
  }

  getAudioUrl(key) {
    return this.audioUrls.get(key) || null;
  }

  isPackLoaded(packName) {
    return this.loadedPacks.has(packName);
  }
}

export const assets = new AssetManager();
