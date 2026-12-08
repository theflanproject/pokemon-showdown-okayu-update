package org.okayu.showdown

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.webkit.*
import android.hardware.input.InputManager
import android.view.ContextThemeWrapper
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.WindowInsets
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.TextView
import androidx.webkit.*
import org.json.JSONObject

/** One client, one persistent WebView. No extension or Node execution privileges. */
class MainActivity : Activity() {
 private lateinit var web: WebView
 private enum class ResourceMode { ONLINE, LOCAL_MENU, LOCAL_BATTLE }
 @Volatile private var resourceMode = ResourceMode.ONLINE

 private val battleMusic = Regex("/audio/(dpp|hgss|bw2?|xy|oras|sm|xd|colosseum|spl)-[a-z0-9-]+\\.mp3")

 private fun hasInternet(): Boolean {
  val manager = getSystemService(ConnectivityManager::class.java)
  val capabilities = manager.getNetworkCapabilities(manager.activeNetwork)
  return capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
 }
 private val gamepad by lazy {
  GamepadInput(getSystemService(InputManager::class.java)) { family, action ->
   if (::web.isInitialized && web.url?.substringBefore('#') == "$origin/index.html") {
    web.evaluateJavascript("window.okayuGamepad?.input(${JSONObject.quote(family)},${JSONObject.quote(action)})", null)
   }
  }
 }
 private var controllerKeyboard = false
 private var controllerImeHeight = 0
 private fun updateControllerIme(height: Int) {
  if (!controllerKeyboard || height == controllerImeHeight) return
  controllerImeHeight = height
  web.evaluateJavascript("window.okayuGamepad?.keyboardInset($height)", null)
  if (height == 0) web.postDelayed({
   if (controllerKeyboard && controllerImeHeight == 0 && !keyboardVisible()) finishControllerKeyboard()
  }, 220)
 }
 private fun finishControllerKeyboard() {
  controllerKeyboard = false
  controllerImeHeight = 0
  window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
  web.evaluateJavascript("window.okayuGamepad?.keyboardInset(0)", null)
 }

