// The yard's sounds, all synthesised with the Web Audio API: thuds and clanks for impacts, a
// crack when wood splits, a ping when a rivet shears, a keg's boom, rocket roar, motor hum and a
// little fanfare for a win. No audio file is loaded. Browsers only allow sound after a click or a
// key press, so the audio graph is built on the first one.

export class WorkshopSounds {
  constructor() {
    this.audio = null;
    this.master = null;
    this.noise = null;
    this.muted = false;
    this.rocket = null;
    this.motor = null;
    this.lastImpactAt = 0;
  }

  /** Build the audio graph. Call from a user gesture; later calls do nothing. */
  unlock() {
    if (this.audio !== null) return;
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (AudioContextClass === undefined) return;
    this.audio = new AudioContextClass();
    this.master = this.audio.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.audio.destination);
    const seconds = 1.5;
    this.noise = this.audio.createBuffer(1, this.audio.sampleRate * seconds, this.audio.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
    this.rocket = this.createNoiseLoop(520, 0.8);
    this.motor = this.createMotorHum();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master !== null) this.master.gain.value = muted ? 0 : 0.5;
  }

  createNoiseLoop(frequency, q) {
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = this.audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    return gain;
  }

  createMotorHum() {
    const oscillator = this.audio.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = 62;
    const filter = this.audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = this.audio.createGain();
    gain.gain.value = 0;
    oscillator.connect(filter).connect(gain).connect(this.master);
    oscillator.start();
    return gain;
  }

  /** A short burst of filtered noise: the body of every knock, crack and boom. */
  playNoiseBurst(frequency, duration, volume, type = 'lowpass') {
    if (this.audio === null) return;
    const now = this.audio.currentTime;
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    const filter = this.audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.25), now + duration);
    const gain = this.audio.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random() * 0.5, duration + 0.05);
  }

  /** A pitched tone that falls or rises: the ring in a clank, the thump under a thud. */
  playTone(from, to, duration, volume, type = 'sine') {
    if (this.audio === null) return;
    const now = this.audio.currentTime;
    const oscillator = this.audio.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
    const gain = this.audio.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  /** Something hit something: `surface` is 'metal', 'earth' or 'wood', `strength` 0 to 1. */
  impact(surface, strength) {
    if (this.audio === null) return;
    const now = this.audio.currentTime;
    if (now - this.lastImpactAt < 0.035) return;
    this.lastImpactAt = now;
    const volume = 0.12 + strength * 0.5;
    if (surface === 'metal') {
      this.playTone(900 + Math.random() * 500, 420, 0.18, volume * 0.35, 'triangle');
      this.playNoiseBurst(3200, 0.07, volume * 0.5, 'bandpass');
    } else if (surface === 'earth') {
      this.playTone(120, 48, 0.16, volume * 0.9);
      this.playNoiseBurst(600, 0.12, volume * 0.45);
    } else {
      this.playTone(260 + Math.random() * 90, 130, 0.09, volume * 0.6, 'triangle');
      this.playNoiseBurst(1500, 0.06, volume * 0.4, 'bandpass');
    }
  }

  /** A joint or a plank giving way. */
  snap(material) {
    if (material === 'metal') {
      this.playTone(1900, 1300, 0.22, 0.22, 'square');
      this.playNoiseBurst(5000, 0.05, 0.3, 'highpass');
    } else if (material === 'rope') {
      this.playTone(520, 180, 0.12, 0.25, 'sawtooth');
    } else {
      this.playNoiseBurst(2400, 0.13, 0.55, 'bandpass');
      this.playTone(340, 90, 0.12, 0.3, 'sawtooth');
    }
  }

  boom() {
    this.playTone(110, 28, 0.7, 0.9);
    this.playNoiseBurst(900, 0.9, 0.9);
    this.playNoiseBurst(4000, 0.18, 0.4, 'highpass');
  }

  pop() {
    this.playNoiseBurst(2600, 0.08, 0.5, 'highpass');
    this.playTone(700, 200, 0.08, 0.3, 'square');
  }

  shatter() {
    for (let i = 0; i < 5; i += 1) this.playTone(2200 + Math.random() * 2600, 1500, 0.2 + Math.random() * 0.2, 0.09, 'triangle');
    this.playNoiseBurst(6000, 0.25, 0.4, 'highpass');
  }

  /** A soft tick for placing a part. */
  place() {
    this.playTone(520, 760, 0.06, 0.18, 'triangle');
  }

  /** A low blip for something the player cannot do. */
  refuse() {
    this.playTone(180, 120, 0.14, 0.22, 'square');
  }

  win() {
    [523, 659, 784, 1047].forEach((frequency, index) => {
      setTimeout(() => this.playTone(frequency, frequency, 0.32, 0.22, 'triangle'), index * 110);
    });
  }

  lose() {
    this.playTone(330, 110, 0.5, 0.25, 'sawtooth');
  }

  /** Keep the engine loops in step with the yard: how many rockets burn, how hard the motors drive. */
  setEngineLevels(rocketsBurning, motorDrive) {
    if (this.audio === null) return;
    const now = this.audio.currentTime;
    this.rocket.gain.setTargetAtTime(Math.min(0.5, rocketsBurning * 0.22), now, 0.05);
    this.motor.gain.setTargetAtTime(motorDrive > 0 ? 0.08 : 0, now, 0.08);
  }
}
