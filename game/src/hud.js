/**
 * In-race HUD: position, lap counter, lap/race timers, drift score, nitro gauge,
 * large speed readout, pack minimap bar, and callout banners.
 */

import { LAPS_PER_RACE, WORLD_TO_KMH } from './config.js';
import { formatTime } from './physics.js';
import { computeProgress } from './traffic.js';

function drawPanel(ctx, x, y, w, h, border = 'rgba(255, 255, 255, 0.16)') {
  ctx.fillStyle = 'rgba(8, 12, 24, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function renderHud(ctx, world, width, height, muted) {
  const { player, rivals, road, banner } = world;
  const kmh = Math.round(player.speed * WORLD_TO_KMH);
  const displayLap = Math.max(1, Math.min(LAPS_PER_RACE, player.lap));

  ctx.save();

  // --- TOP-LEFT: POSITION & LAP ---
  drawPanel(ctx, 22, 18, 224, 84, 'rgba(66, 242, 255, 0.35)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('POS', 38, 40);
  ctx.fillText('LAP', 142, 40);

  ctx.font = '900 italic 42px system-ui, sans-serif';
  ctx.fillStyle = player.position === 1 ? '#ffcf48' : '#ffffff';
  ctx.fillText(`${player.position}/8`, 38, 84);

  ctx.fillStyle = '#42f2ff';
  ctx.fillText(`${displayLap}/${LAPS_PER_RACE}`, 142, 84);

  // --- TOP-CENTER: TIMERS ---
  const timerW = 340;
  const timerX = width * 0.5 - timerW * 0.5;
  drawPanel(ctx, timerX, 18, timerW, 74);
  ctx.textAlign = 'center';

  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText('RACE TIME', timerX + 68, 37);
  ctx.fillText('LAP TIME', timerX + 174, 37);
  ctx.fillText('BEST LAP', timerX + 278, 37);

  ctx.font = '900 italic 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(formatTime(world.raceTime), timerX + 68, 66);
  ctx.fillStyle = '#46f59b';
  ctx.fillText(formatTime(player.lapTime), timerX + 174, 66);
  ctx.fillStyle = '#ffcf48';
  ctx.fillText(formatTime(player.bestLapTime ?? player.lastLapTime), timerX + 278, 66);

  // --- TOP-RIGHT: PACK BAR + MUTE STATUS ---
  const packW = 248;
  const packX = width - packW - 22;
  drawPanel(ctx, packX, 18, packW, 74);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText(world.track.name, packX + 14, 37);

  ctx.textAlign = 'right';
  ctx.fillStyle = muted ? '#ff6b81' : '#9eb1d8';
  ctx.fillText(muted ? '[M] MUTED' : '[M] SOUND', packX + packW - 14, 37);

  // Pack progress strip across total 3-lap race distance
  const barX = packX + 14;
  const barW = packW - 28;
  const barY = 58;
  const totalDist = road.trackLength * LAPS_PER_RACE;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(barX, barY, barW, 5);

  for (const r of rivals) {
    const p = Math.max(0, Math.min(1, r.progress / totalDist));
    ctx.fillStyle = r.colors.body;
    ctx.beginPath();
    ctx.arc(barX + p * barW, barY + 2.5, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const playerP = Math.max(0, Math.min(1, computeProgress(player.lap, player.z, road.trackLength) / totalDist));
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(barX + playerP * barW, barY + 2.5, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffcf48';
  ctx.lineWidth = 2;
  ctx.stroke();

  // --- BOTTOM-LEFT: DRIFT SCORE & NITRO GAUGE ---
  drawPanel(ctx, 22, height - 134, 274, 114, player.isDrifting ? '#ffcf48' : 'rgba(255, 255, 255, 0.16)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('DRIFT SCORE', 38, height - 110);

  ctx.font = '900 italic 26px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(Math.round(player.totalDriftScore).toLocaleString(), 38, height - 80);

  if (player.isDrifting || player.activeDriftScore > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffcf48';
    ctx.font = '900 italic 20px system-ui, sans-serif';
    ctx.fillText(`+${Math.round(player.activeDriftScore)} DRIFT`, 280, height - 80);
    ctx.textAlign = 'left';
  }

  // Nitro tank gauge
  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.fillText(player.nitroActive ? 'NITRO BOOSTING!' : 'NITRO  [SHIFT]', 38, height - 54);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#42f2ff';
  ctx.fillText(`${Math.round(player.nitro)}%`, 280, height - 54);

  const nBarX = 38;
  const nBarY = height - 45;
  const nBarW = 242;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.roundRect(nBarX, nBarY, nBarW, 14, 6);
  ctx.fill();

  const nGrad = ctx.createLinearGradient(nBarX, nBarY, nBarX + nBarW, nBarY);
  nGrad.addColorStop(0, '#14a6ff');
  nGrad.addColorStop(1, player.nitroActive ? '#ffffff' : '#42f2ff');
  ctx.fillStyle = nGrad;
  const fillW = Math.max(0, (nBarW * player.nitro) / 100);
  if (fillW > 2) {
    ctx.beginPath();
    ctx.roundRect(nBarX, nBarY, fillW, 14, 6);
    ctx.fill();
  }

  // --- BOTTOM-RIGHT: BIG SPEED READOUT ---
  drawPanel(
    ctx,
    width - 266,
    height - 134,
    244,
    114,
    player.nitroActive ? '#42f2ff' : 'rgba(255, 255, 255, 0.16)',
  );

  // Speed bar arc / segmented tachometer
  const speedNorm = Math.min(1.15, player.speed / player.carSpec.topSpeed);
  const segCount = 14;
  const activeSegs = Math.round(speedNorm * 12);
  for (let s = 0; s < segCount; s++) {
    const sx = width - 248 + s * 15;
    const sy = height - 114;
    ctx.fillStyle =
      s < activeSegs
        ? s >= 11
          ? '#ff4757'
          : s >= 8
            ? '#ffcf48'
            : '#42f2ff'
        : 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(sx, sy, 11, 8);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = player.nitroActive ? '#42f2ff' : '#ffffff';
  ctx.font = '900 italic 66px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, width - 92, height - 42);

  ctx.fillStyle = '#8fa3cc';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('KM/H', width - 38, height - 46);

  // --- CENTER-TOP CALLOUT BANNER (NEAR MISS, DRIFT, LAP, NITRO) ---
  if (banner) {
    const alpha = Math.min(1, banner.timer / 0.25);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = '900 italic 44px system-ui, sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(4, 6, 16, 0.88)';
    ctx.strokeText(banner.text, width * 0.5, 148);
    ctx.fillStyle = banner.color;
    ctx.fillText(banner.text, width * 0.5, 148);

    if (banner.subtext) {
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.strokeText(banner.subtext, width * 0.5, 180);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(banner.subtext, width * 0.5, 180);
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}
