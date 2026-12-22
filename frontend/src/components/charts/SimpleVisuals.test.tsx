import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { BarList, ProgressBar, Tracker } from './SimpleVisuals';

it('keeps progress accessible and bounded', () => {
  const { rerender } = render(<ProgressBar value={125} color="emerald" label="Goal progress" />);
  expect(screen.getByRole('progressbar', {name:'Goal progress'})).toHaveAttribute('aria-valuenow','100');
  rerender(<ProgressBar value={NaN} color="emerald" label="Goal progress" />);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','0');
});
it('represents asset labels and amounts including an all-zero distribution', () => {
  const {container} = render(<BarList data={[{name:'Zero balance',value:0},{name:'Other zero',value:0}]} valueFormatter={n=>`$${n}`}/>);
  expect(screen.getByText('Zero balance')).toBeInTheDocument();
  expect(screen.getAllByText('$0')).toHaveLength(2);
  expect(container.querySelector<HTMLElement>('.vf-simple-bar-fill')?.style.width).toBe('0%');
});
it('allows keyboard-compatible inspection of selected pacing day without loading charts', () => {
  render(<Tracker data={[{color:'emerald',tooltip:'Day 1: on pace'},{color:'rose',tooltip:'Day 2: high spend'}]} />);
  const slider = screen.getByRole('slider', {name:'Inspect day in pacing tracker'});
  fireEvent.change(slider, {target:{value:'1'}});
  expect(slider).toHaveAttribute('aria-valuetext','Day 2: high spend');
  expect(screen.getByText('Day 2: high spend')).toBeInTheDocument();
});
