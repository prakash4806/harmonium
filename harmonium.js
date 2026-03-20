// ============================================================
// Harmonium Web Synthesizer
// Uses Web Audio API to produce realistic harmonium reed tones
// ============================================================

(function () {
    'use strict';

    // --- Audio context (lazy init on first interaction) ---
    let audioCtx = null;
    let masterGain = null;
    let reverbNode = null;
    let reverbGain = null;
    let dryGain = null;
    let bellowsLevel = 0;       // 0‒1, rises while Space held
    let bellowsActive = false;
    const activeNotes = {};      // keyCode -> { oscillators, gainNode }

    // --- Note definitions: Indian harmonium 2‑octave layout ---
    // Maps computer keys → MIDI-style note numbers (C4 = 60)
    const KEY_MAP = [
        // White keys  (bottom row: A S D F G H J K L ;)
        { key: 'a', note: 60, name: 'Sa',  black: false },  // C4
        { key: 's', note: 62, name: 'Re',  black: false },  // D4
        { key: 'd', note: 64, name: 'Ga',  black: false },  // E4
        { key: 'f', note: 65, name: 'Ma',  black: false },  // F4
        { key: 'g', note: 67, name: 'Pa',  black: false },  // G4
        { key: 'h', note: 69, name: 'Dha', black: false },  // A4
        { key: 'j', note: 71, name: 'Ni',  black: false },  // B4
        { key: 'k', note: 72, name: "Sa'", black: false },  // C5
        { key: 'l', note: 74, name: "Re'", black: false },  // D5
        { key: ';', note: 76, name: "Ga'", black: false },  // E5

        // Black keys (top row: W E   T Y U   O P)
        { key: 'w', note: 61, name: 'Re♭', black: true, afterWhite: 0 },  // C#4
        { key: 'e', note: 63, name: 'Ga♭', black: true, afterWhite: 1 },  // D#4
        // skip (no black between E-F)
        { key: 't', note: 66, name: 'Ma♯', black: true, afterWhite: 3 },  // F#4
        { key: 'y', note: 68, name: 'Pa♯', black: true, afterWhite: 4 },  // G#4
        { key: 'u', note: 70, name: 'Dha♯',black: true, afterWhite: 5 },  // A#4
        // skip (no black between B-C)
        { key: 'o', note: 73, name: "Re'♭",black: true, afterWhite: 7 },  // C#5
        { key: 'p', note: 75, name: "Ga'♭",black: true, afterWhite: 8 },  // D#5
    ];

    // Convert MIDI note to frequency
    function midiToFreq(note) {
        return 440 * Math.pow(2, (note - 69) / 12);
    }

    // --- Initialize Audio ---
    function initAudio() {
        if (audioCtx) return;
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();

        // Master volume
        masterGain = audioCtx.createGain();
        masterGain.gain.value = parseFloat(document.getElementById('volume').value);

        // Reverb (convolution)
        reverbNode = audioCtx.createConvolver();
        reverbNode.buffer = createReverbIR(audioCtx, 2.0, 3.0);

        reverbGain = audioCtx.createGain();
        reverbGain.gain.value = parseFloat(document.getElementById('reverb').value);

        dryGain = audioCtx.createGain();
        dryGain.gain.value = 1;

        // Routing: masterGain → dry → destination
        //          masterGain → reverb → reverbGain → destination
        masterGain.connect(dryGain);
        dryGain.connect(audioCtx.destination);
        masterGain.connect(reverbNode);
        reverbNode.connect(reverbGain);
        reverbGain.connect(audioCtx.destination);
    }

    // Generate impulse response for reverb
    function createReverbIR(ctx, duration, decay) {
        const rate = ctx.sampleRate;
        const length = rate * duration;
        const buffer = ctx.createBuffer(2, length, rate);
        for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch);
            for (let i = 0; i < length; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
            }
        }
        return buffer;
    }

    // --- Harmonium sound synthesis ---
    // A harmonium reed produces a rich tone with strong odd and even harmonics.
    // We layer multiple detuned oscillators to emulate the beating/chorus effect
    // of dual-reed sets, plus gentle tremolo.
    function startNote(midiNote) {
        if (!audioCtx) initAudio();
        if (activeNotes[midiNote]) return; // already playing

        const freq = midiToFreq(midiNote);
        const now = audioCtx.currentTime;

        // Per-note gain envelope
        const noteGain = audioCtx.createGain();
        noteGain.gain.setValueAtTime(0, now);
        // Slow attack like bellows pushing air through reeds
        noteGain.gain.linearRampToValueAtTime(0.22 * Math.max(bellowsLevel, 0.1), now + 0.12);
        noteGain.connect(masterGain);

        const oscillators = [];

        // --- Reed 1: main tone (sawtooth-like via additive synthesis) ---
        // Using a custom periodic wave for harmonium timbre
        const harmonics = 12;
        const real = new Float32Array(harmonics + 1);
        const imag = new Float32Array(harmonics + 1);
        real[0] = 0;
        imag[0] = 0;
        for (let h = 1; h <= harmonics; h++) {
            // Harmonium reeds emphasise odd harmonics slightly more
            const amplitude = (1 / h) * (h % 2 === 1 ? 1.0 : 0.7);
            // Gentle roll-off for naturalness
            real[h] = 0;
            imag[h] = amplitude * Math.exp(-0.08 * h);
        }
        const wave = audioCtx.createPeriodicWave(real, imag, { disableNormalization: false });

        // Main oscillator
        const osc1 = audioCtx.createOscillator();
        osc1.setPeriodicWave(wave);
        osc1.frequency.setValueAtTime(freq, now);
        osc1.connect(noteGain);
        osc1.start(now);
        oscillators.push(osc1);

        // --- Reed 2: slightly detuned for chorus/beating ---
        const osc2 = audioCtx.createOscillator();
        osc2.setPeriodicWave(wave);
        osc2.frequency.setValueAtTime(freq * 1.003, now); // ~5 cent sharp
        const osc2Gain = audioCtx.createGain();
        osc2Gain.gain.value = 0.6;
        osc2.connect(osc2Gain);
        osc2Gain.connect(noteGain);
        osc2.start(now);
        oscillators.push(osc2);

        // --- Reed 3: octave coupler (subtle) ---
        const osc3 = audioCtx.createOscillator();
        osc3.setPeriodicWave(wave);
        osc3.frequency.setValueAtTime(freq * 2.001, now);
        const osc3Gain = audioCtx.createGain();
        osc3Gain.gain.value = 0.15;
        osc3.connect(osc3Gain);
        osc3Gain.connect(noteGain);
        osc3.start(now);
        oscillators.push(osc3);

        // --- Sub-harmonic body ---
        const oscSub = audioCtx.createOscillator();
        oscSub.type = 'sine';
        oscSub.frequency.setValueAtTime(freq * 0.5, now);
        const subGain = audioCtx.createGain();
        subGain.gain.value = 0.08;
        oscSub.connect(subGain);
        subGain.connect(noteGain);
        oscSub.start(now);
        oscillators.push(oscSub);

        // --- Noise layer for reed breath/air ---
        const noiseBuffer = createNoiseBuffer(0.5);
        const noiseSrc = audioCtx.createBufferSource();
        noiseSrc.buffer = noiseBuffer;
        noiseSrc.loop = true;
        const noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = freq;
        noiseFilter.Q.value = 5;
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.value = 0.015;
        noiseSrc.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(noteGain);
        noiseSrc.start(now);
        oscillators.push(noiseSrc);

        // --- Tremolo (LFO) for natural pulsation ---
        const lfo = audioCtx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 4.5 + Math.random() * 1.5; // 4.5-6 Hz
        const lfoGain = audioCtx.createGain();
        lfoGain.gain.value = 0.04;
        lfo.connect(lfoGain);
        lfoGain.connect(noteGain.gain);
        lfo.start(now);
        oscillators.push(lfo);

        activeNotes[midiNote] = { oscillators, noteGain };
    }

    function stopNote(midiNote) {
        const entry = activeNotes[midiNote];
        if (!entry) return;

        const now = audioCtx.currentTime;
        // Gentle release — reeds don't stop instantly
        entry.noteGain.gain.cancelScheduledValues(now);
        entry.noteGain.gain.setValueAtTime(entry.noteGain.gain.value, now);
        entry.noteGain.gain.linearRampToValueAtTime(0, now + 0.25);

        // Stop oscillators after release
        entry.oscillators.forEach(osc => {
            try { osc.stop(now + 0.3); } catch (e) { /* already stopped */ }
        });

        delete activeNotes[midiNote];
    }

    // Create noise buffer
    function createNoiseBuffer(duration) {
        if (!audioCtx) initAudio();
        const length = audioCtx.sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    // --- Bellows system ---
    // The bellows must be "pumped" (hold Space) to supply air.
    // Without bellows, notes fade and sound weak.
    let bellowsInterval = null;

    function startBellows() {
        if (bellowsActive) return;
        bellowsActive = true;
        document.getElementById('bellowsSection').classList.add('compressed');
        document.getElementById('bellowsFill').classList.add('active');

        bellowsInterval = setInterval(() => {
            bellowsLevel = Math.min(1, bellowsLevel + 0.05);
            updateBellowsUI();
            updateActiveNotesVolume();
        }, 50);
    }

    function stopBellows() {
        bellowsActive = false;
        document.getElementById('bellowsSection').classList.remove('compressed');
        document.getElementById('bellowsFill').classList.remove('active');
        clearInterval(bellowsInterval);

        // Air slowly leaks out
        bellowsInterval = setInterval(() => {
            bellowsLevel = Math.max(0, bellowsLevel - 0.02);
            updateBellowsUI();
            updateActiveNotesVolume();
            if (bellowsLevel <= 0) clearInterval(bellowsInterval);
        }, 50);
    }

    function updateBellowsUI() {
        document.getElementById('bellowsFill').style.width = (bellowsLevel * 100) + '%';
    }

    function updateActiveNotesVolume() {
        const effectiveLevel = Math.max(bellowsLevel, 0.1); // minimum air so it's still audible
        for (const midiNote in activeNotes) {
            const entry = activeNotes[midiNote];
            const now = audioCtx.currentTime;
            entry.noteGain.gain.cancelScheduledValues(now);
            entry.noteGain.gain.setTargetAtTime(0.22 * effectiveLevel, now, 0.1);
        }
    }

    // --- Build keyboard UI ---
    function buildKeyboard() {
        const keyboard = document.getElementById('keyboard');
        const whiteKeys = KEY_MAP.filter(k => !k.black);
        const blackKeys = KEY_MAP.filter(k => k.black);

        // White keys
        whiteKeys.forEach((k, i) => {
            const el = document.createElement('div');
            el.className = 'key';
            el.dataset.note = k.note;
            el.dataset.keyChar = k.key;
            el.innerHTML = `<span class="note-label">${k.name}</span><span class="key-label">${k.key.toUpperCase()}</span>`;
            el.style.left = (i * 52) + 'px';
            keyboard.appendChild(el);

            // Mouse/touch
            el.addEventListener('mousedown', (e) => { e.preventDefault(); triggerNote(k.note, true); el.classList.add('active'); });
            el.addEventListener('mouseup', () => { triggerNote(k.note, false); el.classList.remove('active'); });
            el.addEventListener('mouseleave', () => { triggerNote(k.note, false); el.classList.remove('active'); });
            el.addEventListener('touchstart', (e) => { e.preventDefault(); triggerNote(k.note, true); el.classList.add('active'); });
            el.addEventListener('touchend', () => { triggerNote(k.note, false); el.classList.remove('active'); });
        });

        // Set keyboard width
        keyboard.style.width = (whiteKeys.length * 52) + 'px';

        // Black keys
        blackKeys.forEach(k => {
            const el = document.createElement('div');
            el.className = 'key black';
            el.dataset.note = k.note;
            el.dataset.keyChar = k.key;
            el.innerHTML = `<span class="note-label">${k.name}</span><span class="key-label">${k.key.toUpperCase()}</span>`;
            // Position: offset from the white key it follows
            const leftPos = (k.afterWhite * 52) + 52 - 17;
            el.style.left = leftPos + 'px';
            keyboard.appendChild(el);

            el.addEventListener('mousedown', (e) => { e.preventDefault(); triggerNote(k.note, true); el.classList.add('active'); });
            el.addEventListener('mouseup', () => { triggerNote(k.note, false); el.classList.remove('active'); });
            el.addEventListener('mouseleave', () => { triggerNote(k.note, false); el.classList.remove('active'); });
            el.addEventListener('touchstart', (e) => { e.preventDefault(); triggerNote(k.note, true); el.classList.add('active'); });
            el.addEventListener('touchend', () => { triggerNote(k.note, false); el.classList.remove('active'); });
        });
    }

    function triggerNote(midiNote, on) {
        initAudio();
        if (on) {
            // Auto-pump bellows if not active (for convenience)
            if (bellowsLevel < 0.15 && !bellowsActive) {
                bellowsLevel = 0.5;
                updateBellowsUI();
            }
            startNote(midiNote);
        } else {
            stopNote(midiNote);
        }
    }

    // Highlight key visually
    function setKeyVisual(keyChar, active) {
        const el = document.querySelector(`.key[data-key-char="${keyChar}"]`);
        if (el) {
            if (active) el.classList.add('active');
            else el.classList.remove('active');
        }
    }

    // --- Keyboard event handling ---
    const keyToNote = {};
    KEY_MAP.forEach(k => { keyToNote[k.key] = k.note; });
    const keysDown = new Set();

    document.addEventListener('keydown', (e) => {
        if (e.repeat) return;

        // Bellows
        if (e.code === 'Space') {
            e.preventDefault();
            startBellows();
            return;
        }

        const key = e.key.toLowerCase();
        if (key in keyToNote && !keysDown.has(key)) {
            keysDown.add(key);
            triggerNote(keyToNote[key], true);
            setKeyVisual(key, true);
        }
    });

    document.addEventListener('keyup', (e) => {
        if (e.code === 'Space') {
            stopBellows();
            return;
        }

        const key = e.key.toLowerCase();
        if (key in keyToNote) {
            keysDown.delete(key);
            triggerNote(keyToNote[key], false);
            setKeyVisual(key, false);
        }
    });

    // --- Controls ---
    document.getElementById('volume').addEventListener('input', (e) => {
        if (masterGain) masterGain.gain.value = parseFloat(e.target.value);
    });

    document.getElementById('reverb').addEventListener('input', (e) => {
        if (reverbGain) reverbGain.gain.value = parseFloat(e.target.value);
    });

    // --- Init ---
    buildKeyboard();

    // Resume audio context on first click (Chrome autoplay policy)
    document.addEventListener('click', () => {
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    }, { once: true });

})();
