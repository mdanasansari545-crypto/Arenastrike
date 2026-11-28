# ARENA STRIKE

A polished, real-time **online multiplayer 2D top-down arena shooter** that runs in any modern browser - PC and mobile. Built with vanilla JavaScript on an HTML5 Canvas frontend and a fully **server-authoritative** Node.js + Express + Socket.IO backend.

![Engine](https://img.shields.io/badge/engine-Node.js%2018+-339933) ![Realtime](https://img.shields.io/badge/realtime-Socket.IO-38bdf8) ![Deploy](https://img.shields.io/badge/deploy-Render.com-fb923c)

## Features

- True real-time multiplayer over Socket.IO (no bots, no fake multiplayer)
- Server-authoritative simulation: positions, hit detection, damage, kills and score are only ever computed on the server
- Fixed 30 Hz server tick, 15 Hz snapshots, client-side interpolation + local movement prediction
- 2 game modes: **Free For All** and **Team Deathmatch** (EMBER vs COBALT, no friendly fire)
- 3 hand-designed maps: **Desert Arena**, **Neon City**, **Military Base** - each with unique obstacles, cover, spawns and themed procedural art
- 4 fictional weapons with distinct feel: **TX-9 Sidearm**, **Vector AR**, **Hellfire SG-8**, **Longshot MK-4**
- Match countdown, timer, live scoreboard (hold TAB), kill feed, winner announcement, automatic next round
- Rooms with a live browser, creation options (map / mode / size / length) and random matchmaking (max 8 players per room)
- 100% original procedural graphics (detailed soldiers, textured obstacles, tracers, particles, blood decals, screen shake) and 100% synthesized audio (weapons, hits, UI, generative music) - zero external assets
- PC controls: WASD + mouse aim + click to shoot, R reload, 1-4 weapons, TAB scoreboard, ESC pause
- Mobile controls: virtual joystick, touch aiming, dedicated FIRE button, weapon/reload buttons
- Per-socket token-bucket rate limiting, input validation, disconnect cleanup, empty-room garbage collection

## Tech Stack

| Layer | Tech |
| --- | --- |
| Client | HTML5 Canvas, CSS3, vanilla ES modules |
| Server | Node.js, Express 4, Socket.IO 4 |
| Shared game rules | `src/game/*` is served to the browser at `/shared/*` so client and server run the exact same constants, maps, weapons and physics |
| Deployment | Render.com Web Service (reads `PORT` env, binds `0.0.0.0`) |

## Project Structure

```
arena-strike/
├── package.json            # deps + start scripts
├── server.js               # Express + Socket.IO entry point
├── render.yaml             # Render.com blueprint
├── src/
│   ├── config/
│   │   └── config.js       # port, rate limits, server settings
│   ├── game/               # SHARED by server and browser (served at /shared)
│   │   ├── constants.js    # events, phases, tuning, network contract
│   │   ├── weapons.js      # the 4-weapon arsenal
│   │   ├── maps.js         # the 3 maps (obstacles, spawns, decor)
│   │   └── physics.js      # swept segment vs rect/circle, raycasts
│   ├── multiplayer/
│   │   └── connection.js   # socket wiring, validation, rate limiting
│   └── rooms/
│       ├── room.js         # authoritative Room simulation + match state machine
│       └── roomManager.js  # room registry, matchmaking, global tick loop
├── test/
│   └── multiplayer.test.js # automated 2-client integration test
└── public/
    ├── index.html          # all screens + HUD
    ├── css/                # style.css (screens) + game.css (HUD)
    ├── assets/             # logo + favicon (SVG)
    └── js/
        ├── main.js         # app state + boot + rAF loop
        ├── net.js          # socket wrapper, ping
        ├── audio.js        # WebAudio synth (SFX + music)
        ├── utils.js
        ├── ui/             # screens.js + hud.js
        └── game/           # renderer, sprites, effects, input, gameClient
```

## Run Locally

Requirements: Node.js 18+ and npm.

```bash
npm install
npm start
```

Open http://localhost:3000 in your browser. To really feel the multiplayer, open a second tab (or a browser on your phone using your computer's LAN IP) and use **Quick Match** - both players land in the same room and the round starts automatically once 2+ operators are in.

Run the automated multiplayer integration test (server must be running):

```bash
npm test
```

## Deploy to Render.com

### Option A - Blueprint (recommended)

1. Push this project to a GitHub repository (see below).
2. In the Render Dashboard, pick **New > Blueprint** and select the repo.
   Render reads `render.yaml` and creates the Web Service for you.

### Option B - Manual Web Service

1. In the Render Dashboard, pick **New > Web Service** and connect your GitHub repository.
2. Settings:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/healthz`
3. Click **Create Web Service**.

Notes:

- Render injects the `PORT` environment variable - `server.js` reads it and binds `0.0.0.0`, so no configuration is needed.
- The free plan is fine for casual play; WebSockets work out of the box on the same origin.
- The Node version can be pinned via the blueprint (`NODE_VERSION=20.11.1`) or in *Environment*.

## Upload to GitHub

Using git from the project folder:

```bash
git init
git add .
git commit -m "ARENA STRIKE - online multiplayer 2D shooter"
git branch -M main
git remote add origin https://github.com/<your-user>/arena-strike.git
git push -u origin main
```

Or with GitHub Desktop: **File > Add Local Repository** (select this folder), commit, then **Publish repository**.

## How the Multiplayer Works

- **Tick:** every room simulates at a fixed 30 Hz on the server. Clients only send intent: a movement vector + aim angle 30x per second, plus shoot / reload / weapon-switch requests.
- **Authority:** the server validates every payload (types, ranges, aim normalization), moves players with its own collision solver, spawns bullets, performs swept-segment hit detection against walls and players, applies damage, kills, respawns and score. A client can never report its own kills or damage.
- **Rate limiting:** a token bucket per socket (150 burst / 60 msg/s refill) drops floods, plus per-weapon fire-rate checks on the server.
- **Netcode:** snapshots broadcast at 15 Hz; remote players are interpolated ~120 ms in the past for perfectly smooth motion, while your own soldier is predicted locally and softly reconciled against the authoritative position.
- **Matchmaking:** `room:quick` joins the fullest same-mode room with space, otherwise spins up a fresh one.

## Configuration

Server tuning lives in `src/config/config.js` and `src/game/constants.js` (tick rate, respawn time, kill limits, player speed, weapon stats, maps). Because the game folder is shared with the browser, changing a rule there changes it identically for everyone.
