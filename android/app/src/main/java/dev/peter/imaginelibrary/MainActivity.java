package dev.peter.imaginelibrary;

import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Leave the launch theme before anything touches the window: EdgeToEdge creates the decor
        // view, and with the launch theme that would include a native title bar above the web app.
        setTheme(R.style.AppTheme_NoActionBar);
        // Draw behind the system bars; the web app pads itself with env(safe-area-inset-*).
        EdgeToEdge.enable(this);
        registerPlugin(GrokSessionPlugin.class);
        super.onCreate(savedInstanceState);

        // Thumbnails / videos from assets.grok.com: load them with the Grok sign-in cookies
        // (the app page is another site, so the WebView itself wouldn't send them).
        if (getBridge() != null) {
            getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (GrokAssets.HOST.equals(request.getUrl().getHost()) && "GET".equalsIgnoreCase(request.getMethod())) {
                        WebResourceResponse r = GrokAssets.fetch(MainActivity.this, request);
                        if (r != null) return r;
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });
        }

        // Back button / gesture: let the web app close the detail view, sheets, selection or go
        // back a screen first (window.ilBack returns true when it handled it). Only when it
        // returns false (start screen, pressed twice) the app goes to the background.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web == null) {
                    moveTaskToBack(true);
                    return;
                }
                web.evaluateJavascript("(function(){try{return !!(window.ilBack&&window.ilBack());}catch(e){return false;}})()", result -> {
                    if (!"true".equals(result)) moveTaskToBack(true);
                });
            }
        });
    }
}
