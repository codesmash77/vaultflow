import {expect,it} from 'vitest';
import {calendarSwipeDirection} from './MonthNavigator';
it('recognizes deliberate horizontal touch only, not short/vertical/diagonal/long movements',()=>{
 expect(calendarSwipeDirection(-60,4,200)).toBe(1);
 expect(calendarSwipeDirection(60,4,200)).toBe(-1);
 for(const [dx,dy,t] of [[47,0,200],[0,90,200],[65,60,200],[60,0,751],[NaN,0,10],[60,0,-1]]) expect(calendarSwipeDirection(dx,dy,t)).toBeNull();
});
