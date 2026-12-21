import { readVaultPreferences, writeVaultPreferences } from '@/lib/preferences';
import { useEffect, useRef, useState } from 'react';

// Original eight-bar arpeggio. No samples, recordings, or network requests.
const BARS: Array<Array<number | null>> = [
  [50, 57, 62, 64, 66, 64, 62, null],
  [47, 54, 59, 62, 66, 64, 59, null],
  [43, 50, 55, 57, 59, 62, 57, null],
  [45, 52, 57, 59, 64, 62, 57, null],
  [50, 57, 62, 66, 69, 66, 64, null],
  [47, 54, 59, 64, 66, 62, 59, null],
  [43, 55, 57, 62, 59, 57, 55, null],
  [45, 52, 57, 64, 62, 59, null, null],
];
const STEP_SECONDS = 60 / 67 / 2;
const REST = 0.0001;

function pluck(context: AudioContext, output: AudioNode, midi: number, time: number, accent: number) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const voice = context.createGain();
  voice.gain.setValueAtTime(REST, time);
  voice.gain.linearRampToValueAtTime(accent, time + 0.025);
  voice.gain.exponentialRampToValueAtTime(accent * 0.26, time + 0.19);
  voice.gain.exponentialRampToValueAtTime(REST, time + 1.65);
  voice.connect(output);
  const primary = context.createOscillator();
  primary.type = 'triangle';
  primary.frequency.setValueAtTime(hz, time);
  primary.connect(voice);
  const shimmer = context.createOscillator();
  const partial = context.createGain();
  partial.gain.value = 0.105;
  shimmer.type = 'sine';
  shimmer.frequency.setValueAtTime(hz * 2.003, time);
  shimmer.connect(partial).connect(voice);
  primary.start(time);
  shimmer.start(time);
  primary.stop(time + 1.7);
  shimmer.stop(time + 1.7);
  primary.onended = () => { primary.disconnect(); shimmer.disconnect(); partial.disconnect(); voice.disconnect(); };
}

function createLoop(context: AudioContext) {
  const tone = context.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 1460;
  tone.Q.value = 0.35;

  const master = context.createGain();
  master.gain.value = 0.095;
  tone.connect(master);
  const delay = context.createDelay(1);
  delay.delayTime.value = 0.29;
  const wet = context.createGain();
  wet.gain.value = 0.18;
  const feedback = context.createGain();
  feedback.gain.value = 0.14;
  tone.connect(delay);
  delay.connect(wet).connect(master);
  delay.connect(feedback).connect(delay);
  master.connect(context.destination);

  let clock: number | undefined;
  let next = 0;
  let step = 0;
  const schedule = () => {
    if (next < context.currentTime) next = context.currentTime + 0.045;
    while (next < context.currentTime + 0.16) {
      const index = step % 8;
      const note = BARS[Math.floor(step / 8) % BARS.length][index];
      if (note !== null) pluck(context, tone, note, next, index === 0 ? 0.2 : index % 2 === 0 ? 0.15 : 0.118);
      step += 1;
      next += STEP_SECONDS;
    }
  };
  return {
    start() {
      next = context.currentTime + 0.035;
      schedule();
      clock = window.setInterval(schedule, 60);
    },
    stop() {
      if (clock !== undefined) window.clearInterval(clock);
      master.gain.value = 0;
      master.disconnect();
      void context.close().catch(() => {});
    },
  };
}

type Loop = ReturnType<typeof createLoop>;
type Phase = 'off' | 'starting' | 'playing' | 'unavailable';

export function useWoodlandAudio() {
  const [phase, setPhase] = useState<Phase>('off');
  const [musicWanted, setMusicWanted] = useState(() => readVaultPreferences().musicWanted);
  const current = useRef<Loop | null>(null);
  const stop = () => {
    current.current?.stop();
    current.current = null;
  };

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && current.current) {
        stop();
        setPhase('off');
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      stop();
    };
  }, []);

  const toggle = async () => {
    if (current.current) {
      stop();
      setPhase('off');
      setMusicWanted(false);
      writeVaultPreferences({ musicWanted: false });
      return;
    }
    if (typeof window.AudioContext !== 'function') {
      setPhase('unavailable');
      return;
    }
    let context: AudioContext | undefined;
    let loop: Loop | undefined;
    try {
      context = new AudioContext();
      loop = createLoop(context);
      current.current = loop;
      setPhase('starting');
      await context.resume();
      if (current.current !== loop) return;
      loop.start();
      setPhase('playing');
      setMusicWanted(true);
      writeVaultPreferences({ musicWanted: true });
    } catch {
      if (loop && current.current !== loop) return;
      if (current.current) stop();
      else void context?.close().catch(() => {});
      setPhase('unavailable');
    }
  };
  return { phase, toggle, musicWanted };
}
