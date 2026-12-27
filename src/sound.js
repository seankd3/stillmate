// Stone on stone, synthesized: a few damped resonances under a click of noise.
let audio;
export const sound = { on: true };

function clack(blow) {
  if (!sound.on) return;
  audio ??= new AudioContext();
  strike(audio, audio.currentTime, blow);
}
function strike(audio, now, { pitch = 1, gain = 0.5, weight = 1 }) {
  const out = audio.createGain();
  out.gain.value = gain;
  out.connect(audio.destination);
  const buffer = audio.createBuffer(1, audio.sampleRate * 0.03, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
  const click = audio.createBufferSource();
  click.buffer = buffer;
  const band = audio.createBiquadFilter();
  band.type = 'bandpass'; band.frequency.value = 3400 * pitch; band.Q.value = 0.8;
  click.connect(band).connect(out);
  click.start(now);
  for (const [f, a, d] of [[2310, 0.16, 0.045], [3870, 0.09, 0.03], [1240, 0.13, 0.06], [168 / weight, 0.5, 0.07 * weight]]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f * pitch * (0.98 + Math.random() * 0.04);
    g.gain.setValueAtTime(a, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + d);
    o.connect(g).connect(out);
    o.start(now); o.stop(now + d);
  }
}
const WEIGHT = { p: 0.8, n: 1, b: 1, r: 1.1, q: 1.2, k: 1.3 };
const landing = (type) => ({ pitch: 1.12 - WEIGHT[type] * 0.12, weight: WEIGHT[type], gain: 0.45 });
const TAKEN = { pitch: 1.25, gain: 0.35, weight: 0.7 };
export const place = (type) => clack(landing(type));
export const lift = () => clack({ pitch: 1.4, gain: 0.08, weight: 0.6 });
export const capture = (type) => { clack(TAKEN); setTimeout(() => place(type), 45); };

/** The same sounds for a film. @param {Array<{ at: number, type: string, taken?: boolean }>} landings in seconds */
export async function mix(landings, seconds) {
  const tape = new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000);
  for (const { at, type, taken } of landings) {
    if (taken) strike(tape, at, TAKEN);
    strike(tape, at + (taken ? 0.045 : 0), landing(type));
  }
  return (await tape.startRendering()).getChannelData(0);
}
