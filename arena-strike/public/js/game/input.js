/**
 * Input - keyboard + mouse on desktop, twin virtual sticks on touch devices.
 * Exposes a live state { mx, my, aim, shooting } and fires semantic callbacks
 * (shootOnce, reload, weapon, pause, scoreboard, settingsFromPause).
 *
 * MOBILE FIX (v1.2):
 * - Touch handlers live on dedicated zone elements (#joy-zone-left and
 *   #aim-zone-right) that get `pointer-events: auto` in CSS. Previously the
 *   zones inherited `pointer-events: none` from #hud, so touches on the
 *   joystick zone never reached the game - the joystick never appeared and
 *   dragging did nothing (only <button> taps worked).
 * - The joystick base is now ALWAYS visible while touch controls are on,
 *   parked at a home position; it jumps to your thumb wherever you touch the
 *   left half and returns home on release.
 * - Single-finger play: while you are not aiming on the right pad, the
 *   operator automatically faces the direction you walk.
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
    } else {
      // park the always-visible joystick at its home spot right away
      this.positionJoyHome();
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
    const zoneR = document.getElementById('aim-zone-right');
    const base = document.getElementById('joy-base');
    const knob = document.getElementById('joy-knob');
    const fireBtn = document.getElementById('btn-fire');
    this._base = base;
    this._knob = knob;

    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };

    /* ── movement joystick (left zone) ── */
    zoneL.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.joyId !== null) return;
      const t = e.changedTouches[0];
      this.joyId = t.identifier;
      this.joyBase = { x: t.clientX, y: t.clientY };
      base.classList.add('on');
      // style.left/top are relative to the ZONE, not the viewport
      const zr = zoneL.getBoundingClientRect();
      base.style.left = `${t.clientX - zr.left}px`;
      base.style.top = `${t.clientY - zr.top}px`;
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
        setKnob(dx, dy);
        this.state.mx = clamp(dx / max, -1, 1);
        this.state.my = clamp(dy / max, -1, 1);
        // single-finger play: face where you walk (aim pad wins when active)
        if (this.aimId === null && Math.hypot(this.state.mx, this.state.my) > 0.25) {
          this.state.aim = Math.atan2(dy, dx);
        }
      }
    }, { passive: false });

    const endJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this.joyId) continue;
        this.joyId = null;
        this.state.mx = 0; this.state.my = 0;
        setKnob(0, 0);
        base.classList.remove('on');
        this.positionJoyHome();
      }
    };
    zoneL.addEventListener('touchend', endJoy);
    zoneL.addEventListener('touchcancel', endJoy);

    /* ── aim pad (right zone): drag to aim, relative to where you landed ── */
    zoneR.addEventListener('touchstart', (e) => {
      if (!this.touchMode || !this.active) return;
      e.preventDefault();
      if (this.aimId !== null) return;
      const t = e.changedTouches[0];
      this.aimId = t.identifier;
      this.aimStart = { x: t.clientX, y: t.clientY };
    }, { passive: false });

    zoneR.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== this.aimId) continue;
        const dx = t.clientX - this.aimStart.x;
        const dy = t.clientY - this.aimStart.y;
        if (Math.hypot(dx, dy) > 12) this.state.aim = Math.atan2(dy, dx);
      }
    }, { passive: false });

    const endAim = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.aimId) this.aimId = null;
      }
    };
    zoneR.addEventListener('touchend', endAim);
    zoneR.addEventListener('touchcancel', endAim);

    /* ── dedicated FIRE button ── */
    fireBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.state.shooting = true;
      if (this.active) this.cb.shootOnce && this.cb.shootOnce();
    }, { passive: false });
    const fireEnd = (e) => { e.preventDefault(); this.state.shooting = false; };
    fireBtn.addEventListener('touchend', fireEnd);
    fireBtn.addEventListener('touchcancel', fireEnd);

    /* ── weapon / reload / board / pause buttons ── */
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

    /* keep the idle joystick inside the visible area on rotate/resize */
    window.addEventListener('resize', () => {
      if (this.joyId === null) this.positionJoyHome();
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { if (this.joyId === null) this.positionJoyHome(); }, 250);
    });
  },

  /** Park the (always visible) joystick at its resting spot, bottom-left.
   * Coordinates are ZONE-relative (the zone starts above the viewport
   * bottom edge, so raw viewport coords would clip the ring off-screen). */
  positionJoyHome() {
    if (!this._base || !this._base.parentElement) return;
    const w = window.innerWidth, h = window.innerHeight;
    const zr = this._base.parentElement.getBoundingClientRect();
    const x = Math.round(Math.max(84, Math.min(w * 0.2, 116)));
    const fromBottom = Math.round(Math.max(84, Math.min(h * 0.2, 116)));
    this._base.style.left = `${x}px`;
    this._base.style.top = `${Math.max(70, Math.round(zr.height - fromBottom))}px`;
  },
};
