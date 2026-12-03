import { randomUUID } from 'crypto';
import { HttpError } from './errors';

export type Suit = 'C' | 'D' | 'H' | 'S';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
export type Card = `${Rank}${Suit}`;
export type GamePhase = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'complete';
export type PokerAction = 'fold' | 'call' | 'check' | 'raise';
export type PendingTxPurpose = 'buy-in' | 'winner-payout' | 'agent-execution';
/**
 * 'needs-review' is a transfer that was in flight when the server stopped: it may or
 * may not have reached Hedera, so it is never retried automatically (that could pay twice).
 */
export type PendingTxStatus = 'pending' | 'processing' | 'confirmed' | 'needs-review';

export interface PlayerState {
  id: string;
  name: string;
  accountId?: string;
  chips: number;
  bet: number;
  folded: boolean;
  isAgent: boolean;
  holeCards: Card[];
}

export interface LogEntry {
  at: string;
  message: string;
}

export interface PendingTx {
  txId: string;
  gameId: string;
  from: string;
  to: string;
  amountHbar: number;
  purpose: PendingTxPurpose;
  status: PendingTxStatus;
  hederaTxId?: string;
  playerId?: string;
  winnerIndex?: number;
  service?: 'premium-report';
}

export interface PaidExecution {
  id: string;
  gameId: string;
  txId: string;
  hederaTxId?: string;
  service: 'premium-report';
  result: string;
  createdAt: string;
}

export interface GameState {
  id: string;
  tokenId?: string;
  tokenTxId?: string;
  /** SHA-256 of the player's secret token; never sent to clients. */
  tokenHash?: string;
  phase: GamePhase;
  communityCards: Card[];
  remainingDeck: Card[];
  players: PlayerState[];
  pot: number;
  /** HBAR actually received by the pot account from confirmed buy-ins. */
  fundedHbar: number;
  activePlayer: number;
  log: LogEntry[];
  pendingPayoutTxId?: string;
}

export interface Snapshot {
  games: GameState[];
  pendingTxs: PendingTx[];
  paidExecutions: PaidExecution[];
}

export const BUY_IN_HBAR = 0.5;
export const PREMIUM_REPORT_HBAR = 0.1;
export const STARTING_CHIPS = 1000;
export const games = new Map<string, GameState>();
export const pendingTxs = new Map<string, PendingTx>();
export const paidExecutions = new Map<string, PaidExecution>();

export const MAX_GAMES = Number(process.env.MAX_GAMES ?? 500);

/** Drop the oldest games (and their transactions) so memory cannot grow without bound. */
export function enforceGameLimit(max = MAX_GAMES): number {
  let removed = 0;
  while (games.size > max) {
    const oldest = games.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    games.delete(oldest);
    for (const [txId, tx] of pendingTxs) {
      if (tx.gameId === oldest) pendingTxs.delete(txId);
    }
    for (const [txId, execution] of paidExecutions) {
      if (execution.gameId === oldest) paidExecutions.delete(txId);
    }
    removed += 1;
  }
  return removed;
}

export function createGameState(tokenId?: string, tokenTxId?: string, tokenHash?: string): GameState {
  const game: GameState = {
    id: randomUUID(),
    tokenId,
    tokenTxId,
    tokenHash,
    phase: 'waiting',
    communityCards: [],
    remainingDeck: [],
    players: [
      { id: 'human', name: 'You', chips: STARTING_CHIPS, bet: 0, folded: false, isAgent: false, holeCards: [] },
      { id: 'alex', name: 'Alex', chips: STARTING_CHIPS, bet: 0, folded: false, isAgent: true, holeCards: [] },
      { id: 'sam', name: 'Sam', chips: STARTING_CHIPS, bet: 0, folded: false, isAgent: true, holeCards: [] },
      { id: 'river', name: 'River', chips: STARTING_CHIPS, bet: 0, folded: false, isAgent: true, holeCards: [] },
    ],
    pot: 0,
    fundedHbar: 0,
    activePlayer: 0,
    log: [],
  };

  games.set(game.id, game);
  enforceGameLimit();
  addLog(game, `POKER table opened${tokenId ? ` with token ${tokenId}` : ''}.`);
  return game;
}

