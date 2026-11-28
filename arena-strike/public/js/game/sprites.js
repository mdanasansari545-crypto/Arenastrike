/**
 * Sprites - all game art is drawn procedurally on canvas.
 * Detailed soldiers, themed obstacles, textured floors - no plain
 * rectangles/circles anywhere. Deterministic RNG keeps the art identical
 * for every player.
 */
import { mulberry32 } from '../utils.js';
import { WEAPONS } from '/shared/weapons.js';

export const THEMES = {
  desert: {
    floorA: '#d9b36e', floorB: '#c79b56', speck: 'rgba(120,84,38,0.16)',
    dune: 'rgba(255,235,190,0.13)', rock: '#9c8a6c', rockDark: '#6f6150', rockLight: '#b9a888',
    wood: '#a16207', woodDark: '#713405', woodLight: '#c98a2b',
    stone: '#c2a875', stoneDark: '#8a744e', stoneLine: 'rgba(90,70,40,0.35)',
    shadow: 'rgba(70,45,15,0.28)', accent: '#f59e0b',
  },
  neon: {
    floorA: '#0d1428', floorB: '#0a1020', speck: 'rgba(125,211,252,0.05)',
    dune: 'rgba(56,189,248,0.07)', grid: 'rgba(56,189,248,0.10)', grid2: 'rgba(192,132,252,0.08)',
    block: '#1a2340', blockDark: '#10182e', blockLight: '#2a3b66',
    glowA: '#38bdf8', glowB: '#c084fc', shadow: 'rgba(0,0,0,0.45)', accent: '#7dd3fc',
  },
  military: {
    floorA: '#5b6470', floorB: '#464e59', speck: 'rgba(20,25,30,0.18)',
    dune: 'rgba(255,255,255,0.05)', concrete: '#6b7480', concreteDark: '#3f4650', concreteLight: '#868f9b',
    metal: '#5a6b52', metalDark: '#37423a', metalLight: '#7a8f70',
    hazard: '#f59e0b', shadow: 'rgba(10,12,16,0.4)', accent: '#a3e635',
  },
};

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ════════════════════════ FLOORS ════════════════════════ */

export function drawFloor(ctx, map) {
  const T = THEMES[map.theme];
  const rng = mulberry32(map.id.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 7));
  const g = ctx.createLinearGradient(0, 0, 0, map.height);
  g.addColorStop(0, T.floorA);
  g.addColorStop(1, T.floorB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, map.width, map.height);

  if (map.theme === 'desert') {
    // sand dune strokes
    ctx.strokeStyle = T.dune;
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const x = rng() * map.width, y = rng() * map.height, r = 60 + rng() * 160;
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    // speckle sand
    ctx.fillStyle = T.speck;
    for (let i = 0; i < 900; i++) {
      ctx.fillRect(rng() * map.width, rng() * map.height, 2, 2);
    }
    // an old trade road
    ctx.strokeStyle = 'rgba(140,105,60,0.25)';
    ctx.lineWidth = 46;
    ctx.beginPath();
    ctx.moveTo(0, 640);
    ctx.bezierCurveTo(400, 560, 1200, 720, map.width, 620);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,220,170,0.18)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    ctx.moveTo(0, 640);
    ctx.bezierCurveTo(400, 560, 1200, 720, map.width, 620);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (map.theme === 'neon') {
    // glowing city grid
    ctx.lineWidth = 1;
    for (let x = 0; x <= map.width; x += 80) {
      ctx.strokeStyle = (x / 80) % 4 === 0 ? T.grid2 : T.grid;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, map.height); ctx.stroke();
    }
    for (let y = 0; y <= map.height; y += 80) {
      ctx.strokeStyle = (y / 80) % 4 === 0 ? T.grid2 : T.grid;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(map.width, y); ctx.stroke();
    }
    // center plaza ring
    ctx.strokeStyle = 'rgba(56,189,248,0.20)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(map.width / 2, map.height / 2, 250, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(192,132,252,0.14)';
    ctx.setLineDash([14, 18]);
    ctx.beginPath(); ctx.arc(map.width / 2, map.height / 2, 268, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // glow speckles
    ctx.fillStyle = T.speck;
    for (let i = 0; i < 260; i++) {
      ctx.fillRect(rng() * map.width, rng() * map.height, 2, 2);
    }
    // crosswalk stripes near the middle
    ctx.fillStyle = 'rgba(230,240,255,0.10)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(map.width / 2 - 60 + i * 22, 300, 12, 90);
      ctx.fillRect(map.width / 2 - 60 + i * 22, 810, 12, 90);
    }
  } else {
    // concrete slabs with expansion joints
    const joint = 'rgba(20,25,30,0.35)';
    ctx.strokeStyle = joint;
    ctx.lineWidth = 3;
    for (let x = 0; x <= map.width; x += 200) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, map.height); ctx.stroke();
    }
    for (let y = 0; y <= map.height; y += 200) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(map.width, y); ctx.stroke();
    }
    ctx.fillStyle = T.speck;
    for (let i = 0; i < 700; i++) {
      ctx.fillRect(rng() * map.width, rng() * map.height, 3, 2);
    }
    // tire tracks
    ctx.strokeStyle = 'rgba(15,18,22,0.22)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(100, 240);
    ctx.bezierCurveTo(500, 380, 900, 180, 1500, 420);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(15,18,22,0.16)';
    ctx.beginPath();
    ctx.moveTo(100, 260);
    ctx.bezierCurveTo(500, 400, 900, 200, 1500, 440);
    ctx.stroke();
  }
}

