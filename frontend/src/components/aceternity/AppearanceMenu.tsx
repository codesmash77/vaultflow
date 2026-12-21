import { useEffect, useId, useRef, useState } from 'react';
import { Moon, Music2, Pause, Play, SlidersHorizontal, Sun } from 'lucide-react';
import type { useAmbientMotion } from '@/hooks/useAmbientMotion';
import type { useVaultTheme } from '@/hooks/useVaultTheme';
import type { useWoodlandAudio } from '@/hooks/useWoodlandAudio';

interface AppearanceMenuProps extends ReturnType<typeof useVaultTheme> {
  ambient: ReturnType<typeof useAmbientMotion>;
  audio: ReturnType<typeof useWoodlandAudio>;
}

export function AppearanceMenu({ theme, chooseTheme, ambient, audio }: AppearanceMenuProps) {
  const [open, setOpen] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const id = useId();
  const light = theme === 'light';
  const soundOn = audio.phase === 'starting' || audio.phase === 'playing';
  const musicLabel = soundOn ? 'Stop Runeglass' : audio.musicWanted ? 'Resume Runeglass' : 'Play Runeglass';

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && !shell.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return <div className="vf-appearance" ref={shell}>
    <button ref={trigger} type="button" className="vf-appearance-trigger" aria-label="Appearance and sound"
      title="Appearance and sound" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
      onClick={() => setOpen((visible) => !visible)}>
      <span aria-hidden="true"><SlidersHorizontal size={16} /></span>
    </button>
    {open && <section id={id} className="vf-appearance-panel" role="dialog" aria-labelledby={id+'-title'}>
      <h2 id={id+'-title'}>Appearance and sound</h2>
      <button ref={first} type="button" className="vf-appearance-choice"
        aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'}
        title={light ? 'Light mode is active. Switch to dark mode.' : 'Dark mode is active. Switch to light mode.'}
        onClick={() => chooseTheme(light ? 'dark' : 'light')}>
        <span className="vf-appearance-icon" aria-hidden="true">{light ? <Moon size={15} /> : <Sun size={15} />}</span>
        <span><strong>Color theme</strong><small>{light ? 'Light · switch to Dark' : 'Dark · switch to Light'}</small></span>
      </button>
      <button type="button" className="vf-appearance-choice" aria-label={ambient.label} title={ambient.title}
        onClick={ambient.toggle}>
        <span className="vf-appearance-icon" aria-hidden="true">{ambient.still ? <Play size={15} /> : <Pause size={15} />}</span>
        <span><strong>Scenery and logo</strong><small>{ambient.systemStill ? 'Off · reduced motion is on' : ambient.still ? 'Paused · tap to resume' : 'Moving · tap to pause'}</small></span>
      </button>
      {ambient.systemStill && <p className="vf-appearance-tip" role="status">Your system requests reduced motion. Play here without changing that setting.</p>}
      {ambient.motion !== 'system' && <button type="button" className="vf-ambient-reset" onClick={ambient.followDevice}>Use device motion setting</button>}
      <button type="button" className="vf-appearance-choice"
        aria-label={musicLabel}
        aria-pressed={soundOn} title={musicLabel}
        onClick={() => void audio.toggle()}>
        <span className="vf-appearance-icon" aria-hidden="true"><Music2 size={15} /></span>
        <span><strong>Runeglass</strong><small>{soundOn ? 'Original synth · tap to stop' : audio.musicWanted ? 'Original synth · tap to resume' : 'Original synth · tap to play'}</small></span>
      </button>
      {audio.phase === 'unavailable' && <p className="vf-appearance-tip" role="status">Music could not start.</p>}
    </section>}
  </div>;
}
