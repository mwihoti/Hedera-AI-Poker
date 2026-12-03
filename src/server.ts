import 'dotenv/config';
import { createApp } from './app';
import { resolveNetwork } from './config';
import { closePersistence, initPersistence } from './persistence';

// Fail fast on a bad or unconfirmed network setting, before serving requests.
const network = resolveNetwork();
const port = Number(process.env.PORT ?? 3001);

const databasePath = process.env.DATABASE_PATH ?? 'data/poker.sqlite';
const restored = initPersistence(databasePath);
console.log(`State database: ${databasePath} (${restored.restoredGames} games restored)`);
if (restored.parkedTransfers > 0) {
  console.warn(
    `${restored.parkedTransfers} transfer(s) were in flight when the server last stopped and are marked ` +
    "'needs-review'. Check them on Hedera before retrying.",
  );
}

const server = createApp().listen(port, () => {
  console.log(`Hedera AI Poker API listening on http://localhost:${port} (${network})`);
});

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    closePersistence();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
