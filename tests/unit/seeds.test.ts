import { expect, it } from 'vitest';
import { buildDebrief } from '../../src/engine/debrief';
import { CAUSE_IDS } from '../../src/engine/world';
import { closeRight, playCase, Player } from './helpers';

it.each(CAUSE_IDS)('%s: 30 different cases start locked, relock after a bare unlock and can be scored 100', (cause) => {
  for (let seed = 1; seed <= 30; seed++) {
    const at = `seed ${seed}`;
    const a = Player.incident(cause, seed);
    expect(a.w.users['s.mitchell']!.locked, at).toBe(true);
    a.must({ type: 'verifyIdentity', ticketId: 'INC-2041', method: 'callback' });
    a.must({ type: 'unlock', userId: 's.mitchell' });
    a.wait(20);
    expect(a.w.users['s.mitchell']!.locked, at).toBe(true);
    const b = Player.incident(cause, seed);
    playCase(b, cause);
    const r = b.do(closeRight(b, cause));
    expect(r.ok, `${at}: ${r.message} ${b.w.case!.review?.warnings.join(' | ')}`).toBe(true);
    expect(buildDebrief(b.w).score, at).toBe(100);
  }
}, 20_000);
