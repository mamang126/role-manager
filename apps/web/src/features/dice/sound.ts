/*
 * The sounds of the dice, made in the browser with Web Audio: no files to download (D-60).
 */

let context: AudioContext | undefined;
let playing: AudioScheduledSourceNode[] = [];

/** Browsers only let sound start from a gesture: call this from the tap that throws. */
export function unlockSound() {
  if (typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
}

function play(source: AudioScheduledSourceNode, start: number, stop: number) {
  playing.push(source);
  source.start(start);
  source.stop(stop);
}

/** One knock of a die: a very short burst of filtered noise. */
function knock(audio: AudioContext, at: number, volume: number) {
  const length = Math.floor(audio.sampleRate * 0.04);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1500 + Math.random() * 2000;
  const gain = audio.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  play(source, at, at + 0.05);
}

/** Knocks that get further apart and softer, as dice that are stopping. */
export function playRattle(dice: number) {
  if (!context) return;
  stopSounds();
  const knocks = Math.min(16, 6 + dice * 2);
  for (let i = 0; i < knocks; i++) {
    const part = i / knocks;
    knock(
      context,
      context.currentTime + part ** 1.6 * 1.1 + Math.random() * 0.03,
      0.5 * (1 - part * 0.7),
    );
  }
}

/** A rising chime for a natural 20, a falling one for a natural 1. */
export function playNatural(natural: 1 | 20) {
  if (!context) return;
  const notes = natural === 20 ? [523, 659, 784, 1047] : [220, 185, 147];
  notes.forEach((frequency, i) => {
    const at = context!.currentTime + i * 0.12;
    const tone = context!.createOscillator();
    tone.type = "triangle";
    tone.frequency.value = frequency;
    const gain = context!.createGain();
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    tone.connect(gain).connect(context!.destination);
    play(tone, at, at + 0.3);
  });
}

export function stopSounds() {
  for (const source of playing) source.stop();
  playing = [];
}
