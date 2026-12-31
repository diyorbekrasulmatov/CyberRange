import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { loadGame } from '../../src/storage/db';

vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 });
vi.stubGlobal('location', { hash: '', pathname: '/' });
vi.stubGlobal('history', { replaceState: () => undefined });
const { act, exitToMenu, getState, startGame } = await import('../../src/store');

it('keeps the last action when the player leaves while an earlier save is still being written', async () => {
  startGame({ seed: 3, mode: 'sandbox' });
  act({ type: 'service', serviceId: 'radius', op: 'stop' });
  act({ type: 'wait', seconds: 300 });
  const { actions } = getState().session!;
  await exitToMenu();
  expect(getState().saves.sandbox!.session.actions).toEqual(actions);
  expect((await loadGame('sandbox'))!.session.actions).toEqual(actions);
});
