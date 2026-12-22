import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FloatingScrollTools } from './FloatingScrollTools';

const scrolling = (y: number) => { Object.defineProperty(window, 'scrollY', { configurable: true, value: y }); fireEvent.scroll(window); };
afterEach(()=>{scrolling(0);vi.restoreAllMocks();});
it('only offers top after meaningful scrolling, preserves focus and uses reduced motion', async ()=>{
  const scroll=vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
  render(<><button className="vf-brand-home">Home</button><FloatingScrollTools reduced /></>);
  expect(screen.queryByRole('button',{name:'Back to top'})).not.toBeInTheDocument();
  scrolling(700);await waitFor(()=>expect(screen.getByRole('button',{name:'Back to top'})).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button',{name:'Back to top'}));
  expect(scroll).toHaveBeenCalledWith({top:0,behavior:'instant'});expect(screen.getByRole('button',{name:'Home'})).toHaveFocus();
});
it('back is explicit/contextual; both shortcuts disappear while input or modal is active',async()=>{
 const back=vi.fn();render(<><input aria-label="Editing amount"/><FloatingScrollTools back={back}/></>);scrolling(700);
 await waitFor(()=>expect(screen.getByRole('button',{name:'Back to top'})).toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'Back to previous overview'}));expect(back).toHaveBeenCalledTimes(1);
 screen.getByLabelText('Editing amount').focus();await waitFor(()=>expect(screen.queryByRole('group',{name:'Page shortcuts'})).not.toBeInTheDocument());
 screen.getByLabelText('Editing amount').blur();await waitFor(()=>expect(screen.getByRole('group',{name:'Page shortcuts'})).toBeInTheDocument());
 const dialog=document.createElement('div');dialog.setAttribute('role','dialog');dialog.setAttribute('data-state','open');document.body.append(dialog);
 try {await waitFor(()=>expect(screen.queryByRole('group',{name:'Page shortcuts'})).not.toBeInTheDocument());}finally{dialog.remove();}
});
