class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopSpeech();
    }
    return this.muted;
  }

  stopSpeech() {
    if (typeof window.speechSynthesis !== 'undefined') {
      window.speechSynthesis.cancel();
    }
  }

  speak(text) {
    if (this.muted || !text || typeof window.speechSynthesis === 'undefined') return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices ? synth.getVoices() : [];
      const preferred =
        voices.find((v) => /hi[-_]IN/i.test(v.lang)) ||
        voices.find((v) => /^hi/i.test(v.lang));
      if (preferred) utter.voice = preferred;
      utter.lang = preferred ? preferred.lang : 'hi-IN';
      utter.rate = 1.05;
      utter.pitch = 1.05;
      utter.volume = 0.88;
      synth.speak(utter);
    } catch {
      // Ignore TTS errors on unsupported environments
    }
  }

  playTone(freq, duration, type = 'sine', gainVal = 0.14, slideTo = null) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  click() {
    this.playTone(520, 0.07, 'triangle', 0.12, 680);
  }

  swipe() {
    this.playTone(260, 0.09, 'sine', 0.1, 420);
  }

  jump() {
    this.playTone(280, 0.18, 'triangle', 0.14, 620);
  }

  slide() {
    this.playTone(340, 0.14, 'sawtooth', 0.07, 140);
  }

  coin() {
    this.playTone(880, 0.08, 'sine', 0.12, 1320);
  }

  powerup() {
    this.playTone(440, 0.12, 'triangle', 0.14, 880);
    setTimeout(() => this.playTone(660, 0.16, 'triangle', 0.14, 1180), 80);
  }

  shieldBreak() {
    this.playTone(420, 0.2, 'square', 0.12, 160);
  }

  crash() {
    this.playTone(180, 0.35, 'sawtooth', 0.18, 55);
  }
}

window.sfx = new SoundFX();
