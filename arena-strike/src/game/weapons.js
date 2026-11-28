/**
 * Weapon definitions - shared by server (damage / fire-rate validation)
 * and client (HUD + fire gating + tracers).
 * All weapons use fictional in-game names; stats are deliberately balanced:
 *   Pistol         - semi-auto sidearm, reliable mid-range spam
 *   Vector AR      - full-auto assault rifle, workhorse
 *   Hellfire SG-8  - 8-pellet shotgun, devastating up close
 *   Longshot MK-4  - heavy sniper, two-shot kill at any range
 */
export const WEAPONS = {
  1: {
    slot: 1, key: 'pistol', name: 'TX-9 Sidearm', auto: false,
    damage: 20, fireRateMs: 300, magSize: 12, reloadMs: 1200,
    bulletSpeed: 950, spreadRad: 0.035, pellets: 1, range: 850,
    color: '#ffd166', tracer: 16, shake: 1.2, recoil: 3,
  },
  2: {
    slot: 2, key: 'rifle', name: 'Vector AR', auto: true,
    damage: 12, fireRateMs: 110, magSize: 30, reloadMs: 1800,
    bulletSpeed: 1150, spreadRad: 0.05, pellets: 1, range: 1050,
    color: '#7dd3fc', tracer: 24, shake: 0.8, recoil: 2,
  },
  3: {
    slot: 3, key: 'shotgun', name: 'Hellfire SG-8', auto: false,
    damage: 9, fireRateMs: 900, magSize: 6, reloadMs: 2400,
    bulletSpeed: 820, spreadRad: 0.24, pellets: 8, range: 480,
    color: '#fb923c', tracer: 12, shake: 3.2, recoil: 6,
  },
  4: {
    slot: 4, key: 'sniper', name: 'Longshot MK-4', auto: false,
    damage: 85, fireRateMs: 1500, magSize: 5, reloadMs: 2600,
    bulletSpeed: 2000, spreadRad: 0.005, pellets: 1, range: 1900,
    color: '#f472b6', tracer: 48, shake: 4.5, recoil: 8,
  },
};

export const WEAPON_LIST = [WEAPONS[1], WEAPONS[2], WEAPONS[3], WEAPONS[4]];

export function weaponBySlot(slot) {
  return WEAPONS[Math.round(slot)] || null;
}

/** Fresh magazine state for every slot. */
export function defaultAmmo() {
  return { 1: WEAPONS[1].magSize, 2: WEAPONS[2].magSize, 3: WEAPONS[3].magSize, 4: WEAPONS[4].magSize };
}