 private fun keyboardVisible(): Boolean {
  if (android.os.Build.VERSION.SDK_INT >= 30) return web.rootWindowInsets?.isVisible(WindowInsets.Type.ime()) == true
  val frame = android.graphics.Rect()
  web.getWindowVisibleDisplayFrame(frame)
  return web.rootView.height - frame.bottom > 100 * resources.displayMetrics.density
 }
 override fun dispatchKeyEvent(event: KeyEvent): Boolean {
  if (!::web.isInitialized || !hasWindowFocus()) return super.dispatchKeyEvent(event)
  if (controllerKeyboard && gamepad.isController(event.device)) {
   if (keyboardVisible()) {
    val cancel = gamepad.isBackKey(event)
    if (cancel) {
     if (event.action == KeyEvent.ACTION_UP) getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(web.windowToken, 0)
     return true
    }
    return super.dispatchKeyEvent(event)
   }
   finishControllerKeyboard()
  }
  return gamepad.key(event) || super.dispatchKeyEvent(event)
 }
 override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
  if (!::web.isInitialized || !hasWindowFocus() || (controllerKeyboard && keyboardVisible())) return super.dispatchGenericMotionEvent(event)
  return gamepad.motion(event) || super.dispatchGenericMotionEvent(event)
 }
 override fun onWindowFocusChanged(hasFocus: Boolean) {
  super.onWindowFocusChanged(hasFocus)
  if (!hasFocus && ::web.isInitialized) gamepad.reset()
 }

 private val sprites by lazy { SpriteCache(assets, java.io.File(filesDir, "showdown-plus-sprites")) }
 private var savingSprites = false
 private var fileCallback: ValueCallback<Array<Uri>>? = null
 private var exportText: String? = null
 private var summaryExport: SummaryImageExport? = null
 private val origin = "https://appassets.androidplatform.net"
 override fun onCreate(savedInstanceState: Bundle?) {
  super.onCreate(savedInstanceState)
  if (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
  if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
   setContentView(TextView(this).apply { text = OkayuLanguage.text(this@MainActivity, R.string.ui_webview_outdated) }); return
  }
  val loader = WebViewAssetLoader.Builder().addPathHandler("/", WebViewAssetLoader.PathHandler { path ->
   try { WebResourceResponse(android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(path.substringAfterLast('.')) ?: "application/octet-stream", "UTF-8", assets.open("client/" + path)) } catch (_: Exception) { WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), java.io.ByteArrayInputStream(byteArrayOf())) }
  }).build()
  web = WebView(this).apply { setBackgroundColor(getColor(R.color.okayu_startup)) }
  val languageMode = OkayuLanguage.mode(this)
  if (languageMode != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
   WebViewCompat.addDocumentStartJavaScript(web,
    "window.okayuNativeLanguageMode = ${JSONObject.quote(languageMode)};", setOf(origin))
  }
  web.settings.apply {
   javaScriptEnabled = true; domStorageEnabled = true
   mediaPlaybackRequiresUserGesture = false
   allowFileAccess = false; allowContentAccess = false
   mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
   setSupportMultipleWindows(false)
  }
  web.webChromeClient = object : WebChromeClient() {
   override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
    fileCallback?.onReceiveValue(null); fileCallback = callback
    val mime = if (params.acceptTypes.any { it == "application/json" || it == ".json" }) "application/json" else "text/*"
    startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime), 201)
    return true
   }
  }
  web.webViewClient = object : WebViewClient() {
   override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
    val url = request.url
    val mode = resourceMode
    val local = loader.shouldInterceptRequest(url)
    if (local != null) return local
    if (url.scheme == "https") {
     val host = url.host
     val path = url.path
     if (host == "play.pokemonshowdown.com" &&
      path in setOf("/sprites/itemicons-sheet.png", "/sprites/pokemonicons-sheet.png")) {
      loader.shouldInterceptRequest(Uri.parse(origin + path))?.let { return it }
     }
     if (path?.startsWith("/sprites/ani") == true || host == "raw.githubusercontent.com") {
      val clean = url.buildUpon().clearQuery().fragment(null).build().toString()
      sprites.response(host, path, clean) {
       mode == ResourceMode.ONLINE || (mode == ResourceMode.LOCAL_BATTLE && hasInternet())
      }?.let { return it }
     }
    }
    if (mode != ResourceMode.ONLINE && url.scheme in setOf("http", "https")) {
     if (mode == ResourceMode.LOCAL_BATTLE && url.scheme == "https" &&
      url.host == "play.pokemonshowdown.com" && battleMusic.matches(url.path.orEmpty()) && hasInternet()) return null
     if (url.host == "play.pokemonshowdown.com" && url.path?.matches(Regex("/fx/[A-Za-z0-9_.-]+")) == true) {
      loader.shouldInterceptRequest(Uri.parse(origin + url.path))?.let { return it }
     }
     return WebResourceResponse("text/plain", "UTF-8", 503, "Offline", emptyMap(), java.io.ByteArrayInputStream(byteArrayOf()))
    }
    return null
   }
   override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    if (!request.isForMainFrame) return false
    if (request.url.scheme == "https" && request.url.host == "appassets.androidplatform.net" && request.url.path == "/index.html") return false
    if (request.url.scheme == "https") runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
    return true
   }
  }
  var startup = true
  var summary = false
  val cameraPaint = Paint().apply { color = Color.BLACK }
  val container = object : FrameLayout(this) {
   override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    if (!summary) return
    val cutout = rootWindowInsets?.displayCutout ?: return
    val left = minOf(paddingLeft, cutout.safeInsetLeft)
    val right = minOf(paddingRight, cutout.safeInsetRight)
    if (left > 0) canvas.drawRect(0f, 0f, left.toFloat(), height.toFloat(), cameraPaint)
    if (right > 0) canvas.drawRect((width - right).toFloat(), 0f, width.toFloat(), height.toFloat(), cameraPaint)
   }
  }
  WebViewCompat.addWebMessageListener(web, "okayuNative", setOf(origin)) { _, message, source, main, reply ->
   if (!main || source.toString().trimEnd('/') != origin) return@addWebMessageListener
   val input = runCatching { JSONObject(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
   val result = JSONObject().put("id", input.optString("id"))
   val prefs = getSharedPreferences("okayu", MODE_PRIVATE)
   when (input.optString("method")) {
    "ui.language" -> {
     val value = input.optJSONObject("value")
     result.put("value", value != null && OkayuLanguage.update(this, value.optString("mode"), value.optString("language")))
    }
    "ui.surface" -> {
     if (startup) {
      startup = false
      val normalTheme = ContextThemeWrapper(applicationContext, R.style.AppTheme)
      val attributes = normalTheme.obtainStyledAttributes(intArrayOf(android.R.attr.windowBackground))
      window.setBackgroundDrawable(attributes.getDrawable(0))
      attributes.recycle()
      web.setBackgroundColor(Color.WHITE)
     }
     summary = input.optString("value") == "summary"
     container.invalidate()
     result.put("value", true)
    }
    "controller.keyboard" -> {
     gamepad.release()
     controllerKeyboard = true
     window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
     web.post {
      web.requestFocus()
      getSystemService(InputMethodManager::class.java).showSoftInput(web, InputMethodManager.SHOW_IMPLICIT)
     }
     web.postDelayed({
      if (controllerKeyboard && controllerImeHeight == 0 && !keyboardVisible()) finishControllerKeyboard()
     }, 1000)
     result.put("value", true)
    }
    "controller.config" -> {
     val config = input.optJSONObject("value")
     gamepad.configure(config?.optDouble("threshold", .60)?.toFloat() ?: .60f, config?.optBoolean("swap") == true)
     result.put("value", true)
    }
    "offline.spriteIndex" -> {
     Thread {
      reply.postMessage(result.put("value", sprites.index().put("online", hasInternet())).toString())
     }.start()
     return@addWebMessageListener
    }
    "offline.saveSprites" -> {
     val paths = input.optJSONArray("value")
     if (savingSprites || paths == null || paths.length() > 2) {
      result.put("error", "Invalid or busy sprite download")
     } else {
      savingSprites = true
      Thread {
       val saved = runCatching { sprites.save(paths) }
       web.post {
        savingSprites = false
        saved.onSuccess { result.put("value", it) }.onFailure { result.put("error", "Sprite download failed") }
        reply.postMessage(result.toString())
       }
      }.start()
      return@addWebMessageListener
     }
    }
    "offline.resources" -> {
     resourceMode = when (input.optString("value")) {
      "battle" -> ResourceMode.LOCAL_BATTLE
      "menu" -> ResourceMode.LOCAL_MENU
      else -> ResourceMode.ONLINE
     }
     result.put("value", true)
    }
    "preferences.get" -> result.put("value", prefs.getString("settings", "{}"))
    "preferences.set" -> {
     val value = input.optString("value")
     if (value.length > 65536 || runCatching { JSONObject(value) }.isFailure) result.put("error", "Invalid settings")
     else { prefs.edit().putString("settings", value).apply(); result.put("value", true) }
    }
    "login.query" -> {
     val data = input.optJSONObject("value")
     if (data == null || data.toString().length > 32768) { reply.postMessage(result.put("error", "Invalid login request").toString()); return@addWebMessageListener }
     Thread {
      try {
       val url = java.net.URL("https://play.pokemonshowdown.com/~~showdown/action.php")
       val connection = url.openConnection() as java.net.HttpURLConnection
       connection.instanceFollowRedirects = false; connection.requestMethod = "POST"; connection.doOutput = true; connection.connectTimeout = 15000; connection.readTimeout = 15000
       connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
       CookieManager.getInstance().getCookie("https://play.pokemonshowdown.com")?.let { connection.setRequestProperty("Cookie", it) }
       val body = data.keys().asSequence().joinToString("&") { key -> java.net.URLEncoder.encode(key, "UTF-8") + "=" + java.net.URLEncoder.encode(data.optString(key), "UTF-8") }
       connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
       check(connection.responseCode == 200) { "Login server unavailable" }
       val response = connection.inputStream.use { val output = java.io.ByteArrayOutputStream(); val buffer = ByteArray(8192); var n = it.read(buffer); while (n != -1) { output.write(buffer, 0, n); check(output.size() <= 2097152); n = it.read(buffer) }; output.toByteArray() }; check(response.size <= 2097152)
       val cookies = connection.headerFields.filterKeys { it?.equals("Set-Cookie", true) == true }.values.flatten()
       runOnUiThread { cookies.forEach { CookieManager.getInstance().setCookie("https://play.pokemonshowdown.com", it) }; CookieManager.getInstance().flush(); reply.postMessage(result.put("value", String(response, Charsets.UTF_8)).toString()) }
       connection.disconnect()
      } catch (_: Exception) { runOnUiThread { reply.postMessage(result.put("error", "Login server unavailable").toString()) } }
     }.start()
     return@addWebMessageListener
    }
    "clipboard.copy" -> {
     val text = input.optString("value")
     if (text.length > 65536) result.put("error", "Text is too long")
     else {
      getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Showdown", text))
      result.put("value", true)
     }
    }
    "clipboard.paste" -> {
     val clipboard = getSystemService(ClipboardManager::class.java)
     val clip = clipboard.primaryClip
     val text = if (clip?.description?.hasMimeType("text/plain") == true) clip.getItemAt(0).text else null
     if (text != null && text.length > 65536) result.put("error", "Text is too long")
     else result.put("value", text?.toString() ?: "")
    }
    "summary.saveImage" -> {
     val exporter = summaryExport ?: SummaryImageExport(this, web, origin).also { summaryExport = it }
     exporter.save(input.optString("value")) { uri ->
      if (uri == null) result.put("error", "Image export failed") else result.put("value", uri.toString())
      reply.postMessage(result.toString())
     }
     return@addWebMessageListener
    }
    "documents.export" -> {
     val value = input.optJSONObject("value")
     val text = value?.optString("text") ?: ""
     if (text.length > 1048576 || exportText != null) { result.put("error", "Invalid or concurrent export") }
     else { exportText = text; startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_TITLE, value?.optString("name", "showdown-team.txt")?.substringAfterLast('/')?.take(100)), 202); result.put("value", true) }
    }
    "reference.open" -> {
     val uri = Uri.parse(input.optString("value"))
     if (!ReferenceActivity.allows(uri)) result.put("error", "Unsupported reference URL")
     else {
      startActivity(Intent(this, ReferenceActivity::class.java).setData(uri))
      result.put("value", true)
     }
    }
    "external.open" -> {
     val uri = Uri.parse(input.optString("value"))
     if (uri.scheme != "https" || uri.host.isNullOrBlank() || uri.userInfo != null) result.put("error", "Only HTTPS links are allowed")
     else { runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }; result.put("value", true) }
    }
    "share" -> {
     val text = input.optString("value").take(32768)
     startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), OkayuLanguage.text(this, R.string.ui_share)))
     result.put("value", true)
    }
    else -> result.put("error", "Unsupported method")
   }
   reply.postMessage(result.toString())
  }
  container.addView(web, FrameLayout.LayoutParams(-1, -1))
  container.setOnApplyWindowInsetsListener { view, insets ->
   if (android.os.Build.VERSION.SDK_INT >= 30) {
    val ime = insets.getInsets(WindowInsets.Type.ime()).bottom
    val types = WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
    if (controllerKeyboard) {
     updateControllerIme(ime)
    } else {
     val safe = insets.getInsets(types or WindowInsets.Type.ime())
     view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
    }
   } else if (!controllerKeyboard) {
    @Suppress("DEPRECATION")
    view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
   }
   insets
  }
  if (android.os.Build.VERSION.SDK_INT < 30) {
   container.viewTreeObserver.addOnGlobalLayoutListener {
    if (controllerKeyboard) {
     val frame = android.graphics.Rect()
     container.getWindowVisibleDisplayFrame(frame)
     val height = container.rootView.height - frame.bottom
     updateControllerIme(if (height > 100 * resources.displayMetrics.density) height else 0)
    }
   }
  }
  setContentView(container)
  if (android.os.Build.VERSION.SDK_INT >= 30) {
   window.insetsController?.let { controller -> controller.systemBarsBehavior = android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE; controller.hide(android.view.WindowInsets.Type.systemBars()) }
  } else {
   @Suppress("DEPRECATION") window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or android.view.View.SYSTEM_UI_FLAG_FULLSCREEN or android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
  }
  if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl("$origin/index.html")
 }
 @Deprecated("Activity result compatibility")
 override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
  super.onActivityResult(requestCode, resultCode, data)
  if (requestCode == 201) { fileCallback?.onReceiveValue(if (resultCode == RESULT_OK && data?.data != null) arrayOf(data.data!!) else null); fileCallback = null }
  if (requestCode == 202) { val text = exportText; exportText = null; if (resultCode == RESULT_OK && data?.data != null && text != null) runCatching { contentResolver.openOutputStream(data.data!!)?.use { it.write(text.toByteArray(Charsets.UTF_8)) } } }
 }
 override fun onSaveInstanceState(outState: Bundle) { if (::web.isInitialized) web.saveState(outState); super.onSaveInstanceState(outState) }
 override fun onPause() { if (::web.isInitialized) { gamepad.stop(); web.evaluateJavascript("window.dispatchEvent(new Event('okayu:pause'))", null); web.onPause() }; super.onPause() }
 override fun onResume() { super.onResume(); if (::web.isInitialized) { gamepad.start(); web.onResume(); web.evaluateJavascript("window.dispatchEvent(new Event('okayu:resume'))", null) } }
 @Deprecated("Activity compatibility")
 override fun onBackPressed() {
  if (!::web.isInitialized) { super.onBackPressed(); return }
  if (controllerKeyboard && keyboardVisible()) {
   getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(web.windowToken, 0)
   return
  }
  web.evaluateJavascript("Boolean(window.okayuAndroid?.back?.())") { handled -> if (handled != "true") { if (web.canGoBack()) web.goBack() else super.onBackPressed() } }
 }
 override fun onDestroy() { summaryExport?.dispose(); if (::web.isInitialized) web.destroy(); super.onDestroy() }
}
