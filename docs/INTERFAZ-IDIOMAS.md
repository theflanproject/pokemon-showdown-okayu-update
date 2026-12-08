# Idiomas de la interfaz de Okayu

En Ajustes, **Idioma de la interfaz** admite **Seguir idioma del juego**, **Español**, **English** y **日本語**. El ajuste se guarda en el perfil local del cliente. En automático se usa la preferencia de idioma de Showdown si corresponde a uno de los tres idiomas. Si falta o queda fuera del catálogo, se consulta la lista de idiomas del navegador o WebView. Se aceptan variantes regionales y se usa español como respaldo.

La selección manual tiene prioridad sobre Showdown y el sistema. También actualiza el atributo de idioma de la página y el idioma de los controles nativos de Okayu en Android. La app aplica el cambio sin volver a cargar la página ni reiniciar una partida. Los formularios o diálogos ya abiertos que construyen sus textos una sola vez se traducen al volver a abrirlos. La barra de la ventana de referencias toma el idioma al abrir la ventana.

## Inventario

| Pantalla u origen | Texto cubierto | Límites |
| --- | --- | --- |
| Android nativo, `MainActivity`, `ReferenceActivity` e intercambio de archivos | Botón Volver de referencias, título de compartir, aviso de imagen guardada y errores conocidos de la pasarela | Android gestiona los controles internos de sus selectores y la hoja del sistema. Las páginas de referencia conservan su idioma. |
| Arranque y recuperación | Aviso de inicio fallido y botón para reintentar | El nombre del producto se conserva. |
| Inicio y navegación | Combate rápido, entradas online y offline, enlaces de navegación, salas, clasificaciones y cabeceras y pies que añade Okayu | El cliente de Showdown conserva sus formularios y contenido de noticias. |
| Ajustes y mandos | Etiqueta del selector, opciones, tema, velocidad del texto, sonido, configuración de mandos y ajustes de animación que ofrece Okayu | Los nombres de temas, paquetes y marcas se conservan. Los ajustes externos de Showdown, Showdown+ y Showdex conservan su propia configuración de idioma. |
| Gestor y editor de equipos | Búsqueda, filtros, listas, vacíos, favoritos, carpetas, importación, exportación, acciones de set, entrenamiento, validación y ficha de información | Los nombres de equipos, motes, texto de sets y errores de legalidad del simulador se conservan. Los nombres y descripciones de juego emplean el catálogo oficial disponible en cada vista. |
| Combate y selección | Barra de acciones, control de Dinamax, visor de Pokémon, confirmación de cambio, ayudas del mando, filtros y menús de reproducción que añade Okayu | Las narraciones y mensajes del protocolo, nombres de jugadores, apodos, chat y contenido de usuarios quedan a cargo del cliente original. |
| Combate offline | Inicio, formatos, reglas, selector de equipos, catálogo de entrenadores, avisos de recursos, resultados, historial y fallos conocidos del motor | Los nombres de formatos, entrenadores y equipos proceden de sus datos de origen. Los detalles de error no catalogados mantienen el texto original. |
| Moemon y selector de sprites | Menú, elección y confirmación de diseño | Los nombres de paquetes y su contenido son los del catálogo original. |
| Web compartida de Linux y Windows | Selector en Ajustes del cliente moderno y textos de configuración y selección del complemento Moemon | Los gestores independientes de instalación, las herramientas de consola y el cliente clásico tienen su propia interfaz. La comprobación de Windows se limita al paquete. |

## Catálogos

`i18n-messages.js` contiene los textos de interfaz. Las llamadas bilingües existentes conservan el inglés como clave de compatibilidad y usan el texto japonés del catálogo. Los mensajes con parámetros, como el veto de Dinamax, usan una clave con nombre y sustituyen los parámetros al mostrar el aviso. Las entradas ausentes recuperan el texto disponible. Android empaqueta los catálogos de datos de Showdown en español y japonés con hashes registrados en `android/client-data.lock.json`. La interfaz no consulta servicios de traducción.

Fuentes de los nombres de Pokémon, tipos y demás entradas de la Pokédex:

- [Catálogo español de Pokémon Showdown](https://play.pokemonshowdown.com/data/text/es.js)
- [Catálogo japonés de Pokémon Showdown](https://play.pokemonshowdown.com/data/text/ja.js)
