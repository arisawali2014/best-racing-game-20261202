/**
 * Player car physics: acceleration, steering, centrifugal drift, mini-boost, nitro,
 * off-road penalties, collisions, near-misses, particles, and lap timing.
 */

import {
  CARS,
  LAPS_PER_RACE,
  PHYSICS,
  RUMBLE_MULTIPLIER,
  SCORING,
  SEGMENT_LENGTH,
  TRACKS,
  WORLD_TO_KMH,
} from './config.js';
import { mulberry32 } from './random.js';
import { buildRoad, findSegment } from './road.js';
import { computePosition, createRivals, createTraffic, updateField } from './traffic.js';

export function createPlayer(carSpec, trackLength) {
  return {
    carSpec,
    x: 0,
    z: trackLength - 1350, // Grid P8 behind the 7 rivals and start/finish line
    speed: 0,
    steerInput: 0,
    steerVisual: 0,
    brakeSquash: 0,
    isBraking: false,
    isDrifting: false,
    driftDir: 0,
    driftTime: 0,
    driftAngle: 0,
    activeDriftScore: 0,
    totalDriftScore: 0,
    miniBoostTimer: 0,
    nitro: PHYSICS.nitroStartAmount,
    nitroActive: false,
    crashTimer: 0,
    crashSpin: 0,
    invulnTimer: 0,
    shakeTimer: 0,
    lap: 0,
    passedHalfway: false,
    lapTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    finishTime: 0,
    finished: false,
    nearMissCount: 0,
    topSpeedKmh: 0,
    position: 8,
  };
}

/** Spawns a smoke, dust, or spark particle in normalized screen-relative car space. */
export function spawnParticle(world, kind, x, yOffset, vx, vy, size, life, color) {
  if (world.particles.length >= 160) {
    world.particles.shift();
  }
  world.particles.push({
    kind,
    x,
    yOffset,
    vx,
    vy,
    size,
    life,
    maxLife: life,
    color,
  });
}

function addBanner(world, text, subtext, color, duration = 1.35) {
  world.banner = { text, subtext, color, timer: duration, maxTimer: duration };
}

function triggerCrash(world, events, dropRatio = 0.28) {
  const { player } = world;
  player.crashTimer = PHYSICS.crashDuration;
  player.invulnTimer = PHYSICS.invulnDuration;
  player.shakeTimer = 0.45;
  player.speed *= dropRatio;
  player.isDrifting = false;
  player.activeDriftScore = 0;
  player.driftTime = 0;
  player.driftAngle = 0;
  player.nitroActive = false;
  player.miniBoostTimer = 0;
  events.crash = true;

  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const mag = 120 + (i % 4) * 65;
    spawnParticle(
      world,
      'spark',
      player.x,
      0.15,
      Math.cos(angle) * mag,
      Math.sin(angle) * mag - 80,
      4 + (i % 3) * 2,
      0.42,
      i % 2 === 0 ? '#ffd84d' : '#ff6b2b',
    );
  }
  addBanner(world, 'CRASH!', 'SPEED LOST', '#ff4757', 1.1);
}

/**
 * Advances the race simulation by one fixed dt step.
 * Returns sound event flags for audio.js.
 */
