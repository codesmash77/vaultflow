// Runeglass: an original 16-bar score, authored for VaultFlow. All voices are
// synthesized in the browser; no recordings, sample libraries or downloads.
export const BEAT = 60 / 104;
export const BAR = 4 * BEAT;
const FLOOR = 0.0001;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

type Tone = [beat: number, midi: number, strength: number];
type Bar = { root: number; chord: number[]; rune: Tone[] };
const score: Bar[] = [
  { root: 37, chord: [49, 56, 59, 63, 64], rune: [[0.5, 76, .25], [1.25, 73, .15], [2, 80, .18], [2.75, 78, .15], [3.5, 75, .15]] },
  { root: 33, chord: [45, 52, 56, 59, 63], rune: [[0, 76, .24], [1, 73, .14], [2.5, 71, .16], [3.5, 75, .14]] },
  { root: 35, chord: [47, 52, 57, 59, 64], rune: [[0.5, 78, .19], [1.25, 76, .15], [2, 81, .18], [3.25, 76, .15]] },
  { root: 32, chord: [44, 51, 54, 59, 61], rune: [[0, 75, .20], [1.5, 73, .13], [2.25, 71, .15], [3.5, 68, .13]] },
  { root: 37, chord: [49, 56, 59, 63, 64], rune: [[0, 73, .22], [.75, 76, .18], [1.5, 80, .20], [2.5, 83, .23], [3.25, 78, .17]] },
  { root: 33, chord: [45, 52, 56, 59, 63], rune: [[0, 76, .23], [.75, 73, .16], [1.5, 75, .16], [2.5, 80, .19], [3.5, 83, .15]] },
  { root: 30, chord: [42, 49, 52, 56, 59], rune: [[0, 85, .23], [.5, 83, .13], [1.25, 81, .16], [2, 76, .19], [3.25, 80, .15]] },
  { root: 32, chord: [44, 51, 54, 60, 61], rune: [[0, 78, .20], [1, 75, .17], [2, 72, .22], [2.75, 75, .16], [3.5, 80, .18]] },
  { root: 37, chord: [49, 56, 59, 64, 68], rune: [[0, 88, .25], [.75, 85, .17], [1.5, 83, .18], [2, 92, .20], [2.75, 90, .17], [3.5, 87, .17]] },
  { root: 40, chord: [52, 59, 61, 66, 68], rune: [[0, 88, .24], [1, 83, .16], [1.75, 90, .19], [2.5, 85, .20], [3.5, 83, .15]] },
  { root: 30, chord: [42, 49, 52, 56, 59], rune: [[0, 85, .24], [.75, 88, .17], [1.5, 92, .20], [2.5, 95, .17], [3.25, 90, .17]] },
  { root: 33, chord: [45, 52, 56, 59, 63], rune: [[0, 88, .22], [.75, 87, .15], [1.75, 85, .19], [2.5, 83, .18], [3.25, 80, .14]] },
  { root: 35, chord: [47, 52, 57, 61, 64], rune: [[0, 81, .23], [1, 76, .14], [2, 85, .18], [3.25, 83, .13]] },
  { root: 33, chord: [45, 52, 56, 59, 63], rune: [[0, 76, .21], [1.5, 75, .15], [2.5, 73, .17], [3.25, 71, .12]] },
  { root: 32, chord: [44, 51, 54, 59, 61], rune: [[0, 78, .20], [1, 75, .15], [2.5, 73, .13]] },
  { root: 37, chord: [49, 56, 59, 63, 64], rune: [[0, 73, .18], [1.5, 80, .12], [2.75, 76, .11]] },
];

function envelope(param: AudioParam, time: number, peak: number, attack: number, hold: number, end: number) {
  param.setValueAtTime(FLOOR, time);
  param.linearRampToValueAtTime(peak, time + attack);
  param.exponentialRampToValueAtTime(Math.max(peak * .29, FLOOR * 2), time + hold);
  param.exponentialRampToValueAtTime(FLOOR, time + end);
}

function spread(context: BaseAudioContext, voice: GainNode, output: AudioNode, pan: number) {
  // Older Safari can still play a centered mix.
  const stereo = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
  if (stereo) {
    stereo.pan.value = pan;
    voice.connect(stereo).connect(output);
  } else {
    voice.connect(output);
  }
  return () => { voice.disconnect(); stereo?.disconnect(); };
}

function pluck(ctx: BaseAudioContext, output: AudioNode, midi: number, time: number, peak: number, pan: number) {
  const pitch = hz(midi);
  const voice = ctx.createGain();
  const release = spread(ctx, voice, output, pan);
  envelope(voice.gain, time, peak, .014, .17, 1.18);
  const carrier = ctx.createOscillator(), mod = ctx.createOscillator(), index = ctx.createGain();
  carrier.frequency.value = pitch;
  mod.frequency.value = pitch * 1.997;
  envelope(index.gain, time, pitch * .78, .008, .13, .8);
  mod.connect(index).connect(carrier.frequency);
  carrier.connect(voice);
  carrier.start(time); mod.start(time);
  carrier.stop(time + 1.2); mod.stop(time + 1.2);
  carrier.onended = () => { carrier.disconnect(); mod.disconnect(); index.disconnect(); release(); };
}

