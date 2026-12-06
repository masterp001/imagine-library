package dev.peter.imaginelibrary;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Arrays;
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
 *
 * Thumbnails: the grid asks for `…/image.jpg?il-thumb=<width>`. Those are downloaded once,
 * scaled down to that width and kept in the app's cache folder. Decoding full-size Grok
 * images (up to 2048 px, 1–3 MB) for every tile was the main cost of scrolling on phones.
 */
final class GrokAssets {
    static final String HOST = "assets.grok.com";
    private static final String[] PASS_REQUEST = { "Range", "User-Agent", "Accept", "If-None-Match", "If-Modified-Since" };
    private static final String[] PASS_RESPONSE = { "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "ETag", "Last-Modified", "Expires" };

    private GrokAssets() {}

    private static final String THUMB = "il-thumb";
    private static final long CACHE_MAX = 400L * 1024 * 1024;
    private static int writes = 0;

    /** Returns null when the request should be left to the WebView (e.g. on network errors). */
    static WebResourceResponse fetch(Context ctx, WebResourceRequest req) {
        Uri u = req.getUrl();
        String t = u.getQueryParameter(THUMB);
        if (t != null) {
            String url = strip(u);
            int w;
            try {
                w = Math.max(128, Math.min(1600, Integer.parseInt(t)));
            } catch (NumberFormatException e) {
                w = 512;
            }
            WebResourceResponse r = thumb(ctx, req, url, w);
            if (r != null) return r;
            return passThrough(req, url); // couldn't scale: serve the original
        }
        return passThrough(req, u.toString());
    }

    private static String strip(Uri u) {
        Uri.Builder b = u.buildUpon().clearQuery();
        for (String name : u.getQueryParameterNames()) {
            if (THUMB.equals(name)) continue;
            for (String v : u.getQueryParameters(name)) b.appendQueryParameter(name, v);
        }
        return b.build().toString();
    }

    private static WebResourceResponse thumb(Context ctx, WebResourceRequest req, String url, int w) {
        try {
            File dir = new File(ctx.getCacheDir(), "thumbs");
            if (!dir.isDirectory() && !dir.mkdirs()) return null;
            File f = new File(dir, sha1(url) + "_" + w + ".jpg");
            if (!f.isFile() || f.length() == 0) {
                byte[] data = download(req, url);
                if (data == null) return null;
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(data, 0, data.length, o);
                if (o.outWidth <= 0 || o.outHeight <= 0) return null;
                int sample = 1;
                while (o.outWidth / (sample * 2) >= w) sample *= 2;
                BitmapFactory.Options d = new BitmapFactory.Options();
                d.inSampleSize = sample;
                Bitmap b = BitmapFactory.decodeByteArray(data, 0, data.length, d);
                if (b == null) return null;
                if (b.getWidth() > w * 1.25) {
                    Bitmap s = Bitmap.createScaledBitmap(b, w, Math.max(1, Math.round(b.getHeight() * (w / (float) b.getWidth()))), true);
                    if (s != b) b.recycle();
                    b = s;
                }
                File tmp = File.createTempFile("t", ".part", dir);
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    b.compress(Bitmap.CompressFormat.JPEG, 82, out);
                }
                b.recycle();
                if (!tmp.renameTo(f)) {
                    tmp.delete();
                    if (!f.isFile()) return null;
                }
                if (++writes % 200 == 0) trim(dir);
            } else {
                f.setLastModified(System.currentTimeMillis());
            }
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "public, max-age=31536000, immutable");
            h.put("Content-Length", String.valueOf(f.length()));
            h.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse("image/jpeg", null, 200, "OK", h, new FileInputStream(f));
        } catch (Exception | OutOfMemoryError e) {
            return null;
        }
    }

    private static byte[] download(WebResourceRequest req, String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            String cookies = cookies(url);
            if (cookies != null) c.setRequestProperty("Cookie", cookies);
            c.setRequestProperty("Referer", "https://grok.com/");
            String ua = header(req.getRequestHeaders(), "User-Agent");
            if (ua != null) c.setRequestProperty("User-Agent", ua);
            if (c.getResponseCode() >= 400) return null;
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream(1 << 20);
                byte[] chunk = new byte[64 * 1024];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    buf.write(chunk, 0, n);
                    if (buf.size() > 40 * 1024 * 1024) return null;
                }
                return buf.toByteArray();
            }
        } finally {
            c.disconnect();
        }
    }

    /** Keep the thumbnail cache under CACHE_MAX, dropping the least recently used files. */
    private static synchronized void trim(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        long total = 0;
        for (File f : files) total += f.length();
        if (total <= CACHE_MAX) return;
        Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
        for (File f : files) {
            if (total <= CACHE_MAX * 0.8) break;
            total -= f.length();
            f.delete();
        }
    }

    private static String sha1(String s) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-1").digest(s.getBytes("UTF-8"));
        StringBuilder b = new StringBuilder();
        for (byte x : d) b.append(String.format("%02x", x));
        return b.toString();
    }

    private static WebResourceResponse passThrough(WebResourceRequest req, String url) {
        HttpURLConnection c = null;
        try {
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
