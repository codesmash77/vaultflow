import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import App from '@/App';

it('links the footer to public privacy, terms, and creator pages', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
  expect(screen.getByRole('link', { name: 'Terms & Conditions' })).toHaveAttribute('href', '/terms.html');
  expect(screen.getByRole('link', { name: 'codesmash77 on GitHub' })).toHaveAttribute('href', 'https://github.com/codesmash77');
  expect(screen.getByText('© 2026 codesmash77')).toBeInTheDocument();
});

it('keeps the current ledger tab and URL on legal overlay open, Escape, and Back', async () => {
  const originalUrl = window.location.href;
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Ledger' }));
  const privacy = screen.getByRole('link', { name: 'Privacy' });
  fireEvent.click(privacy);
  const policy = screen.getByRole('dialog', { name: 'Privacy' });
  expect(policy).toHaveFocus();
  expect(within(policy).getByRole('link', { name: 'Netlify’s Privacy Policy' })).toHaveAttribute('href', 'https://www.netlify.com/privacy/');
  expect(window.location.href).toBe(originalUrl);
  fireEvent.keyDown(policy, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(privacy).toHaveFocus());
  expect(screen.getByRole('button', { name: 'Ledger' })).toHaveAttribute('aria-current','page');
  const terms = screen.getByRole('link', { name: 'Terms & Conditions' });
  fireEvent.click(terms);
  const sheet = screen.getByRole('dialog', { name: 'Terms & Conditions' });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Back to VaultFlow' }));
  await waitFor(() => expect(terms).toHaveFocus());
  expect(window.location.href).toBe(originalUrl);
});
