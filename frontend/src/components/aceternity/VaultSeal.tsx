import { useId } from 'react';
import './vault-seal.css';

/** Decorative identity for the already accessible VaultFlow home button. */
export function VaultSeal() {
  const metal = useId();
  return <svg className="vf-mark vf-seal" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={metal} x1=".14" y1="0" x2=".82" y2="1">
        <stop stopColor="var(--vf-seal-hilight)"/>
        <stop offset=".49" stopColor="var(--vf-seal-gold)"/>
        <stop offset="1" stopColor="var(--vf-seal-shadow)"/>
      </linearGradient>
    </defs>
    <path d="M14 20 A22 22 0 0 1 25 13 M39 13 A22 22 0 0 1 50 20" fill="none" stroke="var(--vf-seal-arc)" strokeWidth="2.4" strokeLinecap="round"/>
    <path d="M8 21 L21 27 L32 48 L43 27 L56 21 L32 56 Z" fill={`url(#${metal})`}/>
    <path d="M8 21 L21 27 L32 48 L32 56 Z" fill="var(--vf-seal-shadow)" opacity=".48"/>
    <path d="M17 25 L32 52 L47 25" fill="none" stroke="var(--vf-seal-line)" strokeWidth="1.3" strokeLinejoin="round" opacity=".8"/>
    <path className="vf-seal-glint" d="M32 3 L34.1 11.9 L41 14 L34.1 16.1 L32 24 L29.9 16.1 L23 14 L29.9 11.9 Z" fill="var(--vf-seal-star)"/>
  </svg>;
}
