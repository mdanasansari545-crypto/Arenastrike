/**
 * ARENA STRIKE - client entry point.
 * Owns app state, wires Net <-> GameClient <-> HUD <-> Screens, runs the
 * requestAnimationFrame loop and handles all navigation.
 */
import { EVENTS, PHASES, MODES } from '/shared/constants.js';
import { store, storeSet } from './utils.js';
import { Net } from './net.js';
import { Audio } from './audio.js';
import { Renderer } from './game/renderer.js';
import { GameClient } from './game/gameClient.js';
import { Input } from './game/input.js';
import { HUD } from './ui/hud.js';
import { Screens } from './ui/screens.js';

const DEFAULT_SETTINGS = {
  master: 0.8, sfx: 0.9, music: 0.4,
  shake: true, showFps: false, musicOn: true,
};

const app = {
  net: new Net(),
  audio: Audio,
  game: GameClient,
  input: Input,
  hud: HUD,
  screens: Screens,

  state: {
    selfId: null,
    name: store('as_name', ''),
    settings: Object.assign({}, DEFAULT_SETTINGS, store('as_settings', {})),
    room: null,          // current room info (room:joined payload)
    roster: new Map(),   // id -> {name,color,team}
    screen: 'loading',
    pendingAction: null,
  },

  /* ───────────── boot ───────────── */

  boot() {
    // modules
    this.game.init(this);
    this.hud.init(this);
    this.screens.init(this);
    this.input.init(this, document.getElementById('game-canvas'));
    Renderer.init(document.getElementById('game-canvas'));
    this.applySettings();

    // audio unlock on first gesture (browser autoplay policy)
    const unlock = () => {
      if (Audio.init()) {
        Audio.resume();
        if (this.state.settings.musicOn && this.game.active) Audio.startMusic();
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    // input callbacks
    this.input.cb = {
      shootOnce: () => this.game.tryShoot(),
      reload: () => this.game.startReload(),
      weapon: (slot) => this.game.switchWeapon(slot),
      pause: () => this.togglePause(),
      scoreboard: (show) => this.hud.scoreboardShow(show),
    };

    // network wiring
    this.net.onConnected = () => {
      this.net.hello(this.state.name || 'Player');
      this.net.startPing();
      this.screens.refreshMenu();
    };
    this.net.onDisconnected = () => {
      this.net.stopPing();
      if (this.state.room) this.resetToMenu('Connection lost. Match left.');
      else this.toast('Connection lost. Reconnecting...', true);
      this.screens.refreshMenu();
    };

    this.net.on(EVENTS.WELCOME, (d) => {
      this.state.selfId = d.id;
      this.net.emit(EVENTS.LOBBY_LIST, {});
    });

    this.net.on(EVENTS.LOBBY_LIST, (d) => {
      if (this.screens.current === 'lobby') this.screens.renderLobbyRooms(d.rooms || []);
    });

    this.net.on(EVENTS.ROOM_JOINED, (d) => this.onRoomJoined(d.room));
    this.net.on(EVENTS.ROOM_STATE, (d) => this.onRoomState(d));
    this.net.on(EVENTS.ROOM_ERROR, (d) => {
      this.toast(d.message || 'Room error', true);
      this.cancelPending();
      if (!this.state.room) this.screens.show('menu');
    });
    this.net.on(EVENTS.ROOM_LEFT, () => {
      this.clearRoom();
    });

    this.net.on(EVENTS.STATE, (s) => this.game.onSnapshot(s));
    this.net.on(EVENTS.GAME_EVENT, (e) => this.game.onEvents(e));
    this.net.on(EVENTS.MATCH_RESULT, (r) => this.onMatchResult(r));

    // loading progress
    const fill = document.getElementById('loading-bar-fill');
    const status = document.getElementById('loading-status');
    const tips = [
      'TIP: The Hellfire SG-8 shreds everything up close.',
      'TIP: The Longshot MK-4 has a laser sight - use it to pre-aim lanes.',
      'TIP: Switching weapons cancels a reload - plan ahead.',
      'TIP: In Team Deathmatch your bullets pass through teammates.',
      'TIP: You respawn at the point farthest from your enemies.',
    ];
    document.getElementById('loading-tip').textContent = tips[(Math.random() * tips.length) | 0];
    let p = 0;
    const tick = setInterval(() => {
      p = Math.min(92, p + 7 + Math.random() * 9);
      fill.style.width = `${p}%`;
    }, 60);

    this.net.connect();

    let readyDone = false;
    const ready = () => {
      if (readyDone) return; // never re-run (welcome may repeat after reconnects)
      readyDone = true;
      clearInterval(tick);
      fill.style.width = '100%';
      status.textContent = 'BATTLEFIELD READY';
      setTimeout(() => {
        if (this.screens.current === 'loading') {
          if (this.state.name) this.screens.show('menu');
          else this.screens.show('name');
        }
      }, 260);
    };
    this.net.on(EVENTS.WELCOME, ready);
    setTimeout(ready, 4000); // fallback if connection is slow

    // touch mode — robust detection: coarse pointer, touch points/events, or a
    // mobile user-agent (covers Android WebView builds where pointer media
    // queries can misreport). Has to reach BOTH Input (joystick math) and HUD
    // (overlay visibility).
    const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    const coarsePointer = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
    const finePointer = window.matchMedia ? window.matchMedia('(pointer: fine)').matches : false;
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    this.touchMode = coarsePointer || (hasTouch && !finePointer) || mobileUA;
    this.input.setTouchMode(this.touchMode);
    this.hud.setTouchMode(false); // UI enabled when a match starts

    // last-resort safety net: if a REAL touch lands but detection missed it
    // (exotic WebView), flip touch mode on from that very first tap
    window.addEventListener('touchstart', () => {
      if (!this.touchMode && (hasTouch || mobileUA)) {
        this.touchMode = true;
        this.input.setTouchMode(true);
        this.hud.setTouchMode(this.screens.current === 'game');
      }
    }, { once: true, capture: true });

    // main loop
    this.lastFrame = performance.now();
    this.fpsAcc = 0; this.fpsCount = 0; this.fps = 60;
    const loop = (t) => {
      const dt = t - this.lastFrame;
      this.lastFrame = t;
      this.fpsAcc += dt; this.fpsCount++;
      if (this.fpsAcc > 500) {
        this.fps = Math.round(1000 / (this.fpsAcc / this.fpsCount));
        this.fpsAcc = 0; this.fpsCount = 0;
      }
      if (this.game.active) {
        this.game.update(dt);
        const view = this.game.lastView;
        if (view) {
          Renderer.render(view);
          this.hud.update(view);
        }
      }
      this.hud.updatePing(this.net.rtt, this.state.settings.showFps, this.fps);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  /* ───────────── actions ───────────── */

  setName(name) {
    this.state.name = name;
    storeSet('as_name', name);
    this.net.hello(name);
    this.screens.refreshMenu();
    this.screens.show('menu');
  },

  quickPlay(mode) {
    this.state.pendingAction = 'quick';
    document.getElementById('matchmaking-mode').textContent =
      mode === MODES.TDM ? 'TEAM DEATHMATCH' : 'FREE FOR ALL';
    this.screens.show('matchmaking');
    this.net.emit(EVENTS.ROOM_QUICK, { mode });
  },

  cancelPending() {
    this.state.pendingAction = null;
  },

  leaveRoom() {
    this.net.emit(EVENTS.ROOM_LEAVE, {});
    this.clearRoom();
    this.hud.hideOverlays();
    this.input.setGameActive(false);
    this.game.leaveGame();
    this.screens.show('menu');
  },

  clearRoom() {
    this.state.room = null;
    this.state.roster = new Map();
    this.state.pendingAction = null;
  },

  resetToMenu(msg) {
    this.clearRoom();
    this.hud.hideOverlays();
    this.input.setGameActive(false);
    this.game.leaveGame();
    this.screens.show('menu');
    if (msg) this.toast(msg, true);
  },

  togglePause() {
    if (this.screens.current !== 'game') return;
    this.hud.togglePause();
  },

  applySettings() {
    const s = this.state.settings;
    Audio.setVolumes({ master: s.master, sfx: s.sfx, music: s.music * (s.musicOn ? 1 : 0) });
    // shake toggle lives in Effects
    import('./game/effects.js').then((m) => m.Effects.setShakeEnabled(s.shake));
    storeSet('as_settings', s);
  },

  toast(msg, isErr = false) {
    const box = document.getElementById('toasts');
    const t = document.createElement('div');
    t.className = 'toast' + (isErr ? ' error' : '');
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  },

  /* ───────────── room events ───────────── */

  onRoomJoined(room) {
    this.state.room = room;
    this.cancelPending();
    this.updateRoster(room);
    this.hud.setRoomInfo(room);
    const live = room.phase !== PHASES.WAITING;
    if (live) this.enterGame(room);
    else {
      this.screens.renderRoom(room);
      this.screens.show('room');
    }
  },

  onRoomState(rs) {
    // ignore stale states after leaving
    if (!this.state.room || rs.id !== this.state.room.id) {
      if (rs.id && this.state.pendingAction === 'quick' && rs.players.some((p) => p.id === this.state.selfId)) {
        this.state.room = rs;
        this.onRoomJoined(rs);
      }
      return;
    }
    this.state.room = rs;
    this.updateRoster(rs);
    this.hud.setRoomInfo(rs);

    const inMatch = this.game.active; // in a live game session (any screen: game/results/settings/help)
    if (!inMatch) {
      this.screens.renderRoom(rs);
      if (rs.phase !== PHASES.WAITING) this.enterGame(rs);
    } else if (rs.phase === PHASES.WAITING) {
      // everyone else left / round over with too few players: back to the lobby
      this.game.leaveGame();
      this.input.setGameActive(false);
      this.screens.show('room');
    } else if (rs.phase === PHASES.COUNTDOWN && this.screens.current === 'results') {
      // next round starting: back into the arena
      this.game.enterGame(rs);
      this.screens.show('game');
      this.input.setGameActive(true);
      this.hud.hideOverlays();
    }
  },

  updateRoster(rs) {
    const map = new Map();
    for (const p of rs.players || []) map.set(p.id, p);
    this.state.roster = map;
  },

  enterGame(room) {
    this.game.enterGame(room);
    this.screens.show('game');
    this.input.setGameActive(true);
    this.input.setTouchMode(!!this.touchMode);
    this.hud.setTouchMode(!!this.touchMode);
    this.hud.hideOverlays();
    if (room.phase === PHASES.ENDED) {
      // joined mid-results: results will arrive next round
      this.toast('Round ending - you will join the next round.');
    }
  },

  onMatchResult(data) {
    if (!this.state.room) return;
    // victory confetti on the canvas
    import('./game/effects.js').then((m) => {
      if (data.winner && data.winner.kind !== 'draw') m.Effects.confetti();
    });
    this.audio.play('go', { vol: 0.6 });
    this.hud.hideOverlays();
    this.screens.showResults(data);
  },
};

window.app = app;
document.addEventListener('DOMContentLoaded', () => {
  console.log('ARENA STRIKE client v1.2 · mobile control fix');
  app.boot();
});
