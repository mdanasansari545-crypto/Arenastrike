/**
 * Shared game constants - imported by BOTH the authoritative Node server
 * and the browser client (served at /shared/constants.js).
 *
 * ── NETWORK CONTRACT (Socket.IO events) ────────────────────────────────────
 * Client -> Server
 *   'hello'          { name }
 *   'lobby:list'     {}
 *   'room:create'    { name, mapId, mode, maxPlayers, matchMinutes }
 *   'room:join'      { roomId }
 *   'room:quick'     { mode }
 *   'room:leave'     {}
 *   'game:input'     { mx, my, aim }        30x/s, movement vector + aim angle
 *   'game:shoot'     { aim }                request one shot (server rate-limits)
 *   'game:reload'    {}
 *   'game:weapon'    { slot }               1..4
 *   'ping'           { t }
 *
 * Server -> Client
 *   'welcome'        { id }
 *   'lobby:list'     { rooms:[{id,name,mapId,mode,players,max,phase,host}] }
 *   'room:joined'    { room }               full room snapshot
 *   'room:state'     { room..., tl }        roster / phase changes (tl = seconds left in phase)
 *   'room:error'     { message }
 *   'room:left'     {}
 *   'game:state'     { ph, tl, t, pl, bl, sc, you }   snapshot @15Hz
 *   'game:event'     { ev:[...] }           per-tick effect events
 *   'match:result'   { mode, winner, scores, board }
 *   'pong'           { t }
 *
 * Snapshot payload shapes
 *   pl: [{ i, x, y, a, hp, al, w, mv, k, d }]   players (a = aim radians)
 *   bl: [{ i, x, y, a, w }]                     bullets
 *   sc: { ember, cobalt } | null               team scores (TDM only)
 *   you (private per socket): { hp, w, am:{1..4}, rl, rs, k, d }
 *
 * Event list ('game:event'.ev[] items, t = type)
 *   { t:'shot',    p, x, y, a, w }   someone fired (muzzle FX + sound)
 *   { t:'hit',     v, x, y, k, d, hp }   victim hit by attacker k for d damage
 *   { t:'kill',    k, v, w, x, y }   attacker k eliminated victim v with weapon w
 *   { t:'wall',    x, y }           bullet impact on geometry
 *   { t:'respawn', p, x, y }        player p respawned at x,y
 */

export const EVENTS = {
  HELLO: 'hello',
  WELCOME: 'welcome',
  LOBBY_LIST: 'lobby:list',
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_QUICK: 'room:quick',
  ROOM_JOINED: 'room:joined',
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  ROOM_LEAVE: 'room:leave',
  ROOM_LEFT: 'room:left',
  INPUT: 'game:input',
  SHOOT: 'game:shoot',
  RELOAD: 'game:reload',
  WEAPON: 'game:weapon',
  STATE: 'game:state',
  GAME_EVENT: 'game:event',
  MATCH_RESULT: 'match:result',
  PING: 'ping',
  PONG: 'pong',
};

export const MODES = { FFA: 'ffa', TDM: 'tdm' };
export const TEAMS = { EMBER: 'ember', COBALT: 'cobalt' };

export const PHASES = {
  WAITING: 'waiting',       // lobby, waiting for 2+ players
  COUNTDOWN: 'countdown',  // players placed on map, round starts in tl ms
  PLAYING: 'playing',      // live match
  ENDED: 'ended',          // results shown, next round auto-starts
};

/** Server simulation */
export const TICK_RATE = 30;              // authoritative simulation steps per second
export const TICK_MS = 1000 / TICK_RATE;
export const BROADCAST_EVERY = 2;         // broadcast a snapshot every N ticks -> 15 Hz

/** Player physics */
export const PLAYER = {
  RADIUS: 16,        // collision radius vs walls
  HIT_RADIUS: 17,    // bullet hit radius
  SPEED: 230,        // px/s
  MAX_HP: 100,
  RESPAWN_MS: 3000,
  INPUT_TIMEOUT_MS: 2000, // stop moving a player whose client stopped sending input
};

/** Match rules */
export const MATCH = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  COUNTDOWN_MS: 5000,
  RESULTS_MS: 8000,
  FFA_KILL_LIMIT: 25,
  TDM_KILL_LIMIT: 40,
  DEFAULT_MINUTES: 3,
  ALLOWED_MINUTES: [2, 3, 5, 10],
};

/** Client behaviour */
export const INPUT_HZ = 30;     // client input send rate
export const INTERP_MS = 120;  // remote entity interpolation delay

/** World geometry: maps are 1600x1200 with a solid 24px border frame */
export const MAP_W = 1600;
export const MAP_H = 1200;
export const BORDER = 24;

export const TAU = Math.PI * 2;

/** Cosmetic palettes */
export const COLORS = {
  ember: '#fb923c',
  cobalt: '#38bdf8',
  ffa: ['#38bdf8', '#fb923c', '#a3e635', '#f472b6', '#facc15', '#34d399', '#c084fc', '#f87171'],
  teamLabel: { ember: 'EMBER', cobalt: 'COBALT' },
};

export function clampN(v, min, max) {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
}

/** Sanitize a display name (also used for room names with different length caps). */
export function sanitizeName(raw, maxLen = 14) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