function bed(ctx: BaseAudioContext, output: AudioNode, midi: number, time: number, gain: number, pan: number, bass = false) {
  const voice = ctx.createGain();
  const span = bass ? .78 : BAR + .92;
  const release = spread(ctx, voice, output, pan);
  envelope(voice.gain, time, gain, bass ? .038 : .48, bass ? .31 : 1.6, span);
  const low = ctx.createOscillator(), harmonic = ctx.createOscillator(), partial = ctx.createGain();
  low.frequency.value = hz(midi);
  harmonic.type = 'triangle';
  harmonic.frequency.value = hz(midi + (bass ? 12 : 0));
  harmonic.detune.value = bass ? 2 : pan * 7 + 2;
  partial.gain.value = bass ? .26 : .24;
  low.connect(voice); harmonic.connect(partial).connect(voice);
  low.start(time); harmonic.start(time);
  low.stop(time + span + .02); harmonic.stop(time + span + .02);
  low.onended = () => { low.disconnect(); harmonic.disconnect(); partial.disconnect(); release(); };
}

function pulse(ctx: BaseAudioContext, output: AudioNode, time: number, peak: number, high: boolean, pan: number) {
  const voice = ctx.createGain(), oscillator = ctx.createOscillator();
  const release = spread(ctx, voice, output, pan);
  const end = high ? .105 : .22;
  oscillator.type = high ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(high ? 1460 : 112, time);
  oscillator.frequency.exponentialRampToValueAtTime(high ? 610 : 45, time + end * .63);
  envelope(voice.gain, time, peak, .009, .045, end);
  oscillator.connect(voice);
  oscillator.start(time); oscillator.stop(time + end + .02);
  oscillator.onended = () => { oscillator.disconnect(); release(); };
}

export function createRuneglass(context: BaseAudioContext, output: AudioNode) {
  const melodic = context.createGain();
  const highPass = context.createBiquadFilter();
  highPass.type = 'highpass'; highPass.frequency.value = 28; highPass.Q.value = .58;
  const color = context.createBiquadFilter();
  color.type = 'lowpass'; color.frequency.value = 4650; color.Q.value = .4;
  const master = context.createGain();
  master.gain.value = .18;
  melodic.connect(highPass);
  highPass.connect(color).connect(master).connect(output);

  for (const [beats, pan, gain] of [[.75, -.58, .17], [1.28, .63, .11], [1.92, -.37, .055]]) {
    const delay = context.createDelay(2), wet = context.createGain();
    delay.delayTime.value = BEAT * beats;
    wet.gain.value = gain;
    melodic.connect(delay).connect(wet);
    if (typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      wet.connect(panner).connect(highPass);
    } else {
      wet.connect(highPass);
    }
  }

  return {
    scheduleBar(number: number, time: number) {
      const i = number % score.length;
      const { root, chord, rune } = score[i];
      const climb = i >= 4 && i < 8, crest = i >= 8 && i < 13, settle = i >= 14;
      const level = crest ? 1.14 : settle ? .79 : 1;
      chord.forEach((midi, voice) => bed(context, highPass, midi, time + .026 * voice, (.045 - .005 * voice) * level, [-.52, .45, -.35, .54, -.18][voice]));
      for (const [step, strength] of (crest ? [[0, .22], [1.5, .119], [2.5, .15], [3.5, .10]] : climb ? [[0, .185], [1.75, .10], [2.75, .13]] : [[0, .15], [2.5, .105]])) {
        bed(context, highPass, root + (step === 3.5 ? 7 : 0), time + BEAT * step, strength * level, 0, true);
      }
      rune.forEach(([step, midi, strength], voice) => {
        pluck(context, melodic, midi, time + BEAT * step, strength * level, [-.30, .25, -.14, .33][voice % 4]);
        if (crest && (voice === 0 || voice === 3)) pluck(context, melodic, midi - 12, time + BEAT * (step + .09), .072, .39);
      });
      if (climb || crest) {
        pulse(context, highPass, time, .11 * level, false, 0);
        pulse(context, highPass, time + BEAT * 2.5, .08 * level, false, 0);
        [1.5, 2.25, 3.5].forEach((step, idx) => pulse(context, melodic, time + step * BEAT, crest ? .027 : .017, true, idx % 2 ? .67 : -.55));
      }
      if (crest) pluck(context, melodic, chord[3] + 24, time + BEAT * 3.75, .045, .64);
    },
    stop() { master.gain.value = 0; master.disconnect(); },
  };
}
