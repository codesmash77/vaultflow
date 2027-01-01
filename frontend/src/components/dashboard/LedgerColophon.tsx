import type { Ref } from 'react';
import { InstallLink } from '@/components/dashboard/InstallLink';
import { LegalLink } from '@/components/dashboard/LegalLink';
import './LedgerColophon.css';

/** Compact app information, using the same surface as the ledger cards. */
export function LedgerColophon({ localOnly, onHelp, helpRef }: {
  localOnly: boolean;
  onHelp: () => void;
  helpRef: Ref<HTMLButtonElement>;
}) {
  return (
    <footer className="vf-footer vf-ledger-footer" aria-label="VaultFlow information">
      <div className="vf-ledger-footer-copy">
        <p className="vf-ledger-footer-brand">VaultFlow <span aria-hidden="true">·</span> <span>© codesmash77</span></p>
        {localOnly && <p>Your ledger stays in this browser. Export a backup to keep a copy.</p>}
      </div>
      <nav aria-label="App information">
        <button ref={helpRef} type="button" aria-haspopup="dialog" onClick={onHelp}>Help</button>
        <InstallLink />
        <LegalLink page="privacy" />
        <LegalLink page="terms" />
        <a href="https://github.com/codesmash77" aria-label="codesmash77 on GitHub">GitHub</a>
      </nav>
    </footer>
  );
}
