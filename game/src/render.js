/**
 * All Canvas 2D drawing: sky, parallax, pseudo-3D road projection, roadside scenery,
 * vector-drawn player/rival/traffic cars, particles, speed lines, title, and results screens.
 */

import {
  BASE_FOV_DEG,
  CAMERA_HEIGHT,
  CARS,
  DRAW_DISTANCE,
  ROAD_HALF_WIDTH,
  RUMBLE_MULTIPLIER,
  SEGMENT_LENGTH,
  TRACKS,
  WORLD_TO_KMH,
} from './config.js';
import { formatTime } from './physics.js';
import { findSegment, projectPoint } from './road.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function drawPolygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draws the sky gradient, celestial body, and multi-layered parallax horizon per track. */
function drawSkyAndParallax(ctx, track, width, height, skyOffset, horizonY) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
  skyGrad.addColorStop(0, track.sky[0]);
  skyGrad.addColorStop(0.45, track.sky[1]);
  skyGrad.addColorStop(0.82, track.sky[2]);
  skyGrad.addColorStop(1, track.sky[3]);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, horizonY + 40);

  // Horizon ambient glow
  const glow = ctx.createLinearGradient(0, horizonY - 90, 0, horizonY + 30);
  glow.addColorStop(0, 'rgba(0,0,0,0)');
  glow.addColorStop(1, track.horizonGlow);
  ctx.fillStyle = glow;
  ctx.fillRect(0, horizonY - 90, width, 120);

  if (track.id === 'sunset_coast') {
    const sunX = width * 0.52 - (skyOffset * 0.12) % (width * 0.5);
    const sunY = horizonY - 46;
    const sunR = Math.min(width, height) * 0.11;
    const sunGrad = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunGrad.addColorStop(0, '#ffe97d');
    sunGrad.addColorStop(1, '#ff5938');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Retro horizontal cut lines across lower half of sun
    ctx.fillStyle = track.sky[2];
    for (let i = 1; i <= 4; i++) {
      const bandY = sunY + sunR * (0.18 + i * 0.17);
      ctx.fillRect(sunX - sunR, bandY, sunR * 2, 2 + i * 1.3);
    }

    // Distant ocean band + sun shimmer
    ctx.fillStyle = track.parallax.water;
    ctx.fillRect(0, horizonY - 12, width, 24);
    ctx.fillStyle = track.parallax.waterGlint;
    for (let i = 0; i < 6; i++) {
      const rw = sunR * (1.4 - i * 0.18);
      ctx.globalAlpha = 0.55 - i * 0.07;
      ctx.fillRect(sunX - rw * 0.5, horizonY - 8 + i * 3, rw, 2);
    }
    ctx.globalAlpha = 1;

    // Distant coastal mountain silhouette
    drawMountainLayer(ctx, width, horizonY, skyOffset * 0.28, track.parallax.far, 78, 0.0045, 1.2);
    drawMountainLayer(ctx, width, horizonY, skyOffset * 0.55, track.parallax.mid, 46, 0.0075, 2.7);
  } else if (track.id === 'canyon_run') {
    const sunX = width * 0.72 - (skyOffset * 0.08) % (width * 0.35);
    const sunY = horizonY - 120;
    ctx.fillStyle = track.sunColor;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();

    // Layered flat-topped red rock mesas
    drawMesaLayer(ctx, width, horizonY, skyOffset * 0.25, track.parallax.far, 86, 170);
    drawMesaLayer(ctx, width, horizonY, skyOffset * 0.52, track.parallax.mid, 54, 125);
  } else {
    // NEON CITY: stars + distant glowing moon + multi-layer lit skyline
    ctx.fillStyle = 'rgba(200, 230, 255, 0.75)';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197 + 43 - skyOffset * 0.05) % width + width) % width;
      const sy = ((i * 89 + 19) % Math.max(40, horizonY - 75));
      ctx.fillRect(sx, sy, (i % 3 === 0 ? 2 : 1.3), (i % 3 === 0 ? 2 : 1.3));
    }
    drawCitySkyline(ctx, width, horizonY, skyOffset * 0.26, '#0a1230', '#1d6b9c', 110, 48);
    drawCitySkyline(ctx, width, horizonY, skyOffset * 0.55, '#101a42', '#ff36ab', 72, 34);
  }
}

function drawMountainLayer(ctx, width, horizonY, offset, color, amp, freq, phase) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 8);
  const step = 32;
  for (let x = 0; x <= width + step; x += step) {
    const wx = x + offset;
    const h =
      Math.sin(wx * freq + phase) * amp * 0.5 +
      Math.cos(wx * freq * 2.1 - phase) * amp * 0.28 +
      amp * 0.45;
    ctx.lineTo(x, horizonY - Math.max(6, h));
  }
  ctx.lineTo(width, horizonY + 8);
  ctx.closePath();
  ctx.fill();
}

function drawMesaLayer(ctx, width, horizonY, offset, color, maxH, span) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 8);
  const startIdx = Math.floor(offset / span) - 1;
  const count = Math.ceil(width / span) + 3;
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    const x0 = idx * span - offset;
    const seed = Math.abs(Math.sin(idx * 12.9898) * 43758.5453) % 1;
    const mesaH = maxH * (0.42 + seed * 0.58);
    ctx.lineTo(x0, horizonY - mesaH * 0.22);
    ctx.lineTo(x0 + span * 0.18, horizonY - mesaH);
    ctx.lineTo(x0 + span * 0.68, horizonY - mesaH);
    ctx.lineTo(x0 + span * 0.85, horizonY - mesaH * 0.25);
  }
  ctx.lineTo(width, horizonY + 8);
  ctx.closePath();
  ctx.fill();
}

