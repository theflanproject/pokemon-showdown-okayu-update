package org.okayu.showdown

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout

/** Public reference pages use a separate WebView without the game bridge. */
class ReferenceActivity : Activity() {
 private var web: WebView? = null
 private var showBackKey = false

 override fun onCreate(savedInstanceState: Bundle?) {
  super.onCreate(savedInstanceState)
  val url = intent.data?.takeIf(::allows)
  if (url == null) { finish(); return }

  val layout = LinearLayout(this).apply {
   orientation = LinearLayout.VERTICAL
   setBackgroundColor(Color.rgb(16, 16, 20))
   setOnApplyWindowInsetsListener { view, insets ->
    @Suppress("DEPRECATION")
    view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
     insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
    insets
   }
  }
  val browser = WebView(this).also { web = it }
  browser.settings.apply {
   javaScriptEnabled = true
   domStorageEnabled = true
   allowFileAccess = false
   allowContentAccess = false
   setSupportMultipleWindows(false)
   mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
  }
  browser.webViewClient = object : WebViewClient() {
   override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
    request.isForMainFrame && !allows(request.url)
  }
  layout.addView(browser, LinearLayout.LayoutParams(-1, 0, 1f))
  val back = Button(this).apply {
   text = OkayuLanguage.text(this@ReferenceActivity, R.string.ui_back)
   setTextColor(Color.WHITE)
   setBackgroundColor(Color.rgb(16, 16, 20))
   setOnClickListener { navigateBack() }
  }
  layout.addView(back, LinearLayout.LayoutParams(-1, -2))
  setContentView(layout)
  browser.loadUrl(url.toString())
 }

 private fun navigateBack() {
  val browser = web
  if (browser?.canGoBack() == true) browser.goBack() else finish()
 }

 override fun dispatchKeyEvent(event: KeyEvent): Boolean {
  val device = event.device
  if (device?.supportsSource(android.view.InputDevice.SOURCE_GAMEPAD) == true) {
   val name = device.name.lowercase()
   val nintendo = device.vendorId == 0x057e || "nintendo" in name || "joy-con" in name
   val back = if (nintendo) KeyEvent.KEYCODE_BUTTON_A else KeyEvent.KEYCODE_BUTTON_B
   if (event.keyCode == back) {
    if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) showBackKey = true
    if (event.action == KeyEvent.ACTION_UP && showBackKey) {
     showBackKey = false
     navigateBack()
    }
    return true
   }
  }
  return super.dispatchKeyEvent(event)
 }

 @Deprecated("Activity compatibility")
 override fun onBackPressed() = navigateBack()

 override fun onDestroy() {
  web?.let { browser ->
   (browser.parent as? android.view.ViewGroup)?.removeView(browser)
   browser.destroy()
  }
  web = null
  super.onDestroy()
 }

 companion object {
  internal fun allows(uri: Uri): Boolean {
   val host = uri.host?.lowercase() ?: return false
   return uri.scheme == "https" && uri.userInfo == null && uri.port in listOf(-1, 443) &&
    (host == "pokemonshowdown.com" || host.endsWith(".pokemonshowdown.com") ||
     host == "smogon.com" || host.endsWith(".smogon.com"))
  }
 }
}
