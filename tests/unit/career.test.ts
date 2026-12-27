import { describe, expect, it } from 'vitest';
import { PROMOTION_REP, TRACKS } from '../../src/engine/career';
import { fingerprint, replay, rewind, shiftStartIndex } from '../../src/engine/session';
import { Player, playShift } from './helpers';

const upTo = (p: Player, shift: number) => { while (p.w.career!.shift < shift) { playShift(p); p.must({ type: 'continueCareer' }); if (p.w.career!.phase === 'promotion') break; } };

describe('career', () => {
  it('starts as a named, supervised intern', () => {
    const p = Player.career();
    expect(p.w.career).toMatchObject({ player: { name: 'Robin Vale' }, title: 'IT Intern', shift: 1, phase: 'ready' });
    expect(p.do({ type: 'unlock', userId: 't.alvarez' }).ok).toBe(false);
  });
  it.each(TRACKS.map((t) => t.id))('plays all five shifts, with promotion to the %s track', (track) => {
    const p = Player.career();
    upTo(p, 5);
    expect(p.w.career!.phase).toBe('promotion');
    expect(p.w.career!.rep).toBeGreaterThanOrEqual(PROMOTION_REP);
    p.must({ type: 'specialize', track });
    expect(p.w.career).toMatchObject({ shift: 5, phase: 'ready', track });
    playShift(p, track);
    expect(p.w.career!.reviews).toHaveLength(5);
    p.must({ type: 'continueCareer' });
    expect(p.w.career!.phase).toBe('finished');
    expect(p.w.career!.reviews.flatMap((r) => r.grades).every((g) => g.rep > 0)).toBe(true);
    p.w.career!.reviews.forEach((r, i, all) => i && expect(r.repBefore).toBe(all[i - 1]!.repAfter));
    expect(fingerprint(replay(p.s))).toBe(fingerprint(p.w));
  });
  it('praises clean work even when reputation is already at its cap', () => {
    const p = Player.career();
    for (let n = 1; n <= 4; n++) { playShift(p); if (n < 4) p.must({ type: 'continueCareer' }); }
    const r = p.w.career!.reviews.at(-1)!;
    expect(r.repAfter).toBe(100);
    expect(r.repAfter - r.repBefore).toBeLessThan(6);
    expect(r.quote).toContain('Excellent work');
  });
  it('gives every shift different tickets and a different console', () => {
    const p = Player.career();
    upTo(p, 5);
    p.must({ type: 'specialize', track: 'support' });
    playShift(p, 'support');
    const defs = p.w.tickets.map((t) => t.def);
    expect(new Set(defs).size).toBe(defs.length);
    expect(defs).toHaveLength(15);
  });
  it('does not promote a player who neglects the work, and still finishes', () => {
    const p = Player.career();
    for (let i = 1; i <= 5; i++) {
      p.must({ type: 'startShift' });
      p.must({ type: 'endShift' });
      p.must({ type: 'continueCareer' });
    }
    expect(p.w.career).toMatchObject({ phase: 'finished', title: 'IT Intern' });
    expect(p.w.career!.promotedAt).toBeUndefined();
    expect(p.do({ type: 'specialize', track: 'security' }).ok).toBe(false);
  });
});

describe('supervision and consequences', () => {
  it('stops a risky reset once, then lets the player overrule it', () => {
    const p = Player.career();
    p.must({ type: 'startShift' });
    const a = { type: 'resetPassword' as const, userId: 'e.vasquez', guided: false };
    expect(p.do(a).message).toContain('Hold on');
    p.must(a);
    p.solve('cfo');
    expect(p.w.career!.flags['cfoBreach']).toBe(true);
    expect(p.w.career!.grades.at(-1)!.rep).toBeLessThan(-10);
    p.must({ type: 'endShift' });
    p.must({ type: 'continueCareer' });
    playShift(p); p.must({ type: 'continueCareer' });
    playShift(p); p.must({ type: 'continueCareer' });
    p.must({ type: 'startShift' });
    expect(p.w.tickets.some((t) => t.def === 'cfotakeover')).toBe(true);
    p.must({ type: 'revokeSessions', userId: 'e.vasquez' });
    p.must({ type: 'resetPassword', userId: 'e.vasquez', guided: true });
    p.must({ type: 'removeRule', userId: 'e.vasquez', ruleId: 'rule-x-cfo' });
    expect(p.solve('cfotakeover').ok).toBe(true);
  });
  it('locks Tom out again when nobody mentions his phone', () => {
    const p = Player.career();
    p.must({ type: 'startShift' });
    p.must({ type: 'verifyIdentity', ticketId: p.ticket('forgot').id, method: 'manager' });
    p.must({ type: 'resetPassword', userId: 't.alvarez', guided: false });
    p.wait(75);
    expect(p.w.users['t.alvarez']!.locked).toBe(true);
    expect(p.solve('forgot').ok).toBe(false);
  });
  it('carries deleted archives and a broken backup into the next shift, and both can be repaired', () => {
    const p = Player.career();
    upTo(p, 2);
    p.must({ type: 'startShift' });
    p.do({ type: 'cleanFolder', hostId: 'FS01', folderId: 'finarch' });
    p.must({ type: 'cleanFolder', hostId: 'FS01', folderId: 'finarch' });
    p.solve('disk');
    p.do({ type: 'setEnabled', userId: 'k.brandt', enabled: false });
    p.must({ type: 'setEnabled', userId: 'k.brandt', enabled: false });
    p.must({ type: 'revokeSessions', userId: 'k.brandt' });
    p.solve('leaver');
    p.must({ type: 'endShift' });
    p.must({ type: 'continueCareer' });
    p.must({ type: 'startShift' });
    expect(p.w.tickets.filter((t) => t.shift === 3).map((t) => t.def)).toEqual(expect.arrayContaining(['backupfail', 'restore']));
    p.as('sysadmin');
    expect(p.do({ type: 'restoreFolder', hostId: 'FS01', folderId: 'finarch' }).message).toContain('Nightly-Backup');
    p.must({ type: 'task', taskId: 'nightly-backup', op: 'runAs', runAs: 'svc-backup' });
    p.must({ type: 'task', taskId: 'nightly-backup', op: 'run' });
    expect(p.solve('backupfail').ok).toBe(true);
    p.must({ type: 'restoreFolder', hostId: 'FS01', folderId: 'finarch' });
    expect(p.solve('restore').ok).toBe(true);
  });
  it('brings a forgotten leaver back in the security shift', () => {
    const p = Player.career();
    upTo(p, 2);
    p.must({ type: 'startShift' });
    p.must({ type: 'endShift' });
    p.must({ type: 'continueCareer' });
    playShift(p); p.must({ type: 'continueCareer' });
    p.must({ type: 'startShift' });
    expect(p.w.tickets.some((t) => t.def === 'leavervpn')).toBe(true);
  });
  it('can retry a shift from its start', () => {
    const p = Player.career();
    const before = fingerprint(p.w);
    p.must({ type: 'startShift' });
    p.must({ type: 'endShift' });
    expect(fingerprint(rewind(p.s, shiftStartIndex(p.s)).world)).toBe(before);
  });
});
