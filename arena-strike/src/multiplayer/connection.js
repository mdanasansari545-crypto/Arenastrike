/**
 * Socket wiring: input validation, per-socket rate limiting, room join/leave
 * bookkeeping. Every payload is validated before it reaches game logic.
 */
import { EVENTS, MODES, sanitizeName } from '../game/constants.js';
import { CONFIG } from '../config/config.js';

/** Token bucket for per-socket message rate limiting. */
function makeBucket() {
  return {
    tokens: CONFIG.rateLimit.bucketCap,
    last: Date.now(),
    tryConsume(n = 1) {
      const now = Date.now();
      const refill = ((now - this.last) / 1000) * CONFIG.rateLimit.bucketRefillPerSec;
      this.tokens = Math.min(CONFIG.rateLimit.bucketCap, this.tokens + refill);
      this.last = now;
      if (this.tokens < n) return false;
      this.tokens -= n;
      return true;
    },
  };
}

export function setupSocketHandlers(io, manager) {
  function joinRoom(socket, room) {
    leaveRoom(socket, false);
    const name = socket.data.name;
    if (!name) return;
    socket.data.roomId = room.id;
    room.addPlayer(socket, name);
    socket.emit(EVENTS.ROOM_JOINED, { room: room.roomStatePayload() });
  }

  function leaveRoom(socket, notify = true) {
    const id = socket.data.roomId;
    if (!id) return;
    const room = manager.get(id);
    socket.data.roomId = null;
    socket.leave(id);
    if (room) room.removePlayer(socket.id);
    if (notify && !socket.disconnected) socket.emit(EVENTS.ROOM_LEFT, {});
  }

  io.on('connection', (socket) => {
    const bucket = makeBucket();
    let dropped = 0;

    // Wrap a handler so every message passes the rate limiter first.
    const guard = (fn) => (data) => {
      if (!bucket.tryConsume()) {
        if (++dropped > CONFIG.rateLimit.maxDroppedBeforeKick) socket.disconnect(true);
        return;
      }
      try {
        fn(data);
      } catch (err) {
        console.error('[socket handler]', err.message);
      }
    };

    socket.data.name = null;
    socket.data.roomId = null;

    socket.on(EVENTS.HELLO, guard((d) => {
      const name = sanitizeName(d && d.name) || 'Player';
      socket.data.name = name;
      socket.emit(EVENTS.WELCOME, { id: socket.id, name });
    }));

    socket.on(EVENTS.LOBBY_LIST, guard(() => {
      socket.emit(EVENTS.LOBBY_LIST, { rooms: manager.list() });
    }));

    socket.on(EVENTS.ROOM_CREATE, guard((d) => {
      if (!socket.data.name) return socket.emit(EVENTS.ROOM_ERROR, { message: 'Set a name first' });
      const opts = manager.validateCreateOpts(d);
      if (opts.error) return socket.emit(EVENTS.ROOM_ERROR, { message: opts.error });
      const room = manager.create(opts);
      joinRoom(socket, room);
    }));

    socket.on(EVENTS.ROOM_JOIN, guard((d) => {
      const room = manager.get(String((d && d.roomId) || ''));
      if (!room) return socket.emit(EVENTS.ROOM_ERROR, { message: 'Room not found' });
      if (room.players.size >= room.maxPlayers) {
        return socket.emit(EVENTS.ROOM_ERROR, { message: 'Room is full' });
      }
      if (!socket.data.name) return socket.emit(EVENTS.ROOM_ERROR, { message: 'Set a name first' });
      joinRoom(socket, room);
    }));

    socket.on(EVENTS.ROOM_QUICK, guard((d) => {
      if (!socket.data.name) return socket.emit(EVENTS.ROOM_ERROR, { message: 'Set a name first' });
      const mode = d && d.mode === MODES.TDM ? MODES.TDM : MODES.FFA;
      joinRoom(socket, manager.quickMatch(mode));
    }));

    socket.on(EVENTS.ROOM_LEAVE, guard(() => leaveRoom(socket)));

    const inRoom = () => {
      const id = socket.data.roomId;
      return id ? manager.get(id) : null;
    };

    socket.on(EVENTS.INPUT, guard((d) => {
      const room = inRoom();
      if (room) room.setPlayerInput(socket.id, d);
    }));

    socket.on(EVENTS.SHOOT, guard((d) => {
      const room = inRoom();
      if (room) room.playerShoot(socket.id, Number(d && d.aim));
    }));

    socket.on(EVENTS.RELOAD, guard(() => {
      const room = inRoom();
      if (room) room.playerReload(socket.id);
    }));

    socket.on(EVENTS.WEAPON, guard((d) => {
      const room = inRoom();
      if (room) room.playerSwitchWeapon(socket.id, Number(d && d.slot));
    }));

    socket.on(EVENTS.PING, (d) => socket.emit(EVENTS.PONG, { t: d && d.t }));

    socket.on('disconnect', () => leaveRoom(socket, false));
  });
}
