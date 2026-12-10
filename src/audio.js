// src/audio.js — 真实音频音效系统（支持静音、并发播放与切后台暂停）

import { assets } from './assets.js';

class AudioManager {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.ctx = null;
    this.buffers = new Map();
    this.loading = new Map();
    this.packReady = false;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.muted && this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    } else if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  async ensureLoaded() {
    if (!this.packReady) {
      await assets.loadPack('audio');
      this.packReady = true;
    }
  }

  unlock() {
    this.unlocked = true;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
    this.ensureLoaded().catch(() => {});
  }

  suspendForBackground() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground() {
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  async _getBuffer(key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    if (this.loading.has(key)) return this.loading.get(key);
    await this.ensureLoaded();
    const url = assets.getAudioUrl(key);
    if (!url || !this.ctx) return null;

    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        if (buf) this.buffers.set(key, buf);
        return buf;
      })
      .catch(() => null);

    this.loading.set(key, p);
    try {
      return await p;
    } finally {
      this.loading.delete(key);
    }
  }

  play(key, volume = 0.55) {
    if (this.muted) return;
    if (!this.unlocked) this.unlock();
    if (!this.ctx) {
      // 回退到 HTMLAudio
      const url = assets.getAudioUrl(key);
      if (!url) return;
      try {
        const a = new Audio(url);
        a.volume = Math.min(1, Math.max(0, volume));
        a.play().catch(() => {});
      } catch {
        // 忽略自动播放限制
      }
      return;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this._getBuffer(key).then((buf) => {
      if (!buf || this.muted || !this.ctx) return;
      try {
        const src = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        src.buffer = buf;
        gain.gain.value = Math.min(1, Math.max(0, volume));
        src.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(0);
      } catch {
        // 忽略音频调度异常
      }
    });
  }
}

export const audio = new AudioManager();
