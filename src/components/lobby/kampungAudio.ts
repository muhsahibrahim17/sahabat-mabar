export type ShoutCategory =
  | 'pass'
  | 'warn'
  | 'dribble_long'
  | 'ouch'
  | 'power_shot'
  | 'goal'
  | 'post';

export interface KampungAudioFlags {
  master: boolean;
  sfx: boolean;
  ambience: boolean;
  voices: boolean;
}

export interface KampungAudioEngine {
  unlock: () => void;
  updateFlags: (flags: KampungAudioFlags, isActiveMatch: boolean) => void;
  playKick: (isPower: boolean) => void;
  playWhistle: () => void;
  playPostClang: () => void;
  playGoalCheer: () => void;
  playCrowdSwell: (strength?: number) => void;
  speakShout: (text: string, category: ShoutCategory, speakerSeed: number) => void;
  testVoiceAndAmbience: () => void;
  dispose: () => void;
}

export function createKampungAudioEngine(
  initialFlags: KampungAudioFlags,
): KampungAudioEngine {
  let ctx: AudioContext | null = null;
  let flags: KampungAudioFlags = { ...initialFlags };
  let isLiveMode = false;

  let ambientMasterGain: GainNode | null = null;
  let ambientActive = false;
  let ambientSources: AudioScheduledSourceNode[] = [];
  let ambientNodes: AudioNode[] = [];
  let intervals: number[] = [];
  let timeouts: number[] = [];

  let lastVoiceAt = 0;
  let cachedVoices: SpeechSynthesisVoice[] = [];
  let disposed = false;

  const refreshVoices = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch {
      cachedVoices = [];
    }
  };

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    refreshVoices();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    } catch {
      // Abaikan pada browser lama
    }
  }

  const pickIndonesianVoice = (): SpeechSynthesisVoice | null => {
    if (cachedVoices.length === 0) refreshVoices();
    const idExact = cachedVoices.find((v) =>
      v.lang.toLowerCase().startsWith('id'),
    );
    if (idExact) return idExact;
    const malay = cachedVoices.find((v) =>
      v.lang.toLowerCase().startsWith('ms'),
    );
    return malay ?? null;
  };

  const ensureCtx = (): AudioContext | null => {
    if (disposed || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => undefined);
      }
      return ctx;
    } catch {
      return null;
    }
  };

  const makeNoiseBuffer = (ac: AudioContext, seconds: number, pink: boolean) => {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.4));
      } else {
        data[i] = white;
      }
    }
    return buf;
  };

  const scheduleBirdChirp = () => {
    if (!ambientActive || !flags.master || !flags.ambience) return;
    const ac = ensureCtx();
    if (!ac || !ambientMasterGain) return;
    const t0 = ac.currentTime;
    const notes = Math.random() > 0.45 ? 2 : 3;
    for (let n = 0; n < notes; n += 1) {
      const start = t0 + n * 0.16 + Math.random() * 0.04;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      const fBase = 1750 + Math.random() * 950;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fBase, start);
      osc.frequency.exponentialRampToValueAtTime(fBase * (1.28 + Math.random() * 0.14), start + 0.06);
      osc.frequency.exponentialRampToValueAtTime(fBase * 0.9, start + 0.13);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.022, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(g);
      g.connect(ambientMasterGain);
      osc.start(start);
      osc.stop(start + 0.16);
    }
  };

  const scheduleRoosterCrow = () => {
    if (!ambientActive || !flags.master || !flags.ambience) return;
    const ac = ensureCtx();
    if (!ac || !ambientMasterGain) return;
    // Ayam berkokok jauh yang lembut & hangat
    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const lp = ac.createBiquadFilter();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(380, t0);
    osc.frequency.linearRampToValueAtTime(520, t0 + 0.18);
    osc.frequency.linearRampToValueAtTime(640, t0 + 0.42);
    osc.frequency.linearRampToValueAtTime(590, t0 + 0.65);
    osc.frequency.linearRampToValueAtTime(485, t0 + 1.05);
    osc.frequency.exponentialRampToValueAtTime(390, t0 + 1.25);

    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(920, t0);
    lp.Q.setValueAtTime(1.8, t0);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.02, t0 + 0.14);
    g.gain.setValueAtTime(0.022, t0 + 0.48);
    g.gain.linearRampToValueAtTime(0.015, t0 + 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.28);

    osc.connect(lp);
    lp.connect(g);
    g.connect(ambientMasterGain);
    osc.start(t0);
    osc.stop(t0 + 1.32);
  };

  const scheduleCricketPulse = () => {
    if (!ambientActive || !flags.master || !flags.ambience) return;
    const ac = ensureCtx();
    if (!ac || !ambientMasterGain) return;
    const t0 = ac.currentTime;
    const bursts = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < bursts; i += 1) {
      const s = t0 + i * 0.085;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4080 + Math.random() * 180, s);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.006, s + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.065);
      osc.connect(g);
      g.connect(ambientMasterGain);
      osc.start(s);
      osc.stop(s + 0.075);
    }
  };

  const scheduleCrowdClap = () => {
    if (!ambientActive || !flags.master || !flags.ambience || !isLiveMode) return;
    const ac = ensureCtx();
    if (!ac || !ambientMasterGain) return;
    const t0 = ac.currentTime;
    const claps = 3 + Math.floor(Math.random() * 3);
    const nBuf = makeNoiseBuffer(ac, 0.08, false);
    for (let i = 0; i < claps; i += 1) {
      const s = t0 + i * (0.2 + Math.random() * 0.04);
      const src = ac.createBufferSource();
      src.buffer = nBuf;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150 + Math.random() * 550, s);
      bp.Q.setValueAtTime(1.4, s);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.042, s + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.07);
      src.connect(bp);
      bp.connect(g);
      g.connect(ambientMasterGain);
      src.start(s);
      src.stop(s + 0.075);
    }
  };

  const stopAmbience = () => {
    ambientActive = false;
    intervals.forEach((id) => window.clearInterval(id));
    intervals = [];
    timeouts.forEach((id) => window.clearTimeout(id));
    timeouts = [];
    for (const s of ambientSources) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // Abaikan
      }
    }
    ambientSources = [];
    for (const n of ambientNodes) {
      try {
        n.disconnect();
      } catch {
        // Abaikan
      }
    }
    ambientNodes = [];
    if (ambientMasterGain) {
      try {
        ambientMasterGain.disconnect();
      } catch {
        // Abaikan
      }
      ambientMasterGain = null;
    }
  };

  const startAmbience = () => {
    if (ambientActive || !flags.master || !flags.ambience || disposed) return;
    const ac = ensureCtx();
    if (!ac) return;

    ambientActive = true;
    const masterGain = ac.createGain();
    masterGain.gain.setValueAtTime(0.0001, ac.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.88, ac.currentTime + 0.65);
    masterGain.connect(ac.destination);
    ambientMasterGain = masterGain;

    // 1) Angin sore & gemerisik daun pohon
    const windSrc = ac.createBufferSource();
    windSrc.buffer = makeNoiseBuffer(ac, 3.5, true);
    windSrc.loop = true;
    const windFilter = ac.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(340, ac.currentTime);
    windFilter.Q.setValueAtTime(0.7, ac.currentTime);
    const windLfo = ac.createOscillator();
    windLfo.frequency.setValueAtTime(0.14, ac.currentTime);
    const windLfoGain = ac.createGain();
    windLfoGain.gain.setValueAtTime(140, ac.currentTime);
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    const windGain = ac.createGain();
    windGain.gain.setValueAtTime(0.055, ac.currentTime);
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();
    windLfo.start();
    ambientSources.push(windSrc, windLfo);
    ambientNodes.push(windFilter, windLfoGain, windGain);

    // 2) Gumaman penonton warung & pinggir lapangan
    const crowdSrc = ac.createBufferSource();
    crowdSrc.buffer = makeNoiseBuffer(ac, 3.0, true);
    crowdSrc.loop = true;
    const crowdFilter = ac.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.setValueAtTime(640, ac.currentTime);
    crowdFilter.Q.setValueAtTime(1.3, ac.currentTime);
    const crowdGain = ac.createGain();
    crowdGain.gain.setValueAtTime(isLiveMode ? 0.04 : 0.022, ac.currentTime);
    const crowdLfo = ac.createOscillator();
    crowdLfo.frequency.setValueAtTime(0.28, ac.currentTime);
    const crowdLfoGain = ac.createGain();
    crowdLfoGain.gain.setValueAtTime(0.012, ac.currentTime);
    crowdLfo.connect(crowdLfoGain);
    crowdLfoGain.connect(crowdGain.gain);
    crowdSrc.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(masterGain);
    crowdSrc.start();
    crowdLfo.start();
    ambientSources.push(crowdSrc, crowdLfo);
    ambientNodes.push(crowdFilter, crowdGain, crowdLfoGain);

    // 3) Kicau burung sore, jangkrik, ayam jauh & tepuk tangan warga
    timeouts.push(window.setTimeout(scheduleBirdChirp, 1400));
    timeouts.push(window.setTimeout(scheduleRoosterCrow, 9000));
    intervals.push(window.setInterval(() => { if (Math.random() < 0.72) scheduleBirdChirp(); }, 5500));
    intervals.push(window.setInterval(() => { if (Math.random() < 0.65) scheduleCricketPulse(); }, 4600));
    intervals.push(window.setInterval(() => { if (Math.random() < 0.55) scheduleRoosterCrow(); }, 23000));
    intervals.push(window.setInterval(() => { if (Math.random() < 0.45) scheduleCrowdClap(); }, 8200));
  };

  const syncAmbience = () => {
    if (flags.master && flags.ambience) {
      if (!ambientActive) startAmbience();
    } else if (ambientActive) {
      stopAmbience();
    }
  };

  const playKick = (isPower: boolean) => {
    if (!flags.master || !flags.sfx) return;
    const ac = ensureCtx();
    if (!ac) return;
    const t0 = ac.currentTime;

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = isPower ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isPower ? 195 : 148, t0);
    osc.frequency.exponentialRampToValueAtTime(isPower ? 32 : 46, t0 + (isPower ? 0.19 : 0.085));
    g.gain.setValueAtTime(isPower ? 0.14 : 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + (isPower ? 0.21 : 0.095));
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + (isPower ? 0.22 : 0.1));

    if (isPower) {
      const src = ac.createBufferSource();
      src.buffer = makeNoiseBuffer(ac, 0.24, false);
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, t0);
      bp.frequency.exponentialRampToValueAtTime(340, t0 + 0.22);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(0.09, t0);
      ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.23);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ac.destination);
      src.start(t0);
      src.stop(t0 + 0.24);
      playCrowdSwell(0.45);
    }
  };

  const playWhistle = () => {
    if (!flags.master || !flags.sfx) return;
    const ac = ensureCtx();
    if (!ac) return;
    const t0 = ac.currentTime;
    // Pea-whistle realistis (dua nada tipis dimodulasi getaran ~28 Hz)
    const carrier1 = ac.createOscillator();
    const carrier2 = ac.createOscillator();
    const lfo = ac.createOscillator();
    const lfoGain = ac.createGain();
    const masterG = ac.createGain();

    carrier1.type = 'sine';
    carrier1.frequency.setValueAtTime(2480, t0);
    carrier1.frequency.linearRampToValueAtTime(2660, t0 + 0.22);
    carrier2.type = 'triangle';
    carrier2.frequency.setValueAtTime(2740, t0);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, t0);
    lfoGain.gain.setValueAtTime(0.025, t0);

    masterG.gain.setValueAtTime(0.001, t0);
    masterG.gain.linearRampToValueAtTime(0.068, t0 + 0.03);
    masterG.gain.setValueAtTime(0.06, t0 + 0.26);
    masterG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);

    lfo.connect(lfoGain);
    lfoGain.connect(masterG.gain);
    carrier1.connect(masterG);
    carrier2.connect(masterG);
    masterG.connect(ac.destination);

    carrier1.start(t0);
    carrier2.start(t0);
    lfo.start(t0);
    carrier1.stop(t0 + 0.44);
    carrier2.stop(t0 + 0.44);
    lfo.stop(t0 + 0.44);
  };

  const playPostClang = () => {
    if (!flags.master || !flags.sfx) return;
    const ac = ensureCtx();
    if (!ac) return;
    const t0 = ac.currentTime;
    const freqs = [415, 865, 1340];
    for (const f of freqs) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.055, t0);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.45);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    }
  };

  const playCrowdSwell = (strength = 0.6) => {
    if (!flags.master || !flags.sfx) return;
    const ac = ensureCtx();
    if (!ac) return;
    const t0 = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = makeNoiseBuffer(ac, 0.9, true);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, t0);
    bp.Q.setValueAtTime(0.85, t0);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.08 * strength, t0 + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.85);
    src.connect(bp);
    bp.connect(g);
    g.connect(ac.destination);
    src.start(t0);
    src.stop(t0 + 0.88);
  };

  const playGoalCheer = () => {
    if (!flags.master || !flags.sfx) return;
    playCrowdSwell(1.45);
    const ac = ensureCtx();
    if (!ac) return;
    const t0 = ac.currentTime;
    // Tambah efek trompet / semangat gol kampung
    const notes = [392, 523.25, 659.25];
    notes.forEach((f, idx) => {
      const s = t0 + idx * 0.11;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0.001, s);
      g.gain.linearRampToValueAtTime(0.055, s + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.38);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(s);
      osc.stop(s + 0.4);
    });
  };

  const speakShout = (text: string, category: ShoutCategory, speakerSeed: number) => {
    if (!flags.master || !flags.voices || disposed) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();
    const isGoal = category === 'goal';
    if (!isGoal && now - lastVoiceAt < 2900) return;

    try {
      const synth = window.speechSynthesis;
      if (isGoal) {
        synth.cancel();
      } else if (synth.speaking || synth.pending) {
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      const idVoice = pickIndonesianVoice();
      if (idVoice) utter.voice = idVoice;
      utter.lang = idVoice?.lang ?? 'id-ID';
      utter.rate = isGoal ? 0.96 : 1.06 + (speakerSeed % 4) * 0.045;
      utter.pitch = isGoal ? 1.18 : 0.88 + (speakerSeed % 5) * 0.075;
      utter.volume = isGoal ? 1.0 : 0.84;

      lastVoiceAt = now;
      synth.speak(utter);
    } catch {
      // Browser tidak mengizinkan TTS -> balon komik 3D tetap muncul
    }
  };

  return {
    unlock: () => {
      ensureCtx();
      syncAmbience();
    },
    updateFlags: (nextFlags, nextIsLive) => {
      flags = { ...nextFlags };
      isLiveMode = nextIsLive;
      syncAmbience();
    },
    playKick,
    playWhistle,
    playPostClang,
    playGoalCheer,
    playCrowdSwell,
    speakShout,
    testVoiceAndAmbience: () => {
      flags = { ...flags, master: true };
      ensureCtx();
      syncAmbience();
      scheduleBirdChirp();
      playWhistle();
      lastVoiceAt = 0;
      speakShout('Oper! Awas lawan, jangan kebanyakan gocek!', 'pass', 1);
    },
    dispose: () => {
      disposed = true;
      stopAmbience();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
          window.speechSynthesis.cancel();
        } catch {
          // Abaikan
        }
      }
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}