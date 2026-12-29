package fr.cyril.muscumaison;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

// L'appli affiche Muscu_maison.html (copié dans assets/index.html au moment de la compilation).
public class MainActivity extends Activity {
    private WebView web;
    private static final int REQ_CAMERA = 1, REQ_FILE = 2;
    private PermissionRequest pendingCamera;      // demande de caméra de la page, en attente de l'autorisation Android
    private ValueCallback<Uri[]> fileCallback;    // bouton « Galerie » de la page

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Écran allumé pendant la séance : le minuteur reste visible.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                  // charges, favoris, suivi, matériel
        s.setMediaPlaybackRequiresUserGesture(false);  // bips du minuteur
        s.setAllowFileAccess(true);

        web.addJavascriptInterface(new Maj(), "Maj");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                // Vidéos YouTube et liens externes : ouverts dans l'appli YouTube ou le navigateur.
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });

        // Photos de progression : caméra intégrée (getUserMedia) et choix d'une image dans la galerie.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean video = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                    if (!video) { req.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        if (pendingCamera != null) pendingCamera.deny();
                        pendingCamera = req;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(pick, "Choisir une photo"), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(web);
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(pageDepart());
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == REQ_CAMERA && pendingCamera != null) {
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED)
                pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCamera.deny();
            pendingCamera = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
            return;
        }
        super.onActivityResult(code, result, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        // Le bouton retour ferme d'abord le minuteur, puis revient à l'écran précédent de l'appli.
        web.evaluateJavascript("window.appBack?appBack():false", v -> {
            if (!"true".equals(v)) MainActivity.super.onBackPressed();
        });
    }

    // ---------- mise à jour intégrée ----------
    // L'appli tient dans un seul fichier HTML : la nouvelle version est téléchargée depuis le dépôt GitHub, vérifiée
    // (empreinte SHA-256), puis ouverte à la place de celle de l'APK. Les données restent dans le même stockage.
    private static final int NATIF = 1;   // à augmenter quand une version a besoin d'un nouvel APK
    private static final String DEPOT = "https://raw.githubusercontent.com/cyrilboisset-glitch/Musculation-appli/";
    private static final int TAILLE_MAX = 40_000_000;
    private volatile JSONObject annonce;
    private volatile boolean occupe;

    private SharedPreferences prefs() { return getSharedPreferences("maj", MODE_PRIVATE); }
    private File page() { return new File(getFilesDir(), "maj/index.html"); }

    @SuppressWarnings("deprecation")
    private int versionApk() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
    }

    // Version téléchargée si elle est plus récente que l'APK et qu'elle démarre ; sinon celle de l'APK.
    private String pageDepart() {
        SharedPreferences p = prefs();
        int essais = p.getInt("essais", 0);
        if (page().exists() && p.getInt("v", 0) > versionApk() && essais < 2) {
            p.edit().putInt("essais", essais + 1).commit();
            return Uri.fromFile(page()).toString();
        }
        page().delete();
        p.edit().clear().commit();
        return "file:///android_asset/index.html";
    }

    private void js(final String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    private byte[] telecharger(String url, boolean progres, int total) throws Exception {
        if (!url.startsWith(DEPOT)) throw new Exception("Adresse de mise à jour inattendue.");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        try {
            if (c.getResponseCode() != 200) throw new Exception("Le serveur a répondu " + c.getResponseCode() + ".");
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n, dernier = -1;
            try (InputStream in = c.getInputStream()) {
                while ((n = in.read(b)) > 0) {
                    o.write(b, 0, n);
                    if (o.size() > TAILLE_MAX) throw new Exception("Fichier trop gros.");
                    int pc = progres && total > 0 ? (int) Math.min(100, o.size() * 100L / total) : -1;
                    if (pc != dernier) { dernier = pc; js("window.majPct&&majPct(" + pc + ")"); }
                }
            }
            return o.toByteArray();
        } finally { c.disconnect(); }
    }

    private static String message(Exception e) {
        return e instanceof java.io.IOException ? "Connexion impossible ou interrompue." : String.valueOf(e.getMessage());
    }

    private class Maj {
        @JavascriptInterface public int version() { return Math.max(versionApk(), page().exists() ? prefs().getInt("v", 0) : 0); }
        @JavascriptInterface public int natif() { return NATIF; }
        @JavascriptInterface public void pret() { prefs().edit().putInt("essais", 0).apply(); }

        @JavascriptInterface public void verifier() {
            new Thread(() -> {
                String r;
                try {
                    annonce = new JSONObject(new String(telecharger(DEPOT + "HEAD/apk/version.json?t=" + System.currentTimeMillis(), false, 0), "UTF-8"));
                    r = annonce.toString();
                } catch (Exception e) {
                    r = "{\"erreur\":" + JSONObject.quote(message(e)) + "}";
                }
                js("majInfo(" + r + ")");
            }).start();
        }

        @JavascriptInterface public void installer() {
            final JSONObject a = annonce;
            if (a == null || occupe) return;
            occupe = true;
            new Thread(() -> {
                try {
                    byte[] d = telecharger(a.getString("html"), true, a.optInt("taille"));
                    StringBuilder h = new StringBuilder();
                    for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) h.append(String.format("%02x", x));
                    if (!h.toString().equals(a.getString("sha256"))) throw new Exception("Le fichier reçu est incomplet ou modifié. Réessaie.");
                    File f = page(), t = new File(f.getPath() + ".tmp");
                    f.getParentFile().mkdirs();
                    try (FileOutputStream o = new FileOutputStream(t)) { o.write(d); o.getFD().sync(); }
                    if (!t.renameTo(f)) throw new Exception("Espace insuffisant sur le téléphone.");
                    prefs().edit().putInt("v", a.getInt("v")).putInt("essais", 0).commit();
                    runOnUiThread(() -> web.loadUrl(pageDepart()));
                } catch (Exception e) {
                    js("majFini(" + JSONObject.quote(message(e)) + ")");
                } finally { occupe = false; }
            }).start();
        }

        @JavascriptInterface public void apk() {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(DEPOT + "HEAD/apk/MuscuMaison.apk"))); } catch (Exception ignored) { }
        }
    }
}
