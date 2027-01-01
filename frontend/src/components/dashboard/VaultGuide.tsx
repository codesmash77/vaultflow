import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import './VaultGuide.css';

const GUIDE_KEY = 'vaultflow-guide:v1';

export function hasDismissedVaultGuide() {
  try { return localStorage.getItem(GUIDE_KEY) === 'seen'; }
  catch { return false; }
}

export function markVaultGuideSeen() {
  try { localStorage.setItem(GUIDE_KEY, 'seen'); } catch { /* Session state still works. */ }
}

const sections = [
  ['Start here', 'Open Accounts to set up a bank account, card or cash balance. Or choose Log Transaction and create an account and category as you go.'],
  ['Overview', 'Use the month arrows or the month label to jump to a period. Check balances, cash flow and recent activity. Select a recent entry to edit it.'],
  ['Ledger', 'Log income, spending or a transfer between accounts. Search or filter entries and open a row to edit it. Use Import CSV to review and map a statement, or Export CSV for a spreadsheet.'],
  ['Budgets', 'Create spending categories and give them monthly limits, with rollover if you want it. Switch months to see how much you’ve used and what’s left.'],
  ['Goals & Bills', 'Set a savings target and log contributions. Create recurring rent, bills or paychecks under New Rule. Enable automatic logging for pending expected entries while VaultFlow is open, or use Post Due manually. Expected entries are excluded from actual balances until explicitly cleared. No actual payment is made.'],
  ['Accounts & backups', 'Manage accounts, currency and the budget start day. Use JSON Backup for a full copy of your ledger. Restore JSON replaces the current ledger after confirmation. Keep a backup before resetting data or switching browsers.'],
  ['Make it yours', 'Open Appearance and sound for the theme, scenery motion and optional music. Use the footer’s Install app for phone instructions. The public ledger stays in this browser and works offline after loading.'],
] as const;

export function VaultGuideNudge({ onOpen, onSkip }: { onOpen: () => void; onSkip: () => void }) {
  return <div className="vf-guide-nudge">
    <span><BookOpen size={15} aria-hidden="true" /> New to VaultFlow?</span>
    <button type="button" aria-haspopup="dialog" onClick={onOpen}>Quick guide</button>
    <button type="button" onClick={onSkip}>Skip hints</button>
  </div>;
}

export function VaultGuideDialog({ open, setOpen, restoreFocus }: {
  open: boolean;
  setOpen: (value: boolean) => void;
  restoreFocus: () => void;
}) {
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="vf-legal-sheet vf-guide-sheet" overlayClassName="vf-legal-veil"
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <DialogHeader>
        <DialogTitle>VaultFlow quick guide</DialogTitle>
        <DialogDescription>Get started, then come back anytime through Help in the footer.</DialogDescription>
      </DialogHeader>
      <ol className="vf-legal-body vf-guide-list">
        {sections.map(([title, copy], index) => <li key={title}>
          <span className="vf-guide-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
          <div><h3>{title}</h3><p>{copy}</p></div>
        </li>)}
      </ol>
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Done</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
