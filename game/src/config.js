/**
 * Core game constants, tracks, cars, physics tuning, and scoring tables.
 */

export const STORAGE_KEY = 'apex_drift_gp_records_v1';

export const FIXED_DT = 1 / 60;
export const LAPS_PER_RACE = 3;

export const SEGMENT_LENGTH = 200;
export const ROAD_HALF_WIDTH = 1000;
export const RUMBLE_MULTIPLIER = 1.18;
export const CAMERA_HEIGHT = 1000;
export const BASE_FOV_DEG = 100;
export const DRAW_DISTANCE = 220;

export const WORLD_TO_KMH = 245 / 11200; // Falcon top speed 11200 -> 245 km/h

export const PHYSICS = {
  centrifugal: 0.31,
  offroadDrag: 0.968,
  offroadCapRatio: 0.44,
  rumbleDrag: 0.992,
  brakeDecel: 12200,
  coastDecel: 2600,
  steerSpeed: 2.35,
  driftSteerBoost: 1.48,
  driftDrag: 0.9965,
  driftMinSpeedRatio: 0.34,
  driftMinDurationForBoost: 0.42,
  miniBoostDuration: 0.95,
  miniBoostMultiplier: 1.13,
  nitroDrainPerSec: 36,
  nitroPickupAmount: 42,
  nitroStartAmount: 45,
  nitroSpeedMultiplier: 1.22,
  nitroAccelMultiplier: 1.55,
  crashDuration: 1.05,
  invulnDuration: 1.8,
  nearMissMaxDistX: 0.42,
  nearMissMinDistX: 0.23,
  nearMissMinKmh: 125,
};

export const SCORING = {
  driftRatePerSec: 280,
  nearMissBonus: 250,
  cleanDriftBonusMin: 120,
  gradeThresholds: [
    { grade: 'S', minPos: 1, minScore: 2200 },
    { grade: 'A', minPos: 2, minScore: 1500 },
    { grade: 'B', minPos: 4, minScore: 900 },
    { grade: 'C', minPos: 6, minScore: 400 },
  ],
};

/** Selectable player cars with angle-consistent vector profiles and stats. */
export const CARS = [
  {
    id: 'falcon',
    name: 'FALCON',
    subtitle: 'APEX GT-R',
    summary: 'Balanced cornering and top-end pace',
    topSpeed: 11200, // 245 km/h
    accel: 6400,
    handling: 1.0,
    grip: 1.0,
    driftControl: 1.0,
    stats: { speed: 78, accel: 76, grip: 80 },
    colors: {
      body: '#e52b38',
      bodyShade: '#941420',
      stripe: '#f4f6fb',
      glass: '#1a2336',
      trim: '#1d212b',
      accent: '#ffcf48',
      tail: '#ff3844',
    },
  },
  {
    id: 'viper',
    name: 'VIPER',
    subtitle: 'STRATOS V12',
    summary: 'Highest top speed, wide drift arcs',
    topSpeed: 12250, // 268 km/h
    accel: 5150,
    handling: 0.88,
    grip: 0.86,
    driftControl: 0.90,
    stats: { speed: 96, accel: 60, grip: 68 },
    colors: {
      body: '#1e6eff',
      bodyShade: '#0d3b99',
      stripe: '#42f2ff',
      glass: '#111a2e',
      trim: '#161b26',
      accent: '#42f2ff',
      tail: '#ff2b5e',
    },
  },
  {
    id: 'rhino',
    name: 'RHINO',
    subtitle: 'TARMAC RS',
    summary: 'Explosive launch and razor grip',
    topSpeed: 10520, // 230 km/h
    accel: 7900,
    handling: 1.15,
    grip: 1.18,
    driftControl: 1.12,
    stats: { speed: 68, accel: 96, grip: 94 },
    colors: {
      body: '#f2b718',
      bodyShade: '#9e6b05',
      stripe: '#232833',
      glass: '#1a212c',
      trim: '#1b1f27',
      accent: '#7bf542',
      tail: '#ff4824',
    },
  },
];

