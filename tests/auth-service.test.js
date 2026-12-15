import test from 'node:test';
import assert from 'node:assert/strict';
import {
  signUpWithEmail,
  signInWithEmail,
  requestPasswordReset,
  updatePassword,
  getCurrentUser,
  signOut
} from '../src/lib/auth-service.js';

function authClient() {
  const calls = [];
  return {
    calls,
    auth: {
      signUp: async input => (calls.push(['signUp', input]), { data: { user: { id: 'u1' } }, error: null }),
      signInWithPassword: async input => (calls.push(['signInWithPassword', input]), { data: { session: true }, error: null }),
      resetPasswordForEmail: async (...input) => (calls.push(['resetPasswordForEmail', ...input]), { data: {}, error: null }),
      updateUser: async input => (calls.push(['updateUser', input]), { data: { user: { id: 'u1' } }, error: null }),
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
      signOut: async () => ({ error: null })
    }
  };
}

test('normalizes email and passes the signup redirect', async () => {
  const client = authClient();
  await signUpWithEmail(client, { email: ' TEST@EXAMPLE.COM ', password: 'password123', redirectTo: 'https://example.com/dashboard' });
  assert.equal(client.calls[0][1].email, 'test@example.com');
  assert.equal(client.calls[0][1].options.emailRedirectTo, 'https://example.com/dashboard');
});

test('rejects invalid email and short passwords before calling auth', async () => {
  const client = authClient();
  await assert.rejects(signInWithEmail(client, { email: 'bad-email', password: 'password123' }), /بريداً إلكترونياً/);
  await assert.rejects(updatePassword(client, 'short'), /8 أحرف/);
  assert.equal(client.calls.length, 0);
});

test('uses the password recovery redirect option', async () => {
  const client = authClient();
  await requestPasswordReset(client, { email: 'test@example.com', redirectTo: 'https://example.com/dashboard?recovery=1' });
  assert.deepEqual(client.calls[0], ['resetPasswordForEmail', 'test@example.com', { redirectTo: 'https://example.com/dashboard?recovery=1' }]);
});

test('returns the authenticated user and supports sign out', async () => {
  const client = authClient();
  assert.deepEqual(await getCurrentUser(client), { id: 'u1' });
  await signOut(client);
});
