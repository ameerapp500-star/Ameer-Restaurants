# Android owner app

This Android module is only for the Ameer Restaurants platform owner. Restaurant owners continue using the website at `/dashboard`; customers use the public restaurant storefronts.

## Configuration

The app requires an approved production HTTPS origin at build time. The value must be an origin only, for example `https://restaurants.example`, with no path, query, fragment, credentials, or trailing slash requirement. The Gradle configuration rejects non-HTTPS values and values containing a path, query, or fragment.

## Local debug build

From the repository root, with Android SDK platform 35 and Java 17 installed:

```bash
gradle --no-daemon -p android :app:assembleDebug -PADMIN_BASE_URL=https://YOUR-APPROVED-HOST
```

The APK output is:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

Do not replace `YOUR-APPROVED-HOST` with a guessed or temporary URL. The host must serve the deployed Ameer Restaurants web app and its `/platform-admin` route. The backend's `PLATFORM_ADMIN_ALLOWED_ORIGIN` must be configured to the exact same HTTPS origin.

## GitHub Actions

The manual workflow `.github/workflows/android-owner-apk.yml` accepts the approved origin as a workflow input and uploads a debug APK artifact. It is intentionally manual and must not be run until the production origin and backend are ready and the owner explicitly approves building.

## Security boundaries

- Only the trusted exact HTTPS host is kept inside the WebView.
- External HTTPS links require a user gesture and open in the system browser.
- Cleartext traffic, file access, content access and mixed content are disabled.
- The WebView's Supabase session remains in app-private WebView storage.
- Never put a service-role key, database password, signing secret or other privileged credential in this Android project.
- Debug APK is for installation testing, not public release. A separately managed release-signing process is required before distribution.