/**
 * HBAR that may be paid out for a finished hand. The in-game pot also counts
 * play-chip bets, which never moved any HBAR, so the payout is capped at what
 * the pot account really received.
 */
export function payoutAmount(game: Pick<GameState, 'pot' | 'fundedHbar'>): number {
  return Number(Math.max(0, Math.min(game.pot, game.fundedHbar)).toFixed(8));
}

export function addLog(game: GameState, message: string): void {
  game.log.push({ at: new Date().toISOString(), message });
  game.log = game.log.slice(-40);
}

export function requireGame(gameId: string): GameState {
  const game = games.get(gameId);
  if (!game) {
    throw new HttpError(404, `Game ${gameId} was not found`);
  }
  return game;
}

/**
 * The table as the human player may see it: opponents' hole cards stay hidden
 * until showdown (and folded hands are never shown). Everything shown to the
 * client, and everything sent to the language model for the human's advice or
 * explanations, must go through this view; otherwise it leaks the AI hands.
 */
export function redactedGame(game: GameState): GameState {
  const reveal = game.phase === 'showdown' || game.phase === 'complete';
  return {
    ...game,
    players: game.players.map((player) => (
      !player.isAgent || (reveal && !player.folded) ? { ...player } : { ...player, holeCards: [] }
    )),
  };
}

export function publicTable(game: GameState): Omit<GameState, 'remainingDeck' | 'tokenHash'> {
  const { remainingDeck: _remainingDeck, tokenHash: _tokenHash, ...table } = redactedGame(game);
  return table;
}

export function queuePendingTx(input: Omit<PendingTx, 'txId' | 'status'>): PendingTx {
  const tx: PendingTx = {
    ...input,
    txId: randomUUID(),
    status: 'pending',
  };
  pendingTxs.set(tx.txId, tx);
  return tx;
}

export function requirePendingTx(txId: string): PendingTx {
  const tx = pendingTxs.get(txId);
  if (!tx) {
    throw new HttpError(404, `Pending transaction ${txId} was not found`);
  }
  if (tx.status === 'processing') {
    throw new HttpError(409, `Pending transaction ${txId} is already being processed`);
  }
  if (tx.status === 'needs-review') {
    throw new HttpError(409, `Pending transaction ${txId} was interrupted and must be checked on Hedera before retrying`);
  }
  if (tx.status !== 'pending') {
    throw new HttpError(409, `Pending transaction ${txId} has already been confirmed`);
  }
  return tx;
}

/**
 * Atomically take ownership of a pending transaction before any await.
 * Without this, two concurrent /tx/confirm calls both pass the status check
 * while the first transfer is still in flight and pay out twice.
 */
export function claimPendingTx(txId: string): PendingTx {
  const tx = requirePendingTx(txId);
  tx.status = 'processing';
  return tx;
}

/** Give a claimed transaction back after a failed transfer so it can be retried. */
export function releasePendingTx(tx: PendingTx): void {
  if (tx.status === 'processing') {
    tx.status = 'pending';
  }
}

export function snapshotState(): Snapshot {
  return {
    games: [...games.values()],
    pendingTxs: [...pendingTxs.values()],
    paidExecutions: [...paidExecutions.values()],
  };
}

/**
 * Replace the in-memory state with a stored snapshot. Transfers that were in flight
 * when the server stopped are parked as 'needs-review' instead of being retried.
 * Returns how many were parked.
 */
export function restoreState(snapshot: Snapshot): number {
  games.clear();
  pendingTxs.clear();
  paidExecutions.clear();
  snapshot.games.forEach((game) => games.set(game.id, game));
  let parked = 0;
  for (const tx of snapshot.pendingTxs) {
    if (tx.status === 'processing') {
      tx.status = 'needs-review';
      parked += 1;
    }
    pendingTxs.set(tx.txId, tx);
  }
  snapshot.paidExecutions.forEach((execution) => paidExecutions.set(execution.txId, execution));
  return parked;
}
