/**
 * Input - keyboard + mouse on desktop, twin virtual sticks on touch devices.
 * Exposes a live state { mx, my, aim, shooting } and fires semantic callbacks
 * (shootOnce, reload, weapon, pause, scoreboard, settingsFromPause).
 */
import { clamp } from '../utils.js';

export const Input = {
  app: null,
  canvas: null,
  active: false,      // only true while in a live game
  touchMode: false,

  state: { mx: 0, my: 0, aim: 0, shooting: false },
  mouse: { x: 0, y: 0 },
  keys: new Set(),

  // joystick state
  joyId: null,
  joyBase: { x: 0, y: 0 },
  aimId: null,
  aimStart: { x: 0, y: 0 },
  aimActive: false,

  cb: {},

  init(app, canvas) {
    this.app = app;
    this.canvas = canvas;

    /* ── keyboard ── */
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (!this.active) {
        return;
      }
      if (k === 'r') this.cb.reload && this.cb.reload();
      if (k === 'escape') this.cb.pause && this.cb.pause();
      if (k === 'tab') { e.preventDefault(); this.cb.scoreboard && this.cb.scoreboard(true); }
      if (k >= '1' && k <= '4') this.cb.weapon && this.cb.weapon(Number(k));
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === 'tab') this.cb.scoreboard && this.cb.scoreboard(false);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.state.shooting = false;
    });

    /* ── mouse ── */
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.state.shooting = true;
      if (this.active && !this.touchMode) this.cb.shootOnce && this.cb.shootOnce();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.state.shooting = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    /* ── touch ── */
    this._initTouch();
  },

  setGameActive(v) {
    this.active = v;
    if (!v) {
      this.state.mx = 0; this.state.my = 0; this.state.shooting = false;
      this.state.aim = 0;
    }
  },

  setTouchMode(v) {
    this.touchMode = v;
    if (!v) {
      this.joyId = null; this.aimId = null; this.aimActive = false;
      this.state.mx = 0; this.state.my = 0;
    }
  },

  /** Live per-frame read: movement vector + aim angle. */
  compute(playerX, playerY, cameraX, cameraY) {
    if (this.touchMode) return; // touch sets aim directly from its own handlers

    const sx = playerX - cameraX + window.innerWidth / 2;
    const sy = playerY - cameraY + window.innerHeight / 2;
    this.state.aim = Math.atan2(this.mouse.y - sy, this.mouse.x - sx);

    let mx = 0, my = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) my -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) my += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    this.state.mx = mx;
    this.state.my = my;
  },

  /* ═══════════ touch controls ═══════════ */

  _initTouch() {
    const zoneL = document.getElementById('joy-zone-left');
    const base = document.getElementById('joy-base');
    const knob = document.getElementById('joy-knob');
    const fireBtn = document.getElementById('btn-fire');

    const showBase = (x, y) => {
      base.classList.add('on');
      base.style.left = `${x}px`;
      base.style.top = `${y}px`;
    };
    const hideBase = () => base.classList.remove('on');

    // Movement joystick (left half)
    zoneL.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.joyId !== null) return;
      const t = e.changedTouches[0];
      this.joyId = t.identifier;
      this.joyBase = { x: t.clientX, y: t.clientY };
      showBase(t.clientX, t.clientY);
    }, { passive: false });

    zoneL.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== this.joyId) continue;
        let dx = t.clientX - this.joyBase.x;
        let dy = t.clientY - this.joyBase.y;
        const d = Math.hypot(dx, dy);
        const max = 52;
        const cd = Math.min(d, max);
        if (d > 0) { dx = (dx / d) * cd; dy = (dy / d) * cd; }
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        this.state.mx = clamp(dx / max, -1, 1);
        this.state.my = clamp(dy / max, -1, 1);
      }
    }, { passive: false });

    const endJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this.joyId) continue;
        this.joyId = null;
        this.state.mx = 0; this.state.my = 0;
        knob.style.transform = 'translate(-50%, -50%)';
        hideBase();
      }
    };
    zoneL.addEventListener('touchend', endJoy);
    zoneL.addEventListener('touchcancel', endJoy);

    // Aim by dragging anywhere on the right half (touch-based aiming)
    const aimHandler = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this.aimId) continue;
        const dx = t.clientX - this.aimStart.x;
        const dy = t.clientY - this.aimStart.y;
        if (Math.hypot(dx, dy) > 14) this.state.aim = Math.atan2(dy, dx);
      }
    };
    document.getElementById('hud').addEventListener('touchstart', (e) => {
      if (!this.touchMode || !this.active) return;
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.5 || this.aimId !== null) continue;
        if (t.target.closest('button') || t.target.closest('#touch-right')) continue;
        this.aimId = t.identifier;
        this.aimStart = { x: t.clientX, y: t.clientY };
      }
    }, { passive: true });
    document.getElementById('hud').addEventListener('touchmove', aimHandler, { passive: true });
    const endAim = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimId) this.aimId = null;
      }
    };
    document.getElementById('hud').addEventListener('touchend', endAim);
    document.getElementById('hud').addEventListener('touchcancel', endAim);

    // Dedicated FIRE button
    fireBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.state.shooting = true;
      if (this.active) this.cb.shootOnce && this.cb.shootOnce();
    }, { passive: false });
    const fireEnd = (e) => { e.preventDefault(); this.state.shooting = false; };
    fireBtn.addEventListener('touchend', fireEnd);
    fireBtn.addEventListener('touchcancel', fireEnd);

    // Weapon / reload / board / pause buttons
    for (const btn of document.querySelectorAll('.twslot')) {
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.cb.weapon && this.cb.weapon(Number(btn.dataset.slot));
      }, { passive: false });
    }
    document.getElementById('btn-reload-m').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.cb.reload && this.cb.reload();
    }, { passive: false });
    document.getElementById('btn-board-m').addEventListener('click', () => {
      this.cb.scoreboard && this.cb.scoreboard('toggle');
    });
    document.getElementById('btn-pause-m').addEventListener('click', () => {
      this.cb.pause && this.cb.pause();
    });
  },
};