/* ════════════════════════ BORDER WALLS ════════════════════════ */

export function drawBorder(ctx, map) {
  const T = THEMES[map.theme];
  const b = 24;
  ctx.save();
  if (map.theme === 'neon') {
    ctx.fillStyle = '#070c18';
    ctx.fillRect(0, 0, map.width, b); ctx.fillRect(0, map.height - b, map.width, b);
    ctx.fillRect(0, 0, b, map.height); ctx.fillRect(map.width - b, 0, b, map.height);
    ctx.shadowColor = T.glowA; ctx.shadowBlur = 14;
    ctx.strokeStyle = 'rgba(56,189,248,0.8)'; ctx.lineWidth = 2;
    ctx.strokeRect(b, b, map.width - b * 2, map.height - b * 2);
    ctx.shadowBlur = 0;
  } else if (map.theme === 'desert') {
    const drawBricks = (x0, y0, w, h, horiz) => {
      ctx.fillStyle = T.stoneDark;
      ctx.fillRect(x0, y0, w, h);
      ctx.strokeStyle = 'rgba(60,45,25,0.5)'; ctx.lineWidth = 2;
      const bw = 56, bh = 22;
      for (let y = y0; y < y0 + h; y += bh) {
        for (let x = x0; x < x0 + w; x += bw) {
          ctx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
          if (rng01(x, y) > 0.7) {
            ctx.fillStyle = 'rgba(0,0,0,0.14)';
            ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
            ctx.fillStyle = T.stoneDark;
          }
        }
      }
    };
    drawBricks(0, 0, map.width, b);
    drawBricks(0, map.height - b, map.width, b);
    drawBricks(0, 0, b, map.height);
    drawBricks(map.width - b, 0, b, map.height);
  } else {
    ctx.fillStyle = T.concreteDark;
    ctx.fillRect(0, 0, map.width, b); ctx.fillRect(0, map.height - b, map.width, b);
    ctx.fillRect(0, 0, b, map.height); ctx.fillRect(map.width - b, 0, b, map.height);
    // hazard stripes on the inner edge
    ctx.save();
    ctx.beginPath();
    ctx.rect(b - 6, b - 6, map.width - (b - 6) * 2, map.height - (b - 6) * 2);
    ctx.rect(b + 10, b + 10, map.width - (b + 10) * 2, map.height - (b + 10) * 2);
    ctx.clip('evenodd');
    ctx.fillStyle = 'rgba(245,158,11,0.55)';
    for (let x = -40; x < map.width; x += 44) {
      ctx.save(); ctx.translate(x, 0); ctx.rotate(0.5);
      ctx.fillRect(0, -60, 20, map.height + 260);
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

// tiny deterministic hash used by border bricks
function rng01(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/* ════════════════════════ OBSTACLES ════════════════════════ */

export function drawObstacle(ctx, ob, theme, index) {
  const T = THEMES[theme];
  const rng = mulberry32(index * 7919 + 17);
  const { x, y, w, h } = ob;
  // grounded shadow for everything
  ctx.fillStyle = T.shadow;
  ctx.beginPath();
  ctx.ellipse(x + w / 2 + 5, y + h / 2 + 7, w / 2 + 4, h / 2 + 3, 0, 0, Math.PI * 2);
  ctx.fill();

  switch (ob.kind) {
    case 'rock': drawRock(ctx, x, y, w, h, T, rng); break;
    case 'crate': drawCrate(ctx, x, y, w, h, T, rng); break;
    case 'barrel': drawBarrel(ctx, x, y, w, h, theme, T); break;
    case 'ruin': case 'obelisk': drawRuin(ctx, x, y, w, h, T, rng); break;
    case 'building': drawBuilding(ctx, x, y, w, h, T, rng); break;
    case 'pillar': drawPillar(ctx, x, y, w, h, T, index); break;
    case 'barrier': drawBarrier(ctx, x, y, w, h, T); break;
    case 'neonblock': drawNeonBlock(ctx, x, y, w, h, T); break;
    case 'container': drawContainer(ctx, x, y, w, h, T, rng); break;
    case 'sandbag': drawSandbags(ctx, x, y, w, h, T, rng); break;
    case 'tower': drawTower(ctx, x, y, w, h, T, rng); break;
    case 'bunker': drawBunker(ctx, x, y, w, h, T, rng); break;
    default: drawBuilding(ctx, x, y, w, h, T, rng);
  }
}

function drawRock(ctx, x, y, w, h, T, rng) {
  const cx = x + w / 2, cy = y + h / 2;
  const pts = 9;
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rx = (w / 2) * (0.75 + rng() * 0.35);
    const ry = (h / 2) * (0.75 + rng() * 0.35);
    const px = cx + Math.cos(a) * rx;
    const py = cy + Math.sin(a) * ry * 0.9;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(cx - w / 5, cy - h / 4, 4, cx, cy, w / 1.4);
  g.addColorStop(0, T.rockLight);
  g.addColorStop(0.55, T.rock);
  g.addColorStop(1, T.rockDark);
  ctx.fillStyle = g;
  ctx.fill();
  // facet cracks
  ctx.strokeStyle = 'rgba(60,50,38,0.5)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + (rng() - 0.5) * w * 0.5, cy + (rng() - 0.5) * h * 0.5);
    ctx.lineTo(cx + (rng() - 0.5) * w * 0.8, cy + (rng() - 0.5) * h * 0.8);
    ctx.stroke();
  }
  // sunlit rim
  ctx.strokeStyle = 'rgba(255,240,205,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.min(w, h) / 2.3, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
}

const WOOD = { light: '#c98a2b', mid: '#a16207', dark: '#713405' };

function drawCrate(ctx, x, y, w, h, T, rng) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, WOOD.light);
  g.addColorStop(1, WOOD.mid);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill();
  // planks
  ctx.strokeStyle = WOOD.dark;
  ctx.lineWidth = 2;
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 2, y + (h / 3) * i);
    ctx.lineTo(x + w - 2, y + (h / 3) * i);
    ctx.stroke();
  }
  // X brace
  ctx.strokeStyle = 'rgba(90,50,10,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 5, y + 5); ctx.lineTo(x + w - 5, y + h - 5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w - 5, y + 5); ctx.lineTo(x + 5, y + h - 5); ctx.stroke();
  // metal corner brackets
  ctx.fillStyle = 'rgba(203,213,225,0.75)';
  const c = 9;
  ctx.fillRect(x, y, c, 3); ctx.fillRect(x, y, 3, c);
  ctx.fillRect(x + w - c, y, c, 3); ctx.fillRect(x + w - 3, y, 3, c);
  ctx.fillRect(x, y + h - 3, c, 3); ctx.fillRect(x, y + h - c, 3, c);
  ctx.fillRect(x + w - c, y + h - 3, c, 3); ctx.fillRect(x + w - 3, y + h - c, 3, c);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 3);
  ctx.stroke();
}

