import { restoreState, snapshotState } from './gameState';
import { Store } from './store';

let store: Store | undefined;

/** Open the database and load saved state into memory. Returns how many in-flight transfers were parked. */
export function initPersistence(location: string): { restoredGames: number; parkedTransfers: number } {
  store = new Store(location);
  const snapshot = store.load();
  const parkedTransfers = restoreState(snapshot);
  if (parkedTransfers > 0) persist({ strict: true });
  return { restoredGames: snapshot.games.length, parkedTransfers };
}

export function closePersistence(): void {
  store?.close();
  store = undefined;
}

/**
 * Write the current state to disk. Best effort by default (logged on failure).
 * With strict: true a failure throws, so callers can refuse to move money they
 * could not record first.
 */
export function persist(options: { strict?: boolean } = {}): void {
  if (!store) return;
  try {
    store.save(snapshotState());
  } catch (error) {
    if (options.strict) throw error;
    console.error('Failed to persist state:', error);
  }
}
