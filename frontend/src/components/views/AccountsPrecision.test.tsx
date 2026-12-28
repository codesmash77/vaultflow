import { render, screen, fireEvent } from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {AccountsView} from './AccountsView';
import {createTestSnapshot} from '@/test/fixtures';
vi.mock('@/components/aceternity',()=>({CardSpotlight:({children}:{children:React.ReactNode})=><div>{children}</div>}));
it('shows individually denominated balances and only compares positive default-currency values',()=>{
 const snapshot=createTestSnapshot();snapshot.accounts[0].currency='USD';snapshot.accounts[0].opening_balance_cents=10001;snapshot.accounts[1].currency='AED';snapshot.accounts[1].opening_balance_cents=900000;snapshot.transactions=[];
 render(<AccountsView snapshot={snapshot} syncStatus="local" pendingCount={0} serverHealth={null} onForceSync={vi.fn()} onSaveAccount={vi.fn()} onDeleteAccount={vi.fn()} onUpdateSettings={vi.fn()} onRestoreSnapshot={vi.fn()} onResetWorkspace={vi.fn()}/>);
 expect(screen.getByText(/Positive known balances in USD only/)).toBeVisible();expect(screen.getByText(/Accounts in other currencies are shown separately/)).toBeVisible();expect(screen.getByText('Test Checking (Checking)')).toBeVisible();expect(screen.queryByText('Test Savings (Savings)')).not.toBeInTheDocument();expect(screen.getAllByText('$100.01').length).toBeGreaterThan(0);
});


it('refuses JSON export of a nonfinite stored amount with visible feedback and no download',async()=>{
 const snapshot=createTestSnapshot();snapshot.accounts[0].opening_balance_cents=Number.NaN;
 const before=structuredClone(snapshot);const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 try {
  render(<AccountsView snapshot={snapshot} syncStatus="local" pendingCount={0} serverHealth={null} onCheckExport={vi.fn().mockResolvedValue(true)} onForceSync={vi.fn()} onSaveAccount={vi.fn()} onDeleteAccount={vi.fn()} onUpdateSettings={vi.fn()} onRestoreSnapshot={vi.fn()} onResetWorkspace={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button',{name:'JSON Backup'}));
  expect(await screen.findByText(/No file was exported and your ledger was not changed/)).toBeVisible();
  expect(click).not.toHaveBeenCalled();expect(snapshot).toEqual(before);
 } finally {click.mockRestore();}
});

it('exposes a genuine focusable Restore JSON button and opens only the file chooser', () => {
 const snapshot=createTestSnapshot(),restore=vi.fn();
 const {container}=render(<AccountsView snapshot={snapshot} syncStatus="local" pendingCount={0} serverHealth={null} onForceSync={vi.fn()} onSaveAccount={vi.fn()} onDeleteAccount={vi.fn()} onUpdateSettings={vi.fn()} onRestoreSnapshot={restore} onResetWorkspace={vi.fn()}/>);
 const button=screen.getByRole('button',{name:'Restore JSON'});
 const input=container.querySelector('input[type=file]') as HTMLInputElement;
 const click=vi.spyOn(input,'click').mockImplementation(()=>{});
 try{button.focus();expect(button).toHaveFocus();fireEvent.click(button);expect(click).toHaveBeenCalledTimes(1);expect(restore).not.toHaveBeenCalled();}finally{click.mockRestore();}
});
