import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FiscalMonthStartControl } from './FiscalMonthStartControl';

it('does not reclassify reports while typing; applies one valid whole day explicitly', async () => {
  const onApply=vi.fn(async (_day:number)=>{});
  render(<FiscalMonthStartControl savedDay={15} onApply={onApply}/>);
  const input=screen.getByLabelText('Fiscal Month Start Day (1–28)');
  const apply=screen.getByRole('button',{name:'Apply'});
  expect(apply).toBeDisabled();
  expect(input).toHaveAccessibleDescription(/regroup reports, including past periods/);
  fireEvent.change(input,{target:{value:''}});
  expect(apply).toBeDisabled();
  fireEvent.change(input,{target:{value:'1'}});
  fireEvent.change(input,{target:{value:'18'}});
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByText("Not applied yet.")).toBeInTheDocument();
  fireEvent.click(apply);
  await waitFor(()=>expect(onApply).toHaveBeenCalledExactlyOnceWith(18));
});
it('rejects invalid range and shows a safe failed save that can be retried',async()=>{
  const onApply=vi.fn(async (_day:number)=>{throw Error('Another tab updated the ledger.');});
  render(<FiscalMonthStartControl savedDay={1} onApply={onApply}/>);
  const input=screen.getByLabelText('Fiscal Month Start Day (1–28)');
  const apply=screen.getByRole('button',{name:'Apply'});
  for(const value of ['29','0','2.5']){
    fireEvent.change(input,{target:{value}});expect(apply).toBeDisabled();
  }
  fireEvent.change(input,{target:{value:'28'}});
  // Native form submit is the path triggered by Enter as well as click.
  fireEvent.submit(input.closest('form')!);
  expect(await screen.findByRole('alert')).toHaveTextContent('Another tab updated');
  expect(input).toHaveValue(28);expect(apply).toBeEnabled();
});
