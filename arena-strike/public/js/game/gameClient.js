/**
 * GameClient - client-side game state manager.
 *
 * - Buffers server snapshots and interpolates remote entities ~120ms in the
 *   past for smooth motion despite the 15 Hz broadcast rate.
 * - Predicts the local player's movement immediately (same physics code as
 *   the server) and softly reconciles against the authoritative position.
 * - Gates shooting/reloading locally for responsiveness; the server is still
 *   the only source of truth for damage, kills and score.
 */
import { EVENTS, PHASES, INTERP_MS, PLAYER } from '/shared/constants.js';
import { WEAPONS, defaultAmmo } from '/shared/weapons.js';
import { MAPS_BY_ID } from '/shared/maps.js';
import { circleRectResolve, makeBorderRects } from '/shared/physics.js';
import { clamp, lerp } from '../utils.js';
import { Renderer } from './renderer.js';
import { Effects } from './effects.js';
import { Audio } from '../audio.js';

const EMPTY_VIEW = { players: [], bullets: [], camera: { x: 800, y: 600 }, phase: 'waiting', localId: null, self: null, scores: null, timeLeft: 0 };

export const GameClient = {
  app: null,
  active: false,
  roomId: null,
  selfId: null,
  mapId: null,
  solids: [],
  snaps: [],
  lastPhase: null,

  local: null,          // predicted local player
  camera: { x: 800, y: 600 },
  walk: new Map(),      // id -> walk cycle phase
  lastView: null,
  lastLocalShot: 0,

  /* ─────────── lifecycle ─────────── */

  init(app) {
    this.app = app;
  },

  enterGame(roomInfo) {
    this.roomId = roomInfo.id;
    this.mapId = roomInfo.mapId;
    this.selfId = this.app.state.selfId;
    const map = MAPS_BY_ID[roomInfo.mapId];
    this.solids = [
      ...map.obstacles.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })),
      ...makeBorderRects(map.width, map.height),
    ];
    Renderer.prepareMap(roomInfo.mapId);
    this.snaps = [];
    this.walk.clear();
    this.lastPhase = roomInfo.phase;
    this.local = {
      x: map.width / 2, y: map.height / 2, aim: 0,
      hp: PLAYER.MAX_HP, alive: true,
      weapon: 2, ammo: defaultAmmo(),
      reloading: false, reloadEnd: 0, reloadDur: 1,
      lastShot: -99999, moving: false, walk: 0,
      kills: 0, deaths: 0,
    };
    this.camera = { x: map.width / 2, y: map.height / 2 };
    this.forceSnap = true;
    this.active = true;
    this._startInputLoop();
    if (this.app.state.settings.music) Audio.startMusic();
  },

  leaveGame() {
    this.active = false;
    this._stopInputLoop();
    this.snaps = [];
    this.lastView = null;
    Renderer.releaseMap();
    Audio.stopMusic();
  },

  _inputTimer: null,
  _startInputLoop() {
    this._stopInputLoop();
    this._inputTimer = setInterval(() => {
      if (!this.active) return;
      const inp = this.app.input.state;
      this.app.net.emit(EVENTS.INPUT, { mx: inp.mx, my: inp.my, aim: +inp.aim.toFixed(3) });
    }, 33);
  },
  _stopInputLoop() {
    if (this._inputTimer) { clearInterval(this._inputTimer); this._inputTimer = null; }
  },

  /* ─────────── server data ─────────── */

  onSnapshot(s) {
    if (!this.active || !this.local) return;
    const snap = {
      recvAt: performance.now(),
      ph: s.ph, tl: s.tl, sc: s.sc, you: s.you,
      pl: s.pl || [],
      plMap: new Map((s.pl || []).map((p) => [p.i, p])),
      bl: s.bl || [],
      blMap: new Map((s.bl || []).map((b) => [b.i, b])),
    };
    this.snaps.push(snap);
    if (this.snaps.length > 12) this.snaps.shift();

    const you = s.you || {};
    this.local.hp = you.hp !== undefined ? you.hp : this.local.hp;
    this.local.kills = you.k !== undefined ? you.k : this.local.kills;
    this.local.deaths = you.d !== undefined ? you.d : this.local.deaths;

    const mePl = snap.plMap.get(this.selfId);
    const wasAlive = this.local.alive;
    this.local.alive = mePl ? !!mePl.al : (you.rs > 0 ? false : this.local.alive);
    if (wasAlive && !this.local.alive && !this._deathFxDone) {
      // authoritative death (the kill event normally handles the FX already)
      Effects.death(this.local.x, this.local.y, '#38bdf8');
      this._deathFxDone = true;
    }
    if (this.local.alive) this._deathFxDone = false;

    // server-driven reload (e.g. auto reload after emptying a mag)
    if (you.rl > 0 && !this.local.reloading) {
      this.local.reloading = true;
      this.local.reloadDur = WEAPONS[this.local.weapon].reloadMs;
      this.local.reloadEnd = performance.now() + you.rl;
    }

    // gently adopt authoritative ammo when we are not mid-action
    if (you.am && performance.now() - this.lastLocalShot > 700 && !this.local.reloading) {
      this.local.ammo = { ...you.am };
    }
    this.local.weapon = you.w || this.local.weapon;

    // phase transitions
    if (s.ph !== this.lastPhase) {
      if (s.ph === PHASES.PLAYING) {
        Audio.play('go', { vol: 0.9 });
        this.forceSnap = true;
      } else if (s.ph === PHASES.COUNTDOWN) {
        this.forceSnap = true;
        this.local.ammo = defaultAmmo();
        this.local.reloading = false;
        this.local.hp = PLAYER.MAX_HP;
        this.local.alive = true;
      } else if (s.ph === PHASES.ENDED) {
        this.local.reloading = false;
      }
      this.lastPhase = s.ph;
    }
  },

  onEvents(data) {
    if (!this.active || !Array.isArray(data.ev)) return;
    const L = this.local;
    const roster = this.app.state.roster;
    for (const e of data.ev) {
      switch (e.t) {
        case 'shot': {
          if (e.p === this.selfId) break; // own shots rendered instantly on fire
          Effects.muzzle(e.x, e.y, e.a, e.w);
          this._playAt(e.x, e.y, (WEAPONS[e.w] || {}).key || 'rifle');
          break;
        }
        case 'hit': {
          Effects.blood(e.x, e.y, false);
          if (e.k === this.selfId) {
            Effects.damageText(e.x, e.y, e.d);
            this.app.hud.hitmarker();
            Audio.play('hitmark', { vol: 0.8 });
          }
          if (e.v === this.selfId) {
            this.app.hud.damageFlash();
            Effects.shake(5);
            Audio.play('hurt', { vol: 0.9 });
          }
          break;
        }
        case 'kill': {
          const victimRoster = roster.get(e.v);
          const killerRoster = roster.get(e.k);
          Effects.death(e.x, e.y, victimRoster ? victimRoster.color : '#f87171');
          this._playAt(e.x, e.y, 'wall', 0.5);
          if (e.k === this.selfId) Audio.play('kill', { vol: 0.9 });
          if (e.v === this.selfId) {
            Audio.play('death', { vol: 1 });
            Effects.shake(11);
          }
          this.app.hud.killfeed({
            killer: killerRoster ? killerRoster.name : '??',
            killerColor: killerRoster ? killerRoster.color : '#8ba3c7',
            victim: victimRoster ? victimRoster.name : '??',
            victimColor: victimRoster ? victimRoster.color : '#8ba3c7',
            weapon: (WEAPONS[e.w] || {}).name || '?',
            mine: e.k === this.selfId || e.v === this.selfId,
          });
          break;
        }
        case 'wall': {
          Effects.wallHit(e.x, e.y);
          this._playAt(e.x, e.y, 'wall', 0.4);
          break;
        }
        case 'respawn': {
          Effects.respawn(e.x, e.y);
          if (e.p === this.selfId) {
            this.forceSnap = true;
            L.x = e.x; L.y = e.y;
            L.alive = true;
            L.ammo = defaultAmmo();
            L.reloading = false;
            L.hp = PLAYER.MAX_HP;
            Audio.play('respawn', { vol: 0.8 });
          } else {
            this._playAt(e.x, e.y, 'respawn', 0.35);
          }
          break;
        }
        default: break;
      }
    }
  },

  _playAt(x, y, name, baseVol = 0.75) {
    const d = Math.hypot(x - this.local.x, y - this.local.y);
    const vol = clamp(baseVol * (1 - d / 1100), 0.05, 1);
    if (vol <= 0.06) return;
    Audio.play(name, { vol, pan: clamp((x - this.local.x) / 800, -1, 1) });
  },

  /* ─────────── actions ─────────── */

  _phaseOk() {
    const last = this.snaps[this.snaps.length - 1];
    return last && last.ph === PHASES.PLAYING;
  },

  tryShoot() {
    if (!this.active || !this.local.alive) return;
    if (!this._phaseOk()) return;
    const L = this.local;
    const w = WEAPONS[L.weapon];
    const now = performance.now();
    if (L.reloading) return;
    if (now - L.lastShot < w.fireRateMs - 2) return;
    if (L.ammo[L.weapon] <= 0) {
      Audio.play('empty', { vol: 0.5 });
      this.startReload();
      return;
    }
    L.ammo[L.weapon]--;
    L.lastShot = now;
    this.lastLocalShot = now;
    const aim = this.app.input.state.aim;
    L.aim = aim;
    Effects.muzzle(L.x, L.y, aim, L.weapon);
    Effects.shake(w.shake);
    Audio.play(w.key, { vol: 0.9 });
    this.app.net.emit(EVENTS.SHOOT, { aim: +aim.toFixed(3) });
  },

  startReload() {
    if (!this.active || !this.local.alive) return;
    const L = this.local;
    const w = WEAPONS[L.weapon];
    if (L.reloading || L.ammo[L.weapon] >= w.magSize) return;
    if (!this._phaseOk() && this.snaps[this.snaps.length - 1]?.ph !== PHASES.COUNTDOWN) return;
    L.reloading = true;
    L.reloadDur = w.reloadMs;
    L.reloadEnd = performance.now() + w.reloadMs;
    Audio.play('reloadStart', { vol: 0.7 });
    this.app.net.emit(EVENTS.RELOAD, {});
  },

  switchWeapon(slot) {
    if (!this.active) return;
    slot = Math.round(slot);
    if (!WEAPONS[slot] || slot === this.local.weapon) return;
    this.local.weapon = slot;
    this.local.reloading = false;
    Audio.play('click', { vol: 0.5 });
    this.app.net.emit(EVENTS.WEAPON, { slot });
  },

  /* ─────────── per-frame update ─────────── */

  update(dtMs) {
    if (!this.active || !this.local) return;
    const dt = Math.min(dtMs, 50) / 1000;
    const L = this.local;
    const input = this.app.input;

    // refresh desktop aim from mouse position
    input.compute(L.x, L.y, this.camera.x, this.camera.y);

    const playing = this._phaseOk();

    // hold-to-fire for automatic weapons
    if (input.state.shooting && playing && WEAPONS[L.weapon].auto) this.tryShoot();

    // local movement prediction (same rules as the server)
    if (playing && L.alive) {
      const len = Math.hypot(input.state.mx, input.state.my);
      L.moving = len > 0.01;
      if (L.moving) {
        const step = (PLAYER.SPEED * dt) / Math.max(1, len);
        L.x += input.state.mx * step;
        L.y += input.state.my * step;
        const map = MAPS_BY_ID[this.mapId];
        L.x = clamp(L.x, 40, map.width - 40);
        L.y = clamp(L.y, 40, map.height - 40);
        for (let pass = 0; pass < 2; pass++) {
          for (const r of this.solids) {
            const c = circleRectResolve(L.x, L.y, PLAYER.RADIUS, r);
            if (c) { L.x = c.x; L.y = c.y; }
          }
        }
      }
    } else {
      L.moving = false;
    }
    L.aim = input.state.aim;

    // reconcile against the authoritative position
    const s1 = this.snaps[this.snaps.length - 1];
    if (s1) {
      const sp = s1.plMap.get(this.selfId);
      if (sp) {
        if (this.forceSnap) {
          L.x = sp.x; L.y = sp.y;
          this.camera.x = sp.x; this.camera.y = sp.y;
          this.forceSnap = false;
        } else {
          const ex = sp.x - L.x, ey = sp.y - L.y;
          const d = Math.hypot(ex, ey);
          if (d > 64) { L.x = sp.x; L.y = sp.y; }
          else if (d > 0.6) { L.x += ex * 0.14; L.y += ey * 0.14; }
        }
      }
    }

    // reload completes
    if (L.reloading && performance.now() >= L.reloadEnd) {
      L.reloading = false;
      L.ammo[L.weapon] = WEAPONS[L.weapon].magSize;
      Audio.play('reloadEnd', { vol: 0.6 });
    }

    // walk cycle
    if (L.moving) L.walk += dt * 11;

    // camera follows with slight aim lean
    const map = MAPS_BY_ID[this.mapId];
    const lean = 46;
    const tx = (L.alive ? L.x : this.camera.x) + Math.cos(L.aim) * lean * (L.alive ? 1 : 0);
    const ty = (L.alive ? L.y : this.camera.y) + Math.sin(L.aim) * lean * (L.alive ? 1 : 0);
    const k = Math.min(1, dt * 6);
    this.camera.x = lerp(this.camera.x, tx, k);
    this.camera.y = lerp(this.camera.y, ty, k);
    const vw = window.innerWidth, vh = window.innerHeight;
    if (map.width > vw) this.camera.x = clamp(this.camera.x, vw / 2, map.width - vw / 2);
    else this.camera.x = map.width / 2;
    if (map.height > vh) this.camera.y = clamp(this.camera.y, vh / 2, map.height - vh / 2);
    else this.camera.y = map.height / 2;

    Effects.update(dt);
    this.lastView = this.buildView(dtMs);
  },

  /* ─────────── view assembly (for renderer + HUD) ─────────── */

  buildView(dtMs = 16) {
    if (!this.active || this.snaps.length === 0) {
      return this.lastView || { ...EMPTY_VIEW, localId: this.selfId };
    }
    const dt = Math.min(dtMs, 50) / 1000;
    const now = performance.now();
    const renderT = now - INTERP_MS;

    let s0 = this.snaps[0], s1 = this.snaps[this.snaps.length - 1];
    for (let i = this.snaps.length - 1; i >= 0; i--) {
      if (this.snaps[i].recvAt <= renderT) {
        s0 = this.snaps[i];
        s1 = this.snaps[i + 1] || s0;
        break;
      }
    }
    let alpha = s1 !== s0
      ? clamp((renderT - s0.recvAt) / Math.max(1, s1.recvAt - s0.recvAt), 0, 1)
      : 1;

    const roster = this.app.state.roster;
    const players = [];
    for (const rp of s1.pl) {
      const prev = s0.plMap.get(rp.i);
      let x = rp.x, y = rp.y;
      if (prev && rp.i !== this.selfId) {
        x = lerp(prev.x, rp.x, alpha);
        y = lerp(prev.y, rp.y, alpha);
      }
      const ro = roster.get(rp.i) || {};
      const mv = !!rp.mv;
      let walk = this.walk.get(rp.i) || 0;
      if (mv && rp.al) { walk += dt * 11; this.walk.set(rp.i, walk); }
      // movement direction for leg animation
      let mdx = 1, mdy = 0;
      if (rp.i === this.selfId) {
        mdx = Math.cos(this.local.aim); mdy = Math.sin(this.local.aim);
        if (this.local.moving) { mdx = this.app.input.state.mx; mdy = this.app.input.state.my; }
      } else if (prev) {
        const ddx = rp.x - prev.x, ddy = rp.y - prev.y;
        if (Math.hypot(ddx, ddy) > 0.5) { mdx = ddx; mdy = ddy; }
      }
      players.push({
        id: rp.i,
        x: rp.i === this.selfId ? this.local.x : x,
        y: rp.i === this.selfId ? this.local.y : y,
        aim: rp.i === this.selfId ? this.local.aim : rp.a,
        hp: rp.hp,
        alive: !!rp.al,
        weapon: rp.i === this.selfId ? this.local.weapon : rp.w,
        mv, mdx, mdy,
        walk: rp.i === this.selfId ? this.local.walk : walk,
        k: rp.k, d: rp.d,
        name: ro.name || 'Operator',
        color: ro.color || '#8ba3c7',
        team: ro.team || null,
      });
    }

    const bullets = [];
    for (const b of s1.bl) {
      const prev = s0.blMap.get(b.i);
      if (prev) {
        bullets.push({ i: b.i, x: lerp(prev.x, b.x, alpha), y: lerp(prev.y, b.y, alpha), a: b.a, w: b.w });
      } else {
        bullets.push(b);
      }
    }

    // camera shake offset
    const sh = Effects.shakeMag;
    const cam = {
      x: this.camera.x + (Math.random() - 0.5) * sh,
      y: this.camera.y + (Math.random() - 0.5) * sh,
    };

    const L = this.local;
    const you = s1.you || {};
    return {
      players,
      bullets,
      camera: cam,
      phase: s1.ph,
      timeLeft: s1.tl,
      scores: s1.sc,
      localId: this.selfId,
      self: {
        hp: L.hp,
        alive: L.alive,
        weapon: L.weapon,
        ammo: L.ammo,
        reloading: L.reloading,
        reloadLeft: L.reloading ? Math.max(0, L.reloadEnd - performance.now()) : 0,
        reloadDur: L.reloadDur,
        respawnIn: L.alive ? 0 : (you.rs || 0),
        kills: L.kills,
        deaths: L.deaths,
      },
    };
  },
};
