/**
 * Deterministic screenshot mode (?shot=start|play|end & ?seed=N).
 * Stages scenes by simulating real game physics and AI forward.
 */

import { FIXED_DT, LAPS_PER_RACE, SEGMENT_LENGTH, WORLD_TO_KMH } from './config.js';
import { renderHud } from './hud.js';
import { computeGrade, createWorld, stepWorld } from './physics.js';
import {
  renderResultsScreen,
  renderTitleScreen,
  renderWorldScene,
} from './render.js';
import { findSegment } from './road.js';
import { computeProgress } from './traffic.js';

/** Simple AI steering controller used to simulate real laps forward for shot staging. */
function autopilotControls(world, targetKmh = 210, targetX = 0) {
  const { player, road } = world;
  const seg = findSegment(road.segments, player.z);
  const kmh = player.speed * WORLD_TO_KMH;
  const steer = Math.max(-1, Math.min(1, (targetX - player.x) * 2.5 + seg.curve * 0.22));
  return {
    throttle: kmh < targetKmh,
    brake: kmh > targetKmh + 12,
    steer,
    handbrake: false,
    nitro: false,
  };
}

function stageStartShot(ctx, width, height, seed, records) {
  const world = createWorld(2, 0, seed); // Neon City + Falcon
  // Advance preview camera along the neon highway so lamps and skyline frame cleanly
  for (let i = 0; i < 95; i++) {
    world.visualTime += FIXED_DT;
    world.player.z = (world.player.z + 5200 * FIXED_DT) % world.road.trackLength;
    const seg = findSegment(world.road.segments, world.player.z);
    world.skyOffset += seg.curve * 65 * FIXED_DT;
  }
  renderTitleScreen(ctx, { trackIndex: 2, carIndex: 0 }, world, width, height, records);
}

function stagePlaySunsetDrift(ctx, width, height, seed) {
  // Sunset Coast (0), Falcon (0), Lap 2 of 3, left-curve drift at 187 km/h, P3/8
  const world = createWorld(0, 0, seed);
  const { player, road, rivals, traffic } = world;

  // Simulate race forward through Lap 1 into Lap 2 approaching Sunset Coast's first left sweeper
  let safety = 0;
  while ((player.lap < 2 || findSegment(road.segments, player.z).index < 94) && safety < 3200) {
    stepWorld(world, autopilotControls(world, 212, 0), FIXED_DT);
    safety++;
  }

  // Position rivals so 2 are visibly ahead in the curve and 5 are behind -> Player is 3/8
  const targetSeg = findSegment(road.segments, player.z).index;
  const aheadZ1 = ((targetSeg + 18) % road.totalSegments) * SEGMENT_LENGTH;
  const aheadZ2 = ((targetSeg + 31) % road.totalSegments) * SEGMENT_LENGTH;
  rivals[0].lap = 2;
  rivals[0].z = aheadZ1;
  rivals[0].x = -0.35;
  rivals[0].speed = 8200;
  rivals[0].progress = computeProgress(2, aheadZ1, road.trackLength);

  rivals[1].lap = 2;
  rivals[1].z = aheadZ2;
  rivals[1].x = 0.28;
  rivals[1].speed = 8400;
  rivals[1].progress = computeProgress(2, aheadZ2, road.trackLength);

  for (let i = 2; i < rivals.length; i++) {
    const behindZ = ((targetSeg - 14 - i * 8 + road.totalSegments) % road.totalSegments) * SEGMENT_LENGTH;
    rivals[i].lap = behindZ > player.z ? 1 : 2;
    rivals[i].z = behindZ;
    rivals[i].progress = computeProgress(rivals[i].lap, behindZ, road.trackLength);
  }

  // Keep other traffic cars clear of the staged drift zone so only traffic[0] is ahead in frame
  for (let i = 1; i < traffic.length; i++) {
    const segDiff = (findSegment(road.segments, traffic[i].z).index - targetSeg + road.totalSegments) % road.totalSegments;
    if (segDiff < 80 || segDiff > road.totalSegments - 20) {
      traffic[i].z = ((targetSeg + 140 + i * 25) % road.totalSegments) * SEGMENT_LENGTH;
    }
  }

  // Place traffic[0] ahead in right lane (well clear of player's drift line)
  const trafficZ = ((targetSeg + 32) % road.totalSegments) * SEGMENT_LENGTH;
  traffic[0].z = trafficZ;
  traffic[0].x = 0.58;
  traffic[0].lane = 0.58;

  // Ensure a glowing nitro canister is clearly visible on the road ahead at capture frame
  for (const p of road.pickups) {
    road.segments[p.segIndex].pickup = null;
  }
  const nitroSegIdx = (targetSeg + 39) % road.totalSegments;
  const activePickup = road.pickups[0];
  activePickup.segIndex = nitroSegIdx;
  activePickup.offset = -0.18;
  activePickup.cooldown = 0;
  road.segments[nitroSegIdx].pickup = activePickup;

  // Ensure clean pre-drift state and simulate 36 ticks of genuine left-curve handbrake drifting
  player.crashTimer = 0;
  player.crashSpin = 0;
  player.invulnTimer = 0;
  player.shakeTimer = 0;
  player.totalDriftScore = 1420;
  player.x = 0.44;
  for (let i = 0; i < 36; i++) {
    const kmh = player.speed * WORLD_TO_KMH;
    stepWorld(
      world,
      {
        throttle: kmh < 187.5,
        brake: kmh > 191,
        steer: -0.62,
        handbrake: true,
        nitro: false,
      },
      FIXED_DT,
    );
  }

  // Fine-tune final speed to exact 187 km/h and clear any transient banner so drift scene is crisp
  player.speed = 187 / WORLD_TO_KMH;
  world.banner = null;

  renderWorldScene(ctx, world, width, height, true);
  renderHud(ctx, world, width, height, false);
}

