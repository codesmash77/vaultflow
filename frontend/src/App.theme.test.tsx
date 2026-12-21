import { readVaultPreferences, VAULT_PREFERENCES_KEY } from '@/lib/preferences';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from '@/App';

afterEach(() => {
  localStorage.removeItem('vaultflow-theme');
  localStorage.removeItem(VAULT_PREFERENCES_KEY);
  document.documentElement.removeAttribute('data-vf-theme');
  document.documentElement.classList.remove('dark');
});

it('persists either color mode independently of the ledger and sets the root palette', () => {
  const first = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and sound' }));
  expect(screen.getByRole('button', { name: 'Switch to light mode' })).toHaveAttribute('title','Dark mode is active. Switch to light mode.');
  fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
  expect(document.documentElement).toHaveAttribute('data-vf-theme','light');
  expect(document.documentElement).not.toHaveClass('dark');
  expect(readVaultPreferences().theme).toBe('light');
  first.unmount();
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and sound' }));
  expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toHaveAttribute('title','Light mode is active. Switch to dark mode.');
  expect(document.documentElement).toHaveAttribute('data-vf-theme','light');
  fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
  expect(document.documentElement).toHaveClass('dark');
  expect(readVaultPreferences().theme).toBe('dark');
});

it('opens appearance controls, keeps calendar separate, and returns focus on Escape', () => {
  render(<App />);
  const trigger = screen.getByRole('button', { name: 'Appearance and sound' });
  expect(trigger).toHaveAttribute('aria-expanded','false');
  expect(screen.queryByRole('button', { name: 'Play woodland music' })).not.toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Ledger period' }).closest('header')).toBeNull();
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded','true');
  expect(screen.getByRole('button', { name: 'Switch to light mode' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('dialog', { name: 'Appearance and sound' }), { key: 'Escape' });
  expect(trigger).toHaveAttribute('aria-expanded','false');
  expect(trigger).toHaveFocus();
});
