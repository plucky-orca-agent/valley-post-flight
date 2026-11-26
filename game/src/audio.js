// Synthesised sound, no audio files: a WebAudio engine hum that follows the throttle,
// wind noise that grows with speed, a chime for rings and a thud for landings and strikes.
// Everything is guarded: with no AudioContext (or before the first gesture) it stays silent.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let started = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
    } catch {
      return false;
    }
    return true;
  }

  function startEngine() {
    if (started || !ensure()) return;
    try {
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();

      const length = context.sampleRate;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
      windSource = context.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windGain = context.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      windSource.start();
      started = true;
    } catch {
      started = false;
    }
  }

  /** Call once per frame while flying: throttle 0..1, speed in m/s. */
  function update(throttle, speed, flying) {
    if (!started) return;
    try {
      if (context.state === 'suspended') void context.resume();
      const now = context.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68 + speed * 0.4, now, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.03 + throttle * 0.05 : 0, now, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.max(0, (speed - 18) / 60) * 0.05 : 0, now, 0.15);
      windFilter.frequency.setTargetAtTime(500 + speed * 14, now, 0.1);
    } catch {
      // Sound is garnish: a failed update never stops the game.
    }
  }

  function tone(frequency, startAt, duration, volume, type) {
    if (!ensure()) return;
    try {
      const osc = context.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.value = frequency;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime + startAt);
      gain.gain.linearRampToValueAtTime(volume, context.currentTime + startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + startAt + duration);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(context.currentTime + startAt);
      osc.stop(context.currentTime + startAt + duration + 0.05);
    } catch {
      // Silent is fine.
    }
  }

  return {
    /** Unlock audio on the first gesture, then keep the engine running. */
    unlock() {
      startEngine();
    },
    update,
    /** Two-note chime when a ring is collected. */
    ring() {
      tone(880, 0, 0.25, 0.12, 'sine');
      tone(1318, 0.08, 0.35, 0.1, 'sine');
    },
    /** Low thud for a touchdown or a terrain strike. */
    thud() {
      tone(90, 0, 0.3, 0.22, 'triangle');
      tone(55, 0.05, 0.35, 0.18, 'sine');
    },
    /** Little fanfare when a sortie clears. */
    fanfare() {
      tone(523, 0, 0.22, 0.12, 'sine');
      tone(659, 0.14, 0.22, 0.12, 'sine');
      tone(784, 0.28, 0.4, 0.14, 'sine');
    },
  };
}
