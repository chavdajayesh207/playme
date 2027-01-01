package com.playme.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.ContactsContract;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "playme_apk_prefs";
    private static final String KEY_SERVER_URL = "server_url_v3";
    private static final String KEY_AUTH_TOKEN = "playme_auth_token_backup";
    private static final String DEFAULT_URL = "https://playme-gwl6.onrender.com";
    private boolean hadMainFrameError = false;
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_PERMISSIONS = 1002;
    private static final int REQ_WEB_MEDIA_PERM = 1003;
    private static final int REQ_CONTACTS_PERM = 1004;
    private long lastBackPressMs = 0L;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout errorOverlay;
    private TextView errorUrlText;
    private View customVideoView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private SharedPreferences prefs;
    private String pendingAuthToken = null;
    private boolean pageLoadedOnce = false;

    public class PlayMeNativeBridge {
        @JavascriptInterface
        public boolean isMobileApp() {
            return true;
        }

        @JavascriptInterface
        public void openGoogleLogin(final String url) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        String target = (url != null && url.startsWith("http")) ? url : (getServerUrl() + "/?google_bridge=1");
                        // Chrome Custom Tab in-app bottom-sheet popup (no leaving PlayMe, Google-compliant!)
                        Intent customTab = new Intent(Intent.ACTION_VIEW, Uri.parse(target));
                        Bundle extras = new Bundle();
                        extras.putBinder("android.support.customtabs.extra.SESSION", new Binder());
                        customTab.putExtras(extras);
                        customTab.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#05070c"));
                        customTab.putExtra("android.support.customtabs.extra.ENABLE_URLBAR_HIDING", true);
                        customTab.putExtra("androidx.browser.customtabs.extra.COLOR_SCHEME", 2);
                        int sheetHeight = Math.round(getResources().getDisplayMetrics().heightPixels * 0.78f);
                        customTab.putExtra("androidx.browser.customtabs.extra.INITIAL_ACTIVITY_HEIGHT_PX", sheetHeight);
                        customTab.putExtra("androidx.browser.customtabs.extra.ACTIVITY_HEIGHT_RESIZE_BEHAVIOR", 1);
                        customTab.putExtra("android.support.customtabs.extra.SHOW_TITLE", false);
                        customTab.setPackage("com.android.chrome");
                        try {
                            startActivity(customTab);
                        } catch (Exception chromeMissing) {
                            customTab.setPackage(null);
                            startActivity(customTab);
                        }
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Could not open Google sign-in sheet", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void saveAuthToken(final String token) {
            if (token != null && !token.trim().isEmpty()) {
                prefs.edit().putString(KEY_AUTH_TOKEN, token.trim()).apply();
            }
        }

        @JavascriptInterface
        public String getAuthToken() {
            return prefs.getString(KEY_AUTH_TOKEN, "");
        }

        @JavascriptInterface
        public void clearAuthToken() {
            prefs.edit().remove(KEY_AUTH_TOKEN).apply();
        }

        @JavascriptInterface
        public boolean hasContactsPermission() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
            return checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestContactsPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                            checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, REQ_CONTACTS_PERM);
                    } else {
                        notifyContactsPermissionReady();
                    }
                }
            });
        }

        @JavascriptInterface
        public String getDeviceContacts() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                    checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
                return "[]";
            }
            Map<String, JSONObject> byKey = new HashMap<>();
            Cursor phoneCursor = null;
            try {
                phoneCursor = getContentResolver().query(
                        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                        new String[]{
                                ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                                ContactsContract.CommonDataKinds.Phone.NUMBER
                        },
                        null, null, null
                );
                if (phoneCursor != null) {
                    int idIdx = phoneCursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID);
                    int nameIdx = phoneCursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                    int numIdx = phoneCursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                    while (phoneCursor.moveToNext() && byKey.size() < 1000) {
                        String id = idIdx >= 0 ? phoneCursor.getString(idIdx) : "";
                        String name = nameIdx >= 0 ? phoneCursor.getString(nameIdx) : "";
                        String phone = numIdx >= 0 ? phoneCursor.getString(numIdx) : "";
                        if (phone == null || phone.trim().isEmpty()) continue;
                        String key = (id != null && !id.isEmpty()) ? ("id:" + id) : ("ph:" + phone.replaceAll("\\D", ""));
                        if (!byKey.containsKey(key)) {
                            JSONObject obj = new JSONObject();
                            obj.put("name", name != null ? name.trim() : "");
                            obj.put("phone", phone.trim());
                            obj.put("email", "");
                            byKey.put(key, obj);
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (phoneCursor != null) phoneCursor.close();
            }

            Cursor emailCursor = null;
            try {
                emailCursor = getContentResolver().query(
                        ContactsContract.CommonDataKinds.Email.CONTENT_URI,
                        new String[]{
                                ContactsContract.CommonDataKinds.Email.CONTACT_ID,
                                ContactsContract.CommonDataKinds.Email.DISPLAY_NAME,
                                ContactsContract.CommonDataKinds.Email.ADDRESS
                        },
                        null, null, null
                );
                if (emailCursor != null) {
                    int idIdx = emailCursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.CONTACT_ID);
                    int nameIdx = emailCursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.DISPLAY_NAME);
                    int emailIdx = emailCursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.ADDRESS);
                    while (emailCursor.moveToNext() && byKey.size() < 1000) {
                        String id = idIdx >= 0 ? emailCursor.getString(idIdx) : "";
                        String name = nameIdx >= 0 ? emailCursor.getString(nameIdx) : "";
                        String email = emailIdx >= 0 ? emailCursor.getString(emailIdx) : "";
                        if (email == null || email.trim().isEmpty()) continue;
                        String key = (id != null && !id.isEmpty()) ? ("id:" + id) : ("em:" + email.trim().toLowerCase());
                        JSONObject existing = byKey.get(key);
                        if (existing != null) {
                            if (existing.optString("email", "").isEmpty()) {
                                existing.put("email", email.trim().toLowerCase());
                            }
                        } else {
                            JSONObject obj = new JSONObject();
                            obj.put("name", name != null ? name.trim() : "");
                            obj.put("phone", "");
                            obj.put("email", email.trim().toLowerCase());
                            byKey.put(key, obj);
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (emailCursor != null) emailCursor.close();
            }

            JSONArray arr = new JSONArray();
            for (JSONObject o : byKey.values()) {
                arr.put(o);
            }
            return arr.toString();
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) { }
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.parseColor("#05070c"));
        window.setNavigationBarColor(Color.parseColor("#05070c"));

        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#05070c"));
        applySystemBarInsets();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#05070c"));
        configureWebView(webView);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        errorOverlay = buildErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        rootLayout.addView(errorOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(rootLayout);
        extractAuthTokenFromIntent(getIntent());
        requestInitialPermissions();
        loadConfiguredUrl();
    }

    private void applySystemBarInsets() {
        rootLayout.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (customVideoView != null) {
                    v.setPadding(0, 0, 0, 0);
                    return insets;
                }
                int left = 0, top = 0, right = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= 30) {
                    Insets sys = insets.getInsets(
                            WindowInsets.Type.systemBars()
                                    | WindowInsets.Type.displayCutout()
                                    | WindowInsets.Type.ime()
                    );
                    left = sys.left;
                    top = sys.top;
                    right = sys.right;
                    bottom = sys.bottom;
                } else {
                    left = insets.getSystemWindowInsetLeft();
                    top = insets.getSystemWindowInsetTop();
                    right = insets.getSystemWindowInsetRight();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                v.setPadding(left, top, right, bottom);
                if (Build.VERSION.SDK_INT >= 30) {
                    return WindowInsets.CONSUMED;
                }
                return insets.consumeSystemWindowInsets();
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (extractAuthTokenFromIntent(intent) && pageLoadedOnce) {
            injectPendingAuthToken(true);
        }
    }

    private boolean extractAuthTokenFromIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return false;
        Uri data = intent.getData();
        if ("playme".equalsIgnoreCase(data.getScheme()) && "auth".equalsIgnoreCase(data.getHost())) {
            String token = data.getQueryParameter("token");
            if (token != null && !token.trim().isEmpty()) {
                pendingAuthToken = token.trim();
                return true;
            }
        }
        return false;
    }

    private void injectPendingAuthToken(final boolean reloadAfter) {
        if (pendingAuthToken == null || webView == null) return;
        final String token = pendingAuthToken;
        pendingAuthToken = null;
        prefs.edit().putString(KEY_AUTH_TOKEN, token).apply();
        final String escaped = token.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "").replace("\r", "");
        final String js = "try{"
                + "localStorage.setItem('playme_auth_token','" + escaped + "');"
                + "window.dispatchEvent(new Event('playme-auth-token-updated'));"
                + (reloadAfter ? "window.location.reload();" : "")
                + "}catch(e){}";
        webView.post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript(js, null);
                Toast.makeText(MainActivity.this, "Signed in to PlayMe!", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void restoreSavedAuthTokenIfMissing() {
        final String saved = prefs.getString(KEY_AUTH_TOKEN, "");
        if (saved == null || saved.trim().isEmpty() || webView == null) return;
        final String escaped = saved.trim().replace("\\", "\\\\").replace("'", "\\'").replace("\n", "").replace("\r", "");
        final String js = "try{"
                + "if(!localStorage.getItem('playme_auth_token')){"
                + "localStorage.setItem('playme_auth_token','" + escaped + "');"
                + "window.dispatchEvent(new Event('playme-auth-token-updated'));"
                + "}"
                + "}catch(e){}";
        webView.evaluateJavascript(js, null);
    }

    private void notifyContactsPermissionReady() {
        if (webView == null) return;
        webView.post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript("try{window.dispatchEvent(new Event('playme-contacts-permission-granted'));}catch(e){}", null);
            }
        });
    }

    private void configureWebView(WebView wv) {
        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        String ua = settings.getUserAgentString();
        if (ua != null && !ua.contains("PlayMeAPK")) {
            settings.setUserAgentString(ua.replace("; wv", "") + " PlayMeAPK/5.5.2");
        }

        wv.addJavascriptInterface(new PlayMeNativeBridge(), "PlayMeNative");

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);

        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null) req.addRequestHeader("cookie", cookies);
                    req.addRequestHeader("User-Agent", userAgent);
                    String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    req.setTitle(fileName);
                    req.setDescription("Downloading from PlayMe...");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "Downloading " + fileName, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) { }
                }
            }
        });

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) { }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                hadMainFrameError = false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!hadMainFrameError && url != null && !url.startsWith("about:")) {
                    pageLoadedOnce = true;
                    errorOverlay.setVisibility(View.GONE);
                    webView.setVisibility(View.VISIBLE);
                    if (pendingAuthToken != null) {
                        injectPendingAuthToken(false);
                    } else {
                        restoreSavedAuthTokenIfMissing();
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    hadMainFrameError = true;
                    showConnectionOverlay();
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (request != null && request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 400) {
                    hadMainFrameError = true;
                    showConnectionOverlay();
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        List<String> needed = new ArrayList<>();
                        for (String res : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                                        checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                    needed.add(Manifest.permission.CAMERA);
                                }
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                                        checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                    needed.add(Manifest.permission.RECORD_AUDIO);
                                }
                            }
                        }
                        if (!needed.isEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            pendingWebPermissionRequest = request;
                            requestPermissions(needed.toArray(new String[0]), REQ_WEB_MEDIA_PERM);
                        } else {
                            request.grant(request.getResources());
                        }
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customVideoView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customVideoView = view;
                customViewCallback = callback;
                webView.setVisibility(View.GONE);
                rootLayout.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                rootLayout.setPadding(0, 0, 0, 0);
                getWindow().getDecorView().setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                );
            }

            @Override
            public void onHideCustomView() {
                if (customVideoView == null) return;
                rootLayout.removeView(customVideoView);
                customVideoView = null;
                if (customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    customViewCallback = null;
                }
                webView.setVisibility(View.VISIBLE);
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                rootLayout.requestApplyInsets();
            }
        });
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setGravity(Gravity.CENTER);
        container.setBackgroundColor(Color.parseColor("#05070c"));
        int pad = dp(28);
        container.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("PlayMe");
        title.setTextColor(Color.WHITE);
        title.setTextSize(28);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        container.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Could not connect to server. Check your internet or update your PlayMe server URL.");
        sub.setTextColor(Color.parseColor("#9ca3af"));
        sub.setTextSize(14);
        sub.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(10);
        subLp.bottomMargin = dp(12);
        container.addView(sub, subLp);

        errorUrlText = new TextView(this);
        errorUrlText.setTextColor(Color.parseColor("#00f2ff"));
        errorUrlText.setTextSize(12);
        errorUrlText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        urlLp.bottomMargin = dp(22);
        container.addView(errorUrlText, urlLp);

        Button retryBtn = makeStyledButton("Retry Connection", "#ec4899", "#9333ea");
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorOverlay.setVisibility(View.GONE);
                loadConfiguredUrl();
            }
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        btnLp.bottomMargin = dp(12);
        container.addView(retryBtn, btnLp);

        Button changeBtn = makeStyledButton("Change Server URL", "#1f2937", "#111827");
        changeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showServerUrlDialog();
            }
        });
        container.addView(changeBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        return container;
    }

    private Button makeStyledButton(String text, String startColor, String endColor) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setTextColor(Color.WHITE);
        btn.setAllCaps(false);
        btn.setTextSize(14);
        btn.setTypeface(null, Typeface.BOLD);
        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor(startColor), Color.parseColor(endColor)}
        );
        bg.setCornerRadius(dp(14));
        btn.setBackground(bg);
        return btn;
    }

    private void showConnectionOverlay() {
        if (errorUrlText != null) {
            errorUrlText.setText(getServerUrl());
        }
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private void showServerUrlDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(getServerUrl());
        input.setTextColor(Color.WHITE);
        input.setHint("https://playme-gwl6.onrender.com");
        input.setSelection(input.getText().length());

        FrameLayout wrap = new FrameLayout(this);
        int pad = dp(20);
        wrap.setPadding(pad, dp(8), pad, 0);
        wrap.addView(input);

        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("PlayMe Server URL")
                .setMessage("Enter your HTTPS or local Wi-Fi URL (e.g. http://192.168.1.5:3001)")
                .setView(wrap)
                .setPositiveButton("Connect", (dialog, which) -> {
                    String val = input.getText().toString().trim();
                    if (!val.isEmpty()) {
                        if (!val.startsWith("http://") && !val.startsWith("https://")) {
                            val = "https://" + val;
                        }
                        if (val.endsWith("/")) val = val.substring(0, val.length() - 1);
                        prefs.edit().putString(KEY_SERVER_URL, val).apply();
                        errorOverlay.setVisibility(View.GONE);
                        loadConfiguredUrl();
                    }
                })
                .setNeutralButton("Reset Default", (dialog, which) -> {
                    prefs.edit().putString(KEY_SERVER_URL, DEFAULT_URL).apply();
                    errorOverlay.setVisibility(View.GONE);
                    loadConfiguredUrl();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private String getServerUrl() {
        String saved = prefs.getString(KEY_SERVER_URL, DEFAULT_URL);
        return (saved == null || saved.trim().isEmpty()) ? DEFAULT_URL : saved.trim();
    }

    private void loadConfiguredUrl() {
        hadMainFrameError = false;
        webView.loadUrl(getServerUrl());
    }

    private void requestInitialPermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        List<String> perms = new ArrayList<>();
        String[] base = {
                Manifest.permission.CAMERA,
                Manifest.permission.RECORD_AUDIO,
                Manifest.permission.READ_CONTACTS
        };
        for (String p : base) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) perms.add(p);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            String[] media = {
                    Manifest.permission.READ_MEDIA_IMAGES,
                    Manifest.permission.READ_MEDIA_VIDEO,
                    Manifest.permission.READ_MEDIA_AUDIO,
                    Manifest.permission.POST_NOTIFICATIONS
            };
            for (String p : media) {
                if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) perms.add(p);
            }
        }
        if (!perms.isEmpty()) {
            requestPermissions(perms.toArray(new String[0]), REQ_PERMISSIONS);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_WEB_MEDIA_PERM && pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.grant(pendingWebPermissionRequest.getResources());
            } catch (Exception ignored) { }
            pendingWebPermissionRequest = null;
        }
        if (requestCode == REQ_CONTACTS_PERM) {
            if (grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                notifyContactsPermissionReady();
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (customVideoView != null) {
            webView.getWebChromeClient().onHideCustomView();
            return;
        }
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){try{return window.__playmeHandleBack ? Boolean(window.__playmeHandleBack()) : false;}catch(e){return false;}})();",
                    value -> {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                            return;
                        }
                        long now = System.currentTimeMillis();
                        if (now - lastBackPressMs < 2000L) {
                            MainActivity.super.onBackPressed();
                        } else {
                            lastBackPressMs = now;
                            Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                        }
                    }
            );
            return;
        }
        super.onBackPressed();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
