import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://u:p@localhost/db', IP_HASH_SECRET: 'x'.repeat(32) });
const { createAuthService, hashPassword } = await import('../src/services/authService.js');

test('limita links por conta sem revelar isso', async () => {
  const auth = createAuthService({ publicUrl: 'https://x.test', users: { recentTokens: async () => 3, createToken: () => assert.fail() }, mail: () => assert.fail() });
  await auth.sendLink({ id: 1, email: 'a@b.com' });
});
test('senha não vale sem e-mail verificado', async () => {
  const password_hash = await hashPassword('segredo123');
  const auth = createAuthService({ users: { findByEmail: async () => ({ id: 1, password_hash, email_verified_at: null }), createSession: () => assert.fail() } });
  await assert.rejects(auth.login({ email: 'a@b.com', password: 'segredo123' }), { status: 401 });
});
