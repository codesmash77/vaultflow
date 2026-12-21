import { readVaultPreferences, writeVaultPreferences } from '@/lib/preferences';
import { useEffect, useRef, useState } from 'react';

import { BAR, createRuneglass } from '@/lib/runeglass';

function createLoop(context: AudioContext) {
  const music = createRuneglass(context, context.destination);
  let clock: number | undefined;
  let next = 0;
  let bar = 0;
  const schedule = () => {
    if (next < context.currentTime) next = context.currentTime + 0.045;
    while (next < context.currentTime + 0.16) {
      music.scheduleBar(bar++, next);
      next += BAR;
    }
  };
  return {
    start() {
      next = context.currentTime + 0.035;
      schedule();
      clock = window.setInterval(schedule, 65);
    },
    stop() {
      if (clock !== undefined) window.clearInterval(clock);
      music.stop();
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
