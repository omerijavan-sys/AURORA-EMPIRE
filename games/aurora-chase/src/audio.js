// Sounds are synthesised on the device; there are no audio files.
export function createAudio() {
  let ctx = null, master, engine, engineGain, siren, sirenGain, rush, rushGain, noise, muted = false;

  const osc = (type, target) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.connect(target);
    o.start();
    return o;
  };
  const gain = (value, target = master) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(target);
    return g;
  };

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    master = gain(muted ? 0 : 1, ctx.destination);
    engineGain = gain(0);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 620;
    tone.connect(engineGain);
    engine = [osc('sawtooth', tone), osc('square', tone)];
    sirenGain = gain(0);
    siren = osc('triangle', sirenGain);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    rushGain = gain(0);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.connect(rushGain);
    rush = ctx.createBufferSource();
    rush.buffer = noise;
    rush.loop = true;
    rush.connect(band);
    rush.start();
  }

  function blip(freq, length, volume, type = 'square') {
    if (!ctx) return;
    const g = gain(volume), o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + length);
    o.start();
    o.stop(ctx.currentTime + length);
  }

  function thud(volume) {
    if (!ctx) return;
    const g = gain(volume), src = ctx.createBufferSource(), low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 500;
    src.buffer = noise;
    src.connect(low);
    low.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    src.start();
    src.stop(ctx.currentTime + 0.3);
  }

  return {
    start, blip, thud,
    setMuted(value) { muted = value; if (ctx) master.gain.value = value ? 0 : 1; },
    // speed is 0..1, police is how close the nearest police car is (0..1).
    update(active, speed, police, boost, time) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const gear = Math.min(4, Math.floor(speed * 5)), rev = speed * 5 - gear;
      const f = 48 + gear * 14 + rev * 74;
      engine[0].frequency.setTargetAtTime(f, now, 0.05);
      engine[1].frequency.setTargetAtTime(f * 0.5, now, 0.05);
      engineGain.gain.setTargetAtTime(active ? 0.055 + speed * 0.03 : 0, now, 0.08);
      siren.frequency.setTargetAtTime(time % 1 < 0.5 ? 620 : 900, now, 0.06);
      sirenGain.gain.setTargetAtTime(active ? police * 0.07 : 0, now, 0.1);
      rushGain.gain.setTargetAtTime(active && boost ? 0.12 : 0, now, 0.08);
    },
  };
}
