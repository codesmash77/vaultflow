import type { Ref } from 'react';
import { InstallLink } from '@/components/dashboard/InstallLink';
import { LegalLink } from '@/components/dashboard/LegalLink';
import './LedgerColophon.css';

function LedgerIllumination() {
  return (
    <svg className="vf-colophon-ornament" viewBox="0 0 416 196" fill="none"
      aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="vf-colophon-halo">
          <stop stopColor="currentColor" stopOpacity=".25" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="vf-colophon-halo" cx="215" cy="103" rx="137" ry="95" fill="url(#vf-colophon-halo)" />
      <g stroke="currentColor" strokeWidth=".75">
        <circle cx="213" cy="94" r="65" opacity=".34" />
        <circle cx="213" cy="94" r="56" strokeDasharray="1 4" opacity=".43" />
        <path d="M213 15v21m0 133v13M132 94h24m113 0h26M162 47l7 8m89 79 8 8m-3-97-7 8m-84 80-8 8" opacity=".55" />
        <path d="M213 80c-11-11-22-14-44-11v39c16-3 30 1 44 13 13-12 28-16 44-13V69c-22-3-33 0-44 11Z" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M213 80v41m-33-39c10 0 18 3 25 7m-25 1c10 0 18 3 25 7m-25 1c10 0 18 3 25 7m16-16c7-4 15-7 25-7m-25 15c7-4 15-7 25-7m-25 15c7-4 15-7 25-7" opacity=".72" strokeLinecap="round" />
        <path d="M132 149c-34 0-63-24-82-60 5 34 26 66 70 71m160-11c34 0 63-24 82-60-5 34-26 66-70 71" opacity=".73" />
        <path d="M78 128c-14-4-23-9-25-24 15 3 23 11 25 24Zm16 12c-13 0-25-4-31-17 17 0 27 5 31 17Zm18 8c-15 2-28 1-34-11 15-3 26-1 34 11Zm-20-13c0-10-3-18-12-24-3 10 1 19 12 24Zm14 10c2-10 0-19-8-27-6 11-3 20 8 27Zm-32-22c2-8 1-15-5-23-6 8-4 16 5 23Z" opacity=".78" />
        <path d="M334 128c14-4 23-9 25-24-15 3-23 11-25 24Zm-16 12c13 0 25-4 31-17-17 0-27 5-31 17Zm-18 8c15 2 28 1 34-11-15-3-26-1-34 11Zm20-13c0-10 3-18 12-24 3 10-1 19-12 24Zm-14 10c-2-10 0-19 8-27 6 11 3 20-8 27Zm32-22c-2-8-1-15 5-23 6 8 4 16-5 23Z" opacity=".78" />
        <path d="m213 39 2.1 5.9 5.9 2.1-5.9 2.1-2.1 5.9-2.1-5.9-5.9-2.1 5.9-2.1 2.1-5.9Z" />
        <path d="m103 52 1.2 3.8 3.8 1.2-3.8 1.2-1.2 3.8-1.2-3.8-3.8-1.2 3.8-1.2Zm220-7 1.3 3.7 3.7 1.3-3.7 1.3-1.3 3.7-1.3-3.7-3.7-1.3 3.7-1.3ZM209 146l4-4 4 4-4 4-4-4Z" opacity=".72" />
      </g>
      <g fill="currentColor" opacity=".74">
        <circle cx="124" cy="66" r="1.7" /><circle cx="136" cy="125" r="1.3" />
        <circle cx="294" cy="74" r="1.6" /><circle cx="310" cy="59" r="1.2" />
        <circle cx="188" cy="47" r="1.5" /><circle cx="237" cy="137" r="1.3" />
        <circle cx="170" cy="147" r="1.7" /><circle cx="282" cy="129" r="1.1" />
      </g>
    </svg>
  );
}

export function LedgerColophon({ localOnly, onHelp, helpRef }: {
  localOnly: boolean;
  onHelp: () => void;
  helpRef: Ref<HTMLButtonElement>;
}) {
  return (
    <footer className="vf-colophon" aria-label="VaultFlow information">
      <div className="vf-colophon-story">
        <div className="vf-colophon-copy">
          <p className="vf-colophon-eyebrow"><span aria-hidden="true">✧</span> VaultFlow <span aria-hidden="true">/</span> Colophon</p>
          <h2>Keep what you grow<span aria-hidden="true">.</span></h2>
          {localOnly && <p className="vf-colophon-note">Your ledger stays in this browser. Export a backup to keep a copy.</p>}
        </div>
        <LedgerIllumination />
      </div>
      <div className="vf-colophon-imprint">
        <p>© 2026 codesmash77</p>
        <nav aria-label="App information">
          <button ref={helpRef} type="button" aria-haspopup="dialog" onClick={onHelp}>Help</button>
          <InstallLink />
          <LegalLink page="privacy" />
          <LegalLink page="terms" />
          <a href="https://github.com/codesmash77" aria-label="codesmash77 on GitHub">GitHub</a>
        </nav>
      </div>
    </footer>
  );
}
