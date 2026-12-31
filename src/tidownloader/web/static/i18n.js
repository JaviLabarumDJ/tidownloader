/* tidownloader — translations */

const I18N = {
  en: {
    // Sidebar / nav
    "nav.queue":            "Queue",
    "nav.library":          "Library",
    "nav.settings":         "Settings",
    "sidebar.theme":        "Theme",
    "sidebar.language":     "Language",
    "auth.checking":        "Checking…",
    "auth.login":           "Log in",
    "auth.signOut":         "Sign out",

    // Page titles
    "page.queue.title":     "Downloads",
    "page.queue.subtitle":  "Paste a Tidal link, search, import a list, or discover mashups",
    "page.files.title":     "Library",
    "page.files.subtitle":  "Browse and preview music saved on your PC",
    "page.library.title":   "Library",
    "page.library.subtitle":"Browse and preview music saved on your PC",
    "settings.k.storage":   "01 / STORAGE",
    "settings.k.profiles":  "02 / PROFILES",
    "settings.k.prefs":     "03 / PREFERENCES",
    "library.deleteFolder": "Delete entire folder",
    "library.showMore":     "Show all {count} files",
    "page.settings.title":  "Settings",
    "page.settings.subtitle":"Configure your PC folder, audio quality and style",
    "live.indicator":       "Downloading",
    "live.ready":           "Ready",

    // Global drag & onboarding
    "globalDrop.title":     "Drop your tracklist file anywhere",
    "globalDrop.subtitle":  "We'll automatically find the best Tidal match for every line",
    "onboarding.title":     "Connect your Tidal account to start",
    "onboarding.desc":      "Link your subscription in 10 seconds with an official device code — no passwords stored.",
    "onboarding.cta":       "Link Tidal now",

    // Queue filters & quick-start
    "queue.filter.all":         "All",
    "queue.filter.active":      "Active",
    "queue.filter.done":        "Completed",
    "queue.filter.error":       "Errors",
    "queue.clearCompleted":     "Clear finished",
    "queue.cleared":            "Cleared {count} finished downloads",
    "quickstart.title":         "What do you want to download?",
    "quickstart.list.title":    "Import a tracklist file",
    "quickstart.list.desc":     "Drop a .txt, .csv or .m3u and auto-match every song on Tidal.",
    "quickstart.search.title":  "Search Tidal live",
    "quickstart.search.desc":   "Find tracks, albums, playlists or artists and queue in 1 click.",
    "quickstart.url.title":     "Paste a Tidal link",
    "quickstart.url.desc":      "Paste any track, album, mix or playlist URL directly.",
    "url.detected.track":       "🎵 Track detected",
    "url.detected.album":       "💿 Album detected",
    "url.detected.playlist":    "📋 Playlist detected",
    "url.detected.artist":      "👤 Artist detected",
    "url.detected.mix":         "🎛️ Mix detected",
    "url.switchedTracklist":    "Detected a song list — switched to Import List!",

    // Tracklist extra
    "tracklist.loadSample":     "Load example",
    "tracklist.clear":          "Clear",
    "tracklist.linesCount":     "{count} songs",
    "tracklist.researchBtn":    "Re-search",
    "tracklist.researchGo":     "Search",
    "tracklist.researchPlaceholder": "Edit artist or song name…",

    // Library stats
    "library.stat.tracks":      "Audio tracks",
    "library.stat.folders":     "Folders",
    "library.stat.size":        "Total size",
    "library.stat.folder":      "PC Folder",

    // Profiles active badge
    "presets.active":           "Active",

    // Add form
    "add.title":            "Add to queue",
    "add.subtitle":         "Paste a link, search Tidal, or drop a tracklist file.",
    "add.mode.url":         "Paste URL",
    "add.mode.search":      "Search Tidal",
    "add.mode.tracklist":   "Import List",
    "add.mode.soundcloud":  "Mashups SC",

    // SoundCloud Mashups & Hypeddit Inbox
    "sc.placeholder":          "Search SoundCloud mashups · e.g. Estopa, Fito, Afro House…",
    "sc.searchBtn":            "Find & verify",
    "sc.style.raw":            "Exact",
    "sc.onlyVerified":         "Verified downloads only",
    "sc.convertMp3":           "WAV → MP3 320",
    "sc.subfolderLabel":       "Save mashups in subfolder (optional)",
    "sc.subfolderPlaceholder": "e.g. 09_MASHUPS_EDITS",
    "sc.gateNote":             "Direct links (SoundCloud / Dropbox) download in 1 click. Hypeddit links are verified live and open in your browser; once downloaded, import them below in 1 click.",
    "sc.searching":            "Searching SoundCloud & verifying download links…",
    "sc.summary":              "{verified} verified downloads ({direct} direct · {gates} Hypeddit/gates) out of {scanned} tracks",
    "sc.brokenNote":           " · {broken} broken links skipped",
    "sc.emptyTitle":           "No mashups with verified downloads found",
    "sc.emptyBody":            "Try another artist/title, switch style pill, or turn off 'Verified downloads only'.",
    "sc.badge.direct":         "Direct · {provider}",
    "sc.badge.gate":           "Verified · {provider}",
    "sc.badge.broken":         "Broken link ({provider})",
    "sc.badge.none":           "No download link",
    "sc.btn.download":         "Download now",
    "sc.btn.downloading":      "Downloading…",
    "sc.btn.downloaded":       "Saved",
    "sc.btn.openGate":         "Open {provider}",
    "sc.btn.preview":          "Preview",
    "sc.downloadedToast":      "Saved {name} to your music folder!",
    "sc.gateOpenedToast":      "Opened {provider} — complete the download and it will appear in the Inbox below!",
    "sc.inbox.title":          "Hypeddit / PC Downloads Inbox",
    "sc.inbox.autoImport":     "Auto-import new files",
    "sc.inbox.importAll":      "Import all ({count})",
    "sc.inbox.importOne":      "Import",
    "sc.inbox.empty":          "No recent audio or ZIP files in Downloads. Files you download from Hypeddit will show up here automatically.",
    "sc.inbox.imported":       "Imported {count} file(s) to {dest}",
    "sc.inbox.autoEnabled":    "Watching Downloads folder — new Hypeddit files will auto-import!",
    "add.url.label":        "Tidal URL",
    "add.url.placeholder":  "https://tidal.com/playlist/…",
    "add.quality.label":    "Quality",
    "add.submit":           "Add to queue",
    "add.advanced":         "Advanced options",
    "add.advanced.path.label": "Custom download path (optional)",
    "add.advanced.path.hint":   "Leave empty to use your default PC folder from Settings.",
    "queue.destLabel":      "Saving to:",
    "queue.changeDest":     "Change folder",

    // Tracklist importer
    "tracklist.dropTitle":          "Drop a tracklist file here or click to browse",
    "tracklist.dropHint":           "Supports .txt, .csv, .m3u — one song per line (Artist – Title)",
    "tracklist.textLabel":          "Track list (one song per line)",
    "tracklist.subfolderLabel":     "Subfolder inside Music (optional)",
    "tracklist.subfolderPlaceholder":"e.g. Afro House Set (leave empty for root)",
    "tracklist.matchBtn":           "Find best matches",
    "tracklist.autoBtn":            "Auto-match & download",
    "tracklist.searching":          "Searching Tidal for the best match on every line…",
    "tracklist.searchingProgress":  "Searching Tidal… {done} / {total} ({pct}%)",
    "tracklist.filter.all":         "All",
    "tracklist.filter.matched":     "Matched",
    "tracklist.filter.low":         "Low confidence",
    "tracklist.filter.missing":     "Not found",
    "tracklist.summary":            "{matched} matched · {low} low confidence · {missing} not found",
    "tracklist.selectAll":          "Select all",
    "tracklist.selectNone":         "Clear",
    "tracklist.enqueueBtn":         "Download selected ({count})",
    "tracklist.noSelection":        "Select at least one matched track to download.",
    "tracklist.emptyInput":         "Drop a file or paste at least one song line first.",
    "tracklist.notFound":           "No match found on Tidal",
    "tracklist.otherMatches":       "Alternative version:",
    "tracklist.queued":             "Tracklist \"{name}\" queued ({count} tracks)!",
    "tracklist.autoNone":           "No tracks could be matched automatically.",
    "tracklist.needLogin":          "Please sign in to Tidal first to match tracklists.",

    // PC Folder & Profiles
    "pcFolder.title":               "Download folder on your PC",
    "pcFolder.help":                "All downloaded music is saved directly to this folder on your computer.",
    "pcFolder.browse":              "Browse PC folders…",
    "pcFolder.quickPicks":          "Quick folders:",
    "pcFolder.ready":               "Writable · {free} free",
    "pcFolder.notWritable":         "Folder is not writable",
    "pcFolder.updated":             "Download folder set to {path}",

    "folderDialog.title":           "Select download folder on your PC",
    "folderDialog.up":              "Up",
    "folderDialog.newFolder":       "New subfolder name",
    "folderDialog.newFolderPlaceholder": "Create new subfolder…",
    "folderDialog.create":          "Create",
    "folderDialog.select":          "Use this folder",
    "folderDialog.empty":           "No subfolders here",
    "folderDialog.audioHere":       "{count} audio files here · {free} free",
    "folderDialog.created":         "Created folder \"{name}\"",

    "presets.title":                "1-Click Configuration Profiles",
    "presets.help":                 "Choose a ready-made setup or customize everything below.",
    "presets.dj.name":              "DJ / Booth Mode",
    "presets.dj.desc":              "MP3 320 kbps · Artist - Title flat in folder · Embedded cover · 3 parallel",
    "presets.audiophile.name":      "Audiophile (FLAC)",
    "presets.audiophile.desc":      "FLAC Lossless / Hi-Res · Album folders · Lyrics & .lrc + cover.jpg",
    "presets.compact.name":         "Fast & Light",
    "presets.compact.desc":         "MP3 256 kbps · Clean tags · 3 parallel · Skips duplicates",
    "presets.applied":              "Profile \"{name}\" applied and saved!",

    // Organization visual selector
    "org.title":                    "File & folder organization",
    "org.hint":                     "Decide how downloaded files are named and organized on disk.",
    "org.flat.name":                "DJ Mode (Flat)",
    "org.flat.desc":                "Artist - Title.ext directly in your folder",
    "org.album.name":               "By Album",
    "org.album.desc":               "Artist - Album / 01 - Title.ext",
    "org.artistAlbum.name":         "Artist / Album",
    "org.artistAlbum.desc":         "Artist / Album / 01 - Title.ext",
    "org.custom.name":              "Custom templates",
    "org.custom.desc":              "Edit folder & filename templates manually",
    "org.previewLabel":             "Live preview:",

    // Quality labels (overrides for the dropdown)
    "quality.mp3_128.title": "MP3 128",
    "quality.mp3_128.sub":   "Smallest files",
    "quality.mp3_256.title": "MP3 256",
    "quality.mp3_256.sub":   "Balanced size",
    "quality.mp3_320.title": "MP3 320",
    "quality.mp3_320.sub":   "Best MP3 · DJ Ready",
    "quality.m4a.title":     "M4A AAC",
    "quality.m4a.sub":       "320 kbps native",
    "quality.flac.title":    "FLAC",
    "quality.flac.sub":      "Lossless / Hi-Res",
    "quality.low.label":    "Low (MP3 128 kbps)",
    "quality.medium.label": "Medium (MP3 256 kbps)",
    "quality.high.label":   "High (MP3 320 kbps)",
    "quality.m4a.label":    "M4A (AAC 320 kbps)",
    "quality.flac.label":   "FLAC (Lossless)",

    // Settings field translations (EN)
    "field.download_path":            "Download folder",
    "field.quality":                  "Audio quality",
    "field.save_cover_in_folder":     "Save cover.jpg next to tracks",
    "field.embed_cover":              "Embed album artwork inside audio file",
    "field.embed_lyrics":             "Embed lyrics in audio tags",
    "field.save_lrc_file":            "Save synchronized .lrc lyrics file",
    "field.create_m3u8":              "Create .m3u8 playlist file",
    "field.concurrent_downloads":     "Simultaneous downloads (1–4)",
    "field.skip_existing":            "Skip songs already in folder",
    "field.fallback_search_missing":  "Auto-find alternative if track is unavailable",
    "field.webhook_enabled":          "Enable webhook notifications",
    "field.webhook_url":              "Webhook URL (Discord, Slack, Gotify…)",

    // Search
    "search.placeholder":   "Search Tidal · artist, track, album, playlist…",
    "search.empty.title":   "No matches",
    "search.empty.body":    "Nothing in Tidal matched \"{query}\". Try a different spelling or artist name.",
    "search.kind.track":    "Tracks",
    "search.kind.album":    "Albums",
    "search.kind.playlist": "Playlists",
    "search.kind.artist":   "Artists",
    "search.kind.video":    "Videos",
    "search.all":           "All",
    "search.actionTitle":   "Queue {kind}",

    // Library
    "library.title":        "Library",
    "library.filter":       "Filter…",
    "library.refresh":      "Refresh",
    "library.empty.title":  "No files yet",
    "library.empty.body":   "Download something from the Queue tab and it'll appear here.",
    "library.fileCount":    "Root: {root} · {count} files",
    "library.confirmDeleteFolder":  "Delete folder \"{name}\" and all {count} {noun} inside? This cannot be undone.",
    "library.confirmDeleteFile":    "Delete \"{name}\"? This cannot be undone.",
    "library.deletedFolder":         "Deleted folder ({count} files)",
    "library.deletedFile":           "Deleted {name}",
    "library.refreshed":             "Library refreshed",
    "library.deleteFolderFail":      "Failed to delete folder",
    "library.deleteFileFail":        "Failed to delete file",
    "library.fileType.audio":        "audio",
    "library.fileType.image":        "image",
    "library.fileType.playlist":     "playlist",
    "library.fileType.file":         "file",
    "library.of":                    "of",
    "library.showingOf":             "Showing {count} of {total}",

    // Settings
    "settings.title":       "Preferences",
    "settings.save":        "Save",
    "settings.reset":       "Reset",
    "settings.note":        "Changes apply to new jobs.",
    "settings.saved":       "Settings saved",
    "settings.resetDone":   "Settings reset",
    "settings.confirmReset":"Reset all settings to defaults?",
    "settings.audio":       "Audio",
    "settings.audioHint":   "Pick the format that suits you. MP3 320 is the default.",
    "settings.metadata":    "Metadata",
    "settings.metadataHint":"Cover art, lyrics, and playlist files.",
    "settings.speed":       "Speed",
    "settings.speedHint":   "Concurrency is throttled by Tidal above ~4 tracks.",
    "settings.behaviour":   "Behaviour",
    "settings.behaviourHint":"Mostly leave these alone unless something's wrong.",
    "settings.notifications": "Notifications",
    "settings.notificationsHint":"Send alerts to Discord, Slack, Gotify, or generic webhooks when jobs complete.",
    "settings.testWebhook":   "Test webhook",
    "settings.testingWebhook":"Testing…",
    "settings.webhookSuccess":"Webhook test sent successfully!",
    "settings.webhookFailed": "Webhook test failed",
    "settings.webhookUrlRequired":"Enter a webhook URL first",
    "settings.advanced":    "Advanced settings",

    // Toasts
    "toast.addedQueue":     "Added to queue",
    "toast.batchAdded":     "Added {count} downloads to queue",
    "toast.queueFailed":    "Failed to add job",
    "toast.queued":         "Queued \"{title}\"",
    "toast.loadedPreview":  "Loaded \"{title}\" — press Queue",
    "toast.alreadyLogged":   "Already signed in",
    "toast.signedIn":       "Signed in to Tidal",
    "toast.signedOut":      "Signed out",
    "toast.signinFailed":   "Failed to start login",
    "toast.signoutConfirm": "You'll need to log in again to use the app. Continue?",
    "toast.jobRemoved":     "Job removed",
    "toast.requeued":       "Re-queued",
    "toast.retryFailed":    "Re-queued failed tracks",
    "toast.saveFailed":     "Failed to save settings",
    "toast.resetFailed":    "Failed to reset",

    // Notifications (Desktop)
    "notification.doneTitle":  "Download complete",
    "notification.doneBody":   "Finished {title} ({count} tracks)",
    "notification.errorTitle": "Download error",
    "notification.errorBody":  "Error in {title}: {error}",

    // Auth status labels
    "auth.status.notLogged":"Not signed in",
    "auth.status.logged":  "Logged in",

    // Job cards
    "job.retryFailed":          "Retry failed tracks only",
    "job.retry":                "Retry job",
    "job.remove":               "Remove job",
    "job.error.removeJob":      "Remove this job from the queue?",
    "job.run":                  "{done}/{total}",
    "job.failedSuffix":         "· {n} failed",
    "job.skippedSuffix":        "· {n} skipped",
    "job.expandTracks":         "Show {n} tracks",
    "job.collapseTracks":       "Hide {n} tracks",
    "job.status.pending":       "Queued",
    "job.status.running":       "Downloading",
    "job.status.done":          "Completed",
    "job.status.error":         "Error",
    "job.status.failed":        "Failed",
    "job.status.skipped":       "Skipped",
    "job.status.downloading":   "Downloading",
    "job.stat.done":            "{n} done",
    "job.stat.skipped":         "{n} skipped",
    "job.stat.failed":          "{n} failed",
    "job.stat.pending":         "{n} queued",
    "job.filter.all":           "All",
    "job.filter.active":        "Active",
    "job.filter.done":          "Done",
    "job.filter.skipped":       "Skipped",
    "job.filter.failed":        "Failed",
    "job.filter.search":        "Filter tracks…",
    "job.col.track":            "Track",
    "job.col.progress":         "Progress",
    "job.col.status":           "Status",
    "job.tracks.empty":         "No tracks match this filter.",
    "job.noStream":             "{title}: stream not available",
    "job.track.fail":           "{title}: {error}",

    // Login modal
    "login.title":          "Link your Tidal account",
    "login.step1":          "Visit",
    "login.step2":          "Enter the code below",
    "login.step3":          "Approve on the website",
    "login.waiting":        "Waiting for authorization…",
    "login.expired":        "Code expired. Click Log in to try again.",

    // Confirm modal
    "confirm.title":        "Are you sure?",
    "confirm.cancel":       "Cancel",
    "confirm.ok":           "Confirm",
    "modal.close":          "Close",

    // Keyboard hints (title attributes)
    "kbd.focusInput":       "Focus URL field",

    // Local folder sync
    "localFolder.title":       "Local folder",
    "localFolder.help":        "Pick a folder on your computer and downloaded files appear there automatically.",
    "localFolder.pick":        "Choose folder…",
    "localFolder.unlink":      "Unlink",
    "localFolder.syncNow":     "Sync all now",
    "localFolder.notLinked":   "Not linked.",
    "localFolder.linked":      "Linked to ",
    "localFolder.unsupported": "Your browser doesn't support picking folders natively. Try Chrome, Edge or Firefox.",
    "localFolder.permission":  "Permission denied. Click again and grant access.",
    "localFolder.syncedOne":  "Synced 1 file to local folder",
    "localFolder.syncedMany": "Synced {count} files to local folder",
    "localFolder.syncFailed":  "Could not sync — permission may have been revoked.",
    "localFolder.syncing":     "Syncing…",
    "localFolder.pickFailed":  "Could not open folder picker.",
    "nav.github":              "GitHub Repository",
    "about.title":             "About & Releases",
    "about.releases":          "Releases",
    "about.desc":              "Standalone desktop executables available for Windows, macOS and Linux.",
    "about.downloadApps":      "Download Desktop Apps",
    "about.docs":              "Documentation",
  },

  es: {
    "nav.queue":            "Cola",
    "nav.library":          "Biblioteca",
    "nav.settings":         "Ajustes",
    "sidebar.theme":        "Tema",
    "sidebar.language":     "Idioma",
    "auth.checking":        "Comprobando…",
    "auth.login":           "Iniciar sesión",
    "auth.signOut":         "Cerrar sesión",

    "page.queue.title":     "Descargas",
    "page.queue.subtitle":  "Pega una URL, busca en Tidal, importa una lista o descubre mashups",
    "page.files.title":     "Biblioteca",
    "page.files.subtitle":  "Explora y escucha la música guardada en tu PC",
    "page.library.title":   "Biblioteca",
    "page.library.subtitle":"Explora y escucha la música guardada en tu PC",
    "settings.k.storage":   "01 / ALMACENAMIENTO",
    "settings.k.profiles":  "02 / PERFILES",
    "settings.k.prefs":     "03 / PREFERENCIAS",
    "library.deleteFolder": "Eliminar carpeta completa",
    "library.showMore":     "Mostrar los {count} archivos",
    "page.settings.title":  "Ajustes",
    "page.settings.subtitle":"Configura tu carpeta del PC, calidad y estilo en 1 clic",
    "live.indicator":       "Descargando",
    "live.ready":           "Listo",

    "globalDrop.title":     "Suelta tu archivo de lista aquí",
    "globalDrop.subtitle":  "Buscaremos automáticamente el mejor resultado en Tidal para cada línea",
    "onboarding.title":     "Conecta tu cuenta de Tidal para empezar",
    "onboarding.desc":      "Vincula tu suscripción en 10 segundos con código oficial de dispositivo — sin guardar contraseñas.",
    "onboarding.cta":       "Vincular Tidal ahora",

    "queue.filter.all":         "Todas",
    "queue.filter.active":      "Activas",
    "queue.filter.done":        "Completadas",
    "queue.filter.error":       "Errores",
    "queue.clearCompleted":     "Limpiar terminadas",
    "queue.cleared":            "Limpiadas {count} descargas terminadas",
    "quickstart.title":         "¿Cómo quieres descargar música hoy?",
    "quickstart.list.title":    "Importar archivo de lista",
    "quickstart.list.desc":     "Sube un .txt, .csv o .m3u y elige el mejor tema para cada línea.",
    "quickstart.search.title":  "Buscar en Tidal en vivo",
    "quickstart.search.desc":   "Encuentra temas, álbumes o playlists y descarga con 1 clic.",
    "quickstart.url.title":     "Pegar enlace de Tidal",
    "quickstart.url.desc":      "Pega directamente la URL de cualquier pista, álbum o playlist.",
    "url.detected.track":       "🎵 Pista detectada",
    "url.detected.album":       "💿 Álbum detectado",
    "url.detected.playlist":    "📋 Playlist detectada",
    "url.detected.artist":      "👤 Artista detectado",
    "url.detected.mix":         "🎛️ Mix detectado",
    "url.switchedTracklist":    "¡Lista de canciones detectada — cambiado a Importar lista!",

    "tracklist.loadSample":     "Cargar ejemplo",
    "tracklist.clear":          "Limpiar",
    "tracklist.linesCount":     "{count} canciones",
    "tracklist.researchBtn":    "Re-buscar",
    "tracklist.researchGo":     "Buscar",
    "tracklist.researchPlaceholder": "Edita artista o título…",

    "library.stat.tracks":      "Pistas de audio",
    "library.stat.folders":     "Carpetas",
    "library.stat.size":        "Tamaño total",
    "library.stat.folder":      "Carpeta PC",

    "presets.active":           "Activo",

    "add.title":            "Añadir a la cola",
    "add.subtitle":         "Pega un enlace, busca en Tidal o sube un archivo con tu lista de canciones.",
    "add.mode.url":         "Pegar URL",
    "add.mode.search":      "Buscar en Tidal",
    "add.mode.tracklist":   "Importar lista",
    "add.mode.soundcloud":  "Mashups SC",

    // SoundCloud Mashups & Bandeja Hypeddit
    "sc.placeholder":          "Buscar mashups en SoundCloud · ej. Estopa, Fito, Afro House…",
    "sc.searchBtn":            "Buscar y verificar",
    "sc.style.raw":            "Exacto",
    "sc.onlyVerified":         "Solo descargas verificadas",
    "sc.convertMp3":           "WAV → MP3 320",
    "sc.subfolderLabel":       "Guardar mashups en subcarpeta (opcional)",
    "sc.subfolderPlaceholder": "Ej. 09_MASHUPS_EDITS",
    "sc.gateNote":             "Los enlaces directos (SoundCloud / Dropbox) se bajan en 1 clic. Los de Hypeddit se verifican en vivo y se abren en tu navegador; al bajar el archivo aparece abajo listo para importar en 1 clic.",
    "sc.searching":            "Buscando en SoundCloud y verificando enlaces de descarga…",
    "sc.summary":              "{verified} descargas verificadas ({direct} directas · {gates} Hypeddit/gates) de {scanned} temas",
    "sc.brokenNote":           " · {broken} enlaces rotos descartados",
    "sc.emptyTitle":           "No hay mashups con descarga verificada",
    "sc.emptyBody":            "Prueba otro artista/tema, cambia el estilo o desactiva «Solo descargas verificadas».",
    "sc.badge.direct":         "Directo · {provider}",
    "sc.badge.gate":           "Verificado · {provider}",
    "sc.badge.broken":         "Enlace roto ({provider})",
    "sc.badge.none":           "Sin descarga",
    "sc.btn.download":         "Descargar ahora",
    "sc.btn.downloading":      "Descargando…",
    "sc.btn.downloaded":       "Guardado",
    "sc.btn.openGate":         "Abrir {provider}",
    "sc.btn.preview":          "Escuchar",
    "sc.downloadedToast":      "¡Guardado {name} en tu carpeta de música!",
    "sc.gateOpenedToast":      "Abierto {provider} — cuando termine la descarga aparecerá en la bandeja de abajo",
    "sc.inbox.title":          "Bandeja Hypeddit / Descargas del PC",
    "sc.inbox.autoImport":     "Auto-importar nuevos",
    "sc.inbox.importAll":      "Importar todos ({count})",
    "sc.inbox.importOne":      "Importar",
    "sc.inbox.empty":          "No hay audios ni ZIPs recientes en Descargas. Los archivos que bajes desde Hypeddit aparecerán aquí solos.",
    "sc.inbox.imported":       "Importados {count} archivo(s) en {dest}",
    "sc.inbox.autoEnabled":    "Vigilando Descargas — los nuevos archivos de Hypeddit se importarán solos",
    "add.url.label":        "URL de Tidal",
    "add.url.placeholder":  "https://tidal.com/playlist/…",
    "add.quality.label":    "Calidad",
    "add.submit":           "Añadir a la cola",
    "add.advanced":         "Opciones avanzadas",
    "add.advanced.path.label": "Ruta personalizada (opcional)",
    "add.advanced.path.hint":   "Déjalo vacío para usar tu carpeta del PC configurada en Ajustes.",
    "queue.destLabel":      "Guardando en:",
    "queue.changeDest":     "Cambiar carpeta",

    "tracklist.dropTitle":          "Arrastra aquí tu archivo de lista o haz clic para elegirlo",
    "tracklist.dropHint":           "Admite .txt, .csv, .m3u — una canción por línea (Artista – Título)",
    "tracklist.textLabel":          "Lista de canciones (una por línea)",
    "tracklist.subfolderLabel":     "Subcarpeta dentro de Música (opcional)",
    "tracklist.subfolderPlaceholder":"Ej. Set Afro House (vacío = carpeta principal)",
    "tracklist.matchBtn":           "Buscar mejores resultados",
    "tracklist.autoBtn":            "Buscar y descargar todo",
    "tracklist.searching":          "Buscando en Tidal el mejor resultado para cada línea…",
    "tracklist.searchingProgress":  "Buscando en Tidal… {done} / {total} ({pct}%)",
    "tracklist.filter.all":         "Todas",
    "tracklist.filter.matched":     "Encontradas",
    "tracklist.filter.low":         "Baja confianza",
    "tracklist.filter.missing":     "Sin resultado",
    "tracklist.summary":            "{matched} encontradas · {low} baja confianza · {missing} sin resultado",
    "tracklist.selectAll":          "Todas",
    "tracklist.selectNone":         "Ninguna",
    "tracklist.enqueueBtn":         "Descargar seleccionadas ({count})",
    "tracklist.noSelection":        "Selecciona al menos una canción encontrada para descargar.",
    "tracklist.emptyInput":         "Sube un archivo o pega al menos una línea de canción.",
    "tracklist.notFound":           "Sin resultado en Tidal",
    "tracklist.otherMatches":       "Cambiar versión:",
    "tracklist.queued":             "¡Lista \"{name}\" añadida a la cola ({count} temas)!",
    "tracklist.autoNone":           "No se encontró ninguna coincidencia automática.",
    "tracklist.needLogin":          "Inicia sesión en Tidal primero para buscar las canciones.",

    "pcFolder.title":               "Carpeta de descarga en tu PC",
    "pcFolder.help":                "Toda la música descargada se guarda directamente en esta carpeta de tu ordenador.",
    "pcFolder.browse":              "Explorar carpetas del PC…",
    "pcFolder.quickPicks":          "Carpetas rápidas:",
    "pcFolder.ready":               "Lista · {free} libres",
    "pcFolder.notWritable":         "Sin permisos de escritura",
    "pcFolder.updated":             "Carpeta de descarga cambiada a {path}",

    "folderDialog.title":           "Elegir carpeta de descarga en tu PC",
    "folderDialog.up":              "Subir",
    "folderDialog.newFolder":       "Nombre de nueva subcarpeta",
    "folderDialog.newFolderPlaceholder": "Crear nueva subcarpeta…",
    "folderDialog.create":          "Crear",
    "folderDialog.select":          "Usar esta carpeta",
    "folderDialog.empty":           "No hay subcarpetas aquí",
    "folderDialog.audioHere":       "{count} archivos de audio aquí · {free} libres",
    "folderDialog.created":         "Carpeta \"{name}\" creada",

    "presets.title":                "Perfiles rápidos de 1 clic",
    "presets.help":                 "Elige una configuración lista para usar o personaliza cada ajuste debajo.",
    "presets.dj.name":              "Modo DJ / Cabina",
    "presets.dj.desc":              "MP3 320 kbps · Artista - Título directo en carpeta · Carátula incrustada · 3 en paralelo",
    "presets.audiophile.name":      "Audiófilo (FLAC)",
    "presets.audiophile.desc":      "FLAC Lossless / Hi-Res · Carpetas por álbum · Letras .lrc + cover.jpg",
    "presets.compact.name":         "Rápido y Ligero",
    "presets.compact.desc":         "MP3 256 kbps · Tags limpios · 3 descargas en paralelo · Salta duplicados",
    "presets.applied":              "¡Perfil \"{name}\" aplicado y guardado!",

    "org.title":                    "Organización de archivos y carpetas",
    "org.hint":                     "Elige cómo se nombran y guardan tus canciones en el disco.",
    "org.flat.name":                "Modo DJ (Plano)",
    "org.flat.desc":                "Artista - Título.ext directo en tu carpeta",
    "org.album.name":               "Por Álbum",
    "org.album.desc":               "Artista - Álbum / 01 - Título.ext",
    "org.artistAlbum.name":         "Artista / Álbum",
    "org.artistAlbum.desc":         "Artista / Álbum / 01 - Título.ext",
    "org.custom.name":              "Personalizado",
    "org.custom.desc":              "Edita las plantillas manualmente",
    "org.previewLabel":             "Vista previa:",

    "quality.mp3_128.title": "MP3 128",
    "quality.mp3_128.sub":   "Tamaño mínimo",
    "quality.mp3_256.title": "MP3 256",
    "quality.mp3_256.sub":   "Equilibrado",
    "quality.mp3_320.title": "MP3 320",
    "quality.mp3_320.sub":   "Máximo MP3 · DJ",
    "quality.m4a.title":     "M4A AAC",
    "quality.m4a.sub":       "320 kbps nativo",
    "quality.flac.title":    "FLAC",
    "quality.flac.sub":      "Sin pérdida / Hi-Res",
    "quality.low.label":    "Baja (MP3 128 kbps)",
    "quality.medium.label": "Media (MP3 256 kbps)",
    "quality.high.label":   "Alta (MP3 320 kbps)",
    "quality.m4a.label":    "M4A (AAC 320 kbps)",
    "quality.flac.label":   "FLAC (sin pérdida)",

    "field.download_path":            "Carpeta de descarga",
    "field.quality":                  "Calidad de audio",
    "field.save_cover_in_folder":     "Guardar archivo cover.jpg suelto en la carpeta",
    "field.embed_cover":              "Incrustar carátula dentro del archivo de audio",
    "field.embed_lyrics":             "Incrustar letra en los metadatos del audio",
    "field.save_lrc_file":            "Guardar archivo de letra sincronizada (.lrc)",
    "field.create_m3u8":              "Crear archivo de lista .m3u8",
    "field.concurrent_downloads":     "Descargas simultáneas (1–4)",
    "field.skip_existing":            "Saltar canciones que ya existan en la carpeta",
    "field.fallback_search_missing":  "Buscar alternativa automática si una pista no está disponible",
    "field.webhook_enabled":          "Activar notificaciones por webhook",
    "field.webhook_url":              "URL del Webhook (Discord, Slack, Gotify…)",

    "search.placeholder":   "Busca en Tidal · artista, canción, álbum, lista…",
    "search.empty.title":   "Sin resultados",
    "search.empty.body":    "No hay nada en Tidal que coincida con \"{query}\". Prueba con otro nombre.",
    "search.kind.track":    "Canciones",
    "search.kind.album":    "Álbumes",
    "search.kind.playlist": "Listas",
    "search.kind.artist":   "Artistas",
    "search.kind.video":    "Vídeos",
    "search.all":           "Todo",
    "search.actionTitle":   "Añadir {kind}",

    "library.title":        "Biblioteca",
    "library.filter":       "Filtrar…",
    "library.refresh":      "Actualizar",
    "library.empty.title":  "Sin archivos",
    "library.empty.body":   "Descarga algo desde la pestaña Cola y aparecerá aquí.",
    "library.fileCount":    "Raíz: {root} · {count} archivos",
    "library.confirmDeleteFolder":  "¿Borrar la carpeta \"{name}\" y los {count} {noun} que contiene? No se puede deshacer.",
    "library.confirmDeleteFile":    "¿Borrar \"{name}\"? No se puede deshacer.",
    "library.deletedFolder":         "Carpeta borrada ({count} archivos)",
    "library.deletedFile":           "{name} borrado",
    "library.refreshed":             "Biblioteca actualizada",
    "library.deleteFolderFail":      "Error al borrar la carpeta",
    "library.deleteFileFail":        "Error al borrar el archivo",
    "library.fileType.audio":        "audio",
    "library.fileType.image":        "imagen",
    "library.fileType.playlist":     "lista",
    "library.fileType.file":         "archivo",
    "library.of":                    "de",
    "library.showingOf":             "Mostrando {count} de {total}",

    "settings.title":       "Preferencias",
    "settings.save":        "Guardar",
    "settings.reset":       "Restablecer",
    "settings.note":        "Los cambios aplican a nuevos jobs.",
    "settings.saved":       "Ajustes guardados",
    "settings.resetDone":   "Ajustes restablecidos",
    "settings.confirmReset":"¿Restablecer todos los ajustes?",
    "settings.audio":       "Audio",
    "settings.audioHint":   "Elige el formato. MP3 320 es el recomendado.",
    "settings.metadata":    "Metadatos",
    "settings.metadataHint":"Carátulas, letras y listas de reproducción.",
    "settings.speed":       "Velocidad",
    "settings.speedHint":   "Tidal limita a ~4 descargas simultáneas.",
    "settings.behaviour":   "Comportamiento",
    "settings.behaviourHint":"Normalmente no hace falta cambiar nada aquí.",
    "settings.notifications": "Notificaciones",
    "settings.notificationsHint":"Envía avisos a Discord, Slack, Gotify o webhooks al terminar las descargas.",
    "settings.testWebhook":   "Probar webhook",
    "settings.testingWebhook":"Probando…",
    "settings.webhookSuccess":"¡Prueba de webhook enviada correctamente!",
    "settings.webhookFailed": "Error en la prueba de webhook",
    "settings.webhookUrlRequired":"Introduce una URL de webhook primero",
    "settings.advanced":    "Opciones avanzadas",

    "toast.addedQueue":     "Añadido a la cola",
    "toast.batchAdded":     "Añadidas {count} descargas a la cola",
    "toast.queueFailed":    "No se pudo añadir el job",
    "toast.queued":         "En cola: \"{title}\"",
    "toast.loadedPreview":  "Cargado \"{title}\" — pulsa Añadir",
    "toast.alreadyLogged":   "Ya tienes la sesión iniciada",
    "toast.signedIn":       "Sesión iniciada en Tidal",
    "toast.signedOut":      "Sesión cerrada",
    "toast.signinFailed":   "No se pudo iniciar el login",
    "toast.signoutConfirm": "Tendrás que volver a iniciar sesión para usar la app. ¿Continuar?",
    "toast.jobRemoved":     "Job eliminado",
    "toast.requeued":       "Re-encolado",
    "toast.retryFailed":    "Re-encoladas pistas fallidas",
    "toast.saveFailed":     "Error al guardar",
    "toast.resetFailed":    "Error al restablecer",

    // Notificaciones (Escritorio)
    "notification.doneTitle":  "Descarga completada",
    "notification.doneBody":   "Finalizada {title} ({count} canciones)",
    "notification.errorTitle": "Error en descarga",
    "notification.errorBody":  "Error en {title}: {error}",

    "auth.status.notLogged":"Sin sesión",
    "auth.status.logged":  "Sesión iniciada",

    "job.retryFailed":          "Reintentar solo pistas fallidas",
    "job.retry":                "Reintentar descarga",
    "job.remove":               "Eliminar de la cola",
    "job.error.removeJob":      "¿Eliminar este job de la cola?",
    "job.run":                  "{done}/{total}",
    "job.failedSuffix":         "· {n} fallidas",
    "job.skippedSuffix":        "· {n} saltadas",
    "job.expandTracks":         "Mostrar {n} pistas",
    "job.collapseTracks":       "Ocultar {n} pistas",
    "job.status.pending":       "En cola",
    "job.status.running":       "Descargando",
    "job.status.done":          "Completada",
    "job.status.error":         "Error",
    "job.status.failed":        "Fallida",
    "job.status.skipped":       "Omitida",
    "job.status.downloading":   "Descargando",
    "job.stat.done":            "{n} hechas",
    "job.stat.skipped":         "{n} omitidas",
    "job.stat.failed":          "{n} fallidas",
    "job.stat.pending":         "{n} pendientes",
    "job.filter.all":           "Todas",
    "job.filter.active":        "Activas",
    "job.filter.done":          "Hechas",
    "job.filter.skipped":       "Omitidas",
    "job.filter.failed":        "Fallidas",
    "job.filter.search":        "Filtrar pistas…",
    "job.col.track":            "Pista",
    "job.col.progress":         "Progreso",
    "job.col.status":           "Estado",
    "job.tracks.empty":         "No hay pistas con este filtro.",
    "job.noStream":             "{title}: stream no disponible",
    "job.track.fail":           "{title}: {error}",

    "login.title":          "Vincula tu cuenta de Tidal",
    "login.step1":          "Visita",
    "login.step2":          "Introduce el código de abajo",
    "login.step3":          "Aprueba en la web",
    "login.waiting":        "Esperando autorización…",
    "login.expired":        "Código caducado. Pulsa Iniciar sesión para reintentar.",

    "confirm.title":        "¿Estás seguro?",
    "confirm.cancel":       "Cancelar",
    "confirm.ok":           "Confirmar",
    "modal.close":          "Cerrar",

    "kbd.focusInput":       "Foco en el campo de URL",

    // Local folder sync
    "localFolder.title":       "Carpeta local",
    "localFolder.help":        "Elige una carpeta en tu ordenador y los archivos descargados aparecerán ahí automáticamente.",
    "localFolder.pick":        "Elegir carpeta…",
    "localFolder.unlink":      "Desvincular",
    "localFolder.syncNow":     "Sincronizar todo",
    "localFolder.notLinked":   "Sin vincular.",
    "localFolder.linked":      "Vinculado a ",
    "localFolder.unsupported": "Tu navegador no permite elegir carpetas. Prueba Chrome, Edge o Firefox.",
    "localFolder.permission":  "Permiso denegado. Pulsa otra vez y concede acceso.",
    "localFolder.syncedOne":  "1 archivo sincronizado a la carpeta local",
    "localFolder.syncedMany": "{count} archivos sincronizados a la carpeta local",
    "localFolder.syncFailed":  "No se pudo sincronizar — puede que se haya revocado el permiso.",
    "localFolder.syncing":     "Sincronizando…",
    "localFolder.pickFailed":  "No se pudo abrir el selector de carpetas.",
    "nav.github":              "Repositorio en GitHub",
    "about.title":             "Acerca de y Descargas",
    "about.releases":          "Versiones",
    "about.desc":              "Ejecutables de escritorio listos para Windows, macOS y Linux.",
    "about.downloadApps":      "Descargar Apps de Escritorio",
    "about.docs":              "Documentación",
  },
};

