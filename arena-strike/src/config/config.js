/**
 * Server-level configuration (not game rules).
 * Game rules live in src/game/constants.js so the browser can share them.
 */
export const CONFIG = {
  // Render.com provides PORT as an environment variable; fall back for local dev.
  port: Number(process.env.PORT) || 3000,
  host: '0.0.0.0',

  // Per-socket message rate limiting (token bucket).
  rateLimit: {
    bucketCap: 150,            // burst capacity
    bucketRefillPerSec: 60,    // steady refill (30 inputs/s + shots + pings fits comfortably)
    maxDroppedBeforeKick: 250, // drop this many messages -> disconnect the abusive socket
  },

  roomCodeLength: 5,
  tickErrorLimit: 5,           // consecutive room tick errors before a room is destroyed

  // Empty rooms are destroyed immediately; this is the heartbeat check.
  lobbyListLimit: 40,
};
