import 'dotenv/config';
import { createApp } from './app';
import { resolveNetwork } from './config';

// Fail fast on a bad or unconfirmed network setting, before serving requests.
const network = resolveNetwork();
const port = Number(process.env.PORT ?? 3001);

createApp().listen(port, () => {
  console.log(`Hedera AI Poker API listening on http://localhost:${port} (${network})`);
});
