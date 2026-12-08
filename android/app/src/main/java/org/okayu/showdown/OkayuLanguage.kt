package org.okayu.showdown

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/** Use the interface locale without replacing the device or WebView locale. */
internal object OkayuLanguage {
 private val supported = setOf("es", "en", "ja")

 private fun preferences(context: Context) =
  context.getSharedPreferences("okayu-language", Context.MODE_PRIVATE)

 fun mode(context: Context): String? =
  preferences(context).getString("mode", null)?.takeIf { it == "auto" || it in supported }

 fun update(context: Context, mode: String, language: String): Boolean {
  if (language !in supported || (mode != "auto" && mode !in supported)) return false
  return preferences(context).edit().putString("mode", mode).putString("language", language).commit()
 }

 fun text(context: Context, resource: Int): String {
  val configured = preferences(context).getString("language", null)
  val locales = context.resources.configuration.locales
  val language = configured?.takeIf(supported::contains)
   ?: (0 until locales.size()).map { locales[it].language }.firstOrNull(supported::contains)
   ?: "es"
  val configuration = Configuration(context.resources.configuration).apply {
   setLocale(Locale.forLanguageTag(language))
  }
  return context.createConfigurationContext(configuration).getString(resource)
 }
}
