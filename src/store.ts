import { mkdirSync } from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type { GameState, PaidExecution, PendingTx, Snapshot } from './gameState';

/**
 * SQLite persistence for the in-memory maps. State is small, so every save
 * replaces the tables inside one transaction; a crash can never leave a half-written snapshot.
 */
export class Store {
  private readonly db: DatabaseSync;

  constructor(location: string) {
    if (location !== ':memory:') mkdirSync(path.dirname(path.resolve(location)), { recursive: true });
    this.db = new DatabaseSync(location);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, position INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pending_txs (tx_id TEXT PRIMARY KEY, game_id TEXT NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS paid_executions (tx_id TEXT PRIMARY KEY, game_id TEXT NOT NULL, json TEXT NOT NULL);
    `);
  }

  save(snapshot: Snapshot): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM games; DELETE FROM pending_txs; DELETE FROM paid_executions;');
      const insertGame = this.db.prepare('INSERT INTO games (id, position, json) VALUES (?, ?, ?)');
      snapshot.games.forEach((game, position) => insertGame.run(game.id, position, JSON.stringify(game)));
      const insertTx = this.db.prepare('INSERT INTO pending_txs (tx_id, game_id, json) VALUES (?, ?, ?)');
      for (const tx of snapshot.pendingTxs) insertTx.run(tx.txId, tx.gameId, JSON.stringify(tx));
      const insertExecution = this.db.prepare('INSERT INTO paid_executions (tx_id, game_id, json) VALUES (?, ?, ?)');
      for (const execution of snapshot.paidExecutions) {
        insertExecution.run(execution.txId, execution.gameId, JSON.stringify(execution));
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  load(): Snapshot {
    const rows = (sql: string) => this.db.prepare(sql).all() as { json: string }[];
    return {
      games: rows('SELECT json FROM games ORDER BY position').map((row) => JSON.parse(row.json) as GameState),
      pendingTxs: rows('SELECT json FROM pending_txs').map((row) => JSON.parse(row.json) as PendingTx),
      paidExecutions: rows('SELECT json FROM paid_executions').map((row) => JSON.parse(row.json) as PaidExecution),
    };
  }

  close(): void {
    this.db.close();
  }
}
