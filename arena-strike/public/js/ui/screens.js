/**
 * Screens - navigation + DOM wiring for every menu screen.
 * Screens call back into the app (main.js) for every action; the app owns
 * all state, so screens stay dumb and stateless.
 */
import { EVENTS, MODES, MATCH, COLORS } from '/shared/constants.js';
import { MAPS, MAPS_BY_ID } from '/shared/maps.js';
import { esc, store, storeSet } from '../utils.js';

const MAP_MINI_COLORS = {
  desert: { bg: '#d9b36e', ob: '#8a744e', sp: '#3d2f17' },
  neon: { bg: '#0d1428', ob: '#2a3b66', sp: '#7dd3fc' },
  military: { bg: '#565e69', ob: '#3f4650', sp: '#a3e635' },
};

export const Screens = {
  app: null,
  current: 'loading',
  lobbyTimer: null,
  prevScreen: null,
  createSel: { mapId: 'desert', mode: 'ffa', maxPlayers: 8, matchMinutes: 3 },
  quickMode: 'ffa',

  init(app) {
    this.app = app;

    /* ── name screen ── */
    const nameInput = document.getElementById('name-input');
    document.getElementById('btn-name-start').addEventListener('click', () => this.submitName());
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.submitName(); });

    /* ── main menu ── */
    document.getElementById('btn-quick-play').addEventListener('click', () => {
      app.audio.play('click');
      app.quickPlay(this.quickMode);
    });
    for (const chip of document.querySelectorAll('#quick-mode .mode-chip')) {
      chip.addEventListener('click', () => {
        this.quickMode = chip.dataset.mode;
        for (const c of document.querySelectorAll('#quick-mode .mode-chip')) {
          c.classList.toggle('active', c === chip);
          c.classList.toggle('tdm', c.dataset.mode === 'tdm' && c === chip);
        }
        app.audio.play('click');
      });
    }
    document.getElementById('btn-browse').addEventListener('click', () => { app.audio.play('click'); this.show('lobby'); });
    document.getElementById('btn-create').addEventListener('click', () => { app.audio.play('click'); this.show('create'); });
    document.getElementById('btn-settings').addEventListener('click', () => { app.audio.play('click'); this.openSettings('menu'); });
    document.getElementById('btn-help').addEventListener('click', () => { app.audio.play('click'); this.show('help'); });
    document.getElementById('btn-change-name').addEventListener('click', () => { app.audio.play('click'); this.show('name'); });

    /* ── matchmaking ── */
    document.getElementById('btn-matchmaking-cancel').addEventListener('click', () => {
      app.audio.play('click');
      app.cancelPending();
      this.show('menu');
    });

    /* ── room browser ── */
    document.getElementById('btn-lobby-back').addEventListener('click', () => { app.audio.play('click'); this.show('menu'); });
    document.getElementById('btn-lobby-refresh').addEventListener('click', () => {
      app.audio.play('click');
      app.net.emit(EVENTS.LOBBY_LIST, {});
    });

    /* ── create room ── */
    for (const card of document.querySelectorAll('.map-card')) {
      card.addEventListener('click', () => {
        this.createSel.mapId = card.dataset.map;
        for (const c of document.querySelectorAll('.map-card')) c.classList.toggle('active', c === card);
        app.audio.play('click');
      });
    }
    for (const seg of document.querySelectorAll('#create-mode .seg-btn')) {
      seg.addEventListener('click', () => {
        this.createSel.mode = seg.dataset.mode;
        for (const s of document.querySelectorAll('#create-mode .seg-btn')) s.classList.toggle('active', s === seg);
        app.audio.play('click');
      });
    }
    const maxRange = document.getElementById('create-max');
    maxRange.addEventListener('input', () => {
      this.createSel.maxPlayers = Number(maxRange.value);
      document.getElementById('create-max-val').textContent = maxRange.value;
      maxRange.style.setProperty('--fill', `${((maxRange.value - 2) / 6) * 100}%`);
    });
    maxRange.style.setProperty('--fill', '100%');
    document.getElementById('create-time').addEventListener('change', (e) => {
      this.createSel.matchMinutes = Number(e.target.value);
    });
    document.getElementById('btn-create-back').addEventListener('click', () => { app.audio.play('click'); this.show('menu'); });
    document.getElementById('btn-create-submit').addEventListener('click', () => {
      app.audio.play('click');
      const name = document.getElementById('create-name').value.trim() || `${app.state.name}'s Arena`;
      app.net.emit(EVENTS.ROOM_CREATE, {
        name,
        mapId: this.createSel.mapId,
        mode: this.createSel.mode,
        maxPlayers: this.createSel.maxPlayers,
        matchMinutes: this.createSel.matchMinutes,
      });
    });
    this.drawMiniMaps();

    /* ── room lobby ── */
    document.getElementById('btn-room-leave').addEventListener('click', () => {
      app.audio.play('click');
      app.leaveRoom();
    });

    /* ── pause overlay (in-match) ── */
    document.getElementById('btn-resume').addEventListener('click', () => {
      app.audio.play('click');
      app.hud.togglePause(false);
    });
    document.getElementById('btn-pause-help').addEventListener('click', () => {
      app.audio.play('click');
      this.openOverlaySub('help');
    });
    document.getElementById('btn-pause-settings').addEventListener('click', () => {
      app.audio.play('click');
      this.openOverlaySub('settings');
    });
    document.getElementById('btn-leave').addEventListener('click', () => {
      app.audio.play('click');
      app.hud.togglePause(false);
      app.leaveRoom();
    });

    /* ── settings ── */
    this.bindSettings();

    /* ── help ── */
    document.getElementById('btn-help-back').addEventListener('click', () => {
      app.audio.play('click');
      this.show(this.prevScreen || 'menu');
    });

    /* ── results ── */
    document.getElementById('btn-results-stay').addEventListener('click', () => {
      app.audio.play('click');
      this.show('game'); // stay in arena for the next round
    });
    document.getElementById('btn-results-leave').addEventListener('click', () => {
      app.audio.play('click');
      this.show('menu');
      app.leaveRoom();
    });

    /* global hover sound on buttons */
    for (const b of document.querySelectorAll('.btn')) {
      b.addEventListener('mouseenter', () => app.audio.play('hover', { vol: 0.4 }));
    }
  },

  submitName() {
    const input = document.getElementById('name-input');
    const name = input.value.trim().replace(/\s+/g, ' ');
    const err = document.getElementById('name-error');
    if (name.length < 2) {
      err.textContent = 'Callsign needs at least 2 characters.';
      return;
    }
    err.textContent = '';
    this.app.audio.play('join', { vol: 0.8 });
    this.app.setName(name);
  },

  /* ── navigation ── */

  show(name) {
    if (this.current && this.current !== name) this.prevScreen = this.current;
    this.current = name;
    // stop lobby auto-refresh when leaving the browser
    if (name !== 'lobby' && this.lobbyTimer) {
      clearInterval(this.lobbyTimer);
      this.lobbyTimer = null;
    }
    for (const s of document.querySelectorAll('.screen')) {
      s.classList.toggle('active', s.id === `screen-${name}`);
    }
    document.getElementById('screens').classList.toggle('hidden', name === 'game');

    if (name === 'game') {
      this.app.hud.show(true);
    } else {
      this.app.hud.show(false);
    }
    if (name === 'lobby') {
      this.app.net.emit(EVENTS.LOBBY_LIST, {});
      if (!this.lobbyTimer) {
        this.lobbyTimer = setInterval(() => {
          if (this.current === 'lobby') this.app.net.emit(EVENTS.LOBBY_LIST, {});
        }, 3000);
      }
    }
    if (name === 'menu') this.refreshMenu();
    if (name === 'name') setTimeout(() => document.getElementById('name-input').focus(), 60);
  },

  refreshMenu() {
    const app = this.app;
    document.getElementById('menu-name').textContent = app.state.name;
    const dot = document.querySelector('.conn-dot');
    if (dot) dot.classList.toggle('on', app.net.connected);
    document.getElementById('menu-ping').textContent = app.net.connected ? `${app.net.rtt} ms` : 'offline';
  },

  openSettings(from) {
    this.prevScreen = from;
    this.show('settings');
  },

  /** Open help/settings from the in-match pause overlay; BACK returns to the match. */
  openOverlaySub(name) {
    this.prevScreen = 'game';
    this.show(name);
  },

  /* ── lobby browser ── */

  renderLobbyRooms(rooms) {
    const list = document.getElementById('rooms-list');
    document.getElementById('lobby-count').textContent = `${rooms.length} ROOM${rooms.length === 1 ? '' : 'S'} ONLINE`;
    if (!rooms.length) {
      list.innerHTML = '<div class="rooms-empty">No rooms yet. Create one and invite your friends.</div>';
      return;
    }
    list.innerHTML = rooms.map((r) => `
      <div class="room-row">
        <div>
          <div class="room-name">${esc(r.name)}</div>
          <div class="room-host">by ${esc(r.host || 'anonymous')}</div>
        </div>
        <div class="room-map">${esc(r.mapName)}</div>
        <div class="room-mode ${r.mode}">${r.mode === 'tdm' ? 'TDM' : 'FFA'}</div>
        <div class="room-players">${r.players}/${r.max}</div>
        <div class="room-phase ${r.phase}">${this.phaseLabel(r.phase)}</div>
        <button class="btn btn-tiny btn-primary" data-join="${esc(r.id)}" ${r.players >= r.max ? 'disabled' : ''}>JOIN</button>
      </div>`).join('');
    for (const b of list.querySelectorAll('[data-join]')) {
      b.addEventListener('click', () => {
        this.app.audio.play('click');
        this.app.net.emit(EVENTS.ROOM_JOIN, { roomId: b.dataset.join });
      });
    }
  },

  phaseLabel(ph) {
    return ph === 'playing' ? 'LIVE' : ph === 'countdown' ? 'STARTING' : ph === 'ended' ? 'ENDING' : 'WAITING';
  },

  /* ── game lobby (inside room) ── */

  renderRoom(rs) {
    const app = this.app;
    document.getElementById('room-title').textContent = rs.name;
    document.getElementById('room-map-name').textContent = MAPS_BY_ID[rs.mapId].name;
    document.getElementById('room-mode-name').textContent = rs.mode === 'tdm' ? 'TEAM DEATHMATCH · EMBER vs COBALT' : 'FREE FOR ALL';
    document.getElementById('room-match-len').textContent = `${rs.matchMinutes} MIN`;
    document.getElementById('room-code').textContent = rs.id;
    document.getElementById('room-cap').textContent = `${rs.players.length}/${rs.maxPlayers}`;

    const status = document.getElementById('room-status');
    if (rs.phase === 'waiting') {
      status.textContent = `WAITING FOR PLAYERS ${rs.players.length}/${MATCH.MIN_PLAYERS}`;
      status.style.color = 'var(--blue)';
    } else if (rs.phase === 'countdown') {
      status.textContent = `MATCH STARTING IN ${rs.tl}`;
      status.style.color = 'var(--orange)';
    } else {
      status.textContent = 'MATCH IN PROGRESS';
      status.style.color = 'var(--danger)';
    }

    const list = document.getElementById('room-players-list');
    list.innerHTML = rs.players.map((p) => {
      const team = p.team
        ? `<span class="lp-team ${p.team}">${COLORS.teamLabel[p.team]}</span>` : '';
      const host = p.id === rs.hostId ? '<span class="lp-host">HOST</span>' : '';
      return `<div class="lobby-player">
        <span class="dot" style="color:${esc(p.color)};background:${esc(p.color)}"></span>
        <span class="lp-name">${esc(p.name)}</span>${team}${host}
      </div>`;
    }).join('');

    // map preview
    const cv = document.getElementById('room-preview');
    this.drawMapPreview(cv, rs.mapId);
  },

  drawMiniMaps() {
    for (const card of document.querySelectorAll('.map-card')) {
      const cv = card.querySelector('canvas');
      this.drawMapPreview(cv, card.dataset.map);
    }
  },

  drawMapPreview(cv, mapId) {
    const map = MAPS_BY_ID[mapId];
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const sx = W / map.width, sy = H / map.height;
    const col = MAP_MINI_COLORS[map.theme];
    ctx.fillStyle = col.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = col.ob;
    for (const o of map.obstacles) ctx.fillRect(o.x * sx, o.y * sy, o.w * sx, o.h * sy);
    ctx.fillStyle = col.sp;
    for (const s of map.spawns) {
      ctx.beginPath();
      ctx.arc(s[0] * sx, s[1] * sy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += W / 8) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += H / 6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  },

  /* ── settings ── */

  bindSettings() {
    const app = this.app;
    const bindRange = (id, key, valId, fmt) => {
      const r = document.getElementById(id);
      r.value = Math.round(app.state.settings[key] * 100);
      r.style.setProperty('--fill', `${r.value}%`);
      document.getElementById(valId).textContent = fmt(r.value);
      r.addEventListener('input', () => {
        r.style.setProperty('--fill', `${r.value}%`);
        document.getElementById(valId).textContent = fmt(r.value);
        app.state.settings[key] = r.value / 100;
        app.applySettings();
      });
    };
    bindRange('set-master', 'master', 'set-master-val', (v) => `${v}%`);
    bindRange('set-sfx', 'sfx', 'set-sfx-val', (v) => `${v}%`);
    bindRange('set-music', 'music', 'set-music-val', (v) => `${v}%`);

    const bindToggle = (id, key) => {
      const t = document.getElementById(id);
      t.classList.toggle('active', !!app.state.settings[key]);
      t.addEventListener('click', () => {
        app.state.settings[key] = !app.state.settings[key];
        t.classList.toggle('active', app.state.settings[key]);
        app.audio.play('click');
        app.applySettings();
      });
    };
    bindToggle('set-shake', 'shake');
    bindToggle('set-fps', 'showFps');

    document.getElementById('btn-settings-back').addEventListener('click', () => {
      app.audio.play('click');
      this.show(this.prevScreen || 'menu');
    });
  },

  /* ── results ── */

  showResults(data) {
    const title = document.getElementById('results-title');
    const sub = document.getElementById('results-sub');
    const w = data.winner || { kind: 'draw' };
    if (w.kind === 'player') {
      const isMe = w.id === this.app.state.selfId;
      title.textContent = isMe ? 'VICTORY' : `${w.name.toUpperCase()} WINS`;
      title.className = isMe ? 'panel-title win' : 'panel-title lose';
      sub.textContent = isMe ? 'You dominated the arena.' : 'Better luck next round, operator.';
    } else if (w.kind === 'team') {
      const myTeam = (this.app.state.roster.get(this.app.state.selfId) || {}).team;
      title.textContent = `TEAM ${w.name} WINS`;
      title.className = myTeam === (w.team || '') ? 'panel-title win' : 'panel-title lose';
      sub.textContent = myTeam === w.team ? 'Your squad carried the day.' : 'The enemy squad took this one.';
    } else {
      title.textContent = 'DRAW';
      title.className = 'panel-title lose';
      sub.textContent = 'Nobody claimed the arena.';
    }

    const board = document.getElementById('results-board');
    const sorted = [...(data.board || [])].sort((a, b) => b.k - a.k || a.d - b.d);
    board.innerHTML = sorted.map((p, i) => `
      <div class="res-row${i === 0 ? ' top' : ''}${p.id === this.app.state.selfId ? ' mine' : ''}">
        <span class="rr-name" style="color:${esc(p.color)}">${esc(p.name)}${p.id === this.app.state.selfId ? ' (YOU)' : ''}${i === 0 ? ' · MVP' : ''}</span>
        <span class="rr-k">${p.k}</span>
        <span class="rr-d">${p.d}</span>
        <span class="rr-team ${p.team || 'ffa'}">${p.team ? COLORS.teamLabel[p.team] : 'FFA'}</span>
      </div>`).join('');
    this.show('results');
  },
};