const AVAILABLE_LOCALES = [
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "es", label: "Español", flag: "🇪🇸" },
];

function getInitialLocale() {
  try {
    const saved = localStorage.getItem("td-locale");
    if (saved && I18N[saved]) return saved;
  } catch {}
  try {
    const nav = navigator.language || navigator.userLanguage || "en";
    const code = (nav.split("-")[0] || "en").toLowerCase();
    if (I18N[code]) return code;
  } catch {}
  return "en";
}

let CURRENT_LOCALE = "en";

function t(key, vars) {
  const table = I18N[CURRENT_LOCALE] || I18N.en;
  let str = table[key] || I18N.en[key] || key;
  if (vars) {
    str = str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  }
  return str;
}

function applyTranslations(root) {
  root = root || document;
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  root.querySelectorAll("[data-i18n-html]").forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
}

function setLocale(code) {
  if (!I18N[code]) return;
  CURRENT_LOCALE = code;
  try { localStorage.setItem("td-locale", code); } catch {}
  document.documentElement.dataset.locale = code;
  applyTranslations();
  // Re-render dynamic content that uses t()
  if (typeof window.__td_retranslate === "function") {
    window.__td_retranslate();
  }
}

function renderLocaleSwitcher(container) {
  container.innerHTML = "";
  AVAILABLE_LOCALES.forEach((loc) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "locale-btn" + (loc.code === CURRENT_LOCALE ? " active" : "");
    btn.textContent = loc.flag;
    btn.title = loc.label;
    btn.dataset.locale = loc.code;
    btn.addEventListener("click", () => {
      setLocale(loc.code);
      renderLocaleSwitcher(container);
    });
    container.append(btn);
  });
}

CURRENT_LOCALE = getInitialLocale();
document.documentElement.dataset.locale = CURRENT_LOCALE;