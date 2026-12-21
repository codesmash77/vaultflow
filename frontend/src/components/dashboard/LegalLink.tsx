import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type LegalPage = 'privacy' | 'terms';

export function LegalLink({ page }: { page: LegalPage }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLAnchorElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const isPrivacy = page === 'privacy';
  const title = isPrivacy ? 'Privacy' : 'Terms & Conditions';

  return <Dialog open={open} onOpenChange={setOpen}>
    <a href={'/' + page + '.html'} ref={opener} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        setOpen(true);
      }}>{title}</a>
    <DialogContent ref={panel} id={id} tabIndex={-1} className="vf-legal-sheet" overlayClassName="vf-legal-veil"
      onOpenAutoFocus={(event) => { event.preventDefault(); panel.current?.focus({ preventScroll: true }); }}
      onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus({ preventScroll: true }); }}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>About the public, browser-only VaultFlow app.</DialogDescription>
      </DialogHeader>
      {isPrivacy ? (
        <div className="vf-legal-body">
          <h3>What stays in your browser</h3>
          <p>VaultFlow does not create accounts or send your ledger to a server. Your records stay in IndexedDB in your current browser profile, and theme, motion, view, period, and music preferences are saved locally. Music does not autoplay after refresh. The creator does not receive your transactions.</p>
          <h3>Exports and browser storage</h3>
          <p>CSV exports and JSON backups are files you control. VaultFlow does not upload them. Clearing this site’s data can remove your ledger; export a backup first.</p>
          <h3>Hosting and support</h3>
          <p>The host may process ordinary request data such as IP addresses, browser information, and requested pages to serve the site. See <a href="https://www.netlify.com/privacy/">Netlify’s Privacy Policy</a>. Don’t share financial records or backup files in public support threads.</p>
        </div>
      ) : (
        <div className="vf-legal-body">
          <h3>Personal budgeting</h3>
          <p>VaultFlow is a tool for organizing your own records, not financial advice. Check your entries, calculations, and projections before relying on them.</p>
          <h3>Accuracy and storage</h3>
          <p>Accuracy, availability, and continued browser storage are not guaranteed. You’re responsible for reviewing your numbers and saving backups.</p>
          <h3>Your backups</h3>
          <p>The public app saves records in your browser and cannot restore a lost ledger for you. Export a JSON backup before clearing site data or switching devices.</p>
        </div>
      )}
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Back to VaultFlow</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
