import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import App from '@/App';
import { loadLocalSnapshot, loadOutbox, saveLocalSnapshot } from '@/lib/offline-db';
import { createEmptySnapshot } from '@/lib/seed';
import { writeVaultPreferences } from '@/lib/preferences';

vi.mock('@/lib/mode', () => ({ PORTFOLIO_MODE: true }));

// Actual lazy view imports and IndexedDB operations require a bounded CI wait.
const routeWait = { timeout: 10000 };

it('starts empty and lets a local transaction be created, edited, loaded again and deleted', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  try {
    const first = render(<App />);
    expect(screen.queryByText('Welcome to your clean VaultFlow ledger')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Opening your ledger');
    expect(await screen.findByText('Welcome to your clean VaultFlow ledger', {}, routeWait)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Account' })).toBeInTheDocument();
    expect(await loadLocalSnapshot()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log First Transaction' }));
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '12.34' } });
    fireEvent.change(screen.getByLabelText(/Merchant/i), { target: { value: 'Test market' } });
    fireEvent.change(screen.getByPlaceholderText(/new account/i), { target: { value: 'Test cash' } });
    fireEvent.change(screen.getByPlaceholderText(/new category/i), { target: { value: 'Test shopping' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Transaction' }));
    expect(await screen.findByText('Test market', {}, routeWait)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), routeWait);
    const saved = await loadLocalSnapshot();
    expect(saved?.accounts[0].name).toBe('Test cash');
    expect(saved?.categories[0].monthly_limit_cents).toBeNull();
    expect(saved?.transactions[0].amount_cents).toBe(1234);
    expect(await loadOutbox()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Ledger' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Test market' }, routeWait));
    fireEvent.change(screen.getByLabelText(/Merchant/i), { target: { value: 'Edited test market' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), routeWait);
    first.unmount();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ledger' }));
    expect(await screen.findByText('Edited test market', {}, routeWait)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Edited test market' }));
    let confirmation = screen.getByRole('dialog');
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Edited test market')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Edited test market' }));
    confirmation = screen.getByRole('dialog');
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(async () => expect((await loadLocalSnapshot())?.transactions[0].deleted_at).not.toBeNull(), routeWait);
    expect(screen.queryByText('Edited test market')).not.toBeInTheDocument();
    window.dispatchEvent(new Event('online'));
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
    online.mockRestore();
  }
}, 90000);

it('lets a user pause and resume ambient movement', () => {
  const { container } = render(<App />);
  expect(container.querySelector('.vf-mark-flame')).toBeInTheDocument();
  expect(container.querySelector('.vf-landscape')).toBeInTheDocument();
  expect(container.querySelector('.vf-near-mote')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and sound' }));
  fireEvent.click(screen.getByRole('button', { name: 'Pause ambient motion' }));
  expect(container.querySelector('.vf-shell')).toHaveAttribute('data-still', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Resume ambient motion' }));
  expect(container.querySelector('.vf-shell')).toHaveAttribute('data-still', 'false');
});

it('remembers skipped hints but keeps all seven Help topics available', async () => {
  await saveLocalSnapshot(createEmptySnapshot());
  writeVaultPreferences({ view: 'overview' });
  localStorage.removeItem('vaultflow-guide:v1');
  const first = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Skip hints' }, routeWait));
  expect(screen.queryByRole('button', { name: 'Quick guide' })).not.toBeInTheDocument();
  first.unmount();

  render(<App />);
  await screen.findByText('Welcome to your clean VaultFlow ledger', {}, routeWait);
  expect(screen.queryByRole('button', { name: 'Quick guide' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Help' }));
  const guide = screen.getByRole('dialog', { name: 'VaultFlow quick guide' });
  expect(within(guide).getAllByRole('listitem')).toHaveLength(7);
  fireEvent.click(within(guide).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), routeWait);
}, 90000);
