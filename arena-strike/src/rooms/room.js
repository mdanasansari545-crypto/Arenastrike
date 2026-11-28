/**
 * Room - one independent game instance with its own authoritative simulation.
 *
 * The room runs a fixed 30 Hz tick driven by RoomManager's global interval.
 * Clients only ever send intent (movement vector, aim angle, shoot/reload
 * requests); positions, hit detection, damage, kills and score are computed
 * exclusively here and never trusted from the client.
 */
import {
  EVENTS, MODES, PHASES, TICK_MS, BROADCAST_EVERY, PLAYER, MATCH,
  COLORS, TAU, clampN,
} from '../game/constants.js';
import { WEAPONS, defaultAmmo } from '../game/weapons.js';
import { MAPS_BY_ID } from '../game/maps.js';
import { segRect, segCircle, circleRectResolve, makeBorderRects } from '../game/physics.js';

let nextBulletId = 1;

export class Room {
  constructor(manager, opts) {
    this.manager = manager;
    this.io = manager.io;
    this.id = opts.id;
    this.name = opts.name;
    this.mapId = opts.mapId;
    this.map = MAPS_BY_ID[opts.mapId];
    this.mode = opts.mode;
    this.maxPlayers = opts.maxPlayers;
    this.matchMinutes = opts.matchMinutes;
    this.hostId = null;
    this.colorCursor = 0;

    this.players = new Map(); // socketId -> player state
    this.bullets = new Map();
    this.events = [];
    this.solids = [
      ...this.map.obstacles.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })),
      ...makeBorderRects(this.map.width, this.map.height),
    ];

    this.phase = PHASES.WAITING;
    this.phaseMs = 0;
    this.simTime = 0;      // ms of simulated time
    this.tickCount = 0;
    this.scores = { ember: 0, cobalt: 0 };
    this.destroyed = false;
  }

  /* ───────────────────────── roster / lifecycle ───────────────────────── */

  roster() {
    return [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, team: p.team, color: p.color, k: p.kills, d: p.deaths,
    }));
  }

  roomStatePayload() {
    const host = this.players.get(this.hostId);
    return {
      id: this.id,
      name: this.name,
      mapId: this.mapId,
      mapName: this.map.name,
      mode: this.mode,
      maxPlayers: this.maxPlayers,
      matchMinutes: this.matchMinutes,
      phase: this.phase,
      tl: Math.max(0, Math.ceil(this.phaseMs / 1000)),
      players: this.roster(),
      hostId: this.hostId,
      hostName: host ? host.name : '',
    };
  }

  broadcastState() {
    this.io.to(this.id).emit(EVENTS.ROOM_STATE, this.roomStatePayload());
  }

  addPlayer(socket, name) {
    const team = this.mode === MODES.TDM ? this.pickTeam() : null;
    const color = this.mode === MODES.TDM
      ? (team === 'ember' ? COLORS.ember : COLORS.cobalt)
      : COLORS.ffa[this.colorCursor++ % COLORS.ffa.length];

    const p = {
      id: socket.id,
      socket,
      name,
      team,
      color,
      x: this.map.width / 2,
      y: this.map.height / 2,
      aim: 0,
      hp: PLAYER.MAX_HP,
      alive: false,
      kills: 0,
      deaths: 0,
      weapon: 2,
      ammo: defaultAmmo(),
      reloadUntil: 0,
      lastShot: -99999,
      respawnAt: 0,
      mv: false,
      in: { mx: 0, my: 0, aim: 0 },
      lastInputAt: this.simTime,
    };

    if (this.phase !== PHASES.WAITING) this.spawnPlayer(p);
    else {
      const s = this.map.spawns[0];
      p.x = s[0]; p.y = s[1];
    }

    if (this.hostId === null) this.hostId = p.id;
    this.players.set(p.id, p);
    socket.join(this.id);
    this.broadcastState();
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.hostId === id) {
      const next = this.players.keys().next();
      this.hostId = next.done ? null : next.value;
    }
    if (this.players.size === 0) {
      this.manager.destroy(this.id);
      return;
    }
    if (this.phase === PHASES.PLAYING && this.players.size < MATCH.MIN_PLAYERS) {
      this.endMatch();
      return;
    }
    this.broadcastState();
  }

  pickTeam() {
    let e = 0, c = 0;
    for (const p of this.players.values()) (p.team === 'ember' ? e++ : c++);
    return e <= c ? 'ember' : 'cobalt';
  }

  /* ───────────────────────── spawn / respawn ───────────────────────── */

  spawnPlayer(p) {
    const s = this.pickSpawn(p);
    p.x = s.x; p.y = s.y;
    p.hp = PLAYER.MAX_HP;
    p.alive = true;
    p.ammo = defaultAmmo();
    p.reloadUntil = 0;
    p.respawnAt = 0;
    p.lastShot = -99999;
    this.pushEvent({ t: 'respawn', p: p.id, x: Math.round(p.x), y: Math.round(p.y) });
  }

  /** Choose the spawn point farthest from any living enemy. */
  pickSpawn(p) {
    const pts = this.mode === MODES.TDM ? this.map.teamSpawns[p.team] : this.map.spawns;
    const enemies = [...this.players.values()].filter(
      (q) => q.alive && q.id !== p.id && (this.mode !== MODES.TDM || q.team !== p.team)
    );
    if (enemies.length === 0) {
      const pt = pts[(Math.random() * pts.length) | 0];
      return { x: pt[0], y: pt[1] };
    }
    let best = pts[0], bestD = -1;
    for (const pt of pts) {
      let mind = Infinity;
      for (const e of enemies) {
        const d = (e.x - pt[0]) ** 2 + (e.y - pt[1]) ** 2;
        if (d < mind) mind = d;
      }
      if (mind > bestD) { bestD = mind; best = pt; }
    }
    return { x: best[0], y: best[1] };
  }

  /* ───────────────────────── match state machine ───────────────────────── */

  setPhase(phase, ms) {
    this.phase = phase;
    this.phaseMs = ms;
    this.broadcastState();
  }

  startCountdown() {
    this.bullets.clear();
    this.scores = { ember: 0, cobalt: 0 };
    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      this.spawnPlayer(p);
    }
    this.setPhase(PHASES.COUNTDOWN, MATCH.COUNTDOWN_MS);
  }

  startPlaying() {
    this.setPhase(PHASES.PLAYING, this.matchMinutes * 60000);
  }

  endMatch() {
    for (const p of this.players.values()) p.reloadUntil = 0;
    this.bullets.clear();
    this.setPhase(PHASES.ENDED, MATCH.RESULTS_MS);
    this.io.to(this.id).emit(EVENTS.MATCH_RESULT, this.resultPayload());
  }

  nextRound() {
    if (this.players.size >= MATCH.MIN_PLAYERS) this.startCountdown();
    else this.setPhase(PHASES.WAITING, 0);
  }

  resultPayload() {
    const board = this.roster().sort((a, b) => b.k - a.k || a.d - b.d);
    let winner;
    if (this.players.size === 0) {
      winner = { kind: 'draw' };
    } else if (this.mode === MODES.TDM) {
      if (this.scores.ember === this.scores.cobalt) winner = { kind: 'draw' };
      else {
        const t = this.scores.ember > this.scores.cobalt ? 'ember' : 'cobalt';
        winner = { kind: 'team', team: t, name: COLORS.teamLabel[t] };
      }
    } else {
      const top = board[0];
      const tie = board.length > 1 && board[1].k === top.k;
      winner = tie ? { kind: 'draw' } : { kind: 'player', id: top.id, name: top.name };
    }
    return {
      mode: this.mode,
      winner,
      scores: this.mode === MODES.TDM ? { ...this.scores } : null,
      board,
    };
  }

  /* ───────────────────────── simulation tick ───────────────────────── */

  tick() {
    if (this.destroyed) return;
    this.simTime += TICK_MS;

    switch (this.phase) {
      case PHASES.WAITING:
        if (this.players.size >= MATCH.MIN_PLAYERS) this.startCountdown();
        break;

      case PHASES.COUNTDOWN:
        this.phaseMs -= TICK_MS;
        if (this.players.size < MATCH.MIN_PLAYERS) this.setPhase(PHASES.WAITING, 0);
        else if (this.phaseMs <= 0) this.startPlaying();
        else if (this.tickCount % 30 === 0) this.broadcastState(); // lobby timer refresh
        break;

      case PHASES.PLAYING: {
        this.phaseMs -= TICK_MS;
        for (const p of this.players.values()) {
          if (this.simTime - p.lastInputAt > PLAYER.INPUT_TIMEOUT_MS) {
            p.in.mx = 0; p.in.my = 0; // stalled client -> stop the soldier
          }
          if (p.alive) this.movePlayer(p);
          if (!p.alive && this.simTime >= p.respawnAt) this.spawnPlayer(p);
          if (p.reloadUntil && this.simTime >= p.reloadUntil) {
            p.reloadUntil = 0;
            p.ammo[p.weapon] = WEAPONS[p.weapon].magSize;
          }
        }
        this.updateBullets();
        if (this.phase === PHASES.PLAYING && this.phaseMs <= 0) this.endMatch();
        break;
      }

      case PHASES.ENDED:
        this.phaseMs -= TICK_MS;
        if (this.phaseMs <= 0) this.nextRound();
        break;
    }

    if (this.tickCount % BROADCAST_EVERY === 0) this.broadcastSnapshot();
    this.flushEvents();
    this.tickCount++;
  }

  movePlayer(p) {
    const dt = TICK_MS / 1000;
    const { mx, my } = p.in;
    const len = Math.hypot(mx, my);
    p.mv = len > 0.01;
    if (!p.mv) return;
    const step = (PLAYER.SPEED * dt) / Math.max(1, len);
    p.x = clampN(p.x + mx * step, 40, this.map.width - 40);
    p.y = clampN(p.y + my * step, 40, this.map.height - 40);
    for (let pass = 0; pass < 2; pass++) {
      for (const r of this.solids) {
        const c = circleRectResolve(p.x, p.y, PLAYER.RADIUS, r);
        if (c) { p.x = c.x; p.y = c.y; }
      }
    }
  }

  updateBullets() {
    const dt = TICK_MS / 1000;
    for (const b of [...this.bullets.values()]) {
      const nx = b.x + b.vx * dt;
      const ny = b.y + b.vy * dt;

      let tHit = 2, victim = null;
      for (const r of this.solids) {
        const t = segRect(b.x, b.y, nx, ny, r);
        if (t !== null && t < tHit) { tHit = t; victim = null; }
      }
      for (const q of this.players.values()) {
        if (!q.alive || q.id === b.owner) continue;
        if (this.mode === MODES.TDM && q.team === b.team) continue; // no friendly fire
        const t = segCircle(b.x, b.y, nx, ny, q.x, q.y, PLAYER.HIT_RADIUS);
        if (t !== null && t < tHit) { tHit = t; victim = q; }
      }

      if (tHit <= 1) {
        const hx = b.x + (nx - b.x) * tHit;
        const hy = b.y + (ny - b.y) * tHit;
        if (victim) this.damagePlayer(victim, b.damage, b, hx, hy);
        else this.pushEvent({ t: 'wall', x: Math.round(hx), y: Math.round(hy) });
        this.bullets.delete(b.id);
        continue;
      }

      b.x = nx; b.y = ny;
      b.traveled += Math.hypot(b.vx, b.vy) * dt;
      if (b.traveled > b.range) this.bullets.delete(b.id);
    }
  }

  damagePlayer(victim, dmg, bullet, hx, hy) {
    victim.hp = Math.max(0, victim.hp - dmg);
    const attacker = this.players.get(bullet.owner);
    this.pushEvent({
      t: 'hit', v: victim.id, x: Math.round(hx), y: Math.round(hy),
      k: bullet.owner, d: dmg, hp: victim.hp,
    });
    if (victim.hp > 0) return;

    victim.alive = false;
    victim.deaths++;
    victim.respawnAt = this.simTime + PLAYER.RESPAWN_MS;
    victim.reloadUntil = 0;
    if (attacker) {
      attacker.kills++;
      if (this.mode === MODES.TDM) this.scores[attacker.team]++;
    }
    this.pushEvent({
      t: 'kill', k: bullet.owner, v: victim.id, w: bullet.w,
      x: Math.round(victim.x), y: Math.round(victim.y),
    });
    if (this.mode === MODES.TDM) {
      if (this.scores.ember >= MATCH.TDM_KILL_LIMIT || this.scores.cobalt >= MATCH.TDM_KILL_LIMIT) this.endMatch();
    } else if (attacker && attacker.kills >= MATCH.FFA_KILL_LIMIT) {
      this.endMatch();
    }
  }

  /* ───────────────────────── player actions (validated) ───────────────────────── */

  setPlayerInput(id, d) {
    const p = this.players.get(id);
    if (!p) return;
    let mx = clampN(Number(d && d.mx), -1, 1);
    let my = clampN(Number(d && d.my), -1, 1);
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    let aim = Number(d && d.aim);
    aim = Number.isFinite(aim) ? ((aim % TAU) + TAU) % TAU : p.in.aim;
    p.in = { mx, my, aim };
    p.lastInputAt = this.simTime;
    if (p.alive) p.aim = aim; // aiming allowed even while frozen for the countdown
  }

  playerShoot(id, aim) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.phase !== PHASES.PLAYING) return;
    if (!Number.isFinite(aim)) return;
    aim = ((aim % TAU) + TAU) % TAU;
    p.aim = aim;

    const w = WEAPONS[p.weapon];
    if (p.reloadUntil) return;
    if (this.simTime - p.lastShot < w.fireRateMs - 2) return; // server-side fire-rate limit
    if (p.ammo[p.weapon] <= 0) { this.playerReload(id); return; }

    p.ammo[p.weapon]--;
    p.lastShot = this.simTime;
    const ox = p.x + Math.cos(aim) * 22;
    const oy = p.y + Math.sin(aim) * 22;
    for (let i = 0; i < w.pellets; i++) {
      const a = aim + (Math.random() * 2 - 1) * w.spreadRad;
      this.bullets.set(nextBulletId, {
        id: nextBulletId,
        x: ox, y: oy,
        vx: Math.cos(a) * w.bulletSpeed,
        vy: Math.sin(a) * w.bulletSpeed,
        angle: a,
        w: p.weapon,
        owner: p.id,
        team: p.team,
        damage: w.damage,
        range: w.range,
        traveled: 0,
      });
      nextBulletId++;
    }
    this.pushEvent({ t: 'shot', p: p.id, x: Math.round(p.x), y: Math.round(p.y), a: +aim.toFixed(2), w: p.weapon });
  }

  playerReload(id) {
    const p = this.players.get(id);
    if (!p || !p.alive) return;
    if (this.phase !== PHASES.PLAYING && this.phase !== PHASES.COUNTDOWN) return;
    const w = WEAPONS[p.weapon];
    if (p.reloadUntil || p.ammo[p.weapon] >= w.magSize) return;
    p.reloadUntil = this.simTime + w.reloadMs;
  }

  playerSwitchWeapon(id, slot) {
    const p = this.players.get(id);
    if (!p) return;
    const s = Math.round(Number(slot));
    if (!WEAPONS[s]) return;
    if (p.weapon !== s) {
      p.weapon = s;
      p.reloadUntil = 0; // switching cancels a reload
    }
  }

  /* ───────────────────────── broadcast ───────────────────────── */

  broadcastSnapshot() {
    if (this.phase === PHASES.WAITING || this.destroyed) return;
    const base = {
      ph: this.phase,
      tl: Math.max(0, Math.round(this.phaseMs / 100) * 100),
      t: this.simTime,
      pl: [...this.players.values()].map((p) => ({
        i: p.id, x: Math.round(p.x), y: Math.round(p.y), a: +p.aim.toFixed(2),
        hp: Math.round(p.hp), al: p.alive ? 1 : 0, w: p.weapon, mv: p.mv ? 1 : 0,
        k: p.kills, d: p.deaths,
      })),
      bl: [...this.bullets.values()].map((b) => ({
        i: b.id, x: Math.round(b.x), y: Math.round(b.y), a: +b.angle.toFixed(3), w: b.w,
      })),
      sc: this.mode === MODES.TDM ? { ...this.scores } : null,
    };
    for (const p of this.players.values()) {
      const you = {
        hp: Math.round(p.hp),
        w: p.weapon,
        am: { ...p.ammo },
        rl: p.reloadUntil ? Math.max(0, p.reloadUntil - this.simTime) : 0,
        rs: p.alive ? 0 : Math.max(0, p.respawnAt - this.simTime),
        k: p.kills, d: p.deaths,
      };
      p.socket.emit(EVENTS.STATE, { ...base, you });
    }
  }

  pushEvent(e) {
    this.events.push(e);
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  }

  flushEvents() {
    if (this.events.length) {
      this.io.to(this.id).emit(EVENTS.GAME_EVENT, { ev: this.events });
      this.events.length = 0;
    }
  }

  destroy() {
    this.destroyed = true;
    this.players.clear();
    this.bullets.clear();
    this.events.length = 0;
  }
}