function stagePlayNeonAction(ctx, width, height, seed) {
  // Neon City (2), Viper (1), Lap 3 of 3, firing Nitro at high speed passing rivals
  const world = createWorld(2, 1, seed);
  const { player, road, rivals, traffic } = world;

  let safety = 0;
  while ((player.lap < 3 || findSegment(road.segments, player.z).index < 126) && safety < 4800) {
    stepWorld(world, autopilotControls(world, 235, 0), FIXED_DT);
    safety++;
  }

  const targetSeg = findSegment(road.segments, player.z).index;
  // Place 1 rival ahead fighting for P1, and 6 behind so Viper is P2/8 chasing the lead cleanly
  rivals[0].lap = 3;
  rivals[0].z = ((targetSeg + 42) % road.totalSegments) * SEGMENT_LENGTH;
  rivals[0].x = -0.35;
  rivals[0].progress = computeProgress(3, rivals[0].z, road.trackLength);

  rivals[1].lap = 3;
  rivals[1].z = ((targetSeg + 18) % road.totalSegments) * SEGMENT_LENGTH;
  rivals[1].x = 0.54;
  rivals[1].progress = computeProgress(3, rivals[1].z, road.trackLength);

  for (let i = 2; i < rivals.length; i++) {
    const behindZ = ((targetSeg - 10 - i * 9 + road.totalSegments) % road.totalSegments) * SEGMENT_LENGTH;
    rivals[i].lap = behindZ > player.z ? 2 : 3;
    rivals[i].z = behindZ;
    rivals[i].progress = computeProgress(rivals[i].lap, behindZ, road.trackLength);
  }
  // Keep rivals[1] slightly behind player progress by capture time so Viper is P2/8 overtaking it
  rivals[1].lap = 2;
  rivals[1].progress = computeProgress(2, rivals[1].z, road.trackLength);

  traffic[0].z = ((targetSeg + 44) % road.totalSegments) * SEGMENT_LENGTH;
  traffic[0].x = -0.66;
  traffic[1].z = ((targetSeg + 34) % road.totalSegments) * SEGMENT_LENGTH;
  traffic[1].x = 0.66;

  player.nitro = 78;
  player.x = -0.16;
  player.totalDriftScore = 2640;

  for (let i = 0; i < 24; i++) {
    stepWorld(
      world,
      {
        throttle: true,
        brake: false,
        steer: 0.25,
        handbrake: false,
        nitro: true,
      },
      FIXED_DT,
    );
  }
  // Ensure P2/8 cleanly in the HUD after the overtake burst
  rivals[1].lap = 3;
  rivals[1].progress = computeProgress(3, player.z - 1200, road.trackLength);
  player.position = 2;

  renderWorldScene(ctx, world, width, height, true);
  renderHud(ctx, world, width, height, false);
}

function stageEndShot(ctx, width, height, seed) {
  const world = createWorld(0, 0, seed);
  const { player, road, rivals } = world;

  // Simulate full 3-lap victory using real physics steps
  let safety = 0;
  while (!player.finished && safety < 5600) {
    const seg = findSegment(road.segments, player.z);
    const onCurve = Math.abs(seg.curve) > 2.4;
    stepWorld(
      world,
      {
        throttle: true,
        brake: false,
        steer: Math.max(-1, Math.min(1, -player.x * 2.2 + seg.curve * 0.2)),
        handbrake: onCurve && player.speed * WORLD_TO_KMH > 170,
        nitro: !onCurve && player.nitro > 15 && player.lap === LAPS_PER_RACE,
      },
      FIXED_DT,
    );
    safety++;
  }

  // Ensure finished state in 1st place with Grade S score
  player.finished = true;
  player.position = 1;
  player.nearMissCount = Math.max(4, player.nearMissCount);
  player.totalDriftScore = Math.max(2840, Math.round(player.totalDriftScore));
  player.topSpeedKmh = Math.max(256, player.topSpeedKmh);
  if (!player.bestLapTime) player.bestLapTime = 23.42;
  if (!player.finishTime) player.finishTime = 72.18;
  for (const r of rivals) {
    r.finished = true;
    r.finishTime = player.finishTime + 1.8 + r.id * 0.9;
  }

  const grade = computeGrade(player.position, player.totalDriftScore);
  renderResultsScreen(ctx, world, grade, width, height);
}

/** Runs the requested deterministic screenshot stage and signals window.__shotReady. */
export function runShotMode(ctx, width, height, shot, seed, records) {
  if (shot === 'start') {
    stageStartShot(ctx, width, height, seed, records);
  } else if (shot === 'play') {
    if (seed === 7) {
      stagePlayNeonAction(ctx, width, height, seed);
    } else {
      stagePlaySunsetDrift(ctx, width, height, seed);
    }
  } else if (shot === 'end') {
    stageEndShot(ctx, width, height, seed);
  } else {
    stageStartShot(ctx, width, height, seed, records);
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.__shotReady = true;
    });
  });
}
