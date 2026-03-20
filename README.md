# Harmonium

A web-based digital synthesizer that emulates an Indian harmonium — a traditional reed keyboard instrument. Play it directly in your browser with realistic sound synthesis, a bellows system, and support for both keyboard and mouse/touch input.

## Features

- **Realistic reed tone synthesis** using the Web Audio API with custom harmonic waveforms, detuned oscillators, sub-harmonics, and reed breath noise
- **Bellows simulation** — hold Space to pump air, which naturally leaks out over time (just like a real harmonium)
- **Indian classical note names** (Sa, Re, Ga, Ma, Pa, Dha, Ni) displayed on the keys
- **Volume and reverb controls**
- **Keyboard and mouse/touch input**
- No dependencies — pure HTML, CSS, and vanilla JavaScript

## Getting Started

No installation or build step required. Open `index.html` in any modern browser.

```
# Or use a local server if you prefer
npx serve .
```

## Controls

| Action | Input |
|--------|-------|
| Play white keys | `A S D F G H J K L ;` |
| Play black keys | `W E T Y U O P` |
| Pump bellows | Hold `Space` |
| Adjust volume | Volume slider |
| Adjust reverb | Reverb slider |

You can also click or touch the on-screen keys directly.

## How It Works

Each note is synthesized from multiple layered oscillators:

- A custom periodic wave with 12 harmonics for the main reed tone
- Detuned oscillators for natural chorus/beating
- An octave coupler and sub-harmonic for body
- A noise layer for reed breath texture
- An LFO for subtle tremolo

The bellows system modulates overall volume — notes only sound when there is air pressure, just like the real instrument.

## Browser Support

Requires a modern browser with Web Audio API support (Chrome, Firefox, Safari, Edge).

## Project Structure

```
index.html     — UI layout and structure
harmonium.js   — Audio synthesis, bellows, and interaction logic
style.css      — Styling, keyboard visuals, and responsive design
```
