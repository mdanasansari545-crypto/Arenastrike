/**
 * Renderer - draws the world each frame.
 * The static map (floor, obstacles, decor, border) is pre-rendered once to
 * an offscreen canvas; per frame we only blit it and draw dynamic entities,
 * which keeps 60 fps cheap even on phones.
 */
import { drawFloor, drawBorder, drawObstacle, drawDecor, drawSoldier, drawBullet, drawNameTag } from './sprites.js';
import { Effects } from './effects.js';
import { MAPS_BY_ID } from '/shared/maps.js';
import { makeBorderRects, castRay } from '/shared/physics.js';

export const Renderer = {
  canvas: null,
  ctx: null,
  dpr: 1,
  vw: 0,
  vh: 0,
  staticLayer: null,
  map: null,
  solids: [],

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
    this.canvas.width = Math.floor(this.vw * this.dpr);
    this.canvas.height = Math.floor(this.vh * this.dpr);
  },

  /** Pre-render the whole static world for a map. */
  prepareMap(mapId) {
    const map = MAPS_BY_ID[mapId];
    if (!map) return;
    this.map = map;
    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = map.width;
    this.staticLayer.height = map.height;
    const c = this.staticLayer.getContext('2d');

    drawFloor(c, map);
    for (const d of map.decor) drawDecor(c, d, map.theme);
    map.obstacles.forEach((ob, i) => drawObstacle(c, ob, map.theme, i));
    drawBorder(c, map);

    this.solids = [
      ...map.obstacles.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })),
      ...makeBorderRects(map.width, map.height),
    ];
    Effects.init(map.width, map.height);
  },

  releaseMap() {
    this.map = null;
    this.staticLayer = null;
    Effects.clear();
  },

  render(view) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (!this.map || !this.staticLayer || !view) return;

    const cam = view.camera;
    const ox = Math.round(-cam.x + this.vw / 2);
    const oy = Math.round(-cam.y + this.vh / 2);
    ctx.save();
    ctx.translate(ox, oy);

    // static world + decals
    ctx.drawImage(this.staticLayer, 0, 0);
    if (Effects.decals) ctx.drawImage(Effects.decals, 0, 0);

    // sniper laser sight (local player only)
    const me = view.players.find((p) => p.id === view.localId);
    if (me && me.alive && me.weapon === 4) this._drawLaser(ctx, me);

    // bullets (tracers)
    for (const b of view.bullets) drawBullet(ctx, b);

    // players + name tags
    for (const p of view.players) {
      if (!p.alive) continue;
      drawSoldier(ctx, p);
    }
    for (const p of view.players) {
      if (!p.alive) continue;
      drawNameTag(ctx, p, p.id === view.localId);
    }

    Effects.draw(ctx);
    ctx.restore();
  },

  _drawLaser(ctx, me) {
    const dx = Math.cos(me.aim), dy = Math.sin(me.aim);
    const hit = castRay(me.x, me.y, dx, dy, 1700, this.solids);
    const ex = hit ? hit.x : me.x + dx * 1700;
    const ey = hit ? hit.y : me.y + dy * 1700;
    ctx.save();
    ctx.globalAlpha = 0.28 + Math.sin(performance.now() / 90) * 0.07;
    ctx.strokeStyle = '#f472b6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(me.x + dx * 30, me.y + dy * 30);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },
};
