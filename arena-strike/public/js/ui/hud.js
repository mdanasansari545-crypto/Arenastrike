/**
 * HUD - in-game overlay. All DOM writes are diffed (values cached) to avoid
 * unnecessary layout work at 60 fps.
 */
import { formatClock, esc } from '../utils.js';
import { PHASES, COLORS } from '/shared/constants.js';
import { WEAPONS } from '/shared/weapons.js';

export const HUD = {
  app: null,
  els: {},
  cache: {},
  killfeedEls: [],
  boardVisible: false,
  countdownLast: -1,
  resultsMode: null,

  init(app) {
    this.app = app;
    const ids = [
      'hud', 'hud-room', 'hud-kd', 'hud-ping', 'hud-fps', 'hud-scores', 'hud-timer',
      'killfeed', 'hud-hp-fill', 'hud-hp-text', 'hud-weapon-name', 'hud-ammo-cur',
      'hud-ammo-max', 'hud-reload-fill', 'scoreboard', 'scoreboard-body',
      'countdown-overlay', 'countdown-label', 'countdown-num', 'respawn-overlay',
      'respawn-count', 'dmg-vignette', 'lowhp-vignette', 'hitmarker',
      'pause-overlay', 'touch-ui', 'hud-net',
    ];
    for (const id of ids) this.els[id] = document.getElementById(id);
    this.wslots = [...document.querySelectorAll('.wslot')];
    this.twslots = [...document.querySelectorAll('.twslot')]; // mobile touch slots
    for (const b of this.wslots) {
      b.addEventListener('click', () => this.app.game.switchWeapon(Number(b.dataset.slot)));
    }
    for (const b of this.twslots) {
      // touchstart is bound in input.js; add click as a fallback for
      // environments where synthetic touch events get swallowed
      b.addEventListener('click', () => this.app.game.switchWeapon(Number(b.dataset.slot)));
    }
  },

  show(v) {
    this.els.hud.classList.toggle('hidden', !v);
    if (!v) this.hideOverlays();
  },

  hideOverlays() {
    this.els['countdown-overlay'].classList.add('hidden');
    this.els['respawn-overlay'].classList.add('hidden');
    this.els['pause-overlay'].classList.add('hidden');
    this.els['scoreboard'].classList.add('hidden');
    this.boardVisible = false;
    this.countdownLast = -1;
  },

  setRoomInfo(info) {
    const mode = info.mode === 'tdm' ? 'TEAM DEATHMATCH' : 'FREE FOR ALL';
    this.els['hud-room'].textContent = `${info.name} · ${info.mapName} · ${mode}`;
  },

  setTouchMode(v) {
    this.els['touch-ui'].classList.toggle('hidden', !v);
  },

  togglePause(force) {
    const el = this.els['pause-overlay'];
    const show = force !== undefined ? force : el.classList.contains('hidden');
    el.classList.toggle('hidden', !show);
    return show;
  },

  scoreboardShow(show) {
    if (show === 'toggle') show = !this.boardVisible;
    this.boardVisible = show;
    this.els.scoreboard.classList.toggle('hidden', !show);
    if (show) this.renderScoreboard(this.lastView);
  },

  hitmarker() {
    const el = this.els.hitmarker;
    el.classList.remove('show');
    void el.offsetWidth; // restart animation
    el.classList.add('show');
  },

  damageFlash() {
    const el = this.els['dmg-vignette'];
    el.classList.remove('hit');
    void el.offsetWidth;
    el.classList.add('hit');
  },

  killfeed(entry) {
    const feed = this.els.killfeed;
    const div = document.createElement('div');
    div.className = 'kf-entry' + (entry.mine ? ' mine' : '');
    div.innerHTML =
      `<span class="kf-name" style="color:${esc(entry.killerColor)}">${esc(entry.killer)}</span>` +
      `<span class="kf-weapon">${esc(entry.weapon)}</span>` +
      `<span class="kf-dot"></span>` +
      `<span class="kf-name" style="color:${esc(entry.victimColor)}">${esc(entry.victim)}</span>`;
    feed.prepend(div);
    this.killfeedEls.push(div);
    if (this.killfeedEls.length > 5) {
      const old = this.killfeedEls.shift();
      old.remove();
    }
    setTimeout(() => {
      div.classList.add('fade');
      setTimeout(() => {
        div.remove();
        const i = this.killfeedEls.indexOf(div);
        if (i >= 0) this.killfeedEls.splice(i, 1);
      }, 700);
    }, 4200);
  },

  updatePing(rtt, showFps, fps) {
    if (this.cache.rtt !== rtt) {
      this.cache.rtt = rtt;
      this.els['hud-ping'].textContent = `${rtt} ms`;
    }
    const fpsEl = this.els['hud-fps'];
    if (showFps) {
      fpsEl.classList.remove('hidden');
      const v = `${fps} FPS`;
      if (this.cache.fps !== v) { this.cache.fps = v; fpsEl.textContent = v; }
    } else {
      fpsEl.classList.add('hidden');
    }
  },

  /* ── per-frame diffed update ── */

  lastView: null,

  update(view) {
    if (!view || !view.self) return;
    this.lastView = view;
    const c = this.cache;

    // health
    const hp = Math.max(0, Math.round(view.self.hp));
    if (c.hp !== hp) {
      c.hp = hp;
      this.els['hud-hp-fill'].style.width = `${hp}%`;
      this.els['hud-hp-fill'].style.background = hp > 50
        ? 'linear-gradient(90deg,#16a34a,#4ade80)'
        : hp > 25 ? 'linear-gradient(90deg,#ca8a04,#facc15)' : 'linear-gradient(90deg,#b91c1c,#f87171)';
      this.els['hud-hp-text'].textContent = hp;
    }
    this.els['lowhp-vignette'].classList.toggle('on', view.self.alive && hp <= 30);

    // ammo + weapon
    const w = view.self.weapon;
    const ammo = view.self.ammo[w] !== undefined ? view.self.ammo[w] : 0;
    if (c.ammo !== ammo || c.weapon !== w) {
      c.ammo = ammo; c.weapon = w;
      this.els['hud-ammo-cur'].textContent = ammo;
      this.els['hud-ammo-cur'].classList.toggle('low', ammo <= 4);
      // highlight the active weapon on BOTH slot rows (desktop .wslot and
      // mobile .twslot - on phones only the touch row is visible, so without
      // this the weapon switch gave no visual feedback)
      for (const b of this.wslots) b.classList.toggle('active', Number(b.dataset.slot) === w);
      for (const b of this.twslots) b.classList.toggle('active', Number(b.dataset.slot) === w);
    }
    // weapon name + magazine size (updates instantly on switch)
    if (c.wname !== w) {
      c.wname = w;
      const def = WEAPONS[w];
      if (def) {
        this.els['hud-weapon-name'].textContent = def.name.toUpperCase();
        this.els['hud-ammo-max'].textContent = `/${def.magSize}`;
      }
    }
    // reload bar
    if (view.self.reloading) {
      const pct = 100 - (view.self.reloadLeft / view.self.reloadDur) * 100;
      this.els['hud-reload-fill'].style.width = `${Math.max(0, Math.min(100, pct))}%`;
    } else if (c.reloading) {
      this.els['hud-reload-fill'].style.width = '0%';
    }
    c.reloading = view.self.reloading;

    // K/D
    const kd = `${view.self.kills}/${view.self.deaths}`;
    if (c.kd !== kd) {
      c.kd = kd;
      const spans = this.els['hud-kd'].querySelectorAll('span');
      spans[0].textContent = view.self.kills;
      spans[1].textContent = view.self.deaths;
    }

    // phase overlays + timer
    const ph = view.phase;
    const tl = view.timeLeft;
    if (ph === PHASES.COUNTDOWN) {
      this.els['countdown-overlay'].classList.remove('hidden');
      this.els['respawn-overlay'].classList.add('hidden');
      const n = Math.max(1, Math.ceil(tl / 1000));
      if (this.countdownLast !== n) {
        this.countdownLast = n;
        this.els['countdown-num'].textContent = n;
        this.els['countdown-num'].style.animation = 'none';
        void this.els['countdown-num'].offsetWidth;
        this.els['countdown-num'].style.animation = '';
        this.app.audio.play('beep', { vol: 0.45 });
      }
      this.els['hud-timer'].textContent = formatClock(tl);
    } else {
      this.els['countdown-overlay'].classList.add('hidden');
      this.countdownLast = -1;
      if (ph === PHASES.PLAYING) {
        if (!view.self.alive) {
          this.els['respawn-overlay'].classList.remove('hidden');
          const n = Math.max(0, Math.ceil(view.self.respawnIn / 1000));
          if (c.respawn !== n) { c.respawn = n; this.els['respawn-count'].textContent = n; }
        } else {
          this.els['respawn-overlay'].classList.add('hidden');
        }
        const t = formatClock(tl);
        if (c.timer !== t) { c.timer = t; this.els['hud-timer'].textContent = t; }
      } else if (ph === PHASES.ENDED) {
        this.els['respawn-overlay'].classList.add('hidden');
        const n = Math.max(0, Math.ceil(tl / 1000));
        const t = `NEXT ${n}`;
        if (c.timer !== t) {
          c.timer = t;
          this.els['hud-timer'].textContent = t;
          const el = document.getElementById('results-next');
          if (el && !document.getElementById('screen-results').classList.contains('hidden')) {
            el.textContent = `NEXT ROUND IN ${n}`;
          }
        }
      }
    }

    // scores
    this.updateScores(view);

    // live scoreboard while visible
    if (this.boardVisible) this.renderScoreboard(view);
  },

  updateScores(view) {
    let html;
    if (view.scores) {
      const s = view.scores;
      html = `<span class="s-ember">EMBER ${s.ember}</span><span class="s-sep">:</span><span class="s-cobalt">${s.cobalt} COBALT</span>`;
    } else {
      const sorted = [...view.players].sort((a, b) => b.k - a.k);
      let lead;
      if (sorted.length) {
        lead = sorted[0].id === view.localId
          ? `<span class="s-you">YOU LEAD · ${sorted[0].k} K</span>`
          : `<span class="s-lead">LEAD</span> <span style="color:${sorted[0].color}">${esc(sorted[0].name)}</span> <span class="s-lead">${sorted[0].k} K</span>`;
      } else {
        lead = '';
      }
      html = lead;
    }
    if (this.cache.scores !== html) {
      this.cache.scores = html;
      this.els['hud-scores'].innerHTML = html;
    }
  },

  renderScoreboard(view) {
    if (!view) return;
    const sorted = [...view.players].sort((a, b) => b.k - a.k || a.d - b.d);
    const rows = sorted.map((p, i) => {
      const cls = p.id === view.localId ? ' class="you"' : '';
      const team = p.team
        ? `<span style="color:${p.team === 'ember' ? '#fb923c' : '#38bdf8'}">${COLORS.teamLabel[p.team]}</span>`
        : '<span style="color:#8ba3c7">FFA</span>';
      return `<tr${cls}><td class="sb-rank">${i + 1}</td><td style="color:${esc(p.color)}">${esc(p.name)}${p.id === view.localId ? ' (YOU)' : ''}</td><td class="sb-k">${p.k}</td><td class="sb-d">${p.d}</td><td class="sb-team">${team}</td></tr>`;
    }).join('');
    if (this.cache.board !== rows) {
      this.cache.board = rows;
      this.els['scoreboard-body'].innerHTML = rows;
    }
  },
};
