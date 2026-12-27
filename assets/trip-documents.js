(function () {
  'use strict';

  var DB_NAME = 'atlas_trip_documents_v1';
  var DB_VERSION = 1;
  var STORE_NAME = 'documents';

  var CATEGORIES = [
    'Vuelos',
    'Alojamiento',
    'Entradas',
    'Transporte',
    'Seguros y salud',
    'Otros'
  ];

  var dbPromise = null;
  var activeBlobUrls = [];

  /* ======================================================================
     UTILIDADES
     ====================================================================== */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._docTimer);
    toast._docTimer = setTimeout(function () {
      toast.classList.remove('show');
    }, 2600);
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0).replace('.', ',') + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  }

  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
    } catch (e) {
      return '';
    }
  }

  function getExtension(fileName) {
    var name = String(fileName || '').trim();
    var idx = name.lastIndexOf('.');
    if (idx <= 0 || idx === name.length - 1) return '';
    return name.slice(idx + 1).toLowerCase();
  }

  function stripExtension(fileName) {
    var name = String(fileName || '').trim();
    var idx = name.lastIndexOf('.');
    if (idx <= 0) return name;
    return name.slice(0, idx);
  }

  function guessMimeType(fileName) {
    var ext = getExtension(fileName);
    var map = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      heic: 'image/heic',
      txt: 'text/plain',
      csv: 'text/csv',
      json: 'application/json',
      html: 'text/html',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pkpass: 'application/vnd.apple.pkpass',
      zip: 'application/zip'
    };
    return map[ext] || 'application/octet-stream';
  }

  function getFileBadgeInfo(mime, fileName) {
    var ext = getExtension(fileName);
    var m = String(mime || '').toLowerCase();
    if (m === 'application/pdf' || ext === 'pdf') {
      return { label: 'PDF', cls: 'doc-badge-pdf' };
    }
    if (m.indexOf('image/') === 0 || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'bmp'].indexOf(ext) !== -1) {
      return { label: ext ? ext.toUpperCase().slice(0, 4) : 'IMG', cls: 'doc-badge-img' };
    }
    if (ext === 'pkpass' || m.indexOf('pkpass') !== -1) {
      return { label: 'PASS', cls: 'doc-badge-pass' };
    }
    if (['doc', 'docx', 'odt', 'rtf'].indexOf(ext) !== -1) {
      return { label: 'DOC', cls: 'doc-badge-doc' };
    }
    if (['xls', 'xlsx', 'csv', 'ods'].indexOf(ext) !== -1) {
      return { label: 'XLS', cls: 'doc-badge-sheet' };
    }
    return {
      label: ext ? ext.toUpperCase().slice(0, 4) : 'FILE',
      cls: 'doc-badge-generic'
    };
  }

  function sanitizeDownloadName(customTitle, originalFileName) {
    var cleanTitle = String(customTitle || 'documento')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim() || 'documento';
    var ext = getExtension(originalFileName);
    if (ext && cleanTitle.toLowerCase().slice(-(ext.length + 1)) !== '.' + ext) {
      return cleanTitle + '.' + ext;
    }
    return cleanTitle;
  }

  function createTrackedUrl(blob) {
    var url = URL.createObjectURL(blob);
    activeBlobUrls.push(url);
    return url;
  }

  function revokeActiveUrls() {
    while (activeBlobUrls.length) {
      try {
        URL.revokeObjectURL(activeBlobUrls.pop());
      } catch (e) {}
    }
  }

  function getTripId() {
    var bodyId = document.body && document.body.getAttribute('data-trip-id');
    if (bodyId) return bodyId.trim();
    return (window.location.pathname || 'default-trip').replace(/[^a-z0-9_-]/gi, '_');
  }

  /* ======================================================================
     INDEXEDDB (ALMACENAMIENTO PRIVADO POR DISPOSITIVO Y POR VIAJE)
     ====================================================================== */
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('Este navegador no soporta almacenamiento local de archivos (IndexedDB).'));
        return;
      }
      var request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function (event) {
        var db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('by_trip', 'tripId', { unique: false });
        }
      };
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error || new Error('No se pudo abrir la base de datos de documentos.'));
      };
    });
    return dbPromise;
  }

  function getDocumentsMetaByTrip(tripId) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var store = tx.objectStore(STORE_NAME);
        var index = store.index('by_trip');
        var request = index.getAll(tripId);
        request.onsuccess = function () {
          var rows = (request.result || []).map(function (r) {
            return {
              id: r.id,
              tripId: r.tripId,
              title: r.title,
              category: r.category || '',
              note: r.note || '',
              fileName: r.fileName || '',
              mimeType: r.mimeType || 'application/octet-stream',
              size: r.size || 0,
              createdAt: r.createdAt || 0
            };
          });
          rows.sort(function (a, b) {
            return b.createdAt - a.createdAt;
          });
          resolve(rows);
        };
        request.onerror = function () {
          reject(request.error);
        };
      });
    });
  }

  function getDocumentById(id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var request = tx.objectStore(STORE_NAME).get(id);
        request.onsuccess = function () {
          resolve(request.result || null);
        };
        request.onerror = function () {
          reject(request.error);
        };
      });
    });
  }

  function saveDocumentRecord(record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = function () {
          resolve(record);
        };
        tx.onerror = function () {
          reject(tx.error || new Error('Error al guardar el documento.'));
        };
        tx.onabort = function () {
          reject(tx.error || new Error('No hay espacio suficiente en el dispositivo.'));
        };
      });
    });
  }

  function deleteDocumentById(id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = function () {
          resolve();
        };
        tx.onerror = function () {
          reject(tx.error);
        };
      });
    });
  }

  /* ======================================================================
     ESTILOS AUTOCONTENIDOS (COMPATIBLES CON TODOS LOS TEMAS)
     ====================================================================== */
  function injectStyles() {
    if (document.getElementById('trip-documents-styles')) return;
    var css = [
      '.doc-header-row { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px; }',
      '.doc-header-row h2 { margin:0; font-size:16px; color:var(--text-primary); }',
      '.doc-subtitle { margin:3px 0 0; font-size:12.5px; color:var(--text-secondary); line-height:1.4; }',
      '.doc-upload-form { display:flex; flex-direction:column; gap:10px; }',
      '.doc-dropzone { position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:5px; padding:18px 14px; border-radius:14px; border:1.5px dashed var(--border-subtle); background:var(--bg-surface-secondary); cursor:pointer; transition:border-color .16s ease, background .16s ease; }',
      '.doc-dropzone:hover, .doc-dropzone.is-dragover { border-color:var(--accent); background:var(--accent-soft); }',
      '.doc-dropzone input[type="file"] { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; }',
      '.doc-dropzone-icon { color:var(--accent); display:inline-flex; }',
      '.doc-dropzone-title { font-size:13.5px; font-weight:700; color:var(--text-primary); word-break:break-word; }',
      '.doc-dropzone-hint { font-size:12px; color:var(--text-secondary); }',
      '.doc-form-grid { display:grid; grid-template-columns:1.3fr 1fr; gap:8px; }',
      '.doc-form-grid .doc-full { grid-column:1 / -1; }',
      '.doc-input, .doc-select { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:12px; border:1px solid var(--border-subtle); background:var(--bg-surface-secondary); color:var(--text-primary); font:inherit; font-size:13.5px; }',
      '.doc-input:focus, .doc-select:focus { outline:2px solid var(--accent); outline-offset:1px; }',
      '.doc-submit-row { display:flex; justify-content:flex-end; }',
      '.doc-toolbar { display:flex; flex-direction:column; gap:10px; margin-bottom:12px; }',
      '.doc-search-wrap { position:relative; }',
      '.doc-search-wrap svg { position:absolute; left:11px; top:50%; transform:translateY(-50%); color:var(--text-secondary); pointer-events:none; }',
      '.doc-search-input { padding-left:34px; }',
      '.doc-filter-chips { display:flex; flex-wrap:wrap; gap:6px; }',
      '.doc-filter-chip { padding:5px 11px; border-radius:999px; border:1px solid var(--border-subtle); background:var(--bg-surface-secondary); color:var(--text-secondary); font:inherit; font-size:12px; font-weight:600; cursor:pointer; transition:all .15s ease; }',
      '.doc-filter-chip.active { background:var(--accent); border-color:var(--accent); color:#fff; }',
      '.doc-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:10px; }',
      '.doc-empty { text-align:center; padding:26px 14px; border-radius:14px; background:var(--bg-surface-secondary); border:1px dashed var(--border-subtle); color:var(--text-secondary); font-size:13px; line-height:1.5; }',
      '.doc-item { display:flex; flex-direction:column; gap:10px; padding:12px 13px; border-radius:14px; background:var(--bg-surface-secondary); border:1px solid var(--border-subtle); }',
      '.doc-item-main { display:flex; align-items:flex-start; gap:11px; cursor:pointer; text-align:left; background:none; border:0; padding:0; width:100%; font:inherit; color:inherit; }',
      '.doc-type-badge { flex-shrink:0; width:44px; height:44px; border-radius:11px; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:800; letter-spacing:0.03em; }',
      '.doc-badge-pdf { background:rgba(239,68,68,.15); color:#dc2626; }',
      '.doc-badge-img { background:rgba(14,165,233,.16); color:#0284c7; }',
      '.doc-badge-pass { background:rgba(168,85,247,.16); color:#7e22ce; }',
      '.doc-badge-doc { background:rgba(37,99,235,.15); color:#2563eb; }',
      '.doc-badge-sheet { background:rgba(22,163,74,.16); color:#15803d; }',
      '.doc-badge-generic { background:var(--accent-soft); color:var(--accent); }',
      '[data-theme="dark"] .doc-badge-pdf, [data-theme="pixel"] .doc-badge-pdf, [data-theme="cyber"] .doc-badge-pdf { color:#f87171; }',
      '[data-theme="dark"] .doc-badge-img, [data-theme="pixel"] .doc-badge-img, [data-theme="cyber"] .doc-badge-img { color:#38bdf8; }',
      '[data-theme="dark"] .doc-badge-pass, [data-theme="pixel"] .doc-badge-pass, [data-theme="cyber"] .doc-badge-pass { color:#c084fc; }',
      '[data-theme="dark"] .doc-badge-doc, [data-theme="pixel"] .doc-badge-doc, [data-theme="cyber"] .doc-badge-doc { color:#60a5fa; }',
      '[data-theme="dark"] .doc-badge-sheet, [data-theme="pixel"] .doc-badge-sheet, [data-theme="cyber"] .doc-badge-sheet { color:#4ade80; }',
      '.doc-item-body { min-width:0; flex:1; }',
      '.doc-item-title { font-size:14.5px; font-weight:700; color:var(--text-primary); line-height:1.3; word-break:break-word; }',
      '.doc-item-meta { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:4px; font-size:11.8px; color:var(--text-secondary); }',
      '.doc-cat-pill { display:inline-flex; align-items:center; padding:2px 7px; border-radius:999px; background:var(--accent-soft); color:var(--accent); font-weight:700; font-size:11px; }',
      '.doc-item-note { margin-top:5px; font-size:12.5px; color:var(--text-secondary); line-height:1.4; word-break:break-word; }',
      '.doc-item-actions { display:flex; flex-wrap:wrap; gap:6px; padding-top:8px; border-top:1px solid var(--border-subtle); }',
      '.doc-action-btn { display:inline-flex; align-items:center; gap:5px; padding:6px 10px; border-radius:9px; border:1px solid var(--border-subtle); background:var(--bg-surface); color:var(--text-primary); font:inherit; font-size:12px; font-weight:600; cursor:pointer; text-decoration:none; transition:background .15s ease, color .15s ease; }',
      '.doc-action-btn:hover { background:var(--accent-soft); color:var(--accent); }',
      '.doc-action-btn.primary { background:var(--accent); border-color:var(--accent); color:#fff; }',
      '.doc-action-btn.primary:hover { opacity:.92; color:#fff; }',
      '.doc-action-btn.danger { margin-left:auto; color:#dc2626; }',
      '[data-theme="dark"] .doc-action-btn.danger, [data-theme="pixel"] .doc-action-btn.danger, [data-theme="cyber"] .doc-action-btn.danger { color:#f87171; }',
      '.doc-action-btn.danger:hover { background:rgba(239,68,68,.14); }',
      /* Modales */
      '.doc-modal-backdrop { position:fixed; inset:0; z-index:9999; background:rgba(0,0,0,.62); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:14px; }',
      '.doc-modal-backdrop[hidden] { display:none; }',
      '.doc-modal-card { width:100%; max-width:860px; max-height:92vh; display:flex; flex-direction:column; border-radius:18px; background:var(--bg-surface); border:1px solid var(--border-subtle); overflow:hidden; box-shadow:0 20px 50px rgba(0,0,0,.35); }',
      '.doc-modal-card.compact { max-width:440px; }',
      '.doc-modal-header { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:13px 15px; border-bottom:1px solid var(--border-subtle); flex-wrap:wrap; }',
      '.doc-modal-titles { min-width:0; flex:1; }',
      '.doc-modal-title { margin:0; font-size:15px; font-weight:700; color:var(--text-primary); word-break:break-word; }',
      '.doc-modal-sub { font-size:12px; color:var(--text-secondary); word-break:break-word; }',
      '.doc-modal-header-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }',
      '.doc-modal-body { padding:14px; overflow:auto; flex:1; display:flex; flex-direction:column; gap:10px; }',
      '.doc-preview-frame { width:100%; height:68vh; min-height:360px; border:0; border-radius:10px; background:#fff; }',
      '.doc-preview-img { max-width:100%; max-height:72vh; object-fit:contain; border-radius:10px; margin:0 auto; display:block; }',
      '.doc-preview-text { margin:0; padding:12px; border-radius:10px; background:var(--bg-surface-secondary); color:var(--text-primary); font-size:12.5px; line-height:1.5; white-space:pre-wrap; word-break:break-word; max-height:68vh; overflow:auto; }',
      '.doc-preview-tip { font-size:12px; color:var(--text-secondary); background:var(--bg-surface-secondary); padding:8px 11px; border-radius:10px; border-left:3px solid var(--accent); }',
      '.doc-preview-fallback { text-align:center; padding:26px 14px; display:flex; flex-direction:column; align-items:center; gap:10px; color:var(--text-secondary); font-size:13px; }',
      '.doc-edit-form { display:flex; flex-direction:column; gap:10px; }',
      '.doc-edit-form label { display:flex; flex-direction:column; gap:4px; font-size:12.5px; font-weight:600; color:var(--text-secondary); }',
      '.doc-edit-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:4px; }',
      /* Adaptación a temas especiales */
      '[data-theme="cartoon"] .doc-dropzone, [data-theme="cartoon"] .doc-item, [data-theme="cartoon"] .doc-input, [data-theme="cartoon"] .doc-select, [data-theme="cartoon"] .doc-action-btn, [data-theme="cartoon"] .doc-filter-chip, [data-theme="cartoon"] .doc-modal-card { border:2px solid #1E1B18; box-shadow:2px 2px 0 #1E1B18; }',
      '[data-theme="pixel"] .doc-dropzone, [data-theme="pixel"] .doc-item, [data-theme="pixel"] .doc-input, [data-theme="pixel"] .doc-select, [data-theme="pixel"] .doc-action-btn, [data-theme="pixel"] .doc-filter-chip, [data-theme="pixel"] .doc-modal-card { border:2px solid #F4F4F4; border-radius:4px; }',
      '[data-theme="journal"] .doc-dropzone, [data-theme="journal"] .doc-item, [data-theme="journal"] .doc-modal-card { border:1px dashed #9E8A6E; }',
      '@media (max-width: 560px) { .doc-form-grid { grid-template-columns:1fr; } .doc-action-btn.danger { margin-left:0; } }'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'trip-documents-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ======================================================================
     INICIALIZACIÓN DEL PANEL
     ====================================================================== */
  function initDocumentsModule() {
    var panel = document.querySelector('.trip-tab-panel[data-panel="documents"]');
    if (!panel || panel.dataset.docsInitialized === 'true') return;
    panel.dataset.docsInitialized = 'true';

    injectStyles();

    var tripId = getTripId();
    var allDocs = [];
    var activeCategory = 'ALL';
    var searchQuery = '';
    var pendingFile = null;
    var titleManuallyEdited = false;

    var categoryOptionsHtml =
      '<option value="">Sin categoría (opcional)</option>' +
      CATEGORIES.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join('');

    panel.innerHTML =
      '<div class="card-panel" style="margin-bottom:16px;">' +
        '<div class="doc-header-row">' +
          '<div>' +
            '<h2>Subir documento</h2>' +
            '<p class="doc-subtitle">Guarda billetes, reservas, PDFs o capturas solo en este dispositivo (accesibles sin internet).</p>' +
          '</div>' +
          '<span class="meta-chip tabular" id="doc-storage-badge">0 archivos</span>' +
        '</div>' +
        '<form class="doc-upload-form" id="doc-upload-form">' +
          '<label class="doc-dropzone" id="doc-dropzone">' +
            '<input type="file" id="doc-file-input">' +
            '<span class="doc-dropzone-icon">' +
              '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>' +
            '</span>' +
            '<span class="doc-dropzone-title" id="doc-dropzone-title">Pulsa para elegir cualquier archivo</span>' +
            '<span class="doc-dropzone-hint" id="doc-dropzone-hint">PDF, imágenes, entradas, Word, Excel... o arrástralo aquí</span>' +
          '</label>' +
          '<div class="doc-form-grid">' +
            '<input type="text" class="doc-input" id="doc-title-input" placeholder="Nombre del documento (ej. Tarjeta embarque ida)" required>' +
            '<select class="doc-select" id="doc-category-select" aria-label="Categoría opcional">' + categoryOptionsHtml + '</select>' +
            '<input type="text" class="doc-input doc-full" id="doc-note-input" placeholder="Nota opcional (ej. Puerta T2, reserva #1234)">' +
          '</div>' +
          '<div class="doc-submit-row">' +
            '<button type="submit" class="btn btn-primary" id="doc-submit-btn">Guardar documento</button>' +
          '</div>' +
        '</form>' +
      '</div>' +

      '<div class="card-panel">' +
        '<div class="doc-header-row" style="margin-bottom:12px;">' +
          '<div>' +
            '<h2>Mis documentos</h2>' +
            '<p class="doc-subtitle">Toca cualquier documento para abrirlo o usa los botones para renombrar o descargar.</p>' +
          '</div>' +
        '</div>' +
        '<div class="doc-toolbar">' +
          '<div class="doc-search-wrap">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
            '<input type="search" class="doc-input doc-search-input" id="doc-search-input" placeholder="Buscar por nombre, archivo o nota...">' +
          '</div>' +
          '<div class="doc-filter-chips" id="doc-filter-chips"></div>' +
        '</div>' +
        '<ul class="doc-list" id="doc-list"></ul>' +
      '</div>';

    /* Modales globales (visor + edición) */
    var previewModal = document.createElement('div');
    previewModal.className = 'doc-modal-backdrop';
    previewModal.id = 'doc-preview-modal';
    previewModal.hidden = true;
    previewModal.innerHTML =
      '<div class="doc-modal-card" role="dialog" aria-modal="true" aria-labelledby="doc-preview-title">' +
        '<div class="doc-modal-header">' +
          '<div class="doc-modal-titles">' +
            '<h3 class="doc-modal-title" id="doc-preview-title"></h3>' +
            '<div class="doc-modal-sub" id="doc-preview-sub"></div>' +
          '</div>' +
          '<div class="doc-modal-header-actions">' +
            '<a class="doc-action-btn" id="doc-preview-open-ext" target="_blank" rel="noopener" hidden>Abrir fuera</a>' +
            '<button type="button" class="doc-action-btn primary" id="doc-preview-download">Descargar</button>' +
            '<button type="button" class="doc-action-btn" id="doc-preview-close" aria-label="Cerrar">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="doc-modal-body" id="doc-preview-body"></div>' +
      '</div>';
    document.body.appendChild(previewModal);

    var editModal = document.createElement('div');
    editModal.className = 'doc-modal-backdrop';
    editModal.id = 'doc-edit-modal';
    editModal.hidden = true;
    editModal.innerHTML =
      '<div class="doc-modal-card compact" role="dialog" aria-modal="true" aria-labelledby="doc-edit-heading">' +
        '<div class="doc-modal-header">' +
          '<div class="doc-modal-titles"><h3 class="doc-modal-title" id="doc-edit-heading">Editar documento</h3></div>' +
          '<button type="button" class="doc-action-btn" id="doc-edit-close" aria-label="Cerrar">✕</button>' +
        '</div>' +
        '<div class="doc-modal-body">' +
          '<form class="doc-edit-form" id="doc-edit-form">' +
            '<input type="hidden" id="doc-edit-id">' +
            '<label>Nombre personalizado' +
              '<input type="text" class="doc-input" id="doc-edit-title" required>' +
            '</label>' +
            '<label>Categoría (opcional)' +
              '<select class="doc-select" id="doc-edit-category">' + categoryOptionsHtml + '</select>' +
            '</label>' +
            '<label>Nota (opcional)' +
              '<input type="text" class="doc-input" id="doc-edit-note" placeholder="Ej. Asiento 14A, reserva...">' +
            '</label>' +
            '<div class="doc-edit-actions">' +
              '<button type="button" class="doc-action-btn" id="doc-edit-cancel">Cancelar</button>' +
              '<button type="submit" class="btn btn-primary">Guardar cambios</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>';
    document.body.appendChild(editModal);

    /* Referencias DOM */
    var form = panel.querySelector('#doc-upload-form');
    var dropzone = panel.querySelector('#doc-dropzone');
    var fileInput = panel.querySelector('#doc-file-input');
    var dropzoneTitle = panel.querySelector('#doc-dropzone-title');
    var dropzoneHint = panel.querySelector('#doc-dropzone-hint');
    var titleInput = panel.querySelector('#doc-title-input');
    var categorySelect = panel.querySelector('#doc-category-select');
    var noteInput = panel.querySelector('#doc-note-input');
    var submitBtn = panel.querySelector('#doc-submit-btn');
    var storageBadge = panel.querySelector('#doc-storage-badge');
    var searchInput = panel.querySelector('#doc-search-input');
    var filterChipsEl = panel.querySelector('#doc-filter-chips');
    var listEl = panel.querySelector('#doc-list');

    var previewTitle = previewModal.querySelector('#doc-preview-title');
    var previewSub = previewModal.querySelector('#doc-preview-sub');
    var previewOpenExt = previewModal.querySelector('#doc-preview-open-ext');
    var previewDownloadBtn = previewModal.querySelector('#doc-preview-download');
    var previewCloseBtn = previewModal.querySelector('#doc-preview-close');
    var previewBody = previewModal.querySelector('#doc-preview-body');

    var editForm = editModal.querySelector('#doc-edit-form');
    var editIdInput = editModal.querySelector('#doc-edit-id');
    var editTitleInput = editModal.querySelector('#doc-edit-title');
    var editCategorySelect = editModal.querySelector('#doc-edit-category');
    var editNoteInput = editModal.querySelector('#doc-edit-note');
    var editCloseBtn = editModal.querySelector('#doc-edit-close');
    var editCancelBtn = editModal.querySelector('#doc-edit-cancel');

    var currentPreviewRecord = null;

    /* ======================================================================
       GESTIÓN DE SELECCIÓN DE ARCHIVO Y SUBIDA
       ====================================================================== */
    function handleSelectedFile(file) {
      if (!file) return;
      pendingFile = file;
      dropzoneTitle.textContent = file.name;
      dropzoneHint.textContent = formatBytes(file.size) + ' · Pulsa para cambiar de archivo';
      if (!titleManuallyEdited || !titleInput.value.trim()) {
        titleInput.value = stripExtension(file.name) || file.name;
      }
    }

    titleInput.addEventListener('input', function () {
      titleManuallyEdited = titleInput.value.trim().length > 0;
    });

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleSelectedFile(fileInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      });
    });

    dropzone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleSelectedFile(e.dataTransfer.files[0]);
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!pendingFile) {
        showToast('Selecciona un archivo antes de guardar');
        return;
      }

      var customTitle = titleInput.value.trim() || stripExtension(pendingFile.name) || pendingFile.name;
      var category = categorySelect.value || '';
      var note = noteInput.value.trim();

      submitBtn.disabled = true;
      submitBtn.textContent = 'Guardando...';

      var readerPromise = typeof pendingFile.arrayBuffer === 'function'
        ? pendingFile.arrayBuffer()
        : new Promise(function (resolve, reject) {
            var fr = new FileReader();
            fr.onload = function () { resolve(fr.result); };
            fr.onerror = function () { reject(fr.error); };
            fr.readAsArrayBuffer(pendingFile);
          });

      readerPromise
        .then(function (buffer) {
          var record = {
            id: 'doc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            tripId: tripId,
            title: customTitle,
            category: category,
            note: note,
            fileName: pendingFile.name || (customTitle + '.bin'),
            mimeType: pendingFile.type || guessMimeType(pendingFile.name),
            size: pendingFile.size || buffer.byteLength || 0,
            data: buffer,
            createdAt: Date.now()
          };
          return saveDocumentRecord(record);
        })
        .then(function () {
          pendingFile = null;
          titleManuallyEdited = false;
          form.reset();
          dropzoneTitle.textContent = 'Pulsa para elegir cualquier archivo';
          dropzoneHint.textContent = 'PDF, imágenes, entradas, Word, Excel... o arrástralo aquí';
          showToast('Documento guardado en este dispositivo');
          return refreshList();
        })
        .catch(function (err) {
          console.error(err);
          showToast((err && err.message) ? err.message : 'No se pudo guardar el archivo');
        })
        .finally(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Guardar documento';
        });
    });

    /* ======================================================================
       RENDERIZADO DE FILTROS Y LISTA
       ====================================================================== */
    function renderStorageBadge() {
      var totalSize = allDocs.reduce(function (acc, d) { return acc + (d.size || 0); }, 0);
      var label = allDocs.length === 1 ? '1 archivo' : allDocs.length + ' archivos';
      storageBadge.textContent = allDocs.length > 0 ? label + ' · ' + formatBytes(totalSize) : '0 archivos';
    }

    function renderFilterChips() {
      var counts = {};
      allDocs.forEach(function (d) {
        var key = d.category || '__NONE__';
        counts[key] = (counts[key] || 0) + 1;
      });

      if (activeCategory !== 'ALL' && !counts[activeCategory]) {
        activeCategory = 'ALL';
      }

      var chips = [{ key: 'ALL', label: 'Todos (' + allDocs.length + ')' }];
      CATEGORIES.forEach(function (cat) {
        if (counts[cat]) {
          chips.push({ key: cat, label: cat + ' (' + counts[cat] + ')' });
        }
      });
      if (counts.__NONE__) {
        chips.push({ key: '__NONE__', label: 'Sin categoría (' + counts.__NONE__ + ')' });
      }

      filterChipsEl.innerHTML = chips.map(function (c) {
        var isActive = activeCategory === c.key ? ' active' : '';
        return '<button type="button" class="doc-filter-chip' + isActive + '" data-filter-cat="' + escapeHtml(c.key) + '">' + escapeHtml(c.label) + '</button>';
      }).join('');
    }

    function getFilteredDocs() {
      var q = searchQuery.trim().toLowerCase();
      return allDocs.filter(function (d) {
        if (activeCategory === '__NONE__' && d.category) return false;
        if (activeCategory !== 'ALL' && activeCategory !== '__NONE__' && d.category !== activeCategory) return false;
        if (!q) return true;
        return (
          (d.title || '').toLowerCase().indexOf(q) !== -1 ||
          (d.fileName || '').toLowerCase().indexOf(q) !== -1 ||
          (d.note || '').toLowerCase().indexOf(q) !== -1 ||
          (d.category || '').toLowerCase().indexOf(q) !== -1
        );
      });
    }

    function renderList() {
      renderStorageBadge();
      renderFilterChips();

      var docs = getFilteredDocs();
      if (!allDocs.length) {
        listEl.innerHTML =
          '<li class="doc-empty">Todavía no has subido ningún documento en este dispositivo.<br>Añade tarjetas de embarque, reservas, seguros o entradas arriba.</li>';
        return;
      }

      if (!docs.length) {
        listEl.innerHTML =
          '<li class="doc-empty">No hay documentos que coincidan con el filtro o la búsqueda actual.</li>';
        return;
      }

      var canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

      listEl.innerHTML = docs.map(function (doc) {
        var badge = getFileBadgeInfo(doc.mimeType, doc.fileName);
        var catHtml = doc.category
          ? '<span class="doc-cat-pill">' + escapeHtml(doc.category) + '</span>'
          : '';
        var noteHtml = doc.note
          ? '<div class="doc-item-note">' + escapeHtml(doc.note) + '</div>'
          : '';
        var shareBtnHtml = canNativeShare
          ? '<button type="button" class="doc-action-btn" data-doc-action="share" data-doc-id="' + escapeHtml(doc.id) + '">Compartir</button>'
          : '';

        return (
          '<li class="doc-item" data-doc-id="' + escapeHtml(doc.id) + '">' +
            '<button type="button" class="doc-item-main" data-doc-action="open" data-doc-id="' + escapeHtml(doc.id) + '">' +
              '<span class="doc-type-badge ' + badge.cls + '">' + escapeHtml(badge.label) + '</span>' +
              '<div class="doc-item-body">' +
                '<div class="doc-item-title">' + escapeHtml(doc.title) + '</div>' +
                '<div class="doc-item-meta tabular">' +
                  catHtml +
                  '<span>' + escapeHtml(formatBytes(doc.size)) + '</span>' +
                  '<span>·</span>' +
                  '<span>' + escapeHtml(formatDate(doc.createdAt)) + '</span>' +
                '</div>' +
                noteHtml +
              '</div>' +
            '</button>' +
            '<div class="doc-item-actions">' +
              '<button type="button" class="doc-action-btn primary" data-doc-action="open" data-doc-id="' + escapeHtml(doc.id) + '">Abrir</button>' +
              '<button type="button" class="doc-action-btn" data-doc-action="edit" data-doc-id="' + escapeHtml(doc.id) + '">Renombrar</button>' +
              '<button type="button" class="doc-action-btn" data-doc-action="download" data-doc-id="' + escapeHtml(doc.id) + '">Descargar</button>' +
              shareBtnHtml +
              '<button type="button" class="doc-action-btn danger" data-doc-action="delete" data-doc-id="' + escapeHtml(doc.id) + '">Eliminar</button>' +
            '</div>' +
          '</li>'
        );
      }).join('');
    }

    function refreshList() {
      return getDocumentsMetaByTrip(tripId)
        .then(function (rows) {
          allDocs = rows;
          renderList();
        })
        .catch(function (err) {
          console.error(err);
          listEl.innerHTML = '<li class="doc-empty">No se pudieron cargar los documentos locales.</li>';
        });
    }

    filterChipsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-filter-cat]');
      if (!btn) return;
      activeCategory = btn.getAttribute('data-filter-cat') || 'ALL';
      renderList();
    });

    searchInput.addEventListener('input', function () {
      searchQuery = searchInput.value || '';
      renderList();
    });

    /* ======================================================================
       ACCIONES SOBRE DOCUMENTOS (ABRIR, DESCARGAR, COMPARTIR, EDITAR, BORRAR)
       ====================================================================== */
    function downloadRecord(record) {
      var blob = new Blob([record.data], { type: record.mimeType || 'application/octet-stream' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = sanitizeDownloadName(record.title, record.fileName);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 4000);
    }

    function shareRecord(record) {
      try {
        var fileName = sanitizeDownloadName(record.title, record.fileName);
        var file = new File([record.data], fileName, { type: record.mimeType || 'application/octet-stream' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ title: record.title, files: [file] }).catch(function () {});
        } else {
          downloadRecord(record);
        }
      } catch (e) {
        downloadRecord(record);
      }
    }

    function closePreviewModal() {
      previewModal.hidden = true;
      previewBody.innerHTML = '';
      currentPreviewRecord = null;
      document.body.style.overflow = '';
      revokeActiveUrls();
    }

    function openPreviewModal(record) {
      revokeActiveUrls();
      currentPreviewRecord = record;

      var mime = (record.mimeType || guessMimeType(record.fileName)).toLowerCase();
      var ext = getExtension(record.fileName);
      var blob = new Blob([record.data], { type: mime });
      var url = createTrackedUrl(blob);

      previewTitle.textContent = record.title;
      previewSub.textContent =
        (record.category ? record.category + ' · ' : '') +
        (record.fileName || 'Archivo') + ' · ' + formatBytes(record.size);

      previewOpenExt.href = url;
      previewOpenExt.hidden = false;
      previewBody.innerHTML = '';

      if (mime.indexOf('image/') === 0 || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].indexOf(ext) !== -1) {
        previewBody.innerHTML = '<img class="doc-preview-img" src="' + url + '" alt="' + escapeHtml(record.title) + '">';
      } else if (mime === 'application/pdf' || ext === 'pdf') {
        previewBody.innerHTML =
          '<div class="doc-preview-tip">Si en el móvil solo ves la primera página del PDF, pulsa <strong>Abrir fuera</strong> o <strong>Descargar</strong> para verlo con el lector nativo.</div>' +
          '<iframe class="doc-preview-frame" src="' + url + '" title="' + escapeHtml(record.title) + '"></iframe>';
      } else if ((mime.indexOf('text/') === 0 || mime === 'application/json') && record.size <= 1024 * 1024) {
        var decoder = new TextDecoder('utf-8');
        var textContent = decoder.decode(record.data);
        previewBody.innerHTML = '<pre class="doc-preview-text">' + escapeHtml(textContent) + '</pre>';
      } else {
        var badge = getFileBadgeInfo(mime, record.fileName);
        previewBody.innerHTML =
          '<div class="doc-preview-fallback">' +
            '<span class="doc-type-badge ' + badge.cls + '" style="width:58px;height:58px;font-size:13px;">' + escapeHtml(badge.label) + '</span>' +
            '<div>Este formato no tiene vista previa integrada en el navegador.<br>Pulsa <strong>Descargar</strong> para abrirlo con la app correspondiente de tu dispositivo.</div>' +
          '</div>';
      }

      previewModal.hidden = false;
      document.body.style.overflow = 'hidden';
    }

    function openEditModal(docMeta) {
      editIdInput.value = docMeta.id;
      editTitleInput.value = docMeta.title || '';
      editCategorySelect.value = docMeta.category || '';
      editNoteInput.value = docMeta.note || '';
      editModal.hidden = false;
      document.body.style.overflow = 'hidden';
      setTimeout(function () { editTitleInput.focus(); }, 40);
    }

    function closeEditModal() {
      editModal.hidden = true;
      document.body.style.overflow = '';
    }

    listEl.addEventListener('click', function (e) {
      var target = e.target.closest('[data-doc-action]');
      if (!target) return;
      var action = target.getAttribute('data-doc-action');
      var id = target.getAttribute('data-doc-id');
      if (!id) return;

      if (action === 'open') {
        getDocumentById(id).then(function (record) {
          if (!record) return showToast('Documento no encontrado');
          openPreviewModal(record);
        });
      } else if (action === 'download') {
        getDocumentById(id).then(function (record) {
          if (!record) return showToast('Documento no encontrado');
          downloadRecord(record);
        });
      } else if (action === 'share') {
        getDocumentById(id).then(function (record) {
          if (!record) return showToast('Documento no encontrado');
          shareRecord(record);
        });
      } else if (action === 'edit') {
        var meta = allDocs.find(function (d) { return d.id === id; });
        if (meta) openEditModal(meta);
      } else if (action === 'delete') {
        var item = allDocs.find(function (d) { return d.id === id; });
        var label = item ? item.title : 'este documento';
        if (!window.confirm('¿Eliminar "' + label + '" de este dispositivo?')) return;
        deleteDocumentById(id).then(function () {
          showToast('Documento eliminado');
          return refreshList();
        });
      }
    });

    previewDownloadBtn.addEventListener('click', function () {
      if (currentPreviewRecord) downloadRecord(currentPreviewRecord);
    });
    previewCloseBtn.addEventListener('click', closePreviewModal);
    previewModal.addEventListener('click', function (e) {
      if (e.target === previewModal) closePreviewModal();
    });

    editCloseBtn.addEventListener('click', closeEditModal);
    editCancelBtn.addEventListener('click', closeEditModal);
    editModal.addEventListener('click', function (e) {
      if (e.target === editModal) closeEditModal();
    });

    editForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var id = editIdInput.value;
      var newTitle = editTitleInput.value.trim();
      if (!id || !newTitle) return;

      getDocumentById(id)
        .then(function (record) {
          if (!record) throw new Error('Documento no encontrado');
          record.title = newTitle;
          record.category = editCategorySelect.value || '';
          record.note = editNoteInput.value.trim();
          return saveDocumentRecord(record);
        })
        .then(function () {
          closeEditModal();
          showToast('Cambios guardados');
          return refreshList();
        })
        .catch(function (err) {
          console.error(err);
          showToast('No se pudieron guardar los cambios');
        });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!previewModal.hidden) closePreviewModal();
      if (!editModal.hidden) closeEditModal();
    });

    refreshList();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDocumentsModule);
  } else {
    initDocumentsModule();
  }
})();