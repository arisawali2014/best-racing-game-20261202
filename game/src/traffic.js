/**
 * Rival AI racers, civilian traffic cruisers, near-miss detection, and standings ranking.
 */

import {
  LAPS_PER_RACE,
  PHYSICS,
  RIVAL_ROSTER,
  SEGMENT_LENGTH,
  TRAFFIC_STYLES,
} from './config.js';
import { randPick, randRange } from './random.js';
import { findSegment } from './road.js';

/** Computes total progress along the 3-lap race (monotonic across start line). */
export function computeProgress(lap, z, trackLength) {
  return (lap - 1) * trackLength + z;
}

/** Spawns the 7 rival cars on the starting grid ahead of the player. */
export function createRivals(track, road, rng) {
  const { trackLength } = road;
  const baseTopSpeed = 10950;
  // Shuffle roster order deterministically for visual variety across seeds
  const palettePool = [...RIVAL_ROSTER];
  for (let i = palettePool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = palettePool[i];
    palettePool[i] = palettePool[j];
    palettePool[j] = tmp;
  }

  return palettePool.map((entry, idx) => {
    const gridRow = Math.floor(idx / 2);
    const gridCol = idx % 2 === 0 ? -0.42 : 0.42;
    const zOffset = 350 + (3 - gridRow) * 260 + (idx % 2) * 90;
    const z = trackLength - zOffset;
    return {
      kind: 'rival',
      id: idx,
      name: entry.name,
      colors: {
        body: entry.body,
        shade: entry.shade,
        stripe: entry.stripe,
      },
      lap: 0,
      z,
      x: gridCol,
      targetX: gridCol,
      speed: 0,
      baseSpeed: baseTopSpeed * entry.speedFactor,
      steerLean: 0,
      nearMissCooldown: 0,
      finished: false,
      finishTime: 0,
      progress: computeProgress(0, z, trackLength),
      shapeVariant: idx % 3,
    };
  });
}

/** Spawns slower civilian traffic cars spaced around the track lanes. */
export function createTraffic(track, road, rng) {
  const { trackLength, totalSegments } = road;
  const count = track.trafficCount;
  const cars = [];
  const laneChoices = track.lanes === 3 ? [-0.66, 0, 0.66] : [-0.48, 0.48];

  for (let i = 0; i < count; i++) {
    const segIdx = Math.floor(((i + 0.5) / count) * (totalSegments - 40)) + 25;
    const z = (segIdx * SEGMENT_LENGTH) % trackLength;
    const lane = randPick(rng, laneChoices);
    const style = randPick(rng, TRAFFIC_STYLES);
    cars.push({
      kind: 'traffic',
      id: i,
      colors: style,
      z,
      x: lane,
      lane,
      speed: randRange(rng, 4200, 5600),
      steerLean: 0,
      nearMissCooldown: 0,
    });
  }
  return cars;
}

/** Updates all rival AI cars, traffic cruisers, and populates segment.cars buckets. */
export function updateField(world, dt) {
  const { road, rivals, traffic, player } = world;
  const { segments, trackLength } = road;

  // Clear previous frame car references
  for (const seg of segments) {
    if (seg.cars.length > 0) seg.cars.length = 0;
  }

  // Update traffic cruisers
  for (const car of traffic) {
    car.z += car.speed * dt;
    if (car.z >= trackLength) car.z -= trackLength;
    if (car.nearMissCooldown > 0) car.nearMissCooldown = Math.max(0, car.nearMissCooldown - dt);

    const seg = findSegment(segments, car.z);
    car.steerLean = seg.curve * 0.08;
    seg.cars.push(car);
  }

  // Update 7 rival racers
  const playerProgress = computeProgress(player.lap, player.z, trackLength);
  for (const rival of rivals) {
    if (rival.nearMissCooldown > 0) {
      rival.nearMissCooldown = Math.max(0, rival.nearMissCooldown - dt);
    }

    // Look ahead 14 segments to judge upcoming corner sharpness
    let maxCurveAhead = 0;
    const baseSeg = findSegment(segments, rival.z);
    for (let look = 1; look <= 16; look++) {
      const ahead = segments[(baseSeg.index + look) % segments.length];
      const absC = Math.abs(ahead.curve);
      if (absC > maxCurveAhead) maxCurveAhead = absC;
    }

    // Slow slightly for sharp corners so rivals brake meaningfully into hairpins
    const cornerPenalty = Math.max(0.64, 1 - maxCurveAhead * 0.062);

    // Mild rubber-banding around player so pack stays lively and close
    const gap = rival.progress - playerProgress;
    let rubber = 1.0;
    if (gap > 16000) rubber = 0.90;
    else if (gap > 7000) rubber = 0.95;
    else if (gap < -14000) rubber = 1.08;
    else if (gap < -6000) rubber = 1.04;

    const desiredSpeed = rival.finished
      ? rival.baseSpeed * 0.55
      : rival.baseSpeed * cornerPenalty * rubber;

    const accelRate = desiredSpeed > rival.speed ? 4600 : 6800;
    if (rival.speed < desiredSpeed) {
      rival.speed = Math.min(desiredSpeed, rival.speed + accelRate * dt);
    } else {
      rival.speed = Math.max(desiredSpeed, rival.speed - accelRate * dt);
    }

    // Lateral racing line + obstacle avoidance against nearby traffic/rivals
    let avoidOffset = baseSeg.curve !== 0 ? Math.sign(baseSeg.curve) * -0.22 : 0;
    for (const other of traffic) {
      let dz = other.z - rival.z;
      if (dz < 0) dz += trackLength;
      if (dz > 0 && dz < 1800 && Math.abs(other.x - rival.x) < 0.52) {
        avoidOffset = other.x > 0 ? -0.62 : 0.62;
        break;
      }
    }
    for (const peer of rivals) {
      if (peer === rival) continue;
      let dz = peer.z - rival.z;
      if (dz < 0) dz += trackLength;
      if (dz > 0 && dz < 900 && Math.abs(peer.x - rival.x) < 0.36) {
        avoidOffset += peer.x > rival.x ? -0.32 : 0.32;
      }
    }

    rival.targetX = Math.max(-0.78, Math.min(0.78, avoidOffset));
    const dx = rival.targetX - rival.x;
    rival.x += Math.max(-1.1 * dt, Math.min(1.1 * dt, dx * 2.4 * dt));
    rival.steerLean = Math.max(-1, Math.min(1, dx * 2.2 + baseSeg.curve * 0.1));

    const prevZ = rival.z;
    rival.z += rival.speed * dt;
    if (rival.z >= trackLength) {
      rival.z -= trackLength;
      rival.lap += 1;
      if (rival.lap > LAPS_PER_RACE && !rival.finished) {
        rival.finished = true;
        rival.finishTime = world.raceTime;
      }
    } else if (prevZ > rival.z) {
      rival.lap += 1;
    }

    rival.progress = computeProgress(rival.lap, rival.z, trackLength);
    const seg = findSegment(segments, rival.z);
    seg.cars.push(rival);
  }
}

/** Computes the player's current race position (1..8) from lap progress. */
export function computePosition(player, rivals, trackLength) {
  const playerProg = computeProgress(player.lap, player.z, trackLength);
  let aheadCount = 0;
  for (const r of rivals) {
    if (r.finished && !player.finished) {
      aheadCount++;
    } else if (!r.finished && player.finished) {
      continue;
    } else if (r.finished && player.finished) {
      if (r.finishTime < player.finishTime) aheadCount++;
    } else if (r.progress > playerProg) {
      aheadCount++;
    }
  }
  return aheadCount + 1;
}
