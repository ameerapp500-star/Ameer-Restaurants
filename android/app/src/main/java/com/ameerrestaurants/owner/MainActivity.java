package com.ameerrestaurants.owner;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.net.URI;

public final class MainActivity extends Activity {
    private WebView webView;
    private ProgressBar progress;
    private LinearLayout errorPanel;
    private String trustedHost;
    private int trustedPort;
    private boolean mainFrameFailed;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        String configured = BuildConfig.ADMIN_BASE_URL;
        URI origin;
        try {
            origin = URI.create(configured);
            if (!"https".equalsIgnoreCase(origin.getScheme()) || origin.getHost() == null ||
                    origin.getUserInfo() != null || (origin.getPath() != null && !origin.getPath().isEmpty() && !"/".equals(origin.getPath())) ||
                    origin.getQuery() != null || origin.getFragment() != null) {
                throw new IllegalArgumentException("Invalid origin");
            }
        } catch (Exception ex) {
            showMessage("نسخة التطبيق غير مهيأة بعنوان الموقع الآمن. يجب إعداد رابط المنصة HTTPS أولاً.");
            return;
        }
        trustedHost = origin.getHost().toLowerCase();
        trustedPort = origin.getPort() == -1 ? 443 : origin.getPort();

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(17, 17, 15));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(-1, dp(3)));

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        webView.setBackgroundColor(Color.rgb(17, 17, 15));
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value >= 100 ? View.GONE : View.VISIBLE);
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return routeNavigation(request.getUrl(), request.hasGesture());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return routeNavigation(Uri.parse(url), false);
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                // Never bypass certificate errors. Main-frame failures are surfaced
                // through onReceivedError; subresource failures must not hide the page.
                handler.cancel();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    mainFrameFailed = true;
                    showError();
                }
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) {
                    mainFrameFailed = true;
                    showError();
                }
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!mainFrameFailed) errorPanel.setVisibility(View.GONE);
            }
        });
        root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1));
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        errorPanel.setGravity(Gravity.CENTER);
        errorPanel.setPadding(dp(24), dp(24), dp(24), dp(24));
        TextView errorText = new TextView(this);
        errorText.setTextColor(Color.WHITE);
        errorText.setText("تعذر الاتصال بلوحة إدارة المنصة. تحقق من الإنترنت ثم أعد المحاولة.");
        errorText.setGravity(Gravity.CENTER);
        errorPanel.addView(errorText);
        Button retry = new Button(this);
        retry.setText("إعادة المحاولة");
        retry.setOnClickListener(v -> loadAdmin());
        errorPanel.addView(retry);
        root.addView(errorPanel, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        loadAdmin();
    }

    private boolean routeNavigation(Uri uri, boolean userGesture) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return true;
        String host = uri.getHost();
        int port = uri.getPort() == -1 ? 443 : uri.getPort();
        String path = uri.getPath() == null ? "" : uri.getPath();
        boolean platformAdminRoute = "/platform-admin".equals(path) || "/platform-admin/".equals(path);
        if (host != null && trustedHost.equalsIgnoreCase(host) && port == trustedPort &&
                uri.getUserInfo() == null && platformAdminRoute) return false;

        // The owner APK is an administration-only surface. Same-origin restaurant
        // storefronts and restaurant-owner dashboards must never render inside it.
        // Open user-requested links outside the APK instead.
        if (userGesture) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
        }
        return true;
    }

    private void loadAdmin() {
        if (webView == null) return;
        mainFrameFailed = false;
        errorPanel.setVisibility(View.GONE);
        progress.setVisibility(View.VISIBLE);
        webView.loadUrl(BuildConfig.ADMIN_BASE_URL + "/platform-admin");
    }

    private void showError() {
        if (errorPanel != null) errorPanel.setVisibility(View.VISIBLE);
        if (progress != null) progress.setVisibility(View.GONE);
    }

    private void showMessage(String message) {
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextColor(Color.WHITE);
        text.setGravity(Gravity.CENTER);
        text.setPadding(dp(28), dp(28), dp(28), dp(28));
        text.setBackgroundColor(Color.rgb(17, 17, 15));
        setContentView(text);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
