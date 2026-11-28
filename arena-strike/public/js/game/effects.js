/**
 * Effects - pooled particles (sparks, blood, smoke, shell casings, muzzle
 * flashes, floating damage numbers, respawn rings, confetti), blood decals,
 * and screen shake. All objects are recycled.
 */
import { WEAPONS } from '/shared/weapons.js';

const MAX_PARTICLES = 420;
const MAX_DECALS = 260;

export const Effects = {
  particles: [],
  decals: null,
  decalCtx: null,
  decalCount: 0,
  shakeMag: 0,
  shakeEnabled: true,
  canvasW: 1600,
  canvasH: 1200,

  init(canvasW, canvasH) {
    this.canvasW = canvasW;
    this.canvasH = canvasH;
    if (!this.decals) {
      this.decals = document.createElement('canvas');
      this.decals.width = canvasW;
      this.decals.height = canvasH;
      this.decalCtx = this.decals.getContext('2d');
    }
  },

  clear() {
    this.particles.length = 0;
    this.shakeMag = 0;
    if (this.decalCtx) {
      this.decalCtx.clearRect(0, 0, this.canvasW, this.canvasH);
      this.decalCount = 0;
    }
  },

  setShakeEnabled(v) { this.shakeEnabled = v; },

  shake(m) {
    if (this.shakeEnabled) this.shakeMag = Math.min(14, this.shakeMag + m);
  },

  _spawn(p) {
    if (this.particles.length < MAX_PARTICLES) this.particles.push(p);
  },

  /* ── world events ── */

  muzzle(x, y, angle, slot) {
    const w = WEAPONS[slot] || WEAPONS[2];
    const tipX = x + Math.cos(angle) * 26;
    const tipY = y + Math.sin(angle) * 26;
    this._spawn({ type: 'flash', x: tipX, y: tipY, a: angle, life: 0.06, max: 0.06, size: 12 + w.tracer * 0.2, color: w.color });
    for (let i = 0; i < 3; i++) {
      const a = angle + (Math.random() - 0.5) * 0.7;
      const sp = 260 + Math.random() * 220;
      this._spawn({ type: 'spark', x: tipX, y: tipY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.09 + Math.random() * 0.05, max: 0.14, color: '#fff7d6' });
    }
    // eject shell casing
    const sa = angle + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    this._spawn({
      type: 'shell', x: x + Math.cos(angle) * 6, y: y + Math.sin(angle) * 6,
      vx: Math.cos(sa) * (110 + Math.random() * 60), vy: Math.sin(sa) * (110 + Math.random() * 60),
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14,
      life: 0.8, max: 0.8,
    });
  },

  wallHit(x, y) {
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 190;
      this._spawn({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.16 + Math.random() * 0.12, max: 0.28, color: i % 2 ? '#cbd5e1' : '#94a3b8' });
    }
    this._spawn({ type: 'smoke', x, y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.5, max: 0.5, size: 7 });
  },

  blood(x, y, big = false) {
    const n = big ? 16 : 5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (big ? 130 : 70) + Math.random() * (big ? 300 : 160);
      this._spawn({ type: 'blood', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.25, max: 0.6, size: 2 + Math.random() * (big ? 4 : 2.2) });
    }
    if (big && this.decalCtx) this._splat(x, y);
  },

  _splat(x, y) {
    const c = this.decalCtx;
    c.fillStyle = 'rgba(120, 14, 20, 0.5)';
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * 22;
      c.beginPath();
      c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 3 + Math.random() * 7, 0, Math.PI * 2);
      c.fill();
    }
    if (++this.decalCount > MAX_DECALS) {
      c.clearRect(0, 0, this.canvasW, this.canvasH);
      this.decalCount = 0;
    }
  },

  death(x, y, color) {
    this.blood(x, y, true);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 90 + Math.random() * 260;
      this._spawn({
        type: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 16,
        life: 0.7 + Math.random() * 0.4, max: 1.1, color: i % 2 ? color : '#64748b',
      });
    }
    for (let i = 0; i < 3; i++) {
      this._spawn({ type: 'smoke', x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16, vx: (Math.random() - 0.5) * 46, vy: (Math.random() - 0.5) * 46, life: 0.9, max: 0.9, size: 12 });
    }
    this._spawn({ type: 'ring', x, y, life: 0.45, max: 0.45, size: 8, color });
  },

  respawn(x, y, color) {
    this._spawn({ type: 'ring', x, y, life: 0.5, max: 0.5, size: 6, color: '#7dd3fc' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this._spawn({ type: 'spark', x, y, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: 0.4, max: 0.4, color: '#7dd3fc' });
    }
  },

  damageText(x, y, dmg) {
    this._spawn({ type: 'text', x, y: y - 26, vx: (Math.random() - 0.5) * 16, vy: -46, life: 0.6, max: 0.6, text: `-${dmg}`, color: '#ffb454' });
  },

  confetti() {
    for (let i = 0; i < 70; i++) {
      this._spawn({
        type: 'confetti', x: Math.random() * this.canvasW, y: -10 - Math.random() * 90,
        vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 110,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 8,
        life: 3, max: 3,
        color: ['#38bdf8', '#fb923c', '#facc15', '#a3e635', '#f472b6'][i % 5],
      });
    }
  },

  /* ── sim + draw ── */

  update(dt) {
    const ps = this.particles;
    this.shakeMag *= Math.pow(0.001, dt); // fast decay
    if (this.shakeMag < 0.08) this.shakeMag = 0;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        if (p.type === 'shell' && this.decalCtx) {
          // shell settles on the ground
          this.decalCtx.save();
          this.decalCtx.translate(p.x, p.y);
          this.decalCtx.rotate(p.rot);
          this.decalCtx.fillStyle = 'rgba(212, 175, 55, 0.75)';
          this.decalCtx.fillRect(-2.6, -1.1, 5.2, 2.2);
          this.decalCtx.restore();
        }
        ps.splice(i, 1);
        continue;
      }
      if (p.vx !== undefined) {
        const fr = p.type === 'shell' ? 0.045 : p.type === 'confetti' ? 0.005 : 0.008;
        const damp = Math.pow(fr, dt);
        p.vx *= damp; p.vy *= damp;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (p.vr !== undefined) p.rot += p.vr * dt;
    }
  },

  draw(ctx) {
    const ps = this.particles;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const t = p.life / p.max;
      switch (p.type) {
        case 'flash': {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size);
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.3, p.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(p.size * 1.6, 0);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'spark': {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.min(1, t * 1.6);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'blood': {
          ctx.globalAlpha = Math.min(1, t * 2);
          ctx.fillStyle = '#c51e25';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'smoke': {
          ctx.globalAlpha = t * 0.35;
          ctx.fillStyle = '#3a4553';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'shell': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = '#d4af37';
          ctx.fillRect(-2.6, -1.1, 5.2, 2.2);
          ctx.restore();
          break;
        }
        case 'debris': {
          ctx.save();
          ctx.globalAlpha = Math.min(1, t * 1.5);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-3.5, -2, 7, 4);
          ctx.restore();
          break;
        }
        case 'ring': {
          const r = p.size + (1 - t) * 44;
          ctx.globalAlpha = t;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2.5 + t * 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'text': {
          ctx.globalAlpha = Math.min(1, t * 1.8);
          ctx.font = '700 13px Rajdhani, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
          ctx.globalAlpha = 1;
          break;
        }
        case 'confetti': {
          ctx.save();
          ctx.globalAlpha = Math.min(1, t * 2);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-4, -2, 8, 4);
          ctx.restore();
          break;
        }
        default: break;
      }
    }
  },
};
