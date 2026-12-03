import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { transferHbar } from '../agent';
import { generatePremiumReport } from '../agentPlayers';
import { BUY_IN_HBAR, addLog, claimPendingTx, pendingTxs, paidExecutions, redactedGame, releasePendingTx, requireGame } from '../gameState';
import { startHand } from './game';

export const txRouter = Router();

const confirmSchema = z.object({
  txId: z.string().min(1),
});

function requirePendingGameId(txId: string): string {
  const tx = pendingTxs.get(txId);
  if (!tx) throw new Error(`Pending transaction ${txId} was not found`);
  return tx.gameId;
}

txRouter.post('/tx/confirm', async (req, res, next) => {
  try {
    const { txId } = confirmSchema.parse(req.body);
    const game = requireGame(requirePendingGameId(txId));
    const pendingTx = claimPendingTx(txId);

    let transfer;
    try {
      transfer = await transferHbar({
        from: pendingTx.from,
        to: pendingTx.to,
        amountHbar: pendingTx.amountHbar,
        purpose: pendingTx.purpose,
      });
    } catch (error) {
      releasePendingTx(pendingTx);
      throw error;
    }

    pendingTx.status = 'confirmed';
    pendingTx.hederaTxId = transfer.hederaTxId;

    if (pendingTx.purpose === 'buy-in') {
      game.pot = Number((game.pot + pendingTx.amountHbar).toFixed(8));
      game.fundedHbar = Number((game.fundedHbar + pendingTx.amountHbar).toFixed(8));
      game.players[0].chips -= Math.round(BUY_IN_HBAR * 100);
      addLog(game, `Buy-in confirmed on Hedera: ${transfer.hederaTxId ?? 'transaction submitted'}.`);
      if (game.phase === 'waiting') {
        await startHand(game);
      }
    }

    if (pendingTx.purpose === 'winner-payout') {
      game.phase = 'complete';
      game.pot = 0;
      game.fundedHbar = Number(Math.max(0, game.fundedHbar - pendingTx.amountHbar).toFixed(8));
      addLog(game, `Winner payout confirmed on Hedera: ${transfer.hederaTxId ?? 'transaction submitted'}.`);
    }

    if (pendingTx.purpose === 'agent-execution' && pendingTx.service === 'premium-report') {
      const report = await generatePremiumReport(redactedGame(game));
      const execution = {
        id: randomUUID(),
        gameId: game.id,
        txId: pendingTx.txId,
        hederaTxId: transfer.hederaTxId,
        service: 'premium-report' as const,
        result: report.explanation,
        createdAt: new Date().toISOString(),
      };
      paidExecutions.set(pendingTx.txId, execution);
      addLog(game, `Paid premium report executed after HBAR payment: ${pendingTx.txId}.`);
      res.json({
        confirmed: true,
        hederaTxId: transfer.hederaTxId,
        pending_tx: pendingTx,
        paid_execution: execution,
        raw: transfer.raw,
      });
      return;
    }

    res.json({ confirmed: true, hederaTxId: transfer.hederaTxId, pending_tx: pendingTx, raw: transfer.raw });
  } catch (error) {
    next(error);
  }
});
