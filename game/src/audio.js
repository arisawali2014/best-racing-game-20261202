/**
 * Procedural WebAudio synthesizer: engine hum, skid noise, SFX, and race bassline loop.
 */

const BASS_PATTERN = [
  55, 55, 82.41, 55, 65.41, 55, 73.42, 82.41,
  55, 55, 82.41, 55, 98.0, 82.41, 73.42, 65.41,
  49, 49, 73.42, 49, 61.74, 49, 65.41, 73.42,
  55, 55, 82.41, 98.0, 110.0, 98.0, 82.41, 73.42,
];

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineSub = null;
  let engineFilter = null;
  let engineGain = null;
  let skidGain = null;
  let skidFilter = null;
  let noiseBuffer = null;
  let muted = false;
  let musicStep = 0;
  let nextNoteTime = 0;
  let musicActive = false;

  function ensureContext() {
    if (ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
    } catch {
      return false;
    }

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.42;
    master.connect(ctx.destination);

    // Pre-generate 1.5s white noise buffer for skid, nitro, and crash SFX.
    const length = Math.floor(ctx.sampleRate * 1.5);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous engine hum (sawtooth + triangle sub -> lowpass -> gain)
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;

    engineSub = ctx.createOscillator();
    engineSub.type = 'triangle';
    engineSub.frequency.value = 27.5;

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 3.2;

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    engineOsc.connect(engineFilter);
    engineSub.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineSub.start();

    // Continuous tyre skid loop
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = noiseBuffer;
    skidSrc.loop = true;

    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1450;
    skidFilter.Q.value = 4.5;

    skidGain = ctx.createGain();
    skidGain.gain.value = 0;

    skidSrc.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(master);
    skidSrc.start();

    return true;
  }

  function unlock() {
    if (!ensureContext()) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.03);
    }
  }

  function toggleMute() {
    setMuted(!muted);
    return muted;
  }

  function scheduleBassNote(freq, time, dur, stepIdx) {
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(stepIdx % 4 === 0 ? 780 : 480, time);
    filter.frequency.exponentialRampToValueAtTime(170, time + dur);
    filter.Q.value = 3.0;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.16, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.02);

    // Subtle kick pulse on quarter beats
    if (stepIdx % 4 === 0) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(118, time);
      kick.frequency.exponentialRampToValueAtTime(42, time + 0.09);
      kGain.gain.setValueAtTime(0.24, time);
      kGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      kick.connect(kGain);
      kGain.connect(master);
      kick.start(time);
      kick.stop(time + 0.12);
    }
  }

  function updateContinuous(racingActive, speedRatio, skidAmount, nitroActive) {
    if (!ctx || !engineGain || !skidGain) return;
    const now = ctx.currentTime;

    if (!racingActive) {
      engineGain.gain.setTargetAtTime(0, now, 0.06);
      skidGain.gain.setTargetAtTime(0, now, 0.05);
      musicActive = false;
      return;
    }

    // Simulated 5-gear RPM sawtooth curve so engine climbs and shifts audibly
    const clamped = Math.max(0, Math.min(1.25, speedRatio));
    const gearPos = (clamped * 4.2) % 1;
    const rpm = 0.25 + 0.55 * gearPos + 0.35 * clamped + (nitroActive ? 0.22 : 0);
    const freq = 48 + rpm * 98;

    engineOsc.frequency.setTargetAtTime(freq, now, 0.03);
    engineSub.frequency.setTargetAtTime(freq * 0.5, now, 0.03);
    engineFilter.frequency.setTargetAtTime(220 + rpm * 680 + (nitroActive ? 350 : 0), now, 0.04);
    engineGain.gain.setTargetAtTime(0.11 + clamped * 0.07, now, 0.05);

    const skidLevel = Math.max(0, Math.min(1, skidAmount));
    skidGain.gain.setTargetAtTime(skidLevel * 0.14, now, 0.03);
    skidFilter.frequency.setTargetAtTime(1150 + skidLevel * 550, now, 0.04);

    // Driving 142 BPM 16th-note synth bassline loop
    if (!musicActive) {
      musicActive = true;
      nextNoteTime = now + 0.04;
    }
    const stepDur = 60 / 142 / 4;
    while (nextNoteTime < now + 0.14) {
      const note = BASS_PATTERN[musicStep % BASS_PATTERN.length];
      scheduleBassNote(note, nextNoteTime, stepDur * 0.85, musicStep);
      nextNoteTime += stepDur;
      musicStep++;
    }
  }

  function playBeep(isGo) {
    if (!ensureContext() || muted) return;
    const now = ctx.currentTime;
    const freqs = isGo ? [523.25, 659.25, 783.99] : [392];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isGo ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(isGo ? 0.15 : 0.2, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.18));
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + (isGo ? 0.38 : 0.2));
    }
  }

  function playNitro() {
    if (!ensureContext() || muted || !noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.35);
    filter.Q.value = 2.0;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + 0.5);
  }

  function playCrash() {
    if (!ensureContext() || muted || !noiseBuffer) return;
    const now = ctx.currentTime;
    // Low thud
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(135, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    tGain.gain.setValueAtTime(0.42, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    thud.connect(tGain);
    tGain.connect(master);
    thud.start(now);
    thud.stop(now + 0.34);

    // Metallic crunch
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.35);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(master);
    noise.start(now);
    noise.stop(now + 0.38);
  }

  function playNearMiss() {
    if (!ensureContext() || muted || !noiseBuffer) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  function playPickup() {
    if (!ensureContext() || muted) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  function playBoostRelease() {
    if (!ensureContext() || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  function playLap(isFinish) {
    if (!ensureContext() || muted) return;
    const now = ctx.currentTime;
    const notes = isFinish
      ? [523.25, 659.25, 783.99, 1046.5]
      : [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + i * 0.075;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  return {
    unlock,
    isMuted: () => muted,
    setMuted,
    toggleMute,
    updateContinuous,
    playBeep,
    playNitro,
    playCrash,
    playNearMiss,
    playPickup,
    playBoostRelease,
    playLap,
  };
}
