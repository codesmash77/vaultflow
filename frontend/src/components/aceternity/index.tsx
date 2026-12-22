import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface ManaMote {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
  tone: 'cyan' | 'emerald' | 'gold' | 'violet';
}

interface MoonPetal {
  id: number;
  left: string;
  top: string;
  scale: number;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
  rotateStart: number;
}

interface MeteorStreak {
  id: number;
  top: string;
  left: string;
  duration: number;
  delay: number;
  repeatDelay: number;
  tone: 'cyan' | 'gold';
}

const MANA_MOTES: ManaMote[] = Array.from({ length: 26 }, (_, i) => {
  const tones: ManaMote['tone'][] = ['cyan', 'emerald', 'gold', 'violet'];
  return {
    id: i,
    left: `${(i * 37 + 7) % 96}%`,
    top: `${(i * 29 + 11) % 92}%`,
    size: 2 + (i % 4),
    duration: 9 + (i % 7) * 2.2,
    delay: (i % 6) * 1.1,
    driftX: ((i % 5) - 2) * 26,
    driftY: -45 - (i % 4) * 25,
    tone: tones[i % tones.length],
  };
});

const BLUE_MOON_PETALS: MoonPetal[] = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: `${(i * 43 + 5) % 94}%`,
  top: `${(i * 31 + 4) % 85}%`,
  scale: 0.75 + (i % 3) * 0.25,
  duration: 14 + (i % 5) * 3,
  delay: (i % 5) * 1.8,
  driftX: 35 + (i % 4) * 18,
  driftY: 55 + (i % 3) * 25,
  rotateStart: (i * 45) % 360,
}));

const METEOR_STREAKS: MeteorStreak[] = [
  { id: 0, top: '8%', left: '12%', duration: 2.4, delay: 1, repeatDelay: 7, tone: 'cyan' },
  { id: 1, top: '16%', left: '58%', duration: 2.1, delay: 4.5, repeatDelay: 9, tone: 'gold' },
  { id: 2, top: '6%', left: '76%', duration: 2.6, delay: 7.5, repeatDelay: 11, tone: 'cyan' },
];

const MOTE_COLORS: Record<ManaMote['tone'], string> = {
  cyan: 'bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.85)]',
  emerald: 'bg-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.85)]',
  gold: 'bg-amber-200 shadow-[0_0_14px_rgba(253,230,138,0.9)]',
  violet: 'bg-indigo-300 shadow-[0_0_12px_rgba(165,180,252,0.85)]',
};

export function VaultFlowLogo({ className }: { className?: string }) {
  const reducedMotion = useReducedMotion();

  return (
    <div
      className={cn('relative flex h-11 w-11 shrink-0 items-center justify-center', className)}
      aria-hidden="true"
    >
      {/* Breathing outer mana halo */}
      <motion.div
        className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(52,211,153,0.35),rgba(34,211,238,0.18)_55%,transparent_72%)] blur-sm"
        animate={
          reducedMotion
            ? undefined
            : {
                scale: [0.95, 1.18, 0.95],
                opacity: [0.55, 0.95, 0.55],
              }
        }
        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Outer celestial rotating ring + orbiting spark */}
      <motion.svg
        viewBox="0 0 64 64"
        className="absolute inset-0 h-full w-full"
        animate={reducedMotion ? undefined : { rotate: 360 }}
        transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
      >
        <defs>
          <linearGradient id="vf-ring-outer" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke="url(#vf-ring-outer)"
          strokeWidth="1.5"
          strokeDasharray="10 5 2 5"
        />
        <circle cx="32" cy="3" r="2.6" fill="#67e8f9" />
        <circle cx="32" cy="61" r="1.8" fill="#fde68a" />
      </motion.svg>

      {/* Inner counter-rotating arcane diamond ring */}
      <motion.svg
        viewBox="0 0 64 64"
        className="absolute inset-0 h-full w-full"
        animate={reducedMotion ? undefined : { rotate: -360 }}
        transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
      >
        <polygon
          points="32,8 56,32 32,56 8,32"
          fill="none"
          stroke="rgba(103, 232, 249, 0.35)"
          strokeWidth="1.1"
        />
        <circle
          cx="32"
          cy="32"
          r="20"
          fill="rgba(9, 9, 11, 0.72)"
          stroke="rgba(52, 211, 153, 0.45)"
          strokeWidth="1"
        />
      </motion.svg>

      {/* Central shimmering VaultFlow V crest */}
      <motion.svg
        viewBox="0 0 36 36"
        className="relative z-10 h-6 w-6"
        animate={
          reducedMotion
            ? undefined
            : {
                scale: [1, 1.07, 1],
              }
        }
        transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
      >
        <defs>
          <linearGradient id="vf-crest" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6ee7b7" />
            <stop offset="55%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#c4b5fd" />
          </linearGradient>
        </defs>
        <path
          d="M8.5 10.5L18 26.5L27.5 10.5"
          fill="none"
          stroke="url(#vf-crest)"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <motion.path
          d="M13 8.5H23"
          fill="none"
          stroke="#fde68a"
          strokeWidth="2.4"
          strokeLinecap="round"
          animate={reducedMotion ? undefined : { opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.svg>
    </div>
  );
}

