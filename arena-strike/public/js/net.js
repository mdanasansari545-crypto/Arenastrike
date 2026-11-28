/**
 * Net - thin Socket.IO wrapper: connection lifecycle, event routing,
 * latency measurement, reconnection handling.
 */
import { EVENTS } from '/shared/constants.js';

export class Net {
  constructor() {
    this.socket = null;
    this.handlers = new Map();
    this.rtt = 0;
    this.connected = false;
    this.onConnected = null;
    this.onDisconnected = null;
    this.pingTimer = null;
  }

  connect() {
    if (this.socket) return;
    this.socket = io({ transports: ['websocket', 'polling'] });

    this.socket.on('connect', () => {
      this.connected = true;
      if (this.onConnected) this.onConnected();
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.stopPing();
      if (this.onDisconnected) this.onDisconnected();
    });

    this.socket.on('connect_error', () => {
      if (this.connected) {
        this.connected = false;
        if (this.onDisconnected) this.onDisconnected();
      }
    });

    // Route all game events by name.
    for (const key of Object.values(EVENTS)) {
      this.socket.on(key, (data) => {
        const list = this.handlers.get(key);
        if (list) for (const fn of list) fn(data || {});
      });
    }
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event).push(fn);
  }

  emit(event, data) {
    if (this.socket && this.connected) this.socket.emit(event, data);
  }

  hello(name) {
    this.emit(EVENTS.HELLO, { name });
  }

  startPing() {
    this.stopPing();
    const send = () => {
      const t = performance.now();
      this.emit(EVENTS.PING, { t });
    };
    this.on(EVENTS.PONG, (d) => {
      this.rtt = Math.round(performance.now() - (d.t || performance.now()));
    });
    send();
    this.pingTimer = setInterval(send, 2000);
  }

  stopPing() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
  }
}
