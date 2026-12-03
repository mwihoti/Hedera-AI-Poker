export type HederaNetwork = 'testnet' | 'previewnet' | 'mainnet';

const NETWORKS: readonly HederaNetwork[] = ['testnet', 'previewnet', 'mainnet'];

/**
 * Resolve the Hedera network from the environment. Defaults to testnet.
 * Mainnet moves real money, so it must be requested explicitly twice:
 * HEDERA_NETWORK=mainnet and ALLOW_MAINNET=true.
 */
export function resolveNetwork(env: NodeJS.ProcessEnv = process.env): HederaNetwork {
  const requested = (env.HEDERA_NETWORK ?? 'testnet').trim().toLowerCase();
  if (!NETWORKS.includes(requested as HederaNetwork)) {
    throw new Error(`HEDERA_NETWORK must be one of ${NETWORKS.join(', ')} (got "${requested}")`);
  }
  if (requested === 'mainnet' && env.ALLOW_MAINNET !== 'true') {
    throw new Error('Refusing to start on mainnet: set ALLOW_MAINNET=true to confirm real HBAR will be moved');
  }
  return requested as HederaNetwork;
}

/** Network label used in x402 payment requirements. */
export function paymentNetwork(network: HederaNetwork = resolveNetwork()): string {
  return `hedera-${network}`;
}
