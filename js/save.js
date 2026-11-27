/* ============================================================
   SUNSET CITY — persistent save data (localStorage)
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;
  const KEY = 'sunsetcity.save.v1';

  const DEFAULTS = {
    version: 1,
    started: false,
    currentRunId: null,
    cash: 500,
    score: 0,
    upgrades: { engine: 0, handling: 0, armor: 0, nitro: 0 },
    stats: { missions: 0, distance: 0, crashes: 0, peds: 0, busted: 0, wasted: 0, escapes: 0 },
    settings: {
      master: 0.8,
      sfx: 0.8,
      music: 0.35,
      dayLength: 360,
      shake: true,
      minimap: true,
      weather: true
    },
    highscores: [],
    lastSaved: 0
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, extra) {
    for (const k in extra) {
      if (!Object.prototype.hasOwnProperty.call(extra, k)) continue;
      const v = extra[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
        merge(base[k], v);
      } else {
        base[k] = v;
      }
    }
    return base;
  }

  class SaveManager {
    constructor() {
      this.data = clone(DEFAULTS);
      this.load();
    }

    load() {
      const raw = U.storage.get(KEY, null);
      if (raw && typeof raw === 'object') {
        try { merge(this.data, raw); } catch (e) { /* corrupted save — start fresh */ }
      }
      if (!Array.isArray(this.data.highscores)) this.data.highscores = [];
      if (!this.data.currentRunId) this.data.currentRunId = this._newRunId();
      return this.data;
    }

    _newRunId() {
      return 'run_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
    }

    persist() {
      this.data.lastSaved = Date.now();
      U.storage.set(KEY, this.data);
    }

    resetRun() {
      this.data.started = false;
      this.data.currentRunId = this._newRunId();
      this.data.cash = 500;
      this.data.score = 0;
      this.data.upgrades = { engine: 0, handling: 0, armor: 0, nitro: 0 };
      this.data.stats = clone(DEFAULTS.stats);
      this.persist();
    }

    beginRun() {
      this.data.started = true;
      if (!this.data.currentRunId) this.data.currentRunId = this._newRunId();
      this.persist();
    }

    setSetting(key, value) {
      this.data.settings[key] = value;
      this.persist();
    }

    addStat(key, amount) {
      if (!(key in this.data.stats)) this.data.stats[key] = 0;
      this.data.stats[key] += amount;
    }

    recordScore(score, missions, runId) {
      score = Math.round(score || 0);
      if (score <= 0) return false;
      const id = runId || this.data.currentRunId;
      let entry = null;
      for (const e of this.data.highscores) {
        if (e.runId && e.runId === id) { entry = e; break; }
      }
      if (entry) {
        entry.score = score;
        entry.missions = missions || 0;
        entry.date = Date.now();
      } else {
        this.data.highscores.push({
          score: score,
          missions: missions || 0,
          date: Date.now(),
          runId: id
        });
      }
      this.data.highscores.sort(function (a, b) { return b.score - a.score; });
      this.data.highscores = this.data.highscores.slice(0, 8);
      this.persist();
      return true;
    }

    hasRun() { return !!this.data.started; }
  }

  G.SaveManager = SaveManager;
  G.SAVE_KEY = KEY;
})(window.GTA);
