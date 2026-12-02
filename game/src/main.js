/**
 * Application entry point, fixed-timestep loop (1/60s), screen state machine,
 * localStorage best-lap persistence, and deterministic shot dispatch.
 */

import { createAudio } from './audio.js';
import {
  CARS,
  FIXED_DT,
  STORAGE_KEY,
  TRACKS,
  WORLD_TO_KMH,
} from './config.js';
import { renderHud } from './hud.js';
import { createInput } from './input.js';
import { computeGrade, createWorld, formatTime, stepWorld } from './physics.js';
import {
  renderCountdownOverlay,
  renderPauseOverlay,
  renderResultsScreen,
  renderTitleScreen,
  renderWorldScene,
} from './render.js';
import { findSegment } from './road.js';
import { runShotMode } from './shots.js';

const STATE = {
  TITLE: 'TITLE',
  COUNTDOWN: 'COUNTDOWN',
  RACING: 'RACING',
  PAUSED: 'PAUSED',
  RESULTS: 'RESULTS',
};

function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveRecord(records, trackId, bestLap, totalTime) {
  const prev = records[trackId] ?? {};
  const next = {
    bestLap:
      bestLap && (!prev.bestLap || bestLap < prev.bestLap) ? bestLap : prev.bestLap ?? null,
    bestTotal:
      totalTime && (!prev.bestTotal || totalTime < prev.bestTotal)
        ? totalTime
        : prev.bestTotal ?? null,
  };
  records[trackId] = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function boot() {
  const canvas = document.getElementById('game-canvas');
  const srStatus = document.getElementById('sr-status');
  const ctx = canvas.getContext('2d');

  const params = new URLSearchParams(window.location.search);
  const seedParam = Number.parseInt(params.get('seed') ?? '1', 10);
  const baseSeed = Number.isFinite(seedParam) ? seedParam : 1;
  const shotMode = params.get('shot');

  const records = loadRecords();

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(640, Math.min(1280, Math.round(rect.width || window.innerWidth || 1280)));
    const h = Math.max(480, Math.min(800, Math.round(rect.height || window.innerHeight || 800)));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  resizeCanvas();

  // Deterministic screenshot path: stage, paint, and exit before starting interactive loop
  if (shotMode) {
    runShotMode(ctx, canvas.width, canvas.height, shotMode, baseSeed, records);
    return;
  }

  window.addEventListener('resize', resizeCanvas);
  const input = createInput(window);
  const audio = createAudio();
  input.onFirstGesture(() => audio.unlock());

  let screenState = STATE.TITLE;
  let trackIndex = 0;
  let carIndex = 0;
  let titlePreviewWorld = createWorld(trackIndex, carIndex, baseSeed);
  let raceWorld = null;
  let countdownTimer = 3.0;
  let lastBeepCount = 4;
  let goBannerTimer = 0;
  let raceGrade = 'B';
  let lastSrMessage = '';

  function announce(msg) {
    if (srStatus && msg !== lastSrMessage) {
      lastSrMessage = msg;
      srStatus.textContent = msg;
    }
  }

  function rebuildTitlePreview() {
    titlePreviewWorld = createWorld(trackIndex, carIndex, baseSeed);
  }

  function startCountdown() {
    raceWorld = createWorld(trackIndex, carIndex, baseSeed);
    countdownTimer = 3.0;
    lastBeepCount = 4;
    goBannerTimer = 0;
    screenState = STATE.COUNTDOWN;
    announce(`Starting ${TRACKS[trackIndex].name} in ${CARS[carIndex].name}. Countdown.`);
  }

  function handleGlobalKeys() {
    if (input.wasPressed('KeyM')) {
      const muted = audio.toggleMute();
      announce(muted ? 'Audio muted.' : 'Audio unmuted.');
    }
  }

  function stepTitle(dt) {
    // Track selection: Up/Down or W/S or 1/2/3
    let trackChanged = false;
    if (input.wasAnyPressed(['ArrowUp', 'KeyW'])) {
      trackIndex = (trackIndex + TRACKS.length - 1) % TRACKS.length;
      trackChanged = true;
    } else if (input.wasAnyPressed(['ArrowDown', 'KeyS'])) {
      trackIndex = (trackIndex + 1) % TRACKS.length;
      trackChanged = true;
    } else if (input.wasPressed('Digit1')) {
      trackIndex = 0;
      trackChanged = true;
    } else if (input.wasPressed('Digit2')) {
      trackIndex = 1;
      trackChanged = true;
    } else if (input.wasPressed('Digit3')) {
      trackIndex = 2;
      trackChanged = true;
    }
    if (trackChanged) {
      rebuildTitlePreview();
      announce(`Selected circuit ${TRACKS[trackIndex].name}.`);
    }

    // Car selection: Left/Right or A/D
    if (input.wasAnyPressed(['ArrowLeft', 'KeyA'])) {
      carIndex = (carIndex + CARS.length - 1) % CARS.length;
      announce(`Selected car ${CARS[carIndex].name}.`);
    } else if (input.wasAnyPressed(['ArrowRight', 'KeyD'])) {
      carIndex = (carIndex + 1) % CARS.length;
      announce(`Selected car ${CARS[carIndex].name}.`);
    }

    // Smoothly glide title preview camera down the selected road
    titlePreviewWorld.visualTime += dt;
    titlePreviewWorld.player.z =
      (titlePreviewWorld.player.z + 4400 * dt) % titlePreviewWorld.road.trackLength;
    const seg = findSegment(titlePreviewWorld.road.segments, titlePreviewWorld.player.z);
    titlePreviewWorld.skyOffset += seg.curve * 55 * dt;

    audio.updateContinuous(false, 0, 0, false);

    if (input.wasAnyPressed(['Enter', 'Space'])) {
      startCountdown();
    }
  }

  function stepCountdown(dt) {
    raceWorld.visualTime += dt;
    const bucket = Math.ceil(countdownTimer);
    if (bucket < lastBeepCount && bucket >= 1) {
      lastBeepCount = bucket;
      audio.playBeep(false);
    }

    countdownTimer -= dt;
    if (countdownTimer <= 0) {
      audio.playBeep(true);
      goBannerTimer = 0.65;
      screenState = STATE.RACING;
      raceWorld.banner = { text: 'GO!', subtext: '3 LAPS TO FINISH', color: '#46f59b', timer: 1.0, maxTimer: 1.0 };
      announce('Go! Race started.');
    }
    audio.updateContinuous(false, 0.15, 0, false);
  }

  function stepRacing(dt) {
    if (input.wasPressed('Escape')) {
      screenState = STATE.PAUSED;
      audio.updateContinuous(false, 0, 0, false);
      announce('Race paused.');
      return;
    }

    if (goBannerTimer > 0) {
      goBannerTimer = Math.max(0, goBannerTimer - dt);
    }

    const controls = input.getDriving();
    const prevLap = raceWorld.player.lap;
    const events = stepWorld(raceWorld, controls, dt);

    if (events.crash) audio.playCrash();
    if (events.nitroStart) audio.playNitro();
    if (events.nearMiss) audio.playNearMiss();
    if (events.pickup) audio.playPickup();
    if (events.boostRelease) audio.playBoostRelease();
    if (events.lapComplete) {
      audio.playLap(false);
      announce(`Lap ${raceWorld.player.lap} of 3.`);
    }

    const { player } = raceWorld;
    if (player.lap !== prevLap && player.lap <= 3 && !events.lapComplete) {
      announce(`Lap ${player.lap} of 3.`);
    }

    const speedRatio = player.speed / player.carSpec.topSpeed;
    const skidAmt = player.isDrifting
      ? Math.min(1, 0.45 + Math.abs(player.driftAngle))
      : Math.abs(player.x) > 1.18 && player.speed > 2000
        ? 0.35
        : 0;
    audio.updateContinuous(true, speedRatio, skidAmt, player.nitroActive);

    if (player.finished || events.raceFinish) {
      audio.playLap(true);
      audio.updateContinuous(false, 0, 0, false);
      raceGrade = computeGrade(player.position, player.totalDriftScore);
      saveRecord(records, raceWorld.track.id, player.bestLapTime, player.finishTime);
      screenState = STATE.RESULTS;
      announce(
        `Finished in position ${player.position}. Total time ${formatTime(player.finishTime)}. Grade ${raceGrade}.`,
      );
    }
  }

  function stepPaused() {
    audio.updateContinuous(false, 0, 0, false);
    if (input.wasAnyPressed(['Escape', 'Enter'])) {
      screenState = STATE.RACING;
      announce('Race resumed.');
    } else if (input.wasPressed('KeyR')) {
      startCountdown();
    } else if (input.wasPressed('KeyQ')) {
      rebuildTitlePreview();
      screenState = STATE.TITLE;
      announce('Returned to title screen.');
    }
  }

  function stepResults(dt) {
    raceWorld.visualTime += dt;
    audio.updateContinuous(false, 0, 0, false);
    if (input.wasPressed('Enter')) {
      startCountdown();
    } else if (input.wasPressed('Escape')) {
      rebuildTitlePreview();
      screenState = STATE.TITLE;
      announce('Returned to title screen.');
    }
  }

  function stepFixed(dt) {
    handleGlobalKeys();
    if (screenState === STATE.TITLE) stepTitle(dt);
    else if (screenState === STATE.COUNTDOWN) stepCountdown(dt);
    else if (screenState === STATE.RACING) stepRacing(dt);
    else if (screenState === STATE.PAUSED) stepPaused();
    else if (screenState === STATE.RESULTS) stepResults(dt);
    input.clearFrame();
  }

  function renderFrame() {
    const w = canvas.width;
    const h = canvas.height;
    if (screenState === STATE.TITLE) {
      renderTitleScreen(ctx, { trackIndex, carIndex }, titlePreviewWorld, w, h, records);
    } else if (screenState === STATE.COUNTDOWN) {
      renderWorldScene(ctx, raceWorld, w, h, true);
      renderHud(ctx, raceWorld, w, h, audio.isMuted());
      renderCountdownOverlay(ctx, countdownTimer, w, h);
    } else if (screenState === STATE.RACING) {
      renderWorldScene(ctx, raceWorld, w, h, true);
      renderHud(ctx, raceWorld, w, h, audio.isMuted());
      if (goBannerTimer > 0) {
        renderCountdownOverlay(ctx, 0, w, h);
      }
    } else if (screenState === STATE.PAUSED) {
      renderWorldScene(ctx, raceWorld, w, h, true);
      renderHud(ctx, raceWorld, w, h, audio.isMuted());
      renderPauseOverlay(ctx, w, h);
    } else if (screenState === STATE.RESULTS) {
      renderResultsScreen(ctx, raceWorld, raceGrade, w, h);
    }
  }

  // Fixed 1/60s simulation loop
  let lastTime = performance.now();
  let accumulator = 0;

  function loop(now) {
    const frameDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accumulator += frameDt;

    while (accumulator >= FIXED_DT) {
      stepFixed(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    renderFrame();
    requestAnimationFrame(loop);
  }

  canvas.focus();
  requestAnimationFrame(loop);
}

boot();
