import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '@/App';

vi.mock('virtual:pwa-register', () => ({
  registerSW: () => () => Promise.resolve(),
}));

// Actual lazy-view imports and IndexedDB hydration can exceed RTL's 1s default under CI CPU contention.
// Keep every user-path assertion and use a bounded observable wait (no arbitrary sleeps).
const routeWait = { timeout: 10000 };
const findText = (text: string) => screen.findByText(text, {}, routeWait);

describe('VaultFlow PWA App', () => {
  it('starts completely empty without boilerplate data and supports all 5 views + inline creation', async () => {
    render(<App />);

    expect(screen.getByRole('button',{name:'VaultFlow home: overview'})).toHaveTextContent('VaultFlow');
    expect(await findText('Welcome to your clean VaultFlow ledger')).toBeInTheDocument();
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

    expect(await findText('Corner Market')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), routeWait);

    const ledgerTab = await screen.findByRole('button', { name: /Ledger/i }, routeWait);
    fireEvent.click(ledgerTab);
    expect(await findText('Transaction Ledger')).toBeInTheDocument();
    expect(await findText('Corner Market')).toBeInTheDocument();
    expect(screen.queryByLabelText('Search transactions')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    fireEvent.change(screen.getByLabelText('Search transactions'), { target: { value: 'does not match' } });
    expect(screen.getByText('Corner Market')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(screen.queryByText('Corner Market')).not.toBeInTheDocument();
    expect(screen.getByText('No transactions match your filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText('Corner Market')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Budgets/i }));
    expect(await findText('Envelope Utilization vs Target')).toBeInTheDocument();
    expect(await findText('Groceries')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Goals & Bills/i }));
    expect(await findText('Savings Goals')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Accounts/i }));
    expect(await findText('Accounts & Vault Settings')).toBeInTheDocument();
    expect(await findText('Main Checking')).toBeInTheDocument();
    expect(await findText('Portable Backup & Sync')).toBeInTheDocument();
  }, 90000);
});