/** Rival livery palettes and names (7 rivals per race). */
export const RIVAL_ROSTER = [
  { name: 'K. SATO', body: '#ff6b2b', shade: '#9c360b', stripe: '#fff2d6', speedFactor: 0.985 },
  { name: 'M. VEGA', body: '#27d980', shade: '#107542', stripe: '#e9fff4', speedFactor: 0.965 },
  { name: 'L. ROSSI', body: '#d63aff', shade: '#741694', stripe: '#f8e6ff', speedFactor: 0.95 },
  { name: 'E. CHEN', body: '#00c8e8', shade: '#096a82', stripe: '#ffffff', speedFactor: 0.935 },
  { name: 'T. BERG', body: '#f0e435', shade: '#91870e', stripe: '#22262e', speedFactor: 0.915 },
  { name: 'A. KANE', body: '#ff3b7f', shade: '#961243', stripe: '#ffe5ef', speedFactor: 0.895 },
  { name: 'D. CRUZ', body: '#8e9bb0', shade: '#4c5669', stripe: '#ff5238', speedFactor: 0.875 },
];

/** Traffic car color sets (distinct muted civilian tones). */
export const TRAFFIC_STYLES = [
  { body: '#d8dde8', shade: '#8d96a8', roof: '#c4cad6', type: 'sedan' },
  { body: '#4f6d8a', shade: '#2f455c', roof: '#425e78', type: 'van' },
  { body: '#8f473e', shade: '#592721', roof: '#7c3a32', type: 'sedan' },
  { body: '#5a7859', shade: '#364a35', roof: '#4e694d', type: 'coupe' },
  { body: '#a89668', shade: '#6b5e3c', roof: '#948358', type: 'van' },
];

