import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LedgerView } from './LedgerView';
import { createTestSnapshot } from '@/test/fixtures';
const fixture=()=>createTestSnapshot(new Date(Date.UTC(2026,1,10)));
describe('ledger filters and page controls', () => {
 it('filters inclusive dates, warns for reversed range, resets', () => {
   render(<LedgerView snapshot={fixture()} onEdit={vi.fn()} onDelete={vi.fn()} onOpenCsvImport={vi.fn()} />);
   fireEvent.change(screen.getByLabelText('From date'),{target:{value:'2026-02-04'}});
   fireEvent.change(screen.getByLabelText('To date'),{target:{value:'2026-02-06'}});
   expect(screen.getByText('Bistro')).toBeVisible();
   expect(screen.getByText('Whole Foods')).toBeVisible();
   expect(screen.queryByText('Payroll')).not.toBeInTheDocument();
   expect(screen.getByRole('status')).toHaveTextContent('Showing 1–2 of 2');
   fireEvent.change(screen.getByLabelText('From date'),{target:{value:'2026-03-01'}});
   expect(screen.getByRole('alert')).toHaveTextContent('From date must be on or before To date.');
   fireEvent.click(screen.getByRole('button',{name:'Reset filters'}));
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.getByText('Payroll')).toBeVisible();
 });
 it('limits rendered rows, navigates pages, resets page for a new filter, preserves edit callback', () => {
   const s=fixture(), seed=s.transactions[2];
   s.transactions=Array.from({length:124},(_,i)=>({...seed,id:String(i).padStart(3,'0'),merchant:'Fixture '+i}));
   const edit=vi.fn();
   render(<LedgerView snapshot={s} onEdit={edit} onDelete={vi.fn()} onOpenCsvImport={vi.fn()} />);
   expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(51);
   expect(screen.getByRole('button',{name:'Previous'})).toBeDisabled();
   fireEvent.click(screen.getByRole('button',{name:'Next'}));
   expect(screen.getByRole('status')).toHaveTextContent('Showing 51–100 of 124');
   expect(screen.getByText('Fixture 50')).toBeVisible();
   fireEvent.click(screen.getByRole('button',{name:'Edit Fixture 50'}));
   expect(edit).toHaveBeenCalledWith(s.transactions[50]);
   fireEvent.change(screen.getByLabelText('Search transactions'),{target:{value:'Fixture 123'}});
   expect(screen.getByText('Fixture 123')).toBeVisible();
   expect(screen.getByRole('status')).toHaveTextContent('Showing 1–1 of 1');
   expect(screen.queryByRole('button',{name:'Next'})).not.toBeInTheDocument();
   expect(s.transactions).toHaveLength(124);
 });
 it('does not resurrect an out-of-range page after the snapshot shrinks then grows', () => {
   const s=fixture(), seed=s.transactions[2];
   s.transactions=Array.from({length:124},(_,i)=>({...seed,id:String(i).padStart(3,'0'),merchant:'Fixture '+i}));
   const props={onEdit:vi.fn(),onDelete:vi.fn(),onOpenCsvImport:vi.fn()};
   const {rerender}=render(<LedgerView snapshot={s} {...props} />);
   fireEvent.click(screen.getByRole('button',{name:'Next'}));
   fireEvent.click(screen.getByRole('button',{name:'Next'}));
   expect(screen.getByRole('status')).toHaveTextContent('Showing 101–124 of 124');
   rerender(<LedgerView snapshot={{...s,transactions:s.transactions.slice(0,25)}} {...props} />);
   expect(screen.getByRole('status')).toHaveTextContent('Showing 1–25 of 25');
   rerender(<LedgerView snapshot={s} {...props} />);
   expect(screen.getByRole('status')).toHaveTextContent('Showing 1–50 of 124');
 });
 it('does not label an orphaned transaction with the workspace default currency', () => {
   const s=fixture(); s.transactions=[{...s.transactions[2],account_id:'unknown-fixture-account',amount_cents:1234}];
   render(<LedgerView snapshot={s} onEdit={vi.fn()} onDelete={vi.fn()} onOpenCsvImport={vi.fn()} />);
   expect(screen.getByText('-1234 minor units · unknown currency')).toBeInTheDocument();
 });
 it('treats a false export verification as denied', async () => {
   render(<LedgerView snapshot={fixture()} onEdit={vi.fn()} onDelete={vi.fn()} onOpenCsvImport={vi.fn()} onCheckExport={async()=>false} />);
   fireEvent.click(screen.getByRole('button',{name:'Export all CSV'}));
   expect(await screen.findByRole('alert')).toHaveTextContent('No file was exported.');
 });
});
