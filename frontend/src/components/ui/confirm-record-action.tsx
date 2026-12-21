import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface RecordAction {
  title: string;
  detail: string;
  label?: string;
  run?: () => Promise<void>;
}

export function ConfirmRecordAction({ action, onClose }: { action: RecordAction | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => {
    setError('');
    onClose();
  };
  return (
    <Dialog open={Boolean(action)} onOpenChange={(open) => !open && !busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{action?.title}</DialogTitle>
          <DialogDescription>{action?.detail}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-rose-400" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            {action?.run ? 'Cancel' : 'Close'}
          </Button>
          {action?.run && (
            <Button type="button" variant="destructive" disabled={busy} onClick={async () => {
              if (!action.run) return;
              setBusy(true);
              setError('');
              try {
                await action.run();
                close();
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'The change could not be saved.');
              } finally {
                setBusy(false);
              }
            }}>
              {busy ? 'Working…' : action.label ?? 'Confirm Delete'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
