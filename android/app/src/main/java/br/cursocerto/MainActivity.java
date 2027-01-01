package br.cursocerto;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.*;

public class MainActivity extends Activity {
  private WebView web;
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    web = new WebView(this);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (r.getUrl().toString().startsWith(BuildConfig.APP_URL)) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) { }
        return true;
      }
    });
    setContentView(web);
    web.loadUrl(BuildConfig.APP_URL);
  }
  @Override public void onBackPressed() {
    if (web.canGoBack()) web.goBack(); else super.onBackPressed();
  }
}
