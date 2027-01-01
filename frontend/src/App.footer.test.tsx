import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { LedgerColophon } from '@/components/dashboard/LedgerColophon';
import App from '@/App';

it('links the footer to public privacy, terms, and creator pages', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy.html');
  expect(screen.getByRole('link', { name: 'Terms & Conditions' })).toHaveAttribute('href', '/terms.html');
  expect(screen.getByRole('link', { name: 'codesmash77 on GitHub' })).toHaveAttribute('href', 'https://github.com/codesmash77');
  const footer = screen.getByRole('contentinfo', { name: 'VaultFlow information' });
  expect(footer).toHaveClass('vf-colophon');
  expect(footer.querySelector('.vf-colophon-story .vf-colophon-copy')).toBeInTheDocument();
  expect(footer.querySelector('svg.vf-colophon-ornament')).toHaveAttribute('viewBox','0 0 416 196');
  expect(footer.querySelector('svg.vf-colophon-ornament')).toHaveAttribute('aria-hidden','true');
  expect(footer.querySelector('.vf-colophon-halo')).toBeInTheDocument();
  expect(footer.querySelector('.vf-colophon-imprint nav')).toBeInTheDocument();
  expect(within(footer).getByText('© 2026 codesmash77')).toBeInTheDocument();
  expect(within(footer).queryByText(/colophon/i)).not.toBeInTheDocument();
  expect(within(footer).getByRole('heading',{name:'Keep what you grow'})).toBeInTheDocument();
  expect(within(footer).getByRole('button', { name: 'Help' })).toHaveAttribute('aria-haspopup', 'dialog');
  expect(within(footer).getByRole('button', { name: 'Install app' })).toBeInTheDocument();
});

it('keeps the local backup disclosure and the existing Help callback/ref without a second dashboard', () => {
  const helpRef = createRef<HTMLButtonElement>();
  const onHelp = vi.fn();
  const { rerender } = render(<LedgerColophon localOnly={true} onHelp={onHelp} helpRef={helpRef} />);
  const footer = screen.getByRole('contentinfo', { name: 'VaultFlow information' });
  expect(within(footer).getByText('Your ledger stays in this browser. Export a backup to keep a copy.')).toBeInTheDocument();
  expect(within(footer).getByRole('heading',{name:'Keep what you grow'})).toBeInTheDocument();
  const help = within(footer).getByRole('button', { name: 'Help' });
  expect(helpRef.current).toBe(help);
  fireEvent.click(help);
  expect(onHelp).toHaveBeenCalledTimes(1);
  rerender(<LedgerColophon localOnly={false} onHelp={onHelp} helpRef={helpRef} />);
  expect(within(footer).queryByText(/ledger stays in this browser/)).not.toBeInTheDocument();
  expect(within(footer).getByRole('button', { name: 'Help' })).toBe(help);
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
