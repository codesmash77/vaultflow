import { fireEvent, render, screen } from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {PlanningView} from './PlanningView';
import {createTestSnapshot} from '@/test/fixtures';
vi.mock('@/components/aceternity',()=>({CardSpotlight:({children}:{children:React.ReactNode})=><div>{children}</div>}));
it('rejects unsafe contribution without saving or changing the existing goal',()=>{
 const snapshot=createTestSnapshot();snapshot.goals[0].saved_cents=Number.MAX_SAFE_INTEGER;const save=vi.fn();
 render(<PlanningView snapshot={snapshot} onSaveGoal={save} onDeleteGoal={vi.fn()} onSaveRule={vi.fn()} onDeleteRule={vi.fn()} onMaterializeRule={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:/Contribute/}));fireEvent.change(screen.getByLabelText(/Contribution Amount/),{target:{value:'.01'}});fireEvent.click(screen.getByRole('button',{name:'Add Funds'}));
 expect(screen.getAllByText(/exact supported cent range/).length).toBeGreaterThan(0);expect(save).not.toHaveBeenCalled();expect(snapshot.goals[0].saved_cents).toBe(Number.MAX_SAFE_INTEGER);
});


it('legacy unsafe saved amount cannot imply a completed goal or be silently zeroed on edit',async()=>{
 const snapshot=createTestSnapshot();snapshot.goals[0].saved_cents=Number.MAX_SAFE_INTEGER+1;const save=vi.fn().mockResolvedValue(undefined);
 render(<PlanningView snapshot={snapshot} onSaveGoal={save} onDeleteGoal={vi.fn()} onSaveRule={vi.fn()} onDeleteRule={vi.fn()} onMaterializeRule={vi.fn()}/>);
 expect(screen.getByText('Goal progress unavailable')).toBeVisible();expect(screen.queryByText('Goal reached!')).not.toBeInTheDocument();expect(screen.queryByText('NaN%')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:/Contribute/})).toBeDisabled();
 fireEvent.click(screen.getByRole('button',{name:`Edit ${snapshot.goals[0].name}`}));expect(screen.getByLabelText(/Saved \(/)).toHaveValue('');fireEvent.click(screen.getByRole('button',{name:'Save Goal'}));expect(save).not.toHaveBeenCalled();expect(screen.getAllByText(/Invalid legacy amounts need explicit replacement/).length).toBeGreaterThan(0);
});
