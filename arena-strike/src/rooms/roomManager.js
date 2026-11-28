/**
 * RoomManager - registry of live rooms, matchmaking, and the single global
 * simulation loop that ticks every room at a fixed rate.
 */
import { TICK_MS, PHASES, MATCH, MODES, sanitizeName } from '../game/constants.js';
import { MAP_IDS, MAPS_BY_ID } from '../game/maps.js';
import { CONFIG } from '../config/config.js';
import { Room } from './room.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.quickRooms = 0;
    this.loop = setInterval(() => this.tickAll(), TICK_MS);
    if (this.loop.unref) this.loop.unref();
  }

  /* ── registry ─────────────────────────────────────────── */

  get(id) {
    return this.rooms.get(id) || null;
  }

  makeCode() {
    let code;
    do {
      code = '';
      for (let i = 0; i < CONFIG.roomCodeLength; i++) {
        code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
      }
    } while (this.rooms.has(code));
    return code;
  }

  create(opts) {
    const room = new Room(this, {
      id: this.makeCode(),
      name: opts.name,
      mapId: opts.mapId,
      mode: opts.mode,
      maxPlayers: opts.maxPlayers,
      matchMinutes: opts.matchMinutes,
    });
    this.rooms.set(room.id, room);
    return room;
  }

  destroy(id) {
    const room = this.rooms.get(id);
    if (!room) return;
    this.io.to(id).emit('room:error', { message: 'Room closed' });
    room.destroy();
    this.rooms.delete(id);
  }

  list() {
    return [...this.rooms.values()]
      .slice(0, CONFIG.lobbyListLimit)
      .map((r) => {
        const host = r.players.get(r.hostId);
        return {
          id: r.id,
          name: r.name,
          mapId: r.mapId,
          mapName: r.map.name,
          mode: r.mode,
          players: r.players.size,
          max: r.maxPlayers,
          phase: r.phase,
          host: host ? host.name : '',
        };
      });
  }

  /** Random matchmaking: prefer a same-mode room with space, prefer busier rooms. */
  quickMatch(mode) {
    const open = [...this.rooms.values()].filter((r) => r.players.size < r.maxPlayers);
    const sameMode = open.filter((r) => r.mode === mode).sort((a, b) => b.players.size - a.players.size);
    const pool = sameMode.length ? sameMode : open.sort((a, b) => b.players.size - a.players.size);
    if (pool.length) return pool[0];
    this.quickRooms++;
    const mapId = MAP_IDS[(Math.random() * MAP_IDS.length) | 0];
    return this.create({
      name: `Quick Match ${this.quickRooms}`,
      mapId,
      mode: mode === MODES.TDM ? MODES.TDM : MODES.FFA,
      maxPlayers: MATCH.MAX_PLAYERS,
      matchMinutes: MATCH.DEFAULT_MINUTES,
    });
  }

  /** Validate a room-create payload. Returns { error } or the clean options. */
  validateCreateOpts(d) {
    const name = sanitizeName(d && d.name, 24) || 'Unnamed Room';
    const mapId = String(d && d.mapId);
    if (!MAPS_BY_ID[mapId]) return { error: 'Unknown map' };
    const mode = d && d.mode === MODES.TDM ? MODES.TDM : MODES.FFA;
    const maxPlayers = Math.round(Number(d && d.maxPlayers));
    if (!Number.isInteger(maxPlayers) || maxPlayers < MATCH.MIN_PLAYERS || maxPlayers > MATCH.MAX_PLAYERS) {
      return { error: `Max players must be ${MATCH.MIN_PLAYERS}-${MATCH.MAX_PLAYERS}` };
    }
    const matchMinutes = Math.round(Number(d && d.matchMinutes));
    if (!MATCH.ALLOWED_MINUTES.includes(matchMinutes)) {
      return { error: 'Match length not allowed' };
    }
    return { name, mapId, mode, maxPlayers, matchMinutes };
  }

  /* ── global simulation loop ────────────────────────────── */

  tickAll() {
    for (const room of [...this.rooms.values()]) {
      try {
        room.tick();
      } catch (err) {
        room.errorCount = (room.errorCount || 0) + 1;
        console.error(`[room ${room.id}] tick error:`, err.message);
        if (room.errorCount > CONFIG.tickErrorLimit) this.destroy(room.id);
      }
    }
  }

  shutdown() {
    clearInterval(this.loop);
    for (const id of [...this.rooms.keys()]) this.destroy(id);
  }
}
