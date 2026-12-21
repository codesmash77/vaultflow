import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

interface InstallRequest extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function InstallLink() {
  const [installed, setInstalled] = useState(isStandalone);
  const [request, setRequest] = useState<InstallRequest | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      setRequest(event as InstallRequest);
    };
    const finish = () => {
      setRequest(null);
      setOpen(false);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', finish);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', finish);
    };
  }, []);

  if (installed) return null;

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger type="button">Install app</DialogTrigger>
    <DialogContent className="vf-legal-sheet" overlayClassName="vf-legal-veil">
      <DialogHeader>
        <DialogTitle>Install VaultFlow</DialogTitle>
        <DialogDescription>Open VaultFlow from your home screen and use your ledger offline.</DialogDescription>
      </DialogHeader>
      <div className="vf-legal-body">
        <h3>iPhone or iPad</h3>
        <p>Open this site directly in Safari. Tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add.</p>
        <h3>Android</h3>
        <p>Open this site directly in Chrome. In the ⋮ menu, choose Install app or Add to Home screen and follow the prompts.</p>
        <h3>Already tracking transactions?</h3>
        <p>Export a VaultFlow backup before switching browsers or removing an existing installation.</p>
      </div>
      {request && <div className="flex justify-end">
        <Button type="button" onClick={async () => {
          setRequest(null);
          try {
            await request.prompt();
            if ((await request.userChoice).outcome === 'accepted') {
              setOpen(false);
              setInstalled(true);
            }
          } catch {
            // The browser's install menu remains available when the native event expires.
          }
        }}>Install VaultFlow</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
