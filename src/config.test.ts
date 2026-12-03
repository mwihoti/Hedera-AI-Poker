import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentNetwork, resolveNetwork } from './config';

test('defaults to testnet', () => {
  assert.equal(resolveNetwork({}), 'testnet');
  assert.equal(paymentNetwork('testnet'), 'hedera-testnet');
});

test('accepts previewnet and is case-insensitive', () => {
  assert.equal(resolveNetwork({ HEDERA_NETWORK: 'PreviewNet' }), 'previewnet');
});

test('rejects unknown networks', () => {
  assert.throws(() => resolveNetwork({ HEDERA_NETWORK: 'devnet' }), /must be one of/);
});

test('refuses mainnet without explicit confirmation', () => {
  assert.throws(() => resolveNetwork({ HEDERA_NETWORK: 'mainnet' }), /ALLOW_MAINNET=true/);
  assert.throws(() => resolveNetwork({ HEDERA_NETWORK: 'mainnet', ALLOW_MAINNET: '1' }), /ALLOW_MAINNET=true/);
  assert.equal(resolveNetwork({ HEDERA_NETWORK: 'mainnet', ALLOW_MAINNET: 'true' }), 'mainnet');
  assert.equal(paymentNetwork('mainnet'), 'hedera-mainnet');
});
