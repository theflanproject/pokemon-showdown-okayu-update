package org.okayu.showdown

import android.app.Activity
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import java.io.ByteArrayInputStream
import java.util.UUID
import kotlin.math.roundToInt

/** Renders a static copy behind the interactive WebView, then publishes its PNG. */
internal class SummaryImageExport(
 private val activity: Activity,
 private val source: WebView,
 private val origin: String,
) {
 private var renderer: WebView? = null
 private var busy = false

 fun save(markup: String, complete: (Uri?) -> Unit) {
  val surface = source.parent as? FrameLayout
  if (busy || surface == null || !source.isAttachedToWindow ||
   source.width < 1 || source.height < 1 || markup.length !in 1..2_000_000) {
   complete(null)
   return
  }

  busy = true
  val assetsClient = source.webViewClient
  val assetHost = Uri.parse(origin).host
  val width = source.width
  val height = source.height
  val view = WebView(activity).apply {
   isFocusable = false
   importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
   setLayerType(View.LAYER_TYPE_SOFTWARE, null)
   settings.allowFileAccess = false
   settings.allowContentAccess = false
   settings.textZoom = source.settings.textZoom
   settings.useWideViewPort = true
   settings.loadWithOverviewMode = true
   settings.javaScriptEnabled = false
  }
  renderer = view
  fun finish(uri: Uri?) {
   busy = false
   if (activity.isDestroyed) return
   if (uri != null) Toast.makeText(activity, OkayuLanguage.text(activity, R.string.ui_image_saved), Toast.LENGTH_SHORT).show()
   complete(uri)
  }
  val timeout = Runnable {
   if (renderer === view) {
    dispose()
    finish(null)
   }
  }
  val page = "$origin/okayu/summary-export.html"
  val document = """<!doctype html><html><head><meta charset="utf-8">
   <meta name="viewport" content="width=device-width, initial-scale=1">
   <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' https://play.pokemonshowdown.com/sprites/ https://raw.githubusercontent.com/JxstMichie/ data:; base-uri 'none'; form-action 'none'">
   <link rel="icon" href="/okayu/okayu-icon.png">
   <link rel="stylesheet" href="/okayu/team-editor-view.css"><link rel="stylesheet" href="/okayu/menu-controls.css">
   </head><body>$markup</body></html>""".toByteArray(Charsets.UTF_8)
  fun renderingFailed() {
   if (renderer !== view) return
   source.removeCallbacks(timeout)
   dispose()
   finish(null)
  }
  view.webViewClient = object : WebViewClient() {
   override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

   override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
    val uri = request.url
    if (request.isForMainFrame && uri.toString() == page) {
     return WebResourceResponse("text/html", "UTF-8", ByteArrayInputStream(document))
    }
    if (uri.scheme == "data" && uri.toString().startsWith("data:image/")) return null
    if (request.method == "GET" && uri.scheme == "https" &&
     (uri.host == assetHost ||
      (uri.host == "play.pokemonshowdown.com" && uri.path.orEmpty().startsWith("/sprites/")) ||
      (uri.host == "raw.githubusercontent.com" && uri.path.orEmpty().startsWith("/JxstMichie/")))) {
     return assetsClient.shouldInterceptRequest(source, request)
    }
    return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(byteArrayOf()))
   }

   override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
    Log.w("OkayuImageExport", "Resource error ${error.errorCode} at ${label(request)}")
    renderingFailed()
   }

   override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
    Log.w("OkayuImageExport", "HTTP ${errorResponse.statusCode} at ${label(request)}")
    renderingFailed()
   }

   private fun label(request: WebResourceRequest) =
    if (request.url.scheme == "https") request.url.path else request.url.scheme

   override fun onPageFinished(view: WebView, url: String) {
    if (renderer !== view || url != page) return
    view.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
     override fun onComplete(requestId: Long) {
      if (renderer !== view) return
      source.removeCallbacks(timeout)
      val bitmap = runCatching { snapshot(view, width, height) }
       .onFailure { Log.w("OkayuImageExport", "Could not draw the information card", it) }.getOrNull()
      dispose()
      if (bitmap == null) {
       finish(null)
       return
      }
      Thread {
       val uri = runCatching { publish(bitmap) }
        .onFailure { Log.w("OkayuImageExport", "Could not save the PNG", it) }.getOrNull()
       bitmap.recycle()
       activity.runOnUiThread { finish(uri) }
      }.start()
     }
    })
   }
  }
  surface.addView(view, 0, FrameLayout.LayoutParams(width, height))
  source.postDelayed(timeout, 20_000)
  view.loadUrl(page)
 }

 fun dispose() {
  val view = renderer ?: return
  renderer = null
  (view.parent as? FrameLayout)?.removeView(view)
  view.destroy()
 }

 private fun snapshot(view: WebView, width: Int, height: Int): Bitmap {
  val longestEdge = maxOf(width, height)
  val factor = maxOf(2.0, 2560.0 / longestEdge).coerceAtMost(4096.0 / longestEdge)
  val bitmap = Bitmap.createBitmap(
   (width * factor).roundToInt(), (height * factor).roundToInt(), Bitmap.Config.ARGB_8888
  )
  try {
   val canvas = Canvas(bitmap)
   canvas.scale(bitmap.width.toFloat() / width, bitmap.height.toFloat() / height)
   view.draw(canvas)
   return bitmap
  } catch (error: Exception) {
   bitmap.recycle()
   throw error
  }
 }

 private fun publish(bitmap: Bitmap): Uri {
  val store = activity.contentResolver
  val fields = ContentValues().apply {
   put(MediaStore.Images.Media.DISPLAY_NAME, "Okayu-${UUID.randomUUID()}.png")
   put(MediaStore.Images.Media.MIME_TYPE, "image/png")
   put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Okayu")
   put(MediaStore.Images.Media.IS_PENDING, 1)
  }
  val uri = checkNotNull(store.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, fields))
  try {
   val output = checkNotNull(store.openOutputStream(uri))
   output.use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
   check(store.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null) == 1)
   return uri
  } catch (error: Exception) {
   runCatching { store.delete(uri, null, null) }
   throw error
  }
 }
}
