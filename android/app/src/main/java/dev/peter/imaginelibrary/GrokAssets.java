package dev.peter.imaginelibrary;

import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Loads assets.grok.com files for the app's WebView with the Grok sign-in cookies.
 *
 * The app page (https://localhost) is a different site than grok.com, so the WebView sends
 * no grok.com cookies with <img>/<video> requests, private assets are refused and only the
 * placeholder stayed visible. Fetching here adds the cookies of the shared CookieManager
 * (set by the Grok sign-in) and passes Range through, so video seeking keeps working.
 */
final class GrokAssets {
    static final String HOST = "assets.grok.com";
    private static final String[] PASS_REQUEST = { "Range", "User-Agent", "Accept", "If-None-Match", "If-Modified-Since" };
    private static final String[] PASS_RESPONSE = { "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "ETag", "Last-Modified", "Expires" };

    private GrokAssets() {}

    /** Returns null when the request should be left to the WebView (e.g. on network errors). */
    static WebResourceResponse fetch(WebResourceRequest req) {
        HttpURLConnection c = null;
        try {
            String url = req.getUrl().toString();
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            String cookies = cookies(url);
            if (cookies != null) c.setRequestProperty("Cookie", cookies);
            c.setRequestProperty("Referer", "https://grok.com/");
            Map<String, String> in = req.getRequestHeaders();
            for (String name : PASS_REQUEST) {
                String v = header(in, name);
                if (v != null) c.setRequestProperty(name, v);
            }
            int code = c.getResponseCode();
            InputStream body = code >= 400 ? c.getErrorStream() : c.getInputStream();
            String type = c.getContentType();
            String mime = "application/octet-stream", charset = null;
            if (type != null) {
                String[] parts = type.split(";");
                mime = parts[0].trim();
                for (int i = 1; i < parts.length; i++) {
                    String p = parts[i].trim();
                    if (p.toLowerCase().startsWith("charset=")) charset = p.substring(8);
                }
            }
            Map<String, String> out = new HashMap<>();
            for (String name : PASS_RESPONSE) {
                String v = c.getHeaderField(name);
                if (v != null) out.put(name, v);
            }
            out.put("Access-Control-Allow-Origin", "*");
            String reason = c.getResponseMessage();
            if (reason == null || reason.isEmpty()) reason = code < 400 ? "OK" : "Error";
            return new WebResourceResponse(mime, charset, code, reason, out, body);
        } catch (Exception e) {
            if (c != null) c.disconnect();
            return null;
        }
    }

    /** Cookies for the asset URL and for grok.com (the sign-in cookie may be host-only). */
    private static String cookies(String url) {
        CookieManager cm = CookieManager.getInstance();
        Map<String, String> all = new LinkedHashMap<>();
        for (String src : new String[] { cm.getCookie("https://grok.com"), cm.getCookie(url) }) {
            if (src == null) continue;
            for (String kv : src.split(";")) {
                String t = kv.trim();
                int eq = t.indexOf('=');
                if (eq > 0) all.put(t.substring(0, eq), t.substring(eq + 1));
            }
        }
        if (all.isEmpty()) return null;
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, String> e : all.entrySet()) {
            if (b.length() > 0) b.append("; ");
            b.append(e.getKey()).append('=').append(e.getValue());
        }
        return b.toString();
    }

    private static String header(Map<String, String> h, String name) {
        if (h == null) return null;
        for (Map.Entry<String, String> e : h.entrySet()) if (e.getKey().equalsIgnoreCase(name)) return e.getValue();
        return null;
    }
}
