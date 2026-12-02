// Procedural Train Jazz & Hand-Inked Penguin Foley WebAudio Engine for mempool.fm.
// - Muted by default until the user enables AUDIO
// - Strict polyphony & per-event rate-limiting so high TPS sounds musical & calm, never noisy
// - C-maj9 / D-dorian jazz voicings, distinct builder lead timbres, pentatonic reed plucks,
//   dry-paper footsteps, wing whooshes, and warm Maj9 chord blooms + wax stamp on block seal.

// Pentatonic C-major9 / D-dorian jazz scale (Hz)
const JAZZ_SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
];

// Warm Train-Jazz Maj9 chord voicings cycled subtly per sealed block
const SEAL_CHORDS = [
  [130.81, 196.00, 246.94, 293.66, 329.63, 440.00], // Cmaj9(13)
  [146.83, 220.00, 261.63, 329.63, 392.00, 493.88], // Dm11 (D-dorian)
  [174.61, 220.00, 261.63, 329.63, 392.00, 523.25], // Fmaj9
  [196.00, 246.94, 293.66, 329.63, 440.00, 587.33], // G6/9
];

export class MempoolAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.warmFilter = null;
    this.enabled = false; // Full ambient Train Jazz + penguin foley (muted until user enables AUDIO)
    this.blockSoundEnabled = false; // Dedicated per-block mined chime toggle (top bar)
    this.activeVoices = 0;
    this.maxVoices = 12;

    // Rate-limit timestamps (in AudioContext seconds)
    this.lastPluckAt = 0;
    this.lastTxNoteAt = 0;
    this.lastBuilderLeadAt = 0;
    this.lastLeadChangeAt = 0;
    this.lastPoisonAt = 0;
    this.lastSealAt = 0;
    this.lastSealedBlockKey = null;
    this.lastStepAt = 0;
    this.chordIndex = 0;
    this.onBlockChime = null;
  }

  isEnabled() {
    return this.enabled;
  }

  isBlockSoundEnabled() {
    return this.blockSoundEnabled;
  }

  unlock() {
    if (!this.enabled && !this.blockSoundEnabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      // Gentle archival vinyl warmth chain: Lowpass -> Compressor -> Master Gain -> Destination
      this.warmFilter = this.ctx.createBiquadFilter();
      this.warmFilter.type = 'lowpass';
      this.warmFilter.frequency.value = 3400;
      this.warmFilter.Q.value = 0.55;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.72;

      this.warmFilter.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    if (this.enabled) {
      this.unlock();
    } else if (!this.blockSoundEnabled && this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    return this.enabled;
  }

  setBlockSoundEnabled(val) {
    this.blockSoundEnabled = Boolean(val);
    if (this.blockSoundEnabled) {
      this.unlock();
    } else if (!this.enabled && this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    return this.blockSoundEnabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  toggleBlockSound() {
    return this.setBlockSoundEnabled(!this.blockSoundEnabled);
  }

  #ready() {
    return this.enabled && this.ctx && this.ctx.state === 'running' && this.master && this.activeVoices < this.maxVoices;
  }

  #readyForBlock() {
    return (this.enabled || this.blockSoundEnabled) && this.ctx && this.ctx.state === 'running' && this.master && this.activeVoices < this.maxVoices;
  }

  #trackVoice(stopTime) {
    this.activeVoices++;
    const ms = Math.max(40, (stopTime - this.ctx.currentTime) * 1000 + 30);
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, ms);
  }

  // --- MEMPOOL & PBS TRAIN JAZZ MUSICALITY ---

  // Soft wooden marimba / muted tap on interesting mempool transactions
  txNote(kind = 'transfer', priorityGwei = 1) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    const cooldown = (kind === 'whale' || kind === 'blob') ? 0.14 : 0.24;
    if (now - this.lastTxNoteAt < cooldown) return;
    this.lastTxNoteAt = now;

    const prioIdx = Math.min(JAZZ_SCALE.length - 1, Math.max(0, Math.floor(Math.log2(1 + Math.max(0, priorityGwei)) * 2.2)));
    const freq =
      kind === 'whale' ? JAZZ_SCALE[0] * 0.5 : // warm low C3 marimba anchor
      kind === 'blob' ? JAZZ_SCALE[Math.min(JAZZ_SCALE.length - 1, 5 + (prioIdx % 4))] :
      kind === 'mev' ? JAZZ_SCALE[Math.min(JAZZ_SCALE.length - 1, 4 + (prioIdx % 5))] :
      JAZZ_SCALE[prioIdx % 7];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'blob' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const dur = kind === 'whale' ? 0.36 : kind === 'blob' ? 0.28 : 0.16;
    const amp = kind === 'whale' ? 0.042 : kind === 'blob' ? 0.030 : 0.020;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    this.#trackVoice(now + dur + 0.02);
  }

  // Distinct harmonic instrument timbre per top PBS builder taking the bid lead!
  builderLead(builderName = '', colorIdx = 0) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBuilderLeadAt < 0.20) return;
    this.lastBuilderLeadAt = now;

    const idx = ((Number(colorIdx) || 0) % 8 + 8) % 8;
    const noteFreq = JAZZ_SCALE[(idx + 2) % JAZZ_SCALE.length];

    if (idx === 0) {
      // Titan: warm vibraphone (fundamental + subtle 2x shimmering overtone)
      this.#playTone(noteFreq, 'sine', 0.036, 0.42, now);
      this.#playTone(noteFreq * 2, 'sine', 0.011, 0.22, now);
    } else if (idx === 1) {
      // BuilderNet: muted Rhodes electric piano (triangle fundamental + bell tine)
      this.#playTone(noteFreq * 0.75, 'triangle', 0.034, 0.38, now);
      this.#playTone(noteFreq * 3.0, 'sine', 0.008, 0.12, now);
    } else if (idx === 2) {
      // Quasar: warm celesta glass bell
      this.#playTone(noteFreq * 1.5, 'sine', 0.026, 0.34, now);
      this.#playTone(noteFreq * 3.0, 'sine', 0.007, 0.16, now);
    } else if (idx === 3) {
      // Eureka: plucked acoustic upright bass (warm low pitch glide)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const bassF = noteFreq * 0.375;
      osc.frequency.setValueAtTime(bassF * 1.03, now);
      osc.frequency.exponentialRampToValueAtTime(bassF, now + 0.045);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.052, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      osc.connect(gain);
      gain.connect(this.warmFilter);
      osc.start(now);
      osc.stop(now + 0.38);
      this.#trackVoice(now + 0.38);
    } else {
      // Other builders: mellow wooden kalimba fifth interval
      this.#playTone(noteFreq, 'triangle', 0.028, 0.26, now);
      this.#playTone(noteFreq * 1.5, 'sine', 0.012, 0.18, now + 0.02);
    }
  }

  // Subtle quirky muted low-woodblock blip when an address-poisoning / dust spoof tx appears
  poisonBlip() {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPoisonAt < 0.35) return;
    this.lastPoisonAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    // Quirky downward hollow woodblock double-step (muted, never harsh)
    osc.frequency.setValueAtTime(248, now);
    osc.frequency.exponentialRampToValueAtTime(162, now + 0.055);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.036, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.085);
    this.#trackVoice(now + 0.085);
  }

  // Crisp ascending pentatonic harmonic pluck when a competing builder overtakes the auction lead!
  leadChange(colorIdx = 0) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLeadChangeAt < 0.22) return;
    this.lastLeadChangeAt = now;

    const idx = ((Number(colorIdx) || 0) % 5 + 5) % 5;
    const f1 = JAZZ_SCALE[idx + 2];
    const f2 = JAZZ_SCALE[Math.min(JAZZ_SCALE.length - 1, idx + 4)];
    this.#playTone(f1, 'sine', 0.024, 0.22, now);
    this.#playTone(f2, 'sine', 0.028, 0.30, now + 0.048);
  }

  // Subtle tactile confirmation chime when user enables the top-bar Block Sound toggle
  previewBlockChime() {
    this.unlock();
    if (!this.ctx || !this.warmFilter) return;
    const play = () => {
      if (!this.#readyForBlock()) return;
      const now = this.ctx.currentTime;
      this.#playTone(392.0, 'triangle', 0.032, 0.24, now);
      this.#playTone(587.33, 'sine', 0.030, 0.34, now + 0.055);
    };
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(play).catch(() => {});
    } else {
      play();
    }
  }

  // Warm Jazz Maj9 chord bloom + tactile stamp thump + happy penguin chirp on block mined/sealed!
  blockSealed(valueEth = 0.02, blockKey = null) {
    if (!this.#readyForBlock()) return;
    const now = this.ctx.currentTime;
    const keyStr = blockKey != null ? String(blockKey) : null;
    if (keyStr && this.lastSealedBlockKey === keyStr) return;
    if (now - this.lastSealAt < 0.8) return;
    this.lastSealAt = now;
    if (keyStr) this.lastSealedBlockKey = keyStr;

    if (typeof this.onBlockChime === 'function') {
      try {
        this.onBlockChime();
      } catch {}
    }

    // 1. Tactile wax-stamp wooden thump (always plays for block sound even when ambient audio is off)
    this.#playThump(1.1, now);

    // 2. Rolled Train-Jazz Maj9 chord bloom (28ms warm harp-like stagger)
    const chord = SEAL_CHORDS[this.chordIndex % SEAL_CHORDS.length];
    this.chordIndex++;
    const boost = Math.min(1.25, 0.85 + Math.log10(1 + Math.max(0, valueEth) * 40) * 0.25);

    for (let i = 0; i < chord.length; i++) {
      const t0 = now + 0.03 + i * 0.028;
      const freq = chord[i];
      const amp = (i === 0 ? 0.032 : 0.024) * boost;
      this.#playTone(freq, i === 0 ? 'triangle' : 'sine', amp, 1.05 - i * 0.06, t0);
    }

    // 3. Cheerful little proposer penguin chirp right after the stamp lands
    setTimeout(() => {
      if (this.#readyForBlock()) this.#playChirpVoice(1.15);
    }, 95);
  }

  #playThump(impact, now) {
    if (!this.ctx || !this.warmFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    const amp = 0.055 * Math.min(1.5, impact);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.11);
    this.#trackVoice(now + 0.11);
  }

  #playChirpVoice(pitchScale = 1.0) {
    if (!this.ctx || !this.warmFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = (760 + Math.random() * 130) * pitchScale;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.38, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.96, now + 0.125);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.048, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.15);
    this.#trackVoice(now + 0.15);
  }

  #playTone(freq, type, amp, dur, startTime) {
    if (!this.ctx || !this.warmFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(amp, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.03);
    this.#trackVoice(startTime + dur + 0.03);
  }

  // --- AUTHENTIC PENGUIN MURAL FOLEY ---

  step(pitchOffset = 0, intensity = 1) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastStepAt < 0.06) return;
    this.lastStepAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const base = 155 + pitchOffset * 28;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.048);

    const amp = 0.030 * Math.min(1.4, intensity);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.06);
    this.#trackVoice(now + 0.06);
  }

  land(impact = 1) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);

    const amp = 0.055 * Math.min(1.5, impact);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.11);
    this.#trackVoice(now + 0.11);
  }

  flap(isJump = false) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    const dur = isJump ? 0.11 : 0.065;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const env = Math.sin((i / ch.length) * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isJump ? 420 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(isJump ? 780 : 960, now + dur);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isJump ? 0.048 : 0.026, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.warmFilter);
    src.start(now);
    this.#trackVoice(now + dur + 0.02);
  }

  slideWhoosh() {
    this.flap(false);
  }

  chirp(pitchScale = 1.0) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = (760 + Math.random() * 130) * pitchScale;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.38, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.96, now + 0.125);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.048, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.15);
    this.#trackVoice(now + 0.15);
  }

  pluckReed(index, velocity = 1) {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPluckAt < 0.095) return;
    this.lastPluckAt = now;

    const freq = JAZZ_SCALE[((index % JAZZ_SCALE.length) + JAZZ_SCALE.length) % JAZZ_SCALE.length];
    const amp = Math.min(0.024, 0.010 + Math.abs(velocity) * 0.000035);
    this.#playTone(freq, 'sine', amp, 0.42, now);
  }

  placeObject() {
    if (!this.#ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.06);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.036, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.warmFilter);
    osc.start(now);
    osc.stop(now + 0.1);
    this.#trackVoice(now + 0.1);
  }
}

export const MuralAudio = MempoolAudio;
