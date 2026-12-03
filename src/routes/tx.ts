import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { transferHbar } from '../agent';
import { requireTxAccess } from '../auth';
import { HttpError } from '../errors';
import { persist } from '../persistence';
import { generatePremiumReport } from '../agentPlayers';
import { BUY_IN_HBAR, addLog, claimPendingTx, paidExecutions, redactedGame, releasePendingTx } from '../gameState';
import { startHand } from './game';

export const txRouter = Router();

const confirmSchema = z.object({
  txId: z.string().min(1),
});

txRouter.post('/tx/confirm', async (req, res, next) => {
  try {
    const { txId } = confirmSchema.parse(req.body);
    const game = requireTxAccess(txId, req);
    const pendingTx = claimPendingTx(txId);
    try {
      // Record the in-flight transfer on disk BEFORE any HBAR moves. If the server dies
      // mid-transfer it restarts with this transaction parked as 'needs-review' instead of
      // 'pending', so nobody retries it blindly and pays twice.
      persist({ strict: true });
    } catch {
      releasePendingTx(pendingTx);
      throw new HttpError(503, 'Could not record the transaction; nothing was sent');
    }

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
      throw new HttpError(502, error instanceof Error ? error.message : 'Hedera transfer failed');
    }

    pendingTx.status = 'confirmed';
    pendingTx.hederaTxId = transfer.hederaTxId;
    persist(); // the transfer is final on Hedera; record it before the slower follow-up steps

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