function drawBarrel(ctx, x, y, w, h, theme, T) {
  const cx = x + w / 2, cy = y + h / 2, r = w / 2;
  const isToxic = theme === 'military';
  const g = ctx.createRadialGradient(cx - r / 3, cy - r / 3, 2, cx, cy, r * 1.2);
  if (isToxic) { g.addColorStop(0, '#7a8f70'); g.addColorStop(1, '#37423a'); }
  else { g.addColorStop(0, '#8a6d3f'); g.addColorStop(1, '#4d3a1c'); }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.4, 0, Math.PI * 2); ctx.stroke();
  // hazard label
  ctx.fillStyle = isToxic ? '#a3e635' : '#fbbf24';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84);
  ctx.restore();
  ctx.fillStyle = 'rgba(20,20,20,0.85)';
  ctx.font = `bold ${Math.max(9, r * 0.5)}px Rajdhani, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(isToxic ? 'RAD' : 'OIL', cx, cy + 1);
}

function drawRuin(ctx, x, y, w, h, T, rng) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, '#cbb387');
  g.addColorStop(1, T.stoneDark || '#8a744e');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // brick rows
  ctx.strokeStyle = 'rgba(90,70,40,0.55)';
  ctx.lineWidth = 1.6;
  const bh = 11;
  for (let yy = y; yy < y + h; yy += bh) {
    ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
    const off = ((yy - y) / bh) % 2 === 0 ? 0 : 18;
    for (let xx = x + off; xx < x + w; xx += 36) {
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, yy + bh); ctx.stroke();
    }
  }
  // chipped corners + cracks
  ctx.strokeStyle = 'rgba(60,45,25,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.2, y);
  ctx.lineTo(x + w * 0.45, y + h * 0.5);
  ctx.lineTo(x + w * 0.3, y + h);
  ctx.stroke();
  // top light edge
  ctx.fillStyle = 'rgba(255,240,200,0.3)';
  ctx.fillRect(x, y, w, 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawBuilding(ctx, x, y, w, h, T, rng) {
  // drop base
  ctx.fillStyle = '#0a0f1e';
  ctx.fillRect(x, y, w, h);
  // roof
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, T.blockLight);
  g.addColorStop(1, T.block);
  ctx.fillStyle = g;
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 6);
  ctx.fill();
  // roof inset panel
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, x + 12, y + 12, w - 24, h - 24, 4);
  ctx.stroke();
  // AC units + fan
  for (let i = 0; i < 2; i++) {
    const ax = x + 18 + rng() * (w - 66), ay = y + 18 + rng() * (h - 60);
    ctx.fillStyle = '#242f4e';
    ctx.fillRect(ax, ay, 30, 22);
    ctx.strokeStyle = 'rgba(125,211,252,0.3)';
    ctx.strokeRect(ax, ay, 30, 22);
    ctx.beginPath();
    ctx.arc(ax + 15, ay + 11, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  // vents
  ctx.fillStyle = 'rgba(10,16,30,0.8)';
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 14 + i * 16, y + h - 26, 10, 8);
  // neon edge glow
  ctx.save();
  ctx.shadowColor = rng() > 0.5 ? T.glowA : T.glowB;
  ctx.shadowBlur = 16;
  ctx.strokeStyle = ctx.shadowColor;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 6);
  ctx.stroke();
  ctx.restore();
}

function drawPillar(ctx, x, y, w, h, T, index) {
  const cx = x + w / 2, cy = y + h / 2;
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#26335c');
  g.addColorStop(1, '#101a38');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = index % 2 ? T.glowB : T.glowA;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = ctx.shadowColor;
  ctx.lineWidth = 3;
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, w / 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(cx - w / 6, cy - w / 6, w / 7, 0, Math.PI * 2);
  ctx.fill();
}

function drawBarrier(ctx, x, y, w, h, T) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#8d97a6');
  g.addColorStop(1, '#4b5462');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x + 6, y);
  ctx.lineTo(x + w - 6, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
  // hazard stripes
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  for (let sx = x - 20; sx < x + w + 20; sx += 26) {
    ctx.save();
    ctx.translate(sx, y);
    ctx.rotate(0.45);
    ctx.fillRect(0, -10, 12, h + 40);
    ctx.restore();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 6, y); ctx.lineTo(x + w - 6, y);
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x + 6, y + 1, w - 12, 3);
}

function drawNeonBlock(ctx, x, y, w, h, T) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#1c2a52');
  g.addColorStop(1, '#0c1330');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = T.glowA;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = T.glowA;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 4);
  ctx.stroke();
  ctx.restore();
  // side light strips
  ctx.fillStyle = 'rgba(125,211,252,0.5)';
  for (let yy = y + 12; yy < y + h - 12; yy += 28) {
    ctx.fillRect(x + w / 2 - 8, yy, 16, 4);
  }
}

function drawContainer(ctx, x, y, w, h, T, rng) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, T.metal);
  g.addColorStop(1, T.metalDark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // corrugation
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  for (let i = 0; i < w / 10; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.13)';
    ctx.fillRect(x + i * 10, y, 10, h);
  }
  ctx.restore();
  // door end + lock rods
  const dx = x + w - 26;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(dx, y + 2, 4, h - 4);
  ctx.fillStyle = T.metalLight;
  ctx.fillRect(dx + 8, y + 8, 4, h - 16);
  ctx.fillRect(x + 8, y + 8, 4, h - 16);
  // stencil label
  ctx.fillStyle = 'rgba(226,232,240,0.75)';
  ctx.font = 'bold 13px Rajdhani, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(rng() > 0.5 ? 'MIL-7' : 'KRX-2', x + 12, y + 10);
  // rust patches
  ctx.fillStyle = 'rgba(120,53,15,0.3)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(x + 10 + rng() * (w - 20), y + 8 + rng() * (h - 16), 3 + rng() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawSandbags(ctx, x, y, w, h, T, rng) {
  const bagW = 34, bagH = 19;
  const rows = Math.max(1, Math.round(h / 22));
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bagW / 2 : 0;
    for (let bx = -off; bx < w; bx += bagW) {
      const bx2 = x + Math.max(0, bx);
      const bw = Math.min(bagW, x + w - bx2);
      if (bw < 14) continue;
      const g = ctx.createLinearGradient(bx2, y + r * (h / rows), bx2, y + r * (h / rows) + h / rows);
      g.addColorStop(0, '#b5a273');
      g.addColorStop(1, '#7d6c48');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(bx2 + bw / 2, y + r * (h / rows) + (h / rows) / 2, bw / 2, (h / rows) / 2 - 1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,48,25,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // stitch line
      ctx.beginPath();
      ctx.moveTo(bx2 + 5, y + r * (h / rows) + (h / rows) / 2);
      ctx.lineTo(bx2 + bw - 5, y + r * (h / rows) + (h / rows) / 2);
      ctx.stroke();
    }
  }
}

function drawTower(ctx, x, y, w, h, T, rng) {
  // base shadow + walls
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, T.concrete);
  g.addColorStop(1, T.concreteDark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // inner roof
  ctx.fillStyle = 'rgba(15,20,26,0.5)';
  roundRect(ctx, x + 10, y + 10, w - 20, h - 20, 4);
  ctx.fill();
  // hatch
  ctx.fillStyle = '#2c333c';
  ctx.fillRect(x + w / 2 - 12, y + h / 2 - 12, 24, 24);
  ctx.strokeStyle = 'rgba(163,230,53,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + w / 2 - 12, y + h / 2 - 12, 24, 24);
  // antenna
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 14);
  ctx.lineTo(x + 30, y - 4);
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(x + 30, y - 4, 3, 0, Math.PI * 2);
  ctx.fill();
  // edge
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, 4);
}

function drawBunker(ctx, x, y, w, h, T, rng) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#6b7480');
  g.addColorStop(1, '#3f4650');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  // top plates
  ctx.strokeStyle = 'rgba(20,25,30,0.4)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 8, y + (h / 4) * i);
    ctx.lineTo(x + w - 8, y + (h / 4) * i);
    ctx.stroke();
  }
  // turret ring
  ctx.strokeStyle = 'rgba(163,230,53,0.4)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 12, 0, Math.PI * 2);
  ctx.stroke();
  // ammo crates on the roof
  ctx.fillStyle = '#5a5342';
  ctx.fillRect(x + 10, y + 8, 16, 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.strokeRect(x + 10, y + 8, 16, 12);
}

/* ════════════════════════ DECOR (non-colliding) ════════════════════════ */

export function drawDecor(ctx, d, theme) {
  const T = THEMES[theme];
  const { x, y } = d;
  switch (d.kind) {
    case 'cactus': {
      ctx.fillStyle = 'rgba(70,45,15,0.2)';
      ctx.beginPath(); ctx.ellipse(x, y + 6, 14, 6, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(x - 8, y, x + 8, y);
      g.addColorStop(0, '#3f7d44'); g.addColorStop(1, '#2c5e33');
      ctx.fillStyle = g;
      roundRect(ctx, x - 6, y - 26, 12, 32, 6); ctx.fill();
      roundRect(ctx, x - 18, y - 18, 8, 14, 4); ctx.fill();
      roundRect(ctx, x - 18, y - 20, 14, 8, 4); ctx.fill();
      roundRect(ctx, x + 10, y - 12, 8, 12, 4); ctx.fill();
      roundRect(ctx, x + 4, y - 14, 14, 8, 4); ctx.fill();
      ctx.fillStyle = 'rgba(230,255,230,0.5)';
      ctx.fillRect(x - 2, y - 24, 1.5, 26);
      break;
    }
    case 'skull': {
      ctx.fillStyle = 'rgba(240,230,205,0.85)';
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x - 4, y + 4, 8, 5);
      ctx.fillStyle = '#5b4a33';
      ctx.beginPath(); ctx.arc(x - 2.5, y - 1, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 2.5, y - 1, 2, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'tumbleweed': {
      ctx.strokeStyle = 'rgba(122,92,50,0.7)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(x, y, 6 + i * 2.5, i * 1.2, i * 1.2 + 4.6);
        ctx.stroke();
      }
      break;
    }
    case 'lamp': {
      ctx.fillStyle = '#1c2740';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      const gl = ctx.createRadialGradient(x, y, 2, x, y, 46);
      gl.addColorStop(0, 'rgba(125,211,252,0.35)');
      gl.addColorStop(1, 'rgba(125,211,252,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      break;
    }
    case 'puddle': {
      ctx.fillStyle = 'rgba(56,120,200,0.16)';
      ctx.beginPath(); ctx.ellipse(x, y, 34, 14, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(125,211,252,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(x, y, 34, 14, 0.3, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'cone': {
      ctx.fillStyle = 'rgba(70,45,15,0.25)';
      ctx.beginPath(); ctx.ellipse(x, y + 8, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath(); ctx.moveTo(x - 8, y + 8); ctx.lineTo(x, y - 12); ctx.lineTo(x + 8, y + 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x - 5, y - 1, 10, 3.5);
      break;
    }
    case 'sign': {
      ctx.save();
      ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 14;
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2.5;
      roundRect(ctx, x - 16, y - 10, 32, 20, 3); ctx.stroke();
      ctx.fillStyle = 'rgba(244,114,182,0.9)';
      ctx.font = 'bold 11px Rajdhani, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('NEO', x, y + 1);
      ctx.restore();
      break;
    }
    case 'helipad': {
      ctx.strokeStyle = 'rgba(240,245,250,0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, 62, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 70, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x - 20, y - 26); ctx.lineTo(x - 20, y + 26);
      ctx.moveTo(x + 20, y - 26); ctx.lineTo(x + 20, y + 26);
      ctx.moveTo(x - 18, y); ctx.lineTo(x + 18, y);
      ctx.stroke();
      break;
    }
    case 'tires': {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = 'rgba(20,20,24,0.75)';
        ctx.beginPath(); ctx.arc(x + i * 9, y + (i % 2) * 5, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(70,70,78,0.6)';
        ctx.beginPath(); ctx.arc(x + i * 9, y + (i % 2) * 5, 4, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'floodlight': {
      ctx.save();
      const gl = ctx.createRadialGradient(x, y, 4, x, y, 70);
      gl.addColorStop(0, 'rgba(254,240,138,0.30)');
      gl.addColorStop(1, 'rgba(254,240,138,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(x, y, 70, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      roundRect(ctx, x - 5, y - 5, 10, 10, 2); ctx.fill();
      ctx.restore();
      break;
    }
    case 'oil': {
      ctx.fillStyle = 'rgba(15,18,22,0.35)';
      ctx.beginPath(); ctx.ellipse(x, y, 26, 12, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(60,70,90,0.3)';
      ctx.beginPath(); ctx.ellipse(x + 6, y - 4, 12, 5, 0.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default: break;
  }
}

/* ════════════════════════ SOLDIER ════════════════════════ */

export function drawSoldier(ctx, p) {
  const { x, y } = p;
  ctx.save();
  ctx.translate(x, y);

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 15, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // legs (walk cycle along movement direction)
  const mdir = p.mv ? Math.atan2(p.mdy, p.mdx) : p.aim;
  const step = Math.sin(p.walk || 0) * 5;
  ctx.save();
  ctx.rotate(mdir);
  ctx.fillStyle = '#232a36';
  roundRect(ctx, step - 4, -8, 11, 6.5, 3); ctx.fill();   // boot 1
  roundRect(ctx, -step - 4, 2, 11, 6.5, 3); ctx.fill();   // boot 2
  ctx.restore();

  // body faces aim
  ctx.save();
  ctx.rotate(p.aim);

  // backpack
  ctx.fillStyle = '#313d4f';
  roundRect(ctx, -14, -7, 9, 14, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, -14, -7, 9, 14, 3);
  ctx.stroke();

  // torso
  const bodyG = ctx.createRadialGradient(-3, -4, 2, 0, 0, 14);
  bodyG.addColorStop(0, shade(p.color, 0.55));
  bodyG.addColorStop(0.65, p.color);
  bodyG.addColorStop(1, shade(p.color, -0.45));
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.ellipse(0, 0, 12, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,10,16,0.65)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // chest plate
  ctx.fillStyle = 'rgba(12,16,24,0.55)';
  roundRect(ctx, 1, -6, 7, 12, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  roundRect(ctx, 1, -6, 7, 12, 3);
  ctx.stroke();

  // shoulder pads
  ctx.fillStyle = shade(p.color, 0.25);
  roundRect(ctx, -4, -13.5, 8, 6, 3); ctx.fill();
  roundRect(ctx, -4, 7.5, 8, 6, 3); ctx.fill();

  // arms + gun
  drawGun(ctx, p.weapon);

  // helmet
  const helmG = ctx.createRadialGradient(-2, -3, 1, 1, 0, 9);
  helmG.addColorStop(0, shade(p.color, 0.8));
  helmG.addColorStop(1, shade(p.color, -0.2));
  ctx.fillStyle = helmG;
  ctx.beginPath();
  ctx.arc(1.5, 0, 8.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(8,10,16,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // visor
  ctx.fillStyle = 'rgba(56,189,248,0.85)';
  roundRect(ctx, 6.5, -4, 4.5, 8, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(ctx, 6.5, -4, 4.5, 2.5, 2);
  ctx.fill();
  ctx.restore();

  // team/id ring
  ctx.strokeStyle = p.color;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 2, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawGun(ctx, slot) {
  const w = WEAPONS[slot] || WEAPONS[2];
  // hands
  ctx.fillStyle = '#c9a17a';
  ctx.beginPath(); ctx.arc(9, -6, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(11, 6, 3.2, 0, Math.PI * 2); ctx.fill();

  ctx.lineCap = 'butt';
  switch (w.key) {
    case 'pistol':
      ctx.fillStyle = '#20262f';
      ctx.fillRect(9, -2, 12, 4);
      ctx.fillStyle = '#39424f';
      ctx.fillRect(9, -1.5, 12, 1.4);
      ctx.fillStyle = '#151a21';
      ctx.fillRect(10, 2, 4, 5);
      break;
    case 'rifle':
      ctx.fillStyle = '#1c222b';
      ctx.fillRect(6, -2.5, 24, 5);
      ctx.fillStyle = '#39424f';
      ctx.fillRect(6, -1.6, 24, 1.6);
      ctx.fillStyle = '#151a21';
      ctx.fillRect(13, 2, 5, 7);          // magazine
      ctx.fillRect(4, -1.5, 5, 3);        // stock
      ctx.fillStyle = '#2c3440';
      ctx.fillRect(27, -1, 5, 2);         // muzzle
      break;
    case 'shotgun':
      ctx.fillStyle = '#2a2119';
      ctx.fillRect(6, -3, 22, 6);
      ctx.fillStyle = '#4a3a28';
      ctx.fillRect(6, 2.2, 10, 3.4);      // pump
      ctx.fillStyle = '#1a140e';
      ctx.fillRect(24, -2, 7, 4);
      ctx.fillStyle = '#5b4630';
      ctx.fillRect(3, -2.4, 5, 4.8);      // wood stock
      break;
    case 'sniper':
      ctx.fillStyle = '#161b22';
      ctx.fillRect(5, -2, 32, 4);
      ctx.fillStyle = '#2c3440';
      ctx.fillRect(12, -6.5, 9, 4);       // scope
      ctx.fillStyle = '#0d1116';
      ctx.fillRect(12, -5.6, 9, 2);
      ctx.fillStyle = '#151a21';
      ctx.fillRect(14, 2, 4, 6);
      ctx.fillRect(2, -1.4, 5, 2.8);
      ctx.fillStyle = '#f472b6';
      ctx.fillRect(34, -1.2, 4, 2.4);     // bright muzzle tip
      break;
  }
}

export function drawBullet(ctx, b) {
  const w = WEAPONS[b.w] || WEAPONS[2];
  const len = w.tracer;
  const tx = b.x - Math.cos(b.a) * len;
  const ty = b.y - Math.sin(b.a) * len;

  ctx.save();
  // glow trail
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(tx, ty, b.x, b.y);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, w.color);
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
  // hot core
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(b.x - Math.cos(b.a) * len * 0.4, b.y - Math.sin(b.a) * len * 0.4);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  // head glow
  ctx.fillStyle = w.color;
  ctx.beginPath(); ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawNameTag(ctx, p, isSelf) {
  const label = p.name + (isSelf ? ' (YOU)' : '');
  ctx.save();
  ctx.font = `600 ${isSelf ? 12 : 11}px Rajdhani, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const wtxt = ctx.measureText(label).width + 14;
  const bx = p.x - wtxt / 2, by = p.y - 44;
  // name plate
  ctx.fillStyle = 'rgba(6,10,20,0.62)';
  roundRect(ctx, bx, by - 15, wtxt, 15, 3);
  ctx.fill();
  ctx.fillStyle = '#e8eef8';
  ctx.fillText(label, p.x, by);
  // hp bar
  const bw = 40;
  ctx.fillStyle = 'rgba(6,10,20,0.7)';
  roundRect(ctx, p.x - bw / 2, by + 1, bw, 4.5, 2);
  ctx.fill();
  const pct = Math.max(0, p.hp) / 100;
  ctx.fillStyle = pct > 0.5 ? '#4ade80' : pct > 0.25 ? '#facc15' : '#ef4444';
  roundRect(ctx, p.x - bw / 2 + 0.75, by + 1.75, (bw - 1.5) * pct, 3, 1.5);
  ctx.fill();
  ctx.restore();
}

/** lighten (amt>0) or darken (amt<0) a hex color */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  }
  return `rgb(${r},${g},${b})`;
}
