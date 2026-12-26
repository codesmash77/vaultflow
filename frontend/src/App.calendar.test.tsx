import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MONTH_NAMES, todayLedgerDay, todayLedgerPeriod } from '@/lib/calendar';
import App from '@/App';

// Hydration and focus restoration use real async work in this integration fixture.
const routeWait = { timeout: 10000 };

it('jumps across years, returns focus on escape, and returns to this month', async () => {
  const { month, year } = todayLedgerPeriod();
  const actual = MONTH_NAMES[month - 1] + ' ' + year;
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Choose month and year; showing ' + actual }));
  let picker = screen.getByRole('dialog');
  fireEvent.change(within(picker).getByLabelText('Month'), { target: { value: '12' } });
  fireEvent.change(within(picker).getByLabelText('Year'), { target: { value: '2032' } });
  fireEvent.click(within(picker).getByRole('button', { name: 'Go to month' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
  const trigger = screen.getByRole('button', { name: 'Choose month and year; showing January 2033' });
  fireEvent.click(trigger);
  picker = screen.getByRole('dialog');
  fireEvent.click(within(picker).getByRole('button', { name: 'Previous year' }));
  expect(within(picker).getByLabelText('Year')).toHaveValue(2032);
  fireEvent.keyDown(picker, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), routeWait);
  await waitFor(() => expect(trigger).toHaveFocus(), routeWait);
  fireEvent.click(trigger);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'This month' }));
  expect(screen.getByRole('button', { name: 'Choose month and year; showing ' + actual })).toBeInTheDocument();
}, 90000);

it('isolates Overview and Budgets periods and never changes a new transaction’s date', async () => {
  const { month, year } = todayLedgerPeriod();
  const actual = MONTH_NAMES[month - 1] + ' ' + year;
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Choose month and year; showing ' + actual }));
  const picker = screen.getByRole('dialog', { name: 'Jump to a month' });
  fireEvent.change(within(picker).getByLabelText('Month'), { target: { value: '5' } });
  fireEvent.change(within(picker).getByLabelText('Year'), { target: { value: '2041' } });
  fireEvent.click(within(picker).getByRole('button', { name: 'Go to month' }));
  expect(screen.getByRole('button', { name: 'Choose month and year; showing May 2041' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Budgets' }));
  expect(screen.getByRole('button', { name: 'Choose month and year; showing ' + actual })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  expect(screen.queryByRole('button', { name: 'Choose month and year; showing ' + actual })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ledger' }));
  expect(screen.queryByRole('button', { name: 'Previous month' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
  expect(screen.getByRole('button', { name: 'Choose month and year; showing May 2041' })).toBeInTheDocument();
  const log = screen.getByRole('button', { name: /^Log Transaction/ });
  await waitFor(() => expect(log).toBeEnabled(), routeWait);
  fireEvent.click(log);
  expect(screen.getByLabelText('Date')).toHaveValue(todayLedgerDay());
}, 90000);
