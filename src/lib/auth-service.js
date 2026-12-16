function requireAuthClient(client) {
  if (!client?.auth) throw new Error('اتصال الحسابات غير مهيأ بعد.');
}
function redirectUrl(value, label) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${label}: رابط العودة غير صالح.`);
  let target;
  try { target = new URL(value); } catch { throw new Error(`${label}: رابط العودة غير صالح.`); }
  const currentOrigin = globalThis.location?.origin;
  if (!currentOrigin || target.origin !== currentOrigin || !['https:', 'http:'].includes(target.protocol) || target.username || target.password) {
    throw new Error(`${label}: يجب أن يكون رابط العودة داخل موقع المنصة فقط.`);
  }
  return target.href;
}
function emailValue(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('أدخل بريداً إلكترونياً صحيحاً.');
  return email;
}
function passwordValue(value) {
  const password = String(value || '');
  if (password.length < 8) throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف.');
  return password;
}
function signupMetadataValue(value, label, maximum) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${label}: يجب إدخال نص صحيح.`);
  const clean = value.trim();
  if (clean.length < 2 || clean.length > maximum) throw new Error(`${label}: الطول غير صحيح.`);
  return clean;
}
function signupPhoneValue(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[+0-9().\s-]+$/.test(value.trim())) {
    throw new Error('رقم الهاتف: استخدم الأرقام وعلامات الهاتف فقط.');
  }
  const clean = value.trim();
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 5 || digits.length > 20) throw new Error('رقم الهاتف: عدد الأرقام غير صحيح.');
  return clean;
}

export async function signUpWithEmail(client, { email, password, redirectTo, fullName, phone } = {}) {
  requireAuthClient(client);
  const metadata = {};
  const normalizedName = signupMetadataValue(fullName, 'الاسم الكامل', 120);
  const normalizedPhone = signupPhoneValue(phone);
  if (normalizedName) metadata.full_name = normalizedName;
  if (normalizedPhone) metadata.phone = normalizedPhone;
  const safeRedirect = redirectUrl(redirectTo, 'تأكيد الحساب');
  const options = { ...(safeRedirect ? { emailRedirectTo: safeRedirect } : {}), data: metadata };
  const { data, error } = await client.auth.signUp({ email: emailValue(email), password: passwordValue(password), options });
  if (error) throw new Error(error.message);
  return data;
}

export async function resendSignupConfirmation(client, { email, redirectTo } = {}) {
  requireAuthClient(client);
  const safeRedirect = redirectUrl(redirectTo, 'تأكيد الحساب');
  const options = safeRedirect ? { emailRedirectTo: safeRedirect } : undefined;
  const { data, error } = await client.auth.resend({ type: 'signup', email: emailValue(email), options });
  if (error) throw new Error(error.message);
  return data;
}

export async function signInWithEmail(client, { email, password } = {}) {
  requireAuthClient(client);
  const { data, error } = await client.auth.signInWithPassword({ email: emailValue(email), password: String(password || '') });
  if (error) throw new Error(error.message);
  return data;
}

export async function requestPasswordReset(client, { email, redirectTo } = {}) {
  requireAuthClient(client);
  const safeRedirect = redirectUrl(redirectTo, 'استعادة كلمة المرور');
  const options = safeRedirect ? { redirectTo: safeRedirect } : undefined;
  const { data, error } = await client.auth.resetPasswordForEmail(emailValue(email), options);
  if (error) throw new Error(error.message);
  return data;
}

export async function signOut(client) {
  requireAuthClient(client);
  const { error } = await client.auth.signOut();
  if (error) throw new Error(error.message);
}

export async function updatePassword(client, password) {
  requireAuthClient(client);
  const nextPassword = passwordValue(password);
  const { data, error } = await client.auth.updateUser({ password: nextPassword });
  if (error) throw new Error(error.message);
  return data;
}

export async function getCurrentUser(client) {
  requireAuthClient(client);

  // A visitor without a stored session is not an authentication failure.
  // Return null so the dashboard can show its sign-in/sign-up screen.
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw new Error(sessionError.message);
  if (!sessionData.session) return null;

  // Validate an existing session with the Auth server before trusting its user.
  const { data, error } = await client.auth.getUser();
  if (error) {
    if (error.name === 'AuthSessionMissingError' || error.code === 'session_not_found') return null;
    throw new Error(error.message);
  }
  return data.user || null;
}
