import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../android/', import.meta.url);
const [activity, manifest, gradle] = await Promise.all([
  readFile(new URL('app/src/main/java/com/ameerrestaurants/owner/MainActivity.java', root), 'utf8'),
  readFile(new URL('app/src/main/AndroidManifest.xml', root), 'utf8'),
  readFile(new URL('app/build.gradle', root), 'utf8')
]);

test('owner APK is locked to the configured HTTPS platform-admin origin and route', () => {
  assert.match(activity, /"https"\.equalsIgnoreCase\(origin\.getScheme\(\)\)/);
  assert.match(activity, /trustedHost\.equalsIgnoreCase\(host\)/);
  assert.match(activity, /port == trustedPort/);
  assert.match(activity, /"\/platform-admin"\.equals\(path\)/);
  assert.match(activity, /webView\.loadUrl\(BuildConfig\.ADMIN_BASE_URL \+ "\/platform-admin"\)/);
  assert.match(gradle, /ADMIN_BASE_URL must be an HTTPS origin only/);
});

test('owner APK blocks insecure web content and local file/content access', () => {
  assert.match(activity, /setAllowFileAccess\(false\)/);
  assert.match(activity, /setAllowContentAccess\(false\)/);
  assert.match(activity, /MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(activity, /handler\.cancel\(\)/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
});

test('owner APK does not request storage or broad device permissions', () => {
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.doesNotMatch(manifest, /READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|CAMERA|RECORD_AUDIO|ACCESS_FINE_LOCATION/);
});