export function stepPlayerPhysics(world, controls, dt) {
  const { player, road, track, rivals, traffic } = world;
  const { segments, trackLength, pickups } = road;
  const spec = player.carSpec;
  const events = {
    crash: false,
    nitroStart: false,
    nearMiss: false,
    pickup: false,
    boostRelease: false,
    lapComplete: false,
    raceFinish: false,
  };

  // Update pickup respawn cooldowns
  for (const p of pickups) {
    if (p.cooldown > 0) p.cooldown = Math.max(0, p.cooldown - dt);
  }

  // Update particle lifetimes
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.yOffset += pt.vy * dt;
    if (pt.life <= 0) {
      world.particles.splice(i, 1);
    }
  }

  if (world.banner) {
    world.banner.timer -= dt;
    if (world.banner.timer <= 0) world.banner = null;
  }

  // Timers
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.shakeTimer > 0) player.shakeTimer = Math.max(0, player.shakeTimer - dt);
  if (player.miniBoostTimer > 0) player.miniBoostTimer = Math.max(0, player.miniBoostTimer - dt);

  world.raceTime += dt;
  if (player.lap >= 1 && !player.finished) {
    player.lapTime += dt;
  }

  const baseSeg = findSegment(segments, player.z);
  const speedRatio = player.speed / spec.topSpeed;

  // Crash spin recovery state
  if (player.crashTimer > 0) {
    player.crashTimer = Math.max(0, player.crashTimer - dt);
    player.crashSpin += dt * 11.5;
    player.speed = Math.max(0, player.speed - 2800 * dt);
    player.z += player.speed * dt;
    if (player.z >= trackLength) {
      player.z -= trackLength;
      player.lap += 1;
    }
    player.position = computePosition(player, rivals, trackLength);
    return events;
  }
  player.crashSpin = 0;

  // Nitro activation
  const wantNitro = controls.nitro && player.nitro > 1 && player.speed > 1200;
  if (wantNitro && !player.nitroActive) {
    events.nitroStart = true;
    addBanner(world, 'NITRO!', 'MAXIMUM BOOST', '#3bf0ff', 0.85);
  }
  player.nitroActive = wantNitro;
  if (player.nitroActive) {
    player.nitro = Math.max(0, player.nitro - PHYSICS.nitroDrainPerSec * dt);
  }

  // Max speed and acceleration modifiers
  let maxSpeed = spec.topSpeed;
  let accel = spec.accel;
  if (player.nitroActive) {
    maxSpeed *= PHYSICS.nitroSpeedMultiplier;
    accel *= PHYSICS.nitroAccelMultiplier;
  } else if (player.miniBoostTimer > 0) {
    maxSpeed *= PHYSICS.miniBoostMultiplier;
    accel *= 1.28;
  }

  // Throttle / brake / coast
  player.isBraking = controls.brake && player.speed > 200;
  if (player.nitroActive || controls.throttle) {
    const lowEndCurve = 1.0 - 0.35 * Math.min(1, player.speed / maxSpeed);
    player.speed += accel * lowEndCurve * dt;
  } else if (controls.brake) {
    player.speed -= PHYSICS.brakeDecel * dt;
  } else {
    player.speed -= PHYSICS.coastDecel * dt;
  }

  // Drifting via Space handbrake while steering at speed
  const canDrift =
    controls.handbrake &&
    speedRatio > PHYSICS.driftMinSpeedRatio &&
    (Math.abs(controls.steer) > 0.1 || player.isDrifting);

  if (canDrift) {
    if (!player.isDrifting) {
      player.isDrifting = true;
      player.driftDir = controls.steer !== 0 ? Math.sign(controls.steer) : Math.sign(baseSeg.curve) || 1;
      player.driftTime = 0;
    } else if (controls.steer !== 0 && Math.sign(controls.steer) !== player.driftDir && player.driftTime < 0.25) {
      player.driftDir = Math.sign(controls.steer);
    }
    player.driftTime += dt;
    // Smoothly increase visible slip angle
    const targetSlip = player.driftDir * (0.48 + 0.28 * Math.min(1, player.driftTime * 2.2));
    player.driftAngle += (targetSlip - player.driftAngle) * Math.min(1, dt * 8.5);
    player.speed *= Math.pow(PHYSICS.driftDrag, dt * 60);

    // Accumulate Drift Score continuously while sliding
    const slipBonus = 0.6 + Math.abs(player.driftAngle);
    player.activeDriftScore += SCORING.driftRatePerSec * speedRatio * slipBonus * dt;

    // Emit dual rear tyre smoke particles
    if (Math.random() < 0.85) {
      const smokeTint = track.id === 'neon_city' ? 'rgba(210, 232, 255, 0.72)' : 'rgba(238, 240, 246, 0.78)';
      spawnParticle(
        world,
        'smoke',
        player.x - 0.14,
        0.04,
        -player.driftDir * 0.22 + (Math.random() - 0.5) * 0.16,
        0.35 + Math.random() * 0.25,
        12 + Math.random() * 10,
        0.48,
        smokeTint,
      );
      spawnParticle(
        world,
        'smoke',
        player.x + 0.14,
        0.04,
        -player.driftDir * 0.22 + (Math.random() - 0.5) * 0.16,
        0.35 + Math.random() * 0.25,
        12 + Math.random() * 10,
        0.48,
        smokeTint,
      );
    }
  } else {
    if (player.isDrifting) {
      // Bank drift score and award mini-boost on clean release
      const banked = Math.round(player.activeDriftScore);
      if (banked > 0) {
        player.totalDriftScore += banked;
      }
      if (player.driftTime >= PHYSICS.driftMinDurationForBoost && Math.abs(player.x) <= 1.25) {
        player.miniBoostTimer = PHYSICS.miniBoostDuration;
        player.speed = Math.min(spec.topSpeed * PHYSICS.miniBoostMultiplier, player.speed + 950);
        events.boostRelease = true;
        addBanner(
          world,
          'MINI BOOST!',
          banked >= SCORING.cleanDriftBonusMin ? `CLEAN DRIFT +${banked}` : `+${banked} DRIFT`,
          '#ffd84d',
          1.1,
        );
      }
      player.isDrifting = false;
      player.activeDriftScore = 0;
      player.driftTime = 0;
      player.driftDir = 0;
    }
    player.driftAngle += (0 - player.driftAngle) * Math.min(1, dt * 10);
  }

  // Steering + Centrifugal pull on curves
  const steerAuthority = Math.min(1, speedRatio * 1.45);
  let steerRate = PHYSICS.steerSpeed * spec.handling * steerAuthority;
  let steerDelta = controls.steer * steerRate * dt;
  if (player.isDrifting) {
    const insideBias = controls.steer === 0 ? player.driftDir * 0.55 : controls.steer * 1.15 + player.driftDir * 0.35;
    steerDelta = insideBias * steerRate * PHYSICS.driftSteerBoost * 0.72 * dt;
  }

  const gripResist = player.isDrifting ? 0.72 : spec.grip;
  const centrifugal = (speedRatio * speedRatio) * baseSeg.curve * (PHYSICS.centrifugal / gripResist) * dt;
  player.x += steerDelta - centrifugal;

  // Visual lean and brake squash
  const targetLean = player.isDrifting ? player.driftDir * 0.95 : controls.steer;
  player.steerVisual += (targetLean - player.steerVisual) * Math.min(1, dt * 11);
  const targetSquash = player.isBraking ? 1 : 0;
  player.brakeSquash += (targetSquash - player.brakeSquash) * Math.min(1, dt * 12);

  // Off-road / rumble surface drag & dust particles
  const absX = Math.abs(player.x);
  if (absX > RUMBLE_MULTIPLIER) {
    const offroadCap = spec.topSpeed * PHYSICS.offroadCapRatio;
    if (player.speed > offroadCap && !player.nitroActive) {
      player.speed *= Math.pow(PHYSICS.offroadDrag, dt * 60);
    }
    if (player.speed > 1500 && Math.random() < 0.75) {
      const dustColor = track.id === 'canyon_run' ? 'rgba(218, 134, 78, 0.8)' : 'rgba(180, 165, 132, 0.72)';
      spawnParticle(
        world,
        'dust',
        player.x + (Math.random() - 0.5) * 0.25,
        0.03,
        (Math.random() - 0.5) * 0.4,
        0.4 + Math.random() * 0.3,
        10 + Math.random() * 8,
        0.42,
        dustColor,
      );
    }
  } else if (absX > 1.0 && player.speed > spec.topSpeed * 0.6) {
    player.speed *= Math.pow(PHYSICS.rumbleDrag, dt * 60);
  }

  // Clamp speed and lateral bounds
  player.speed = Math.max(0, Math.min(maxSpeed, player.speed));
  player.x = Math.max(-2.25, Math.min(2.25, player.x));

  // Track top speed
  const kmh = Math.round(player.speed * WORLD_TO_KMH);
  if (kmh > player.topSpeedKmh) player.topSpeedKmh = kmh;

  // Advance Z and track laps / halfway checkpoint
  const prevZ = player.z;
  player.z += player.speed * dt;
  if (player.lap >= 1 && player.z > trackLength * 0.45 && player.z < trackLength * 0.65) {
    player.passedHalfway = true;
  }

  if (player.z >= trackLength) {
    player.z -= trackLength;
    if (player.lap === 0) {
      player.lap = 1;
      player.lapTime = 0;
      player.passedHalfway = false;
    } else if (player.passedHalfway) {
      const completedTime = player.lapTime;
      player.lastLapTime = completedTime;
      if (player.bestLapTime === null || completedTime < player.bestLapTime) {
        player.bestLapTime = completedTime;
      }
      player.lap += 1;
      player.lapTime = 0;
      player.passedHalfway = false;

      if (player.lap > LAPS_PER_RACE) {
        player.finished = true;
        player.finishTime = world.raceTime;
        // Bank any in-progress drift points at finish
        if (player.activeDriftScore > 0) {
          player.totalDriftScore += Math.round(player.activeDriftScore);
          player.activeDriftScore = 0;
        }
        events.raceFinish = true;
      } else {
        events.lapComplete = true;
        addBanner(
          world,
          player.lap === LAPS_PER_RACE ? 'FINAL LAP!' : `LAP ${player.lap}/${LAPS_PER_RACE}`,
          `LAST ${formatTime(completedTime)}`,
          '#ffffff',
          1.5,
        );
      }
    }
  } else if (prevZ < 0) {
    player.z += trackLength;
  }

  // Nitro canister pickups on current or adjacent segment
  const newSeg = findSegment(segments, player.z);
  for (let offset = 0; offset <= 1; offset++) {
    const checkSeg = segments[(newSeg.index + offset) % segments.length];
    if (checkSeg.pickup && checkSeg.pickup.cooldown <= 0) {
      if (Math.abs(player.x - checkSeg.pickup.offset) < 0.30) {
        checkSeg.pickup.cooldown = 10.0;
        player.nitro = Math.min(100, player.nitro + PHYSICS.nitroPickupAmount);
        events.pickup = true;
        addBanner(world, '+NITRO', 'TANK CHARGED', '#46f59b', 0.9);
      }
    }
  }

  // Roadside object collisions (when off-road & not invulnerable)
  if (player.invulnTimer <= 0 && absX > 1.25) {
    for (const prop of newSeg.props) {
      if (prop.kind === 'gantry') continue;
      if (Math.abs(player.x - prop.offset) < 0.24) {
        player.x = Math.sign(player.x) * 1.1;
        triggerCrash(world, events, 0.25);
        break;
      }
    }
  }

  // Traffic and Rival collisions + Near-Miss detection
  const nearbyCars = [...newSeg.cars, ...segments[(newSeg.index + 1) % segments.length].cars];
  for (const other of nearbyCars) {
    const distX = Math.abs(player.x - other.x);
    if (distX < 0.24) {
      if (player.invulnTimer <= 0) {
        if (other.kind === 'traffic') {
          player.x += player.x >= other.x ? 0.24 : -0.24;
          triggerCrash(world, events, 0.26);
          break;
        } else if (player.speed > other.speed + 1200) {
          // Bumping a slower rival from behind knocks speed and triggers sparks
          player.speed = Math.max(other.speed * 0.72, player.speed * 0.62);
          player.shakeTimer = 0.25;
          player.invulnTimer = 0.65;
          events.crash = true;
          addBanner(world, 'BUMP!', 'WATCH THE APEX', '#ff9f43', 0.75);
          break;
        }
      }
    } else if (
      distX >= PHYSICS.nearMissMinDistX &&
      distX <= PHYSICS.nearMissMaxDistX &&
      other.nearMissCooldown <= 0 &&
      kmh >= PHYSICS.nearMissMinKmh &&
      player.speed > other.speed + 900
    ) {
      other.nearMissCooldown = 2.8;
      player.nearMissCount += 1;
      player.totalDriftScore += SCORING.nearMissBonus;
      events.nearMiss = true;
      addBanner(world, 'NEAR MISS!', `+${SCORING.nearMissBonus} PTS`, '#42f2ff', 0.95);
    }
  }

  player.position = computePosition(player, rivals, trackLength);
  return events;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '--:--.--';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function computeGrade(position, totalScore) {
  for (const tier of SCORING.gradeThresholds) {
    if (position <= tier.minPos && totalScore >= tier.minScore) {
      return tier.grade;
    }
  }
  if (position === 1) return 'A';
  if (position <= 3) return 'B';
  if (position <= 6) return 'C';
  return 'D';
}

