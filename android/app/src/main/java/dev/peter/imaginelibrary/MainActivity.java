package dev.peter.imaginelibrary;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Draw behind the system bars; the web app pads itself with env(safe-area-inset-*).
        EdgeToEdge.enable(this);
        registerPlugin(GrokSessionPlugin.class);
        super.onCreate(savedInstanceState);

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
