import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import type { Request, RequestHandler } from 'express';
import { HttpError } from './errors';
import { pendingTxs, requireGame, type GameState } from './gameState';

export const TOKEN_HEADER = 'x-player-token';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Create a secret for one game. Only the hash is kept server-side. */
export function issueGameToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('hex');
  return { token, hash: hashToken(token) };
}

export function tokenMatches(game: Pick<GameState, 'tokenHash'>, token: string | undefined): boolean {
  if (!token || !game.tokenHash) return false;
  const expected = Buffer.from(game.tokenHash, 'hex');
  const actual = Buffer.from(hashToken(token), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function presentedToken(req: Request): string | undefined {
  const header = req.header(TOKEN_HEADER);
  return header && header.length <= 256 ? header : undefined;
}

/** Throw 401 unless the request carries this game's player token. */
export function assertGameAccess(game: GameState, req: Request): void {
  if (!tokenMatches(game, presentedToken(req))) {
    throw new HttpError(401, `A valid ${TOKEN_HEADER} header is required for this game`);
  }
}

/** Middleware for routes shaped /…/:id/… where :id is the game id. */
export function requireGameAccess(): RequestHandler<{ id: string }> {
  return (req, _res, next) => {
    try {
      assertGameAccess(requireGame(req.params.id), req);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Resolve the game a pending transaction belongs to and require access to it. */
export function requireTxAccess(txId: string, req: Request): GameState {
  const tx = pendingTxs.get(txId);
  if (!tx) throw new HttpError(404, `Pending transaction ${txId} was not found`);
  const game = requireGame(tx.gameId);
  assertGameAccess(game, req);
  return game;
}
