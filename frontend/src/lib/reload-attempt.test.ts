import { expect, test } from 'vitest';
import {recentVerifiedReload,RELOAD_COOLDOWN_MS} from './reload-attempt';
test('a recent exact pair is cooled down, legacy markers and failed older requests can retry',()=>{
 const target='abcde1234567',from='7654321fedcb',now=1_000_000;
 const old={target,from};
 expect(recentVerifiedReload(old,target,from,now)).toBe(false);
 expect(recentVerifiedReload({...old,attemptedAt:now-100},target,from,now)).toBe(true);
 expect(recentVerifiedReload({...old,attemptedAt:now-RELOAD_COOLDOWN_MS},target,from,now)).toBe(false);
 expect(recentVerifiedReload({...old,attemptedAt:now+100},target,from,now)).toBe(false);
 expect(recentVerifiedReload({...old,attemptedAt:'broken'},target,from,now)).toBe(false);
 expect(recentVerifiedReload({...old,attemptedAt:now-100},'000000000000',from,now)).toBe(false);
});