function drawCitySkyline(ctx, width, horizonY, offset, bodyColor, windowColor, maxH, bWidth) {
  const startIdx = Math.floor(offset / bWidth) - 1;
  const count = Math.ceil(width / bWidth) + 3;
  for (let i = 0; i < count; i++) {
    const idx = startIdx + i;
    const x = idx * bWidth - offset;
    const hSeed = Math.abs(Math.sin(idx * 78.233) * 19341.12) % 1;
    const h = 24 + hSeed * maxH;
    const y = horizonY - h;
    ctx.fillStyle = bodyColor;
    ctx.fillRect(x, y, bWidth - 2, h + 6);

    // Lit neon rooftop stripe or grid windows
    ctx.fillStyle = windowColor;
    ctx.globalAlpha = 0.55;
    if (hSeed > 0.65) {
      ctx.fillRect(x + 2, y, bWidth - 6, 3);
    }
    ctx.globalAlpha = 0.35;
    for (let wy = y + 10; wy < horizonY - 12; wy += 12) {
      for (let wx = x + 6; wx < x + bWidth - 10; wx += 10) {
        if (((idx + wy + wx) % 3) !== 0) {
          ctx.fillRect(wx, wy, 4, 5);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** Draws a single projected road segment (ground, rumble strips, asphalt, lanes, finish line). */
function drawRoadSegment(ctx, track, seg, width, lanes) {
  const p1 = seg.p1.screen;
  const p2 = seg.p2.screen;
  const y1 = p1.y;
  const y2 = p2.y;
  if (y2 >= y1) return;

  const pal = track.road;
  const grass = seg.band ? pal.lightGrass : pal.darkGrass;
  const rumble = seg.band ? pal.lightRumble : pal.darkRumble;
  const road = seg.band ? pal.lightRoad : pal.darkRoad;

  // Full-width ground strip
  ctx.fillStyle = grass;
  ctx.fillRect(0, y2, width, y1 - y2 + 1);

  const r1 = p1.w * RUMBLE_MULTIPLIER;
  const r2 = p2.w * RUMBLE_MULTIPLIER;
  drawPolygon(ctx, p1.x - r1, y1, p1.x + r1, y1, p2.x + r2, y2, p2.x - r2, y2, rumble);

  // Asphalt surface
  drawPolygon(ctx, p1.x - p1.w, y1, p1.x + p1.w, y1, p2.x + p2.w, y2, p2.x - p2.w, y2, road);

  // Checkered finish line on segments 0..2
  if (seg.isFinish) {
    const squares = 10;
    for (let s = 0; s < squares; s++) {
      const t0 = -1 + (s / squares) * 2;
      const t1 = -1 + ((s + 1) / squares) * 2;
      const isWhite = (s + seg.index) % 2 === 0;
      drawPolygon(
        ctx,
        p1.x + p1.w * t0,
        y1,
        p1.x + p1.w * t1,
        y1,
        p2.x + p2.w * t1,
        y2,
        p2.x + p2.w * t0,
        y2,
        isWhite ? '#f4f6fb' : '#181b24',
      );
    }
    return;
  }

  // Crisp edge boundary stripes
  const edgeW1 = Math.max(1.5, p1.w * 0.032);
  const edgeW2 = Math.max(1, p2.w * 0.032);
  drawPolygon(
    ctx,
    p1.x - p1.w * 0.96, y1,
    p1.x - p1.w * 0.96 + edgeW1, y1,
    p2.x - p2.w * 0.96 + edgeW2, y2,
    p2.x - p2.w * 0.96, y2,
    'rgba(255,255,255,0.45)',
  );
  drawPolygon(
    ctx,
    p1.x + p1.w * 0.96 - edgeW1, y1,
    p1.x + p1.w * 0.96, y1,
    p2.x + p2.w * 0.96, y2,
    p2.x + p2.w * 0.96 - edgeW2, y2,
    'rgba(255,255,255,0.45)',
  );

  // Dashed lane dividers
  if (seg.band === 0) {
    const lw1 = Math.max(1.5, p1.w * 0.025);
    const lw2 = Math.max(1, p2.w * 0.025);
    for (let l = 1; l < lanes; l++) {
      const laneNorm = -1 + (l / lanes) * 2;
      const lx1 = p1.x + p1.w * laneNorm;
      const lx2 = p2.x + p2.w * laneNorm;
      drawPolygon(ctx, lx1 - lw1, y1, lx1 + lw1, y1, lx2 + lw2, y2, lx2 - lw2, y2, pal.lane);
    }
  }
}

/** Draws scaled roadside scenery props with horizon clip. */
function drawProp(ctx, prop, screenX, screenY, roadW, clipY) {
  const unit = roadW * 0.0011 * (prop.scale ?? 1);
  if (unit < 0.08) return;

  ctx.save();
  if (clipY > 0) {
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width, clipY);
    ctx.clip();
  }

  if (prop.kind === 'gantry') {
    const halfSpan = roadW * 1.18;
    const h = roadW * 0.62;
    const postW = Math.max(4, roadW * 0.055);
    const bannerH = Math.max(10, roadW * 0.14);

    // Steel truss legs
    ctx.fillStyle = '#242938';
    ctx.fillRect(screenX - halfSpan - postW * 0.5, screenY - h, postW, h);
    ctx.fillRect(screenX + halfSpan - postW * 0.5, screenY - h, postW, h);

    // Overhead bridge banner
    ctx.fillStyle = '#181c28';
    ctx.fillRect(screenX - halfSpan - postW * 0.5, screenY - h, halfSpan * 2 + postW, bannerH);
    ctx.fillStyle = '#ff3844';
    ctx.fillRect(screenX - halfSpan, screenY - h + bannerH * 0.16, halfSpan * 2, bannerH * 0.16);

    // Checkered accent strip
    const cells = 12;
    const cellW = (halfSpan * 2) / cells;
    for (let c = 0; c < cells; c++) {
      ctx.fillStyle = c % 2 === 0 ? '#f4f6fb' : '#181c28';
      ctx.fillRect(screenX - halfSpan + c * cellW, screenY - h + bannerH * 0.68, cellW + 0.5, bannerH * 0.25);
    }
    if (roadW > 120) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 italic ${Math.max(10, Math.round(bannerH * 0.42))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('APEX DRIFT GP', screenX, screenY - h + bannerH * 0.5);
    }
    ctx.restore();
    return;
  }

  if (prop.kind === 'palm') {
    const h = 340 * unit;
    const lean = prop.offset > 0 ? 34 * unit : -34 * unit;
    ctx.strokeStyle = '#331c24';
    ctx.lineWidth = Math.max(2, 18 * unit);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(screenX, screenY);
    ctx.quadraticCurveTo(screenX + lean * 0.4, screenY - h * 0.55, screenX + lean, screenY - h);
    ctx.stroke();

    const topX = screenX + lean;
    const topY = screenY - h;
    ctx.fillStyle = '#1d362d';
    for (let a = 0; a < 6; a++) {
      const ang = -Math.PI + (a / 5) * Math.PI + (a % 2 === 0 ? -0.15 : 0.15);
      const frondLen = (115 + (a % 2) * 20) * unit;
      const fx = topX + Math.cos(ang) * frondLen;
      const fy = topY + Math.sin(ang) * frondLen * 0.55 + 26 * unit;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(ang) * frondLen * 0.55,
        topY + Math.sin(ang) * frondLen * 0.25 - 16 * unit,
        fx,
        fy,
      );
      ctx.quadraticCurveTo(
        topX + Math.cos(ang) * frondLen * 0.5,
        topY + Math.sin(ang) * frondLen * 0.3 + 8 * unit,
        topX,
        topY,
      );
      ctx.fill();
    }
  } else if (prop.kind === 'rock') {
    const w = (150 + (prop.variant ?? 0) * 35) * unit;
    const h = (190 + (prop.variant ?? 0) * 40) * unit;
    ctx.fillStyle = '#8b3a28';
    ctx.beginPath();
    ctx.moveTo(screenX - w * 0.55, screenY);
    ctx.lineTo(screenX - w * 0.34, screenY - h * 0.82);
    ctx.lineTo(screenX + w * 0.08, screenY - h);
    ctx.lineTo(screenX + w * 0.48, screenY - h * 0.65);
    ctx.lineTo(screenX + w * 0.58, screenY);
    ctx.closePath();
    ctx.fill();

    // Sunlit facet
    ctx.fillStyle = '#c45b3b';
    ctx.beginPath();
    ctx.moveTo(screenX - w * 0.34, screenY - h * 0.82);
    ctx.lineTo(screenX + w * 0.08, screenY - h);
    ctx.lineTo(screenX + w * 0.06, screenY);
    ctx.lineTo(screenX - w * 0.2, screenY);
    ctx.closePath();
    ctx.fill();
  } else if (prop.kind === 'cactus') {
    const h = 155 * unit;
    const stemW = Math.max(2, 22 * unit);
    ctx.fillStyle = '#2d5c3e';
    drawRoundRect(ctx, screenX - stemW * 0.5, screenY - h, stemW, h, stemW * 0.4);
    ctx.fill();
    // Left arm
    drawRoundRect(ctx, screenX - stemW * 1.9, screenY - h * 0.68, stemW * 1.6, stemW * 0.75, stemW * 0.3);
    ctx.fill();
    drawRoundRect(ctx, screenX - stemW * 1.9, screenY - h * 0.86, stemW * 0.78, h * 0.24, stemW * 0.3);
    ctx.fill();
    // Right arm
    drawRoundRect(ctx, screenX + stemW * 0.3, screenY - h * 0.54, stemW * 1.6, stemW * 0.75, stemW * 0.3);
    ctx.fill();
    drawRoundRect(ctx, screenX + stemW * 1.12, screenY - h * 0.76, stemW * 0.78, h * 0.26, stemW * 0.3);
    ctx.fill();
  } else if (prop.kind === 'lamp') {
    const h = 290 * unit;
    const arm = (prop.side > 0 ? -75 : 75) * unit;
    ctx.strokeStyle = '#2a3352';
    ctx.lineWidth = Math.max(2, 10 * unit);
    ctx.beginPath();
    ctx.moveTo(screenX, screenY);
    ctx.lineTo(screenX, screenY - h);
    ctx.lineTo(screenX + arm, screenY - h + 16 * unit);
    ctx.stroke();

    const bulbX = screenX + arm;
    const bulbY = screenY - h + 16 * unit;
    const glowR = Math.max(4, 34 * unit);
    const halo = ctx.createRadialGradient(bulbX, bulbY, 1, bulbX, bulbY, glowR);
    halo.addColorStop(0, 'rgba(130, 245, 255, 0.95)');
    halo.addColorStop(0.4, 'rgba(60, 210, 255, 0.35)');
    halo.addColorStop(1, 'rgba(60, 210, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(bulbX, bulbY, glowR, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop.kind === 'sign') {
    const w = 175 * unit;
    const h = 88 * unit;
    const postH = 140 * unit;
    ctx.fillStyle = '#222836';
    ctx.fillRect(screenX - w * 0.36, screenY - postH, Math.max(2, 9 * unit), postH);
    ctx.fillRect(screenX + w * 0.36 - Math.max(2, 9 * unit), screenY - postH, Math.max(2, 9 * unit), postH);

    ctx.fillStyle = '#111624';
    ctx.fillRect(screenX - w * 0.5, screenY - postH - h, w, h);
    ctx.strokeStyle = prop.accent ?? '#2cf2ff';
    ctx.lineWidth = Math.max(1.5, 4 * unit);
    ctx.strokeRect(screenX - w * 0.5, screenY - postH - h, w, h);

    if (w > 28) {
      ctx.fillStyle = '#f4f6fb';
      ctx.font = `900 italic ${Math.max(8, Math.round(h * 0.42))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prop.label ?? 'APEX', screenX, screenY - postH - h * 0.5);
    }
  } else if (prop.kind === 'chevron') {
    const w = 84 * unit;
    const h = 76 * unit;
    const postH = 115 * unit;
    ctx.fillStyle = '#262933';
    ctx.fillRect(screenX - Math.max(2, 5 * unit), screenY - postH, Math.max(3, 10 * unit), postH);

    ctx.fillStyle = '#f4c025';
    ctx.fillRect(screenX - w * 0.5, screenY - postH - h, w, h);
    ctx.fillStyle = '#191b22';
    const d = prop.dir ?? 1;
    ctx.beginPath();
    ctx.moveTo(screenX - d * w * 0.25, screenY - postH - h * 0.8);
    ctx.lineTo(screenX + d * w * 0.25, screenY - postH - h * 0.5);
    ctx.lineTo(screenX - d * w * 0.25, screenY - postH - h * 0.2);
    ctx.lineTo(screenX - d * w * 0.05, screenY - postH - h * 0.2);
    ctx.lineTo(screenX + d * w * 0.42, screenY - postH - h * 0.5);
    ctx.lineTo(screenX - d * w * 0.05, screenY - postH - h * 0.8);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/** Draws a floating glowing nitro canister on the road. */
function drawNitroPickup(ctx, screenX, screenY, roadW, time, clipY) {
  const size = roadW * 0.095;
  if (size < 3) return;
  const bob = Math.sin(time * 5.2) * size * 0.24;
  const cy = screenY - size * 1.1 + bob;

  ctx.save();
  if (clipY > 0) {
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width, clipY);
    ctx.clip();
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(screenX, screenY - 1, size * 0.7, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer energy glow
  const glow = ctx.createRadialGradient(screenX, cy, size * 0.1, screenX, cy, size * 1.35);
  glow.addColorStop(0, 'rgba(72, 255, 224, 0.85)');
  glow.addColorStop(0.5, 'rgba(30, 210, 255, 0.28)');
  glow.addColorStop(1, 'rgba(30, 210, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(screenX, cy, size * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Canister body
  const cw = size * 0.72;
  const ch = size * 1.15;
  ctx.fillStyle = '#14263d';
  drawRoundRect(ctx, screenX - cw * 0.5, cy - ch * 0.5, cw, ch, cw * 0.28);
  ctx.fill();

  ctx.fillStyle = '#2ef7d2';
  drawRoundRect(ctx, screenX - cw * 0.36, cy - ch * 0.28, cw * 0.72, ch * 0.58, cw * 0.16);
  ctx.fill();

  // Top valve cap
  ctx.fillStyle = '#e5f2ff';
  ctx.fillRect(screenX - cw * 0.22, cy - ch * 0.62, cw * 0.44, ch * 0.15);

  if (size > 12) {
    ctx.fillStyle = '#09242d';
    ctx.font = `900 ${Math.max(7, Math.round(size * 0.36))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N2', screenX, cy + 1);
  }

  ctx.restore();
}

/** Draws a projected rival or civilian traffic car in rear 3/4 perspective. */
function drawFieldCar(ctx, car, screenX, screenY, roadW, clipY) {
  const carW = roadW * (car.kind === 'traffic' && car.colors.type === 'van' ? 0.34 : 0.32);
  if (carW < 5) return;

  ctx.save();
  if (clipY > 0) {
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width, clipY);
    ctx.clip();
  }

  const isVan = car.kind === 'traffic' && car.colors.type === 'van';
  const carH = carW * (isVan ? 0.76 : 0.54);
  const leanShift = (car.steerLean ?? 0) * carW * 0.16;

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(screenX, screenY, carW * 0.56, carH * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tyres
  const wheelW = carW * 0.17;
  const wheelH = carH * 0.32;
  ctx.fillStyle = '#12141a';
  ctx.fillRect(screenX - carW * 0.49, screenY - wheelH, wheelW, wheelH);
  ctx.fillRect(screenX + carW * 0.49 - wheelW, screenY - wheelH, wheelW, wheelH);

  // Lower body
  const bodyTop = screenY - carH * 0.64;
  ctx.fillStyle = car.colors.body;
  drawRoundRect(ctx, screenX - carW * 0.48, bodyTop, carW * 0.96, carH * 0.50, carW * 0.06);
  ctx.fill();

  // Cabin / greenhouse
  const cabW = carW * (isVan ? 0.80 : 0.64);
  const cabTop = screenY - carH;
  ctx.fillStyle = car.colors.shade ?? car.colors.roof;
  ctx.beginPath();
  ctx.moveTo(screenX - cabW * 0.56, bodyTop + 2);
  ctx.lineTo(screenX - cabW * 0.44 + leanShift, cabTop);
  ctx.lineTo(screenX + cabW * 0.44 + leanShift, cabTop);
  ctx.lineTo(screenX + cabW * 0.56, bodyTop + 2);
  ctx.closePath();
  ctx.fill();

  // Rear window
  ctx.fillStyle = '#192234';
  ctx.beginPath();
  ctx.moveTo(screenX - cabW * 0.44, bodyTop);
  ctx.lineTo(screenX - cabW * 0.35 + leanShift, cabTop + carH * 0.08);
  ctx.lineTo(screenX + cabW * 0.35 + leanShift, cabTop + carH * 0.08);
  ctx.lineTo(screenX + cabW * 0.44, bodyTop);
  ctx.closePath();
  ctx.fill();

  if (car.kind === 'rival') {
    // Racing stripe & rear GT wing
    ctx.fillStyle = car.colors.stripe;
    ctx.fillRect(screenX - carW * 0.07, bodyTop, carW * 0.14, carH * 0.48);

    ctx.fillStyle = '#171b24';
    ctx.fillRect(screenX - carW * 0.45, bodyTop - carH * 0.14, carW * 0.90, Math.max(2, carH * 0.08));
    ctx.fillRect(screenX - carW * 0.24, bodyTop - carH * 0.08, carW * 0.06, carH * 0.1);
    ctx.fillRect(screenX + carW * 0.18, bodyTop - carH * 0.08, carW * 0.06, carH * 0.1);
  }

  // Taillights
  ctx.fillStyle = car.kind === 'rival' ? '#ff2b4a' : '#ff6f2b';
  const tlW = carW * 0.18;
  const tlH = Math.max(2, carH * 0.13);
  ctx.fillRect(screenX - carW * 0.42, bodyTop + carH * 0.12, tlW, tlH);
  ctx.fillRect(screenX + carW * 0.42 - tlW, bodyTop + carH * 0.12, tlW, tlH);

  ctx.restore();
}

/**
 * Draws any of the 3 selectable player car models with angle-consistent perspective shift,
 * steering lean, brake squash, drift slide angle, and nitro flames.
 * Reusable in both live race view and title-screen car preview cards.
 */
export function drawPlayerCarModel(ctx, carSpec, cx, baseY, widthPx, opts = {}) {
  const {
    steerVisual = 0,
    driftAngle = 0,
    brakeSquash = 0,
    isBraking = false,
    nitroActive = false,
    miniBoost = false,
    crashSpin = 0,
    blinkHide = false,
    time = 0,
  } = opts;

  if (blinkHide) return;

  const w = widthPx;
  const h = w * 0.50 * (1 - brakeSquash * 0.10);
  const c = carSpec.colors;
  // Angle-consistent yaw + flank offset when steering or drifting
  const totalYaw = driftAngle * 0.34 + steerVisual * 0.07;
  const flankShift = driftAngle * w * 0.24 + steerVisual * w * 0.06;

  ctx.save();
  ctx.translate(cx, baseY - h * 0.35);
  if (crashSpin !== 0) {
    ctx.rotate(crashSpin);
  } else {
    ctx.rotate(totalYaw);
  }
  ctx.translate(0, h * 0.35);

  // Soft contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 3, w * 0.57, h * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();

  // Visible front wheel peeking out on sharp drift/steer
  if (Math.abs(driftAngle) > 0.18 || Math.abs(steerVisual) > 0.45) {
    const dir = Math.sign(driftAngle || steerVisual);
    ctx.fillStyle = '#12151d';
    ctx.fillRect(dir * w * 0.41 - w * 0.08, -h * 0.42, w * 0.16, h * 0.26);
  }

  // Rear tyres (wider stance for Rhino)
  const tyreW = w * (carSpec.id === 'rhino' ? 0.20 : 0.175);
  const tyreH = h * 0.36;
  ctx.fillStyle = '#111319';
  drawRoundRect(ctx, -w * 0.50, -tyreH, tyreW, tyreH, 4);
  ctx.fill();
  drawRoundRect(ctx, w * 0.50 - tyreW, -tyreH, tyreW, tyreH, 4);
  ctx.fill();

  // Side flank visible during drift (angle-consistent 3D body thickness)
  if (Math.abs(flankShift) > 3) {
    const sideDir = Math.sign(flankShift);
    ctx.fillStyle = c.bodyShade;
    ctx.beginPath();
    ctx.moveTo(-sideDir * w * 0.46, -h * 0.14);
    ctx.lineTo(-sideDir * w * 0.46 - flankShift * 0.48, -h * 0.56);
    ctx.lineTo(-sideDir * w * 0.30 - flankShift * 0.48, -h * 0.66);
    ctx.lineTo(-sideDir * w * 0.30, -h * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  // Main rear haunches & chassis body (distinct profile per car model)
  if (carSpec.id === 'viper') {
    // Low wide wedge hypercar silhouette
    ctx.fillStyle = c.body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.50, -h * 0.14);
    ctx.lineTo(-w * 0.46, -h * 0.54);
    ctx.lineTo(w * 0.46, -h * 0.54);
    ctx.lineTo(w * 0.50, -h * 0.14);
    ctx.closePath();
    ctx.fill();

    // Central cyan racing stripes
    ctx.fillStyle = c.stripe;
    ctx.fillRect(-w * 0.10, -h * 0.54, w * 0.06, h * 0.40);
    ctx.fillRect(w * 0.04, -h * 0.54, w * 0.06, h * 0.40);

    // Sleek low canopy
    ctx.fillStyle = c.bodyShade;
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.54);
    ctx.lineTo(-w * 0.22 - flankShift * 0.32, -h * 0.88);
    ctx.lineTo(w * 0.22 - flankShift * 0.32, -h * 0.88);
    ctx.lineTo(w * 0.32, -h * 0.54);
    ctx.closePath();
    ctx.fill();

    // Tall carbon GT wing
    ctx.fillStyle = c.trim;
    ctx.fillRect(-w * 0.24, -h * 0.72, w * 0.045, h * 0.20);
    ctx.fillRect(w * 0.195, -h * 0.72, w * 0.045, h * 0.20);
    drawPolygon(
      ctx,
      -w * 0.49 - flankShift * 0.14, -h * 0.78,
      w * 0.49 - flankShift * 0.14, -h * 0.78,
      w * 0.45, -h * 0.68,
      -w * 0.45, -h * 0.68,
      '#10141e',
    );
  } else if (carSpec.id === 'rhino') {
    // Muscular wide-body rally coupe
    ctx.fillStyle = c.body;
    drawRoundRect(ctx, -w * 0.50, -h * 0.64, w, h * 0.52, w * 0.06);
    ctx.fill();

    // Gunmetal rally fender arches & hood stripes
    ctx.fillStyle = c.stripe;
    ctx.fillRect(-w * 0.50, -h * 0.58, w * 0.08, h * 0.40);
    ctx.fillRect(w * 0.42, -h * 0.58, w * 0.08, h * 0.40);
    ctx.fillRect(-w * 0.13, -h * 0.64, w * 0.26, h * 0.52);

    // Upright boxy rally cabin + roof scoop
    ctx.fillStyle = c.body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.35, -h * 0.64);
    ctx.lineTo(-w * 0.28 - flankShift * 0.30, -h * 1.03);
    ctx.lineTo(w * 0.28 - flankShift * 0.30, -h * 1.03);
    ctx.lineTo(w * 0.35, -h * 0.64);
    ctx.closePath();
    ctx.fill();

    // Roof scoop
    ctx.fillStyle = c.trim;
    ctx.fillRect(-w * 0.08 - flankShift * 0.30, -h * 1.09, w * 0.16, h * 0.07);

    // Chunky rally wing
    ctx.fillStyle = c.trim;
    ctx.fillRect(-w * 0.46, -h * 0.76, w * 0.92, h * 0.12);
    ctx.fillStyle = c.accent;
    ctx.fillRect(-w * 0.46, -h * 0.76, w * 0.92, h * 0.03);
  } else {
    // FALCON: Sculpted twin-stripe GT coupe
    ctx.fillStyle = c.body;
    ctx.beginPath();
    ctx.moveTo(-w * 0.49, -h * 0.14);
    ctx.lineTo(-w * 0.48, -h * 0.52);
    ctx.lineTo(-w * 0.40, -h * 0.62);
    ctx.lineTo(w * 0.40, -h * 0.62);
    ctx.lineTo(w * 0.48, -h * 0.52);
    ctx.lineTo(w * 0.49, -h * 0.14);
    ctx.closePath();
    ctx.fill();

    // Dual pearl stripes
    ctx.fillStyle = c.stripe;
    ctx.fillRect(-w * 0.12, -h * 0.62, w * 0.085, h * 0.48);
    ctx.fillRect(w * 0.035, -h * 0.62, w * 0.085, h * 0.48);

    // Sculpted fastback cabin
    ctx.fillStyle = c.bodyShade;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.61);
    ctx.lineTo(-w * 0.25 - flankShift * 0.32, -h * 0.97);
    ctx.lineTo(w * 0.25 - flankShift * 0.32, -h * 0.97);
    ctx.lineTo(w * 0.34, -h * 0.61);
    ctx.closePath();
    ctx.fill();

    // Integrated GT ducktail spoiler
    ctx.fillStyle = c.accent;
    ctx.fillRect(-w * 0.43, -h * 0.66, w * 0.86, h * 0.06);
  }

  // Rear windshield glass
  ctx.fillStyle = c.glass;
  ctx.beginPath();
  ctx.moveTo(-w * 0.26, -h * 0.62);
  ctx.lineTo(-w * 0.20 - flankShift * 0.30, -h * 0.90);
  ctx.lineTo(w * 0.20 - flankShift * 0.30, -h * 0.90);
  ctx.lineTo(w * 0.26, -h * 0.62);
  ctx.closePath();
  ctx.fill();

  // Rear diffuser & quad/dual exhausts
  ctx.fillStyle = c.trim;
  ctx.fillRect(-w * 0.38, -h * 0.24, w * 0.76, h * 0.13);
  ctx.fillStyle = '#6c778c';
  const exR = Math.max(2, w * 0.032);
  for (const ex of [-w * 0.25, -w * 0.17, w * 0.17, w * 0.25]) {
    ctx.beginPath();
    ctx.arc(ex, -h * 0.17, exR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Taillights (glow brighter when braking)
  const tailGlow = isBraking ? '#ff4d5a' : c.tail;
  ctx.fillStyle = tailGlow;
  ctx.fillRect(-w * 0.43, -h * 0.50, w * 0.18, h * 0.11);
  ctx.fillRect(w * 0.25, -h * 0.50, w * 0.18, h * 0.11);
  if (isBraking) {
    ctx.fillStyle = 'rgba(255, 65, 85, 0.38)';
    ctx.beginPath();
    ctx.arc(-w * 0.34, -h * 0.44, w * 0.14, 0, Math.PI * 2);
    ctx.arc(w * 0.34, -h * 0.44, w * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nitro / Mini-boost twin exhaust flame cones
  if (nitroActive || miniBoost) {
    const flicker = 0.85 + Math.sin(time * 48) * 0.18;
    const flameLen = w * (nitroActive ? 0.38 : 0.22) * flicker;
    const outerCol = nitroActive ? 'rgba(42, 238, 255, 0.92)' : 'rgba(255, 178, 48, 0.92)';
    const innerCol = '#ffffff';
    for (const ex of [-w * 0.21, w * 0.21]) {
      ctx.fillStyle = outerCol;
      ctx.beginPath();
      ctx.ellipse(ex, -h * 0.16, w * 0.065, flameLen * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = innerCol;
      ctx.beginPath();
      ctx.ellipse(ex, -h * 0.16, w * 0.032, flameLen * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/** Draws speed lines radiating from screen edges at high speed / nitro. */
function drawSpeedLines(ctx, width, height, intensity, nitroActive, time) {
  if (intensity <= 0.05) return;
  ctx.save();
  const cx = width * 0.5;
  const cy = height * 0.45;
  const count = nitroActive ? 28 : 18;
  ctx.lineWidth = nitroActive ? 2.4 : 1.7;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.sin(time * 3 + i) * 0.04;
    const pulse = (Math.sin(time * 19 + i * 2.3) + 1) * 0.5;
    const innerR = Math.min(width, height) * (0.42 + pulse * 0.08);
    const outerR = Math.max(width, height) * 0.78;
    ctx.strokeStyle = nitroActive
      ? `rgba(80, 240, 255, ${(0.22 + pulse * 0.34) * intensity})`
      : `rgba(255, 255, 255, ${(0.14 + pulse * 0.24) * intensity})`;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws active smoke, off-road dust, and crash spark particles around the player car. */
function drawParticles(ctx, world, width, height, playerScreenX, playerScreenY, carW) {
  for (const pt of world.particles) {
    const t = 1 - pt.life / pt.maxLife;
    const px = width * 0.5 + (pt.x - world.player.x) * (carW * 1.45) + (playerScreenX - width * 0.5);
    const py = playerScreenY - pt.yOffset * carW * 0.9;
    const r = pt.size * (pt.kind === 'smoke' ? 0.8 + t * 1.6 : 1 - t * 0.35);

    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.5, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Renders the 3D world scene (sky, parallax, segmented road, props, pickups, cars, FX).
 */
export function renderWorldScene(ctx, world, width, height, cameraPlayer = true) {
  const { track, road, player } = world;
  const { segments, trackLength } = road;
  const speedRatio = player.speed / player.carSpec.topSpeed;

  // Dynamic FOV widening with speed and nitro
  const fovDeg =
    BASE_FOV_DEG +
    Math.min(1.2, speedRatio) * 11 +
    (player.nitroActive ? 14 : 0) +
    (player.miniBoostTimer > 0 ? 7 : 0);
  const cameraDepth = 1 / Math.tan((fovDeg * 0.5 * Math.PI) / 180);

  const cameraZOffset = 460;
  let cameraZ = player.z - cameraZOffset;
  if (cameraZ < 0) cameraZ += trackLength;

  const baseSeg = findSegment(segments, cameraZ);
  const basePercent = (cameraZ % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerSeg = findSegment(segments, player.z);
  const playerPercent = (player.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPercent);
  const cameraY = CAMERA_HEIGHT + playerY;

  // Screen shake offset on crash
  const shakeAmt = player.shakeTimer > 0 ? player.shakeTimer * 24 : 0;
  const shakeX = shakeAmt > 0 ? Math.sin(world.raceTime * 57) * shakeAmt : 0;
  const shakeY = shakeAmt > 0 ? Math.cos(world.raceTime * 49) * shakeAmt * 0.7 : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // Determine sky/horizon position from camera pitch
  const horizonY = Math.round(height * 0.47 - (playerSeg.p2.world.y - playerSeg.p1.world.y) * 0.08);
  drawSkyAndParallax(ctx, track, width, height, world.skyOffset, horizonY);

  // Ground fill below horizon so hills never expose sky below the road
  ctx.fillStyle = track.road.darkGrass;
  ctx.fillRect(-30, horizonY, width + 60, height - horizonY + 40);

  // Project road segments front-to-back and track occlusion horizon (maxy)
  let x = 0;
  let dx = -(baseSeg.curve * basePercent);
  let maxy = height + 20;
  const visibleSegments = [];

  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const segIdx = (baseSeg.index + n) % segments.length;
    const seg = segments[segIdx];
    const looped = seg.index < baseSeg.index;
    const zBase = looped ? trackLength : 0;
    const cameraX = player.x * ROAD_HALF_WIDTH - x;

    projectPoint(seg.p1, cameraX, cameraY, cameraZ - zBase, cameraDepth, width, height);
    projectPoint(seg.p2, cameraX - dx, cameraY, cameraZ - zBase, cameraDepth, width, height);

    x += dx;
    dx += seg.curve;

    seg.clip = maxy;
    if (seg.p1.camera.z <= cameraDepth || seg.p2.screen.y >= maxy || seg.p2.screen.y >= seg.p1.screen.y) {
      continue;
    }

    visibleSegments.push(seg);
    maxy = seg.p2.screen.y;
  }

  // Draw road surfaces back-to-front
  for (let i = visibleSegments.length - 1; i >= 0; i--) {
    drawRoadSegment(ctx, track, visibleSegments[i], width, track.lanes);
  }

  // Draw props, pickups, and field cars back-to-front with exact clip horizon
  for (let i = visibleSegments.length - 1; i >= 0; i--) {
    const seg = visibleSegments[i];
    const sy = seg.p1.screen.y;
    const sx = seg.p1.screen.x;
    const sw = seg.p1.screen.w;

    for (const prop of seg.props) {
      const px = sx + prop.offset * sw;
      drawProp(ctx, prop, px, sy, sw, seg.clip);
    }

    if (seg.pickup && seg.pickup.cooldown <= 0) {
      const px = sx + seg.pickup.offset * sw;
      drawNitroPickup(ctx, px, sy, sw, world.visualTime, seg.clip);
    }

    for (const car of seg.cars) {
      const cx = sx + car.x * sw;
      drawFieldCar(ctx, car, cx, sy, sw, seg.clip);
    }
  }

  // Draw player car + particles near bottom center
  if (cameraPlayer) {
    const carScreenX = width * 0.5;
    const carScreenY = height * 0.885;
    const carWidth = Math.round(width * 0.145);

    drawParticles(ctx, world, width, height, carScreenX, carScreenY, carWidth);

    const blinkHide =
      player.invulnTimer > 0 &&
      player.crashTimer <= 0 &&
      Math.floor(player.invulnTimer * 14) % 2 === 0;

    drawPlayerCarModel(ctx, player.carSpec, carScreenX, carScreenY, carWidth, {
      steerVisual: player.steerVisual,
      driftAngle: player.driftAngle,
      brakeSquash: player.brakeSquash,
      isBraking: player.isBraking,
      nitroActive: player.nitroActive,
      miniBoost: player.miniBoostTimer > 0,
      crashSpin: player.crashSpin,
      blinkHide,
      time: world.visualTime,
    });
  }

  // Speed lines at high speed or nitro
  const kmh = player.speed * WORLD_TO_KMH;
  const speedLineIntensity = player.nitroActive
    ? 1.0
    : player.miniBoostTimer > 0
      ? 0.65
      : Math.max(0, Math.min(0.85, (kmh - 165) / 85));
  drawSpeedLines(ctx, width, height, speedLineIntensity, player.nitroActive, world.visualTime);

  ctx.restore();
}

/** Draws the 3-2-1-GO countdown overlay centered above the grid. */
export function renderCountdownOverlay(ctx, countdownTimer, width, height) {
  let label = 'GO!';
  let color = '#46f59b';
  let activeLights = 3;

  if (countdownTimer > 2.0) {
    label = '3';
    color = '#ff4757';
    activeLights = 1;
  } else if (countdownTimer > 1.0) {
    label = '2';
    color = '#ffa502';
    activeLights = 2;
  } else if (countdownTimer > 0) {
    label = '1';
    color = '#ffd84d';
    activeLights = 3;
  }

  ctx.save();
  // Traffic light pod box
  const podW = 210;
  const podH = 62;
  const podX = width * 0.5 - podW * 0.5;
  const podY = height * 0.18;
  ctx.fillStyle = 'rgba(10, 14, 26, 0.85)';
  drawRoundRect(ctx, podX, podY, podW, podH, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let i = 0; i < 3; i++) {
    const lx = podX + 45 + i * 60;
    const ly = podY + podH * 0.5;
    const lit = countdownTimer <= 0 || i < activeLights;
    ctx.fillStyle = countdownTimer <= 0 ? '#46f59b' : lit ? '#ff3844' : '#2c3142';
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Big countdown numeral
  ctx.font = '900 italic 118px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(6, 8, 16, 0.85)';
  ctx.strokeText(label, width * 0.5, height * 0.38);
  ctx.fillStyle = color;
  ctx.fillText(label, width * 0.5, height * 0.38);
  ctx.restore();
}

/** Draws the title screen over the live animated track background. */
export function renderTitleScreen(ctx, uiState, world, width, height, records) {
  // Live track preview backdrop
  renderWorldScene(ctx, world, width, height, false);

  // Scrim for sharp contrast
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(6, 10, 22, 0.82)');
  scrim.addColorStop(0.5, 'rgba(6, 10, 22, 0.58)');
  scrim.addColorStop(1, 'rgba(6, 10, 22, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const padX = Math.max(28, width * 0.045);

  // Big italic racing title
  ctx.textAlign = 'center';
  ctx.font = '900 italic 76px system-ui, sans-serif';
  const titleGrad = ctx.createLinearGradient(width * 0.3, 30, width * 0.7, 110);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#42f2ff');
  titleGrad.addColorStop(1, '#ff4d6d');
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(4, 6, 14, 0.9)';
  ctx.strokeText('APEX DRIFT GP', width * 0.5, 72);
  ctx.fillStyle = titleGrad;
  ctx.fillText('APEX DRIFT GP', width * 0.5, 72);

  // Speed-streak underline
  ctx.fillStyle = '#42f2ff';
  ctx.fillRect(width * 0.5 - 260, 112, 520, 4);
  ctx.fillStyle = '#ff4d6d';
  ctx.fillRect(width * 0.5 - 180, 118, 360, 3);

  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillStyle = '#b4c2df';
  ctx.fillText('PSEUDO-3D ARCADE CIRCUIT RACER  •  3 LAPS  •  8-CAR GRID', width * 0.5, 138);

  // --- TRACK SELECTOR ROW ---
  const cardGap = 18;
  const contentW = Math.min(1160, width - padX * 2);
  const leftX = (width - contentW) * 0.5;
  const trackCardW = (contentW - cardGap * 2) / 3;
  const trackY = 172;
  const trackH = 152;

  ctx.textAlign = 'left';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillStyle = '#8fa3cc';
  ctx.fillText('SELECT CIRCUIT  [UP / DOWN  OR  1-3]', leftX, trackY - 10);

  TRACKS.forEach((tr, idx) => {
    const cx = leftX + idx * (trackCardW + cardGap);
    const selected = idx === uiState.trackIndex;

    ctx.fillStyle = selected ? 'rgba(20, 30, 58, 0.94)' : 'rgba(11, 15, 30, 0.80)';
    drawRoundRect(ctx, cx, trackY, trackCardW, trackH, 12);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.strokeStyle = selected ? '#42f2ff' : 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Mini sky & road palette preview banner
    ctx.save();
    drawRoundRect(ctx, cx + 12, trackY + 12, trackCardW - 24, 52, 8);
    ctx.clip();
    const prevGrad = ctx.createLinearGradient(cx, trackY + 10, cx, trackY + 62);
    prevGrad.addColorStop(0, tr.sky[0]);
    prevGrad.addColorStop(0.65, tr.sky[2]);
    prevGrad.addColorStop(1, tr.sky[3]);
    ctx.fillStyle = prevGrad;
    ctx.fillRect(cx + 12, trackY + 12, trackCardW - 24, 52);

    const midX = cx + trackCardW * 0.5;
    if (tr.id === 'sunset_coast') {
      ctx.fillStyle = '#ffd466';
      ctx.beginPath();
      ctx.arc(midX, trackY + 42, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tr.parallax.far;
      ctx.beginPath();
      ctx.moveTo(cx + 12, trackY + 46);
      ctx.lineTo(cx + trackCardW * 0.35, trackY + 33);
      ctx.lineTo(cx + trackCardW * 0.65, trackY + 43);
      ctx.lineTo(cx + trackCardW - 12, trackY + 35);
      ctx.lineTo(cx + trackCardW - 12, trackY + 48);
      ctx.lineTo(cx + 12, trackY + 48);
      ctx.closePath();
      ctx.fill();
    } else if (tr.id === 'canyon_run') {
      ctx.fillStyle = tr.parallax.far;
      ctx.beginPath();
      ctx.moveTo(cx + 12, trackY + 48);
      ctx.lineTo(cx + 34, trackY + 28);
      ctx.lineTo(cx + 96, trackY + 28);
      ctx.lineTo(cx + 118, trackY + 45);
      ctx.lineTo(cx + trackCardW - 110, trackY + 31);
      ctx.lineTo(cx + trackCardW - 36, trackY + 31);
      ctx.lineTo(cx + trackCardW - 12, trackY + 48);
      ctx.closePath();
      ctx.fill();
    } else {
      for (let b = 0; b < 11; b++) {
        const bx = cx + 18 + b * ((trackCardW - 36) / 11);
        const bh = 12 + ((b * 17) % 19);
        ctx.fillStyle = '#0c1538';
        ctx.fillRect(bx, trackY + 46 - bh, 18, bh + 4);
        ctx.fillStyle = b % 2 === 0 ? '#2cf2ff' : '#ff36ab';
        ctx.fillRect(bx + 2, trackY + 46 - bh, 14, 2);
      }
    }

    // Mini ground & road stripe inside preview
    ctx.fillStyle = tr.road.darkGrass;
    ctx.fillRect(cx + 12, trackY + 45, trackCardW - 24, 19);
    ctx.fillStyle = tr.road.darkRoad;
    ctx.beginPath();
    ctx.moveTo(cx + trackCardW * 0.32, trackY + 64);
    ctx.lineTo(cx + trackCardW * 0.68, trackY + 64);
    ctx.lineTo(midX + 12, trackY + 45);
    ctx.lineTo(midX - 12, trackY + 45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = selected ? '#ffffff' : '#d2dcf0';
    ctx.font = '900 italic 20px system-ui, sans-serif';
    ctx.fillText(tr.name, cx + 14, trackY + 88);

    ctx.fillStyle = selected ? '#42f2ff' : '#8d9ec0';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(tr.subtitle, cx + 14, trackY + 108);

    ctx.fillStyle = '#aebcd8';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(tr.character, cx + 14, trackY + 127);

    const best = records?.[tr.id]?.bestLap;
    if (best) {
      ctx.fillStyle = '#ffd84d';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`BEST ${formatTime(best)}`, cx + trackCardW - 14, trackY + 88);
      ctx.textAlign = 'left';
    }
  });

  // --- CAR SELECTOR ROW ---
  const carY = 362;
  const carH = 224;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillStyle = '#8fa3cc';
  ctx.fillText('SELECT CAR  [LEFT / RIGHT]', leftX, carY - 10);

  CARS.forEach((car, idx) => {
    const cx = leftX + idx * (trackCardW + cardGap);
    const selected = idx === uiState.carIndex;

    ctx.fillStyle = selected ? 'rgba(20, 30, 58, 0.94)' : 'rgba(11, 15, 30, 0.80)';
    drawRoundRect(ctx, cx, carY, trackCardW, carH, 12);
    ctx.fill();
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.strokeStyle = selected ? '#ffcf48' : 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Live vector car preview in card
    drawPlayerCarModel(ctx, car, cx + trackCardW * 0.5, carY + 86, 112, {
      steerVisual: selected ? Math.sin(world.visualTime * 2.2) * 0.35 : 0,
      nitroActive: selected,
      time: world.visualTime,
    });

    ctx.fillStyle = selected ? '#ffffff' : '#d2dcf0';
    ctx.font = '900 italic 22px system-ui, sans-serif';
    ctx.fillText(car.name, cx + 16, carY + 114);

    ctx.fillStyle = selected ? '#ffcf48' : '#8d9ec0';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(`${car.subtitle} • ${Math.round(car.topSpeed * WORLD_TO_KMH)} KM/H`, cx + 16, carY + 132);

    // 3 Stat bars: Speed, Accel, Grip
    const stats = [
      ['SPEED', car.stats.speed, '#42f2ff'],
      ['ACCEL', car.stats.accel, '#46f59b'],
      ['GRIP', car.stats.grip, '#ffcf48'],
    ];
    stats.forEach(([label, val, col], sIdx) => {
      const sy = carY + 150 + sIdx * 22;
      ctx.fillStyle = '#9aaad0';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(label, cx + 16, sy + 10);

      const barX = cx + 74;
      const barW = trackCardW - 94;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundRect(ctx, barX, sy + 2, barW, 9, 4);
      ctx.fill();
      ctx.fillStyle = col;
      drawRoundRect(ctx, barX, sy + 2, (barW * val) / 100, 9, 4);
      ctx.fill();
    });
  });

  // --- HOW TO PLAY BAR ---
  const helpY = 610;
  const helpH = 74;
  ctx.fillStyle = 'rgba(10, 14, 28, 0.84)';
  drawRoundRect(ctx, leftX, helpY, contentW, helpH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#e8eefc';
  ctx.fillText(
    'DRIVE: W/S or UP/DOWN   •   STEER: A/D or LEFT/RIGHT   •   DRIFT + MINI-BOOST: SPACE   •   NITRO: SHIFT',
    width * 0.5,
    helpY + 27,
  );
  ctx.fillStyle = '#9db0d8';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(
    'Collect glowing canisters to charge Nitro  •  Slip past cars closely for NEAR MISS bonuses  •  M: Mute  •  ESC: Pause',
    width * 0.5,
    helpY + 51,
  );

  // --- PRESS ENTER PROMPT ---
  const pulse = 0.78 + Math.sin(world.visualTime * 4.5) * 0.22;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffcf48';
  ctx.font = '900 italic 28px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE', width * 0.5, 742);
  ctx.globalAlpha = 1;

  ctx.restore();
}

/** Draws the pause modal over the paused race scene. */
export function renderPauseOverlay(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(5, 8, 18, 0.72)';
  ctx.fillRect(0, 0, width, height);

  const boxW = 420;
  const boxH = 220;
  const bx = (width - boxW) * 0.5;
  const by = (height - boxH) * 0.5;
  ctx.fillStyle = 'rgba(15, 20, 38, 0.96)';
  drawRoundRect(ctx, bx, by, boxW, boxH, 16);
  ctx.fill();
  ctx.strokeStyle = '#42f2ff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 italic 42px system-ui, sans-serif';
  ctx.fillText('PAUSED', width * 0.5, by + 62);

  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillStyle = '#46f59b';
  ctx.fillText('ESC / ENTER  —  RESUME RACE', width * 0.5, by + 116);
  ctx.fillStyle = '#ffcf48';
  ctx.fillText('R  —  RESTART CIRCUIT', width * 0.5, by + 148);
  ctx.fillStyle = '#ff6b81';
  ctx.fillText('Q  —  RETURN TO TITLE', width * 0.5, by + 180);
  ctx.restore();
}

/** Draws the finish results screen with final position, race stats, and letter grade. */
export function renderResultsScreen(ctx, world, grade, width, height) {
  renderWorldScene(ctx, world, width, height, true);

  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 22, 0.78)';
  ctx.fillRect(0, 0, width, height);

  const { player, track } = world;
  const panelW = Math.min(760, width - 80);
  const panelH = 540;
  const px = (width - panelW) * 0.5;
  const py = (height - panelH) * 0.5;

  ctx.fillStyle = 'rgba(13, 19, 36, 0.95)';
  drawRoundRect(ctx, px, py, panelW, panelH, 18);
  ctx.fill();
  ctx.strokeStyle = player.position === 1 ? '#ffcf48' : '#42f2ff';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Checkered header strip clipped cleanly inside rounded corners
  ctx.save();
  drawRoundRect(ctx, px, py, panelW, panelH, 18);
  ctx.clip();
  const cells = 18;
  const cw = panelW / cells;
  for (let i = 0; i < cells; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(20,25,40,0.9)';
    ctx.fillRect(px + i * cw, py, cw + 0.5, 14);
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9ab0d9';
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText(`${track.name}  •  ${player.carSpec.name}  •  RACE COMPLETE`, width * 0.5, py + 48);

  const ordinal = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'][player.position - 1] ?? `${player.position}TH`;
  const posColor = player.position === 1 ? '#ffcf48' : player.position <= 3 ? '#42f2ff' : '#e6ecfa';
  ctx.font = '900 italic 88px system-ui, sans-serif';
  ctx.fillStyle = posColor;
  ctx.fillText(ordinal, width * 0.5 - 85, py + 132);

  // Grade badge on right of position
  const gradeColor = grade === 'S' ? '#ffcf48' : grade === 'A' ? '#46f59b' : grade === 'B' ? '#42f2ff' : '#d2dcf0';
  const gx = width * 0.5 + 135;
  const gy = py + 115;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  drawRoundRect(ctx, gx - 58, gy - 54, 116, 108, 16);
  ctx.fill();
  ctx.strokeStyle = gradeColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#9ab0d9';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('GRADE', gx, gy - 32);
  ctx.fillStyle = gradeColor;
  ctx.font = '900 italic 64px system-ui, sans-serif';
  ctx.fillText(grade, gx, gy + 18);

  // Stats grid
  const rows = [
    ['TOTAL TIME', formatTime(player.finishTime)],
    ['BEST LAP', formatTime(player.bestLapTime)],
    ['DRIFT SCORE', `${Math.round(player.totalDriftScore).toLocaleString()} PTS`],
    ['NEAR MISSES', `${player.nearMissCount}`],
    ['TOP SPEED', `${player.topSpeedKmh} KM/H`],
  ];

  const rowStartY = py + 206;
  rows.forEach(([label, val], idx) => {
    const ry = rowStartY + idx * 48;
    ctx.fillStyle = idx % 2 === 0 ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.02)';
    drawRoundRect(ctx, px + 44, ry, panelW - 88, 40, 8);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9eb1d8';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(label, px + 64, ry + 25);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 italic 20px system-ui, sans-serif';
    ctx.fillText(val, px + panelW - 64, ry + 26);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffcf48';
  ctx.font = '900 italic 22px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE AGAIN   •   ESC FOR TITLE', width * 0.5, py + panelH - 36);

  ctx.restore();
}
