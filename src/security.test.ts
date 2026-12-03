import test from 'node:test';
import assert from 'node:assert/strict';
import { corsOptions } from './security';

test('CORS is disabled unless origins are configured', () => {
  assert.equal(corsOptions({}), undefined);
  assert.equal(corsOptions({ CORS_ORIGINS: '  ' }), undefined);
});

test('configured origins are allowed with the player token header', () => {
  const options = corsOptions({ CORS_ORIGINS: 'https://a.example, https://b.example' });
  assert.deepEqual(options?.origin, ['https://a.example', 'https://b.example']);
  assert.ok((options?.allowedHeaders as string[]).includes('x-player-token'));
});

test('a wildcard origin is refused', () => {
  assert.throws(() => corsOptions({ CORS_ORIGINS: '*' }), /explicit origins/);
});
