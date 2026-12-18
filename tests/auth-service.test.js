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

async function withLocationOrigin(origin, callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin } });
  try { return await callback(); } finally {
    if (previous) Object.defineProperty(globalThis, 'location', previous);
    else delete globalThis.location;
  }
}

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
  await withLocationOrigin('https://example.com', () => signUpWithEmail(client, { email: ' TEST@EXAMPLE.COM ', password: 'password123', redirectTo: 'https://example.com/dashboard' }));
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
  await withLocationOrigin('https://example.com', () => requestPasswordReset(client, { email: 'test@example.com', redirectTo: 'https://example.com/dashboard?recovery=1' }));
  assert.deepEqual(client.calls[0], ['resetPasswordForEmail', 'test@example.com', { redirectTo: 'https://example.com/dashboard?recovery=1' }]);
});

test('returns the authenticated user and supports sign out', async () => {
  const client = authClient();
  assert.deepEqual(await getCurrentUser(client), { id: 'u1' });
  await signOut(client);
});

test('includes bounded owner name and phone metadata in signup', async () => {
  const client = authClient();
  await signUpWithEmail(client, {
    email: 'owner@example.com',
    password: 'password123',
    fullName: '  أمير فائق  ',
    phone: ' +9647800492739 '
  });
  assert.deepEqual(client.calls[0][1].options.data, {
    full_name: 'أمير فائق',
    phone: '+9647800492739'
  });
});

test('rejects malformed owner name and phone metadata before signup', async () => {
  const client = authClient();
  await assert.rejects(signUpWithEmail(client, {
    email: 'owner@example.com',
    password: 'password123',
    fullName: { role: 'admin' },
    phone: '+9647800492739'
  }), /الاسم الكامل/);
  await assert.rejects(signUpWithEmail(client, {
    email: 'owner@example.com',
    password: 'password123',
    fullName: 'صاحب المطعم',
    phone: 'call-me'
  }), /رقم الهاتف/);
  assert.equal(client.calls.length, 0);
});

test('accepts formatted international phone numbers and counts only digits', async () => {
  const client = authClient();
  await signUpWithEmail(client, {
    email: 'owner@example.com',
    password: 'password123',
    fullName: 'صاحب المطعم',
    phone: ' +964 (780) 049-2739 '
  });
  assert.equal(client.calls[0][1].options.data.phone, '+964 (780) 049-2739');
});

test('rejects phone values with too few digits after formatting is removed', async () => {
  const client = authClient();
  await assert.rejects(signUpWithEmail(client, {
    email: 'owner@example.com',
    password: 'password123',
    fullName: 'صاحب المطعم',
    phone: '+(12)'
  }), /عدد الأرقام غير صحيح/);
  assert.equal(client.calls.length, 0);
});


test('rejects external and malformed auth return URLs before calling Supabase', async () => {
  const client = authClient();
  await withLocationOrigin('https://ameer-restaurants.vercel.app', async () => {
    await assert.rejects(signUpWithEmail(client, { email: 'owner@example.com', password: 'password123', redirectTo: 'https://attacker.example/collect' }), /داخل موقع المنصة/);
    await assert.rejects(requestPasswordReset(client, { email: 'owner@example.com', redirectTo: 'javascript:alert(1)' }), /داخل موقع المنصة/);
    await assert.rejects(requestPasswordReset(client, { email: 'owner@example.com', redirectTo: 'https://user:pass@ameer-restaurants.vercel.app/dashboard' }), /داخل موقع المنصة/);
  });
  assert.equal(client.calls.length, 0);
});
