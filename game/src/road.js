/**
 * Segmented road builder, perspective projection math, and segment lookup.
 */

import {
  ROAD_HALF_WIDTH,
  SEGMENT_LENGTH,
} from './config.js';
import { randPick, randRange } from './random.js';

function easeIn(a, b, t) {
  return a + (b - a) * (t * t);
}

function easeOut(a, b, t) {
  return a + (b - a) * (1 - (1 - t) * (1 - t));
}

function easeInOut(a, b, t) {
  return a + (b - a) * (0.5 - Math.cos(Math.PI * t) * 0.5);
}

/**
 * Builds a closed loop of road segments, roadside props, and nitro pickups for a track.
 */
export function buildRoad(track, rng) {
  const segments = [];
  let lastY = 0;

  function addSegment(curve, y) {
    const n = segments.length;
    const band = Math.floor(n / 3) % 2;
    segments.push({
      index: n,
      p1: {
        world: { x: 0, y: lastY, z: n * SEGMENT_LENGTH },
        camera: { x: 0, y: 0, z: 0 },
        screen: { x: 0, y: 0, w: 0, scale: 0 },
      },
      p2: {
        world: { x: 0, y, z: (n + 1) * SEGMENT_LENGTH },
        camera: { x: 0, y: 0, z: 0 },
        screen: { x: 0, y: 0, w: 0, scale: 0 },
      },
      curve,
      band,
      isFinish: n < 3,
      props: [],
      cars: [],
      pickup: null,
      clip: 0,
    });
    lastY = y;
  }

  function addRoadChunk(enter, hold, exit, curve, hill) {
    const startY = lastY;
    const endY = startY + hill;
    const total = enter + hold + exit;
    for (let n = 0; n < enter; n++) {
      addSegment(
        easeIn(0, curve, n / Math.max(1, enter)),
        easeInOut(startY, endY, n / total),
      );
    }
    for (let n = 0; n < hold; n++) {
      addSegment(
        curve,
        easeInOut(startY, endY, (enter + n) / total),
      );
    }
    for (let n = 0; n < exit; n++) {
      addSegment(
        easeOut(curve, 0, n / Math.max(1, exit)),
        easeInOut(startY, endY, (enter + hold + n) / total),
      );
    }
  }

  for (const step of track.plan) {
    if (step.type === 'straight') {
      addRoadChunk(0, step.len, 0, 0, step.hill ?? 0);
    } else if (step.type === 'hill') {
      addRoadChunk(step.enter, step.hold, step.exit, 0, step.hill ?? 0);
    } else if (step.type === 'curve') {
      addRoadChunk(step.enter, step.hold, step.exit, step.curve, step.hill ?? 0);
    } else if (step.type === 'sCurve') {
      const halfHill = (step.hill ?? 0) * 0.5;
      addRoadChunk(step.enter, step.hold, step.exit, step.curve, halfHill);
      addRoadChunk(step.enter, step.hold, step.exit, -step.curve, halfHill);
    }
  }

  // Smoothly return final elevation back to 0 so the loop closes seamlessly.
  const closeLen = 20;
  if (Math.abs(lastY) > 1 && segments.length > closeLen) {
    const startClose = segments.length - closeLen;
    const offset = lastY;
    for (let i = 0; i < closeLen; i++) {
      const seg = segments[startClose + i];
      const t = (i + 1) / closeLen;
      const adjust = offset * easeInOut(0, 1, t);
      seg.p2.world.y -= adjust;
      if (i > 0) {
        seg.p1.world.y = segments[startClose + i - 1].p2.world.y;
      }
    }
    segments[segments.length - 1].p2.world.y = 0;
  }

  const totalSegments = segments.length;
  const trackLength = totalSegments * SEGMENT_LENGTH;

  // Start/finish gantry at segment 1
  segments[1].props.push({
    kind: 'gantry',
    offset: 0,
    scale: 1,
    label: 'START / FINISH',
  });

  // Populate track-specific roadside props and corner warning chevrons
  for (let i = 6; i < totalSegments - 4; i++) {
    const seg = segments[i];
    const absCurve = Math.abs(seg.curve);

    // Add outer corner chevron signs on sharp curves
    if (absCurve > 2.7 && i % 9 === 0) {
      const outside = seg.curve > 0 ? -1.45 : 1.45;
      seg.props.push({
        kind: 'chevron',
        offset: outside,
        dir: seg.curve > 0 ? 1 : -1,
        scale: 1,
      });
    }

    // Track streetlights or natural scenery rhythmically
    if (track.id === 'neon_city') {
      if (i % 6 === 0) {
        seg.props.push({ kind: 'lamp', offset: -1.32, side: -1, scale: 1 });
        seg.props.push({ kind: 'lamp', offset: 1.32, side: 1, scale: 1 });
      }
      if (i % 34 === 12) {
        const side = rng() < 0.5 ? -1 : 1;
        seg.props.push({
          kind: 'sign',
          offset: side * 1.68,
          label: randPick(rng, track.signLabels),
          accent: rng() < 0.5 ? '#2cf2ff' : '#ff36ab',
          scale: 1.1,
        });
      }
    } else {
      if (i % 5 === 0) {
        const side = i % 10 === 0 ? -1 : 1;
        const dist = randRange(rng, 1.38, 2.55);
        const propKind = randPick(rng, track.propTypes);
        if (propKind === 'sign') {
          seg.props.push({
            kind: 'sign',
            offset: side * 1.55,
            label: randPick(rng, track.signLabels),
            accent: track.road.lightRumble,
            scale: 1.0,
          });
        } else {
          seg.props.push({
            kind: propKind,
            offset: side * dist,
            scale: randRange(rng, 0.85, 1.28),
            variant: Math.floor(rng() * 3),
          });
        }
      }
      // Occasional far silhouette prop on opposite side
      if (i % 13 === 3) {
        const side = rng() < 0.5 ? -1 : 1;
        seg.props.push({
          kind: track.propTypes[0],
          offset: side * randRange(rng, 2.3, 3.6),
          scale: randRange(rng, 0.9, 1.35),
          variant: Math.floor(rng() * 3),
        });
      }
    }
  }

  // Place glowing nitro canisters evenly with slight seeded lane variation
  const pickups = [];
  const spacing = Math.floor((totalSegments - 60) / track.nitroCount);
  for (let k = 0; k < track.nitroCount; k++) {
    const segIdx = 45 + k * spacing + Math.floor(randRange(rng, -8, 9));
    const clampedIdx = ((segIdx % totalSegments) + totalSegments) % totalSegments;
    const laneOffset = randPick(rng, [-0.55, 0, 0.55]);
    const pickup = {
      id: k,
      segIndex: clampedIdx,
      offset: laneOffset,
      cooldown: 0,
    };
    segments[clampedIdx].pickup = pickup;
    pickups.push(pickup);
  }

  return {
    segments,
    totalSegments,
    trackLength,
    pickups,
  };
}

/** Finds the road segment containing world Z (wrapping across lap boundaries). */
export function findSegment(segments, z) {
  const n = segments.length;
  const rawIndex = Math.floor(z / SEGMENT_LENGTH);
  const idx = ((rawIndex % n) + n) % n;
  return segments[idx];
}

/**
 * Projects a segment endpoint from world space into 2D screen space.
 */
export function projectPoint(point, cameraX, cameraY, cameraZ, cameraDepth, width, height) {
  const dx = point.world.x - cameraX;
  const dy = point.world.y - cameraY;
  const dz = point.world.z - cameraZ;
  point.camera.x = dx;
  point.camera.y = dy;
  point.camera.z = dz;

  const safeZ = dz > 1 ? dz : 1;
  const scale = cameraDepth / safeZ;
  point.screen.scale = scale;
  point.screen.x = Math.round(width * 0.5 + scale * dx * width * 0.5);
  point.screen.y = Math.round(height * 0.5 - scale * dy * height * 0.5);
  point.screen.w = Math.round(scale * ROAD_HALF_WIDTH * width * 0.5);
}