/** Three original circuits with distinct palettes, scenery, and segment plans. */
export const TRACKS = [
  {
    id: 'sunset_coast',
    name: 'SUNSET COAST',
    subtitle: 'PALM BOULEVARD',
    character: 'Sweeping ocean curves & gentle crests',
    lanes: 2,
    sky: ['#1b1035', '#6e2352', '#d94d3b', '#ffa84c'],
    sunColor: '#ffd466',
    horizonGlow: 'rgba(255, 165, 72, 0.45)',
    parallax: {
      far: '#381947',
      mid: '#52224a',
      water: '#242952',
      waterGlint: '#ff964f',
    },
    road: {
      lightRoad: '#383846',
      darkRoad: '#30303c',
      lightGrass: '#2b5e42',
      darkGrass: '#224d36',
      lightRumble: '#f24438',
      darkRumble: '#f5f5f5',
      lane: '#ffe8a3',
    },
    propTypes: ['palm', 'palm', 'sign', 'palm'],
    signLabels: ['COAST GP', 'SUNSET', 'DRIFT', 'APEX'],
    trafficCount: 12,
    nitroCount: 6,
    // Total ~1040 segments
    plan: [
      { type: 'straight', len: 80 },
      { type: 'curve', enter: 20, hold: 50, exit: 20, curve: -2.6, hill: 1200 },
      { type: 'straight', len: 50, hill: -600 },
      { type: 'curve', enter: 22, hold: 56, exit: 22, curve: 3.1, hill: -600 },
      { type: 'hill', enter: 35, hold: 25, exit: 35, hill: 2200 },
      { type: 'curve', enter: 24, hold: 64, exit: 24, curve: -3.2, hill: -1200 },
      { type: 'straight', len: 65, hill: -1000 },
      { type: 'sCurve', enter: 20, hold: 35, exit: 20, curve: 2.8, hill: 900 },
      { type: 'curve', enter: 20, hold: 55, exit: 20, curve: -2.9, hill: -900 },
      { type: 'straight', len: 70 },
      { type: 'curve', enter: 25, hold: 60, exit: 25, curve: 3.4, hill: 1100 },
      { type: 'straight', len: 85, hill: -1100 },
    ],
  },
  {
    id: 'canyon_run',
    name: 'CANYON RUN',
    subtitle: 'RED MESA SWITCHBACKS',
    character: 'Tight hairpins & steep desert climbs',
    lanes: 2,
    sky: ['#164473', '#4982ad', '#c9a071', '#edc88e'],
    sunColor: '#fff0bd',
    horizonGlow: 'rgba(240, 184, 110, 0.35)',
    parallax: {
      far: '#8f4734',
      mid: '#6b2f23',
      water: null,
      waterGlint: null,
    },
    road: {
      lightRoad: '#3d373b',
      darkRoad: '#332e32',
      lightGrass: '#b85c37',
      darkGrass: '#9c492a',
      lightRumble: '#f0b826',
      darkRumble: '#232024',
      lane: '#f2d388',
    },
    propTypes: ['rock', 'cactus', 'rock', 'sign'],
    signLabels: ['MESA', 'HAIRPIN', 'CANYON', 'APEX'],
    trafficCount: 11,
    nitroCount: 6,
    // Total ~1030 segments with sharper switchbacks
    plan: [
      { type: 'straight', len: 65 },
      { type: 'curve', enter: 16, hold: 38, exit: 16, curve: 4.8, hill: 1800 },
      { type: 'straight', len: 38, hill: 600 },
      { type: 'curve', enter: 16, hold: 42, exit: 16, curve: -5.2, hill: -1400 },
      { type: 'hill', enter: 28, hold: 22, exit: 28, hill: -1800 },
      { type: 'curve', enter: 18, hold: 46, exit: 18, curve: 4.6, hill: 1500 },
      { type: 'straight', len: 55, hill: 700 },
      { type: 'curve', enter: 16, hold: 44, exit: 16, curve: -5.4, hill: -1200 },
      { type: 'sCurve', enter: 18, hold: 30, exit: 18, curve: 4.0, hill: 900 },
      { type: 'straight', len: 45, hill: -900 },
      { type: 'curve', enter: 18, hold: 46, exit: 18, curve: -4.4, hill: 1000 },
      { type: 'straight', len: 80, hill: -1200 },
    ],
  },
  {
    id: 'neon_city',
    name: 'NEON CITY',
    subtitle: 'MIDNIGHT EXPRESSWAY',
    character: 'Blistering straights & glowing bends',
    lanes: 3,
    sky: ['#030512', '#0a1336', '#14245c', '#21367a'],
    sunColor: '#3be8ff',
    horizonGlow: 'rgba(60, 210, 255, 0.25)',
    parallax: {
      far: '#0b1433',
      mid: '#121d47',
      water: null,
      waterGlint: null,
    },
    road: {
      lightRoad: '#212536',
      darkRoad: '#1b1e2d',
      lightGrass: '#111629',
      darkGrass: '#0c1020',
      lightRumble: '#2cf2ff',
      darkRumble: '#ff36ab',
      lane: '#4df2ff',
    },
    propTypes: ['lamp', 'sign', 'lamp', 'lamp'],
    signLabels: ['NITRO', 'APEX GP', 'TURBO', 'DRIFT'],
    trafficCount: 14,
    nitroCount: 7,
    // Total ~1100 segments with fast straights
    plan: [
      { type: 'straight', len: 110 },
      { type: 'curve', enter: 22, hold: 56, exit: 22, curve: 3.1, hill: 1000 },
      { type: 'straight', len: 95, hill: -1000 },
      { type: 'curve', enter: 20, hold: 48, exit: 20, curve: -3.6, hill: 1400 },
      { type: 'straight', len: 80, hill: -1400 },
      { type: 'sCurve', enter: 20, hold: 34, exit: 20, curve: -3.3, hill: 800 },
      { type: 'straight', len: 95, hill: -800 },
      { type: 'curve', enter: 22, hold: 58, exit: 22, curve: 3.5, hill: -600 },
      { type: 'straight', len: 110, hill: 600 },
    ],
  },
];
