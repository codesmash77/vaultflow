import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '@/App';

vi.mock('virtual:pwa-register', () => ({
  registerSW: () => () => Promise.resolve(),
}));

describe('VaultFlow PWA App', () => {
  it('starts completely empty without boilerplate data and supports all 5 views + inline creation', async () => {
    render(<App />);

    expect(screen.getByText('VaultFlow')).toBeInTheDocument();
    expect(await screen.findByText('Welcome to your clean VaultFlow ledger')).toBeInTheDocument();
    expect(screen.getByText('No transactions logged yet.')).toBeInTheDocument();

    // Open TransactionDialog on an empty slate -> inline account & category creation works
    fireEvent.click(screen.getByRole('button', { name: /Log First Transaction/i }));
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '24.50' } });
    fireEvent.change(screen.getByLabelText(/Merchant/i), { target: { value: 'Corner Market' } });
    fireEvent.change(screen.getByPlaceholderText(/New account/i), {
      target: { value: 'Main Checking' },
    });
    fireEvent.change(screen.getByPlaceholderText(/New category/i), {
      target: { value: 'Groceries' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Transaction/i }));

    expect(await screen.findByText('Corner Market')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), { timeout: 4000 });

    const ledgerTab = await screen.findByRole('button', { name: /Ledger/i });
    fireEvent.click(ledgerTab);
    expect(await screen.findByText('Transaction Ledger')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Budgets/i }));
    expect(await screen.findByText('Envelope Utilization vs Target')).toBeInTheDocument();
    expect(await screen.findByText('Groceries')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Goals & Bills/i }));
    expect(await screen.findByText('Savings Goals')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Accounts/i }));
    expect(await screen.findByText('Accounts & Vault Settings')).toBeInTheDocument();
    expect(await screen.findByText('Main Checking')).toBeInTheDocument();
    expect(await screen.findByText('Portable Backup & Sync')).toBeInTheDocument();
  });
});