export function AuroraBackground({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <div className={cn('relative min-h-screen w-full overflow-x-hidden bg-zinc-950', className)}>
      {/* Frieren-inspired atmospheric mana aurora, starlight, petals & meteor trails */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        {/* Drifting ethereal aurora clouds */}
        <motion.div
          className="absolute -inset-[12%] opacity-45 blur-3xl will-change-transform [background-image:radial-gradient(ellipse_at_20%_15%,rgba(16,185,129,0.22),transparent_46%),radial-gradient(ellipse_at_82%_14%,rgba(34,211,238,0.2),transparent_45%),radial-gradient(ellipse_at_55%_82%,rgba(99,102,241,0.18),transparent_52%)]"
          animate={
            reducedMotion
              ? undefined
              : {
                  scale: [1, 1.07, 1],
                  x: [0, 24, -16, 0],
                  y: [0, -18, 12, 0],
                }
          }
          transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Faint rotating celestial magic circle in the deep night sky */}
        <motion.svg
          viewBox="0 0 400 400"
          className="absolute -right-24 -top-24 h-[480px] w-[480px] opacity-[0.07]"
          animate={reducedMotion ? undefined : { rotate: 360 }}
          transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
        >
          <circle cx="200" cy="200" r="180" fill="none" stroke="#67e8f9" strokeWidth="1.2" strokeDasharray="8 6" />
          <circle cx="200" cy="200" r="142" fill="none" stroke="#6ee7b7" strokeWidth="0.9" />
          <polygon
            points="200,28 349,286 51,286"
            fill="none"
            stroke="#a5b4fc"
            strokeWidth="0.9"
          />
          <polygon
            points="200,372 349,114 51,114"
            fill="none"
            stroke="#67e8f9"
            strokeWidth="0.9"
          />
        </motion.svg>

        {/* Era Meteor Shower streaks */}
        {!reducedMotion &&
          METEOR_STREAKS.map((meteor) => (
            <motion.div
              key={meteor.id}
              style={{ top: meteor.top, left: meteor.left }}
              className={cn(
                'absolute h-[1.5px] w-28 -rotate-[24deg] rounded-full',
                meteor.tone === 'cyan'
                  ? 'bg-gradient-to-r from-transparent via-cyan-300/90 to-white'
                  : 'bg-gradient-to-r from-transparent via-amber-200/90 to-white'
              )}
              initial={{ opacity: 0, x: -60, y: -30, scaleX: 0.4 }}
              animate={{
                opacity: [0, 0.9, 0.7, 0],
                x: [0, 260],
                y: [0, 115],
                scaleX: [0.4, 1.15, 0.6],
              }}
              transition={{
                duration: meteor.duration,
                delay: meteor.delay,
                repeat: Infinity,
                repeatDelay: meteor.repeatDelay,
                ease: 'easeOut',
              }}
            />
          ))}

        {/* Luminous floating mana motes */}
        {MANA_MOTES.map((mote) => (
          <motion.span
            key={mote.id}
            style={{
              left: mote.left,
              top: mote.top,
              width: mote.size,
              height: mote.size,
            }}
            className={cn('absolute rounded-full', MOTE_COLORS[mote.tone])}
            animate={
              reducedMotion
                ? { opacity: 0.35 }
                : {
                    opacity: [0.1, 0.75, 0.25, 0.8, 0.1],
                    x: [0, mote.driftX, mote.driftX * 0.4, 0],
                    y: [0, mote.driftY * 0.5, mote.driftY, 0],
                    scale: [0.8, 1.25, 0.9, 1.15, 0.8],
                  }
            }
            transition={{
              duration: mote.duration,
              delay: mote.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}

        {/* Drifting Blue Moon Weed (Sōgetsusō) glowing petals */}
        {!reducedMotion &&
          BLUE_MOON_PETALS.map((petal) => (
            <motion.svg
              key={petal.id}
              viewBox="0 0 20 20"
              style={{ left: petal.left, top: petal.top, scale: petal.scale }}
              className="absolute h-4 w-4 text-cyan-300/45 drop-shadow-[0_0_8px_rgba(34,211,238,0.45)]"
              initial={{ opacity: 0, rotate: petal.rotateStart }}
              animate={{
                opacity: [0, 0.6, 0.45, 0],
                x: [0, petal.driftX * 0.4, petal.driftX],
                y: [0, petal.driftY * 0.5, petal.driftY],
                rotate: [petal.rotateStart, petal.rotateStart + 160, petal.rotateStart + 320],
              }}
              transition={{
                duration: petal.duration,
                delay: petal.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            >
              <path
                d="M10 2C13 5 15 9 13.5 14C12 17 8 17 6.5 14C5 9 7 5 10 2Z"
                fill="currentColor"
              />
            </motion.svg>
          ))}
      </div>

      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function Spotlight({ className, fill = '#34d399' }: { className?: string; fill?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute z-0 h-[140%] w-[120%] opacity-0 animate-spotlight lg:w-[80%]',
        className
      )}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#spotlight-filter)">
        <ellipse
          cx="1924.71"
          cy="273.501"
          rx="1924.71"
          ry="273.501"
          transform="matrix(-0.822377 -0.568943 -0.568943 0.822377 3631.88 2291.09)"
          fill={fill}
          fillOpacity="0.16"
        />
      </g>
      <defs>
        <filter
          id="spotlight-filter"
          x="0.860352"
          y="0.838989"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="151" result="effect1_foregroundBlur_1065_8" />
        </filter>
      </defs>
    </svg>
  );
}

export function BentoGrid({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4', className)}>
      {children}
    </div>
  );
}

export function CardSpotlight({
  children,
  className,
  spotlightColor = 'rgba(16, 185, 129, 0.14)',
}: {
  children: React.ReactNode;
  className?: string;
  spotlightColor?: string;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);
  const reducedMotion = useReducedMotion();

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion || !divRef.current) return;
    const rect = divRef.current.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={divRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setOpacity(1)}
      onMouseLeave={() => setOpacity(0)}
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/75 p-5 backdrop-blur-xl transition-colors hover:border-white/20',
        className
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-2xl transition-opacity duration-300"
        style={{
          opacity: reducedMotion ? 0 : opacity,
          background: `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 65%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function HoverBorderGradient({
  children,
  className,
  containerClassName,
  onClick,
  type = 'button',
  disabled = false,
}: {
  children: React.ReactNode;
  className?: string;
  containerClassName?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'group relative inline-flex overflow-hidden rounded-full p-[1px] focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 focus:ring-offset-zinc-950 disabled:opacity-50',
        containerClassName
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-[-1000%] animate-[spin_5s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,#34d399_0%,#22d3ee_50%,#34d399_100%)] opacity-80 group-hover:opacity-100"
      />
      <span
        className={cn(
          'inline-flex h-full w-full items-center justify-center gap-2 rounded-full bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-50 backdrop-blur-3xl transition-colors group-hover:bg-zinc-900',
          className
        )}
      >
        {children}
      </span>
    </button>
  );
}

export interface DockItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}

export function FloatingDock({ items, className }: { items: DockItem[]; className?: string }) {
  const reducedMotion = useReducedMotion();

  return (
    <nav
      aria-label="Primary navigation"
      className={cn(
        'vf-touch-dock fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-white/15 bg-zinc-900/90 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl',
        className
      )}
    >
      {items.map((item) => (
        <motion.button
          key={item.id}
          type="button"
          aria-label={item.label}
          aria-current={item.active ? "page" : undefined}
          onClick={item.onClick}
          whileHover={reducedMotion ? undefined : { y: -2, scale: 1.04 }}
          whileTap={reducedMotion ? undefined : { scale: 0.97 }}
          className={cn(
            'vf-dock-item flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors',
            item.active
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
          )}
        >
          {item.icon}
          <span className="vf-dock-label">{item.label}</span>
        </motion.button>
      ))}
    </nav>
  );
}

export function AnimatedNumber({
  value,
  formatter,
  className,
}: {
  value: number;
  formatter: (n: number) => string;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.span
      key={value}
      initial={reducedMotion ? false : { opacity: 0.6, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn('tabular-nums', className)}
    >
      {formatter(value)}
    </motion.span>
  );
}
