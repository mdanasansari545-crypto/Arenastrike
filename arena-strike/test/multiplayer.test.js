/**
 * ARENA STRIKE - automated multiplayer integration test.
 *
 * Boots two real Socket.IO clients (plus a spectator) against a running
 * server and verifies the full flow:
 *   hello -> room create -> validation -> quick match (matchmaking) ->
 *   countdown -> playing -> movement -> shooting -> server-side hit
 *   detection -> kill -> respawn -> weapon switch -> reload -> rate
 *   limiting -> disconnect cleanup -> room destruction.
 *
 * Usage:  npm start          (in one terminal)
 *         npm test          (in another terminal)
 * Or set TEST_URL to target another deployment.
 */
import { io } from 'socket.io-client';

const URL = process.env.TEST_URL || 'http://localhost:3000';

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log(`  PASS  ${label}`); }
  else { failed++; console.error(`  FAIL  ${label}`); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name) {
  const c = io(URL, { transports: ['websocket'] });
  c.name = name;
  c.on('connect', () => c.emit('hello', { name: c.name }));
  return c;
}

/** Promise + hard timeout for every step so the test can never hang. */
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    wait(ms).then(() => { throw new Error(`timeout: ${label}`); }),
  ]);
}

function once(c, event, pred = () => true) {
  return new Promise((resolve) => {
    const fn = (data) => {
      if (!pred(data)) return;
      c.off(event, fn);
      resolve(data);
    };
    c.on(event, fn);
  });
}