/** Creates a complete race world with road, rivals, traffic, and player state. */
export function createWorld(trackIndex, carIndex, seed = 1) {
  const track = TRACKS[trackIndex] ?? TRACKS[0];
  const carSpec = CARS[carIndex] ?? CARS[0];
  const rng = mulberry32(seed);
  const road = buildRoad(track, rng);
  const rivals = createRivals(track, road, rng);
  const traffic = createTraffic(track, road, rng);
  const player = createPlayer(carSpec, road.trackLength);

  const world = {
    seed,
    trackIndex,
    carIndex,
    track,
    road,
    rivals,
    traffic,
    player,
    particles: [],
    banner: null,
    raceTime: 0,
    visualTime: 0,
    skyOffset: 0,
  };

  // Populate initial segment buckets so grid cars appear during countdown
  updateField(world, 0);
  return world;
}

/** Advances the entire race world (rivals, traffic, player, sky parallax) by one fixed dt step. */
export function stepWorld(world, controls, dt) {
  world.visualTime += dt;
  const seg = findSegment(world.road.segments, world.player.z);
  const speedRatio = world.player.speed / world.player.carSpec.topSpeed;
  world.skyOffset += seg.curve * speedRatio * 120 * dt;

  updateField(world, dt);
  return stepPlayerPhysics(world, controls, dt);
}
