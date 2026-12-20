// All sound is synthesised with WebAudio: a puttering radial engine whose
// note follows the throttle, slipstream wind, a chime for a clean ring, a
// soft thud for arrivals that were not. Nothing starts until the pilot's
// first click or keypress, and M silences the lot.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let stallBeepAt = 0;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus a putter LFO.
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 28;
    const putter = ctx.createOscillator();
    putter.type = 'sine';
    putter.frequency.value = 11;
    const putterGain = ctx.createGain();
    putterGain.gain.value = 0.35;
    putter.connect(putterGain);
    putterGain.connect(engineGain.gain);
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();
    putter.start();

    // Wind: looped filtered noise, louder with airspeed.
    const noiseLength = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noise.start();
    return true;
  }

  // Called every frame while flying; cheap parameter ramps only.
  function updateFlight(throttle, speed, airborne, time) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = 42 + throttle * 88 + speed * 0.22;
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
    engineGain.gain.setTargetAtTime(airborne || throttle > 0.02 ? 0.045 + throttle * 0.075 : 0.012, t, 0.12);
    windGain.gain.setTargetAtTime(Math.min(0.16, speed * speed * 0.000016), t, 0.15);
    windFilter.frequency.setTargetAtTime(420 + speed * 11, t, 0.2);
    if (time < stallBeepAt) return;
  }

  function tone(freq, start, duration, gain, type = 'sine') {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  return {
    get muted() {
      return muted;
    },
    start: ensureStarted,
    updateFlight,
    toggleMute() {
      muted = !muted;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
      return muted;
    },
    chime(quality) {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(880, t, 0.5, 0.12);
      tone(1318, t + 0.09, 0.6, 0.1);
      if (quality > 0.75) tone(1760, t + 0.18, 0.8, 0.09);
    },
    dropWhistle() {
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.7);
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.8);
    },
    thud(strength) {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(58, t, 0.35, Math.min(0.4, 0.12 + strength * 0.2), 'sine');
      tone(96, t, 0.2, 0.1, 'triangle');
    },
    stallWarning(time) {
      if (!ctx || time < stallBeepAt) return;
      stallBeepAt = time + 0.85;
      tone(1240, ctx.currentTime, 0.16, 0.055, 'square');
    },
    fanfare() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.14, 0.7, 0.1, 'triangle'));
    },
  };
}