async function main() {
  console.log(`\nARENA STRIKE multiplayer test -> ${URL}\n`);

  /* 1. Two players connect and identify */
  const A = client('TestAlpha');
  const B = client('TestBravo');
  const [welcomeA, welcomeB] = await withTimeout(Promise.all([once(A, 'welcome'), once(B, 'welcome')]), 8000, 'welcome');
  ok(!!welcomeA.id && !!welcomeB.id && welcomeA.id !== welcomeB.id, 'both players get unique IDs');

  /* 2. Room creation validation */
  const badRoom = await withTimeout(new Promise((res) => {
    once(A, 'room:error').then(res);
    A.emit('room:create', { name: 'Bad', mapId: 'hacker-map', mode: 'ffa', maxPlayers: 8, matchMinutes: 3 });
  }), 5000, 'invalid map rejection');
  ok(/map/i.test(badRoom.message || ''), 'invalid map is rejected by server validation');

  /* 3. Create a room */
  const joinedA = await withTimeout(new Promise((res) => {
    once(A, 'room:joined').then(res);
    A.emit('room:create', { name: 'Test Arena', mapId: 'desert', mode: 'ffa', maxPlayers: 8, matchMinutes: 2 });
  }), 5000, 'room creation');
  const roomId = joinedA.room.id;
  ok(joinedA.room.phase === 'waiting', 'room created, waiting for players');

  /* 4. Lobby list contains the room */
  const lobby = await withTimeout(new Promise((res) => {
    once(A, 'lobby:list').then(res);
    A.emit('lobby:list', {});
  }), 4000, 'lobby list');
  ok(lobby.rooms.some((r) => r.id === roomId), 'room visible in the lobby browser');

  /* 5. Quick match lands B in A's room (random matchmaking) */
  const joinedB = await withTimeout(new Promise((res) => {
    once(B, 'room:joined').then(res);
    B.emit('room:quick', { mode: 'ffa' });
  }), 5000, 'quick match');
  ok(joinedB.room.id === roomId && joinedB.room.players.length === 2, 'quick match joined the same room (2 players)');

  /* 6. Countdown -> playing, snapshots flow */
  const playing = await withTimeout(once(B, 'game:state', (s) => s.ph === 'playing'), 15000, 'match start');
  ok(playing.ph === 'playing', 'match auto-started after the countdown');
  ok(playing.pl.length === 2, 'snapshot contains both players');

  /* shared state trackers */
  let lastState = null;
  let killEvent = null;
  let hitSeen = false;
  let respawnSeen = false;
  A.on('game:state', (s) => { if (s.ph !== 'waiting') lastState = s; });
  A.on('game:event', (e) => {
    for (const ev of e.ev || []) {
      if (ev.t === 'hit') hitSeen = true;
      if (ev.t === 'kill') killEvent = ev;
      if (ev.t === 'respawn' && ev.p === welcomeB.id) respawnSeen = true;
    }
  });

  /* 7. A hunts B down and shoots; the server validates + scores the kill */
  let lastX = 0, lastY = 0, stuck = 0, detourUntil = 0;
  const hunt = setInterval(() => {
    if (!lastState || lastState.ph !== 'playing') return;
    const me = lastState.pl.find((p) => p.i === welcomeA.id);
    const foe = lastState.pl.find((p) => p.i === welcomeB.id);
    if (!me || !foe || !me.al) return;
    let dx = foe.x - me.x, dy = foe.y - me.y;
    const d = Math.hypot(dx, dy) || 1;
    const moved = Math.hypot(me.x - lastX, me.y - lastY);
    if (moved < 1.5) stuck++; else stuck = 0;
    lastX = me.x; lastY = me.y;
    if (stuck > 4 && Date.now() > detourUntil) { detourUntil = Date.now() + 700; stuck = 0; }
    if (Date.now() < detourUntil) {
      const t = -dy / d; dy = dx / d; dx = t; // perpendicular detour around obstacles
    } else if (d > 190) { dx /= d; dy /= d; }
    else { dx = 0; dy = 0; }
    const aim = Math.atan2(foe.y - me.y, foe.x - me.x);
    A.emit('game:input', { mx: dx, my: dy, aim });
    A.emit('game:shoot', { aim });
  }, 90);

  const killDeadline = Date.now() + 40000;
  while (!killEvent && Date.now() < killDeadline) await wait(200);
  clearInterval(hunt);
  ok(hitSeen, 'server-side hit detection fired (hit events received)');
  ok(!!killEvent && killEvent.k === welcomeA.id && killEvent.v === welcomeB.id, 'kill credited server-side to the attacker');

  /* 8. Respawn within ~5s of the kill */
  const respawnDeadline = Date.now() + 6000;
  while (!respawnSeen && Date.now() < respawnDeadline) await wait(200);
  ok(respawnSeen, 'victim respawned after 3 seconds');

  /* 9. Kill + score visible in the private snapshot */
  ok(lastState && lastState.you.k >= 1, 'attacker kill counter synced');

  /* 10. Weapon switch + sniper ammo */
  A.emit('game:weapon', { slot: 4 });
  await wait(300);
  A.emit('game:shoot', { aim: 0.3 });
  const sniperState = await withTimeout(new Promise((res) => {
    const fn = (s) => { if (s.ph === 'playing' && s.you.w === 4) { A.off('game:state', fn); res(s); } };
    A.on('game:state', fn);
  }), 4000, 'weapon switch');
  ok(sniperState.you.am[4] === 4, 'sniper selected and ammo decremented server-side (5 -> 4)');

  /* 11. Reload completes server-side */
  A.emit('game:reload', {});
  const reloaded = await withTimeout(new Promise((res) => {
    const fn = (s) => { if (s.ph === 'playing' && s.you.rl === 0 && s.you.am[4] === 5) { A.off('game:state', fn); res(s); } };
    A.on('game:state', fn);
    setTimeout(() => { A.off('game:state', fn); res(null); }, 3500);
  }), 6000, 'reload');
  ok(!!reloaded, 'reload completes and magazine refills to 5');

  /* 12. Rate limiting: spam + garbage must not disconnect or crash */
  for (let i = 0; i < 250; i++) A.emit('game:shoot', { aim: 1 });
  A.emit('game:input', { mx: 999, my: NaN, aim: 'x' });
  A.emit('game:shoot', 'garbage');
  await wait(800);
  ok(A.connected, 'message spam + invalid payloads never disconnect or crash the server');

  /* 13. Disconnect cleanup + room destruction */
  const stateAfterLeave = once(A, 'room:state'); // attach BEFORE the disconnect broadcast
  B.disconnect();
  await withTimeout(stateAfterLeave, 5000, 'room state after disconnect');
  ok(true, 'roster updated when a player disconnects');
  A.emit('room:leave', {});
  await wait(400);

  const C = client('Spectator');
  const lobby2 = await withTimeout(new Promise((res) => {
    once(C, 'lobby:list').then(res);
    C.emit('lobby:list', {});
  }), 5000, 'final lobby list');
  ok(!lobby2.rooms.some((r) => r.id === roomId), 'empty room destroyed after all players left');

  A.disconnect();
  C.disconnect();

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('TEST ERROR:', err.message);
  process.exit(1);
});
