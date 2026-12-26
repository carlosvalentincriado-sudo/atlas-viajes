/* ==========================================================================
   ATLAS — LÓGICA PRINCIPAL DE LA APLICACIÓN
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    TRIPS: 'atlas_trips_v1',
    SETTINGS: 'atlas_settings_v1',
    PACKING: 'atlas_global_packing_v1'
  };

  const TRIP_DETAIL_PREFIX = 'atlas_trip_detail_';

  // Viajes iniciales con sus páginas HTML independientes ya configuradas
  const DEFAULT_TRIPS = [
    {
      id: 'viena-budapest',
      destination: 'Viena – Budapest',
      country: 'Austria · Hungría',
      startDate: '2027-01-30',
      endDate: '2027-02-07', // Cambia aquí la fecha exacta de vuelta
      tag: 'Invierno y Cultura',
      budget: '',
      transport: 'Vuelo + Flixbus',
      coverClass: 'cover-alpine',
      coverImage: '',
      file: './viajes/viena-budapest.html',
      hasHtmlFile: true
    }
  ];

  const DEFAULT_PACKING = [
    { id: 'p1', text: 'DNI / Pasaporte vigente', done: true },
    { id: 'p2', text: 'Tarjetas de embarque sin conexión', done: true },
    { id: 'p3', text: 'Cargador iPhone y batería externa', done: false },
    { id: 'p4', text: 'Tarjeta sanitaria europea / Seguro', done: false },
    { id: 'p5', text: 'Auriculares y adaptador de corriente', done: false }
  ];

  const DEFAULT_SETTINGS = {
    username: '',
    theme: 'auto',
    currency: '€'
  };

  // Estado reactivo local
  const state = {
    trips: [],
    settings: { ...DEFAULT_SETTINGS },
    packing: [],
    activeView: 'trips',
    activeFilter: 'all',
    searchQuery: '',
    calendarDate: new Date(),
    selectedDayKey: '',
    selectedCover: 'cover-ocean',
    uploadedImageData: ''
  };

  /* ------------------------------------------------------------------------
     UTILIDADES DE FECHA Y FORMATO
     ------------------------------------------------------------------------ */

  function parseLocalDate(isoString) {
    const [y, m, d] = isoString.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function toISODate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayMidnight() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function getTripDuration(startIso, endIso) {
    const start = parseLocalDate(startIso);
    const end = parseLocalDate(endIso);
    const diff = Math.round((end - start) / 86400000) + 1;
    return Math.max(1, diff);
  }

  function getTripStatus(trip) {
    const today = getTodayMidnight();
    const start = parseLocalDate(trip.startDate);
    const end = parseLocalDate(trip.endDate);

    if (today >= start && today <= end) return 'current';
    if (start > today) return 'upcoming';
    return 'past';
  }

  function getTripCountdownLabel(trip, status) {
    const today = getTodayMidnight();
    const start = parseLocalDate(trip.startDate);
    const end = parseLocalDate(trip.endDate);

    if (status === 'current') {
      const currentDay = Math.round((today - start) / 86400000) + 1;
      const totalDays = getTripDuration(trip.startDate, trip.endDate);
      return `Día ${currentDay} de ${totalDays}`;
    }

    if (status === 'upcoming') {
      const daysLeft = Math.round((start - today) / 86400000);
      if (daysLeft === 1) return 'Mañana';
      return `En ${daysLeft} días`;
    }

    const daysAgo = Math.round((today - end) / 86400000);
    if (daysAgo <= 30) return `Hace ${daysAgo} d`;
    const monthsAgo = Math.max(1, Math.round(daysAgo / 30));
    return monthsAgo === 1 ? 'Hace 1 mes' : `Hace ${monthsAgo} meses`;
  }

  function formatDateRange(startIso, endIso) {
    const start = parseLocalDate(startIso);
    const end = parseLocalDate(endIso);
    const sameYear = start.getFullYear() === end.getFullYear();
    const sameMonth = sameYear && start.getMonth() === end.getMonth();

    const monthShort = (d) =>
      d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');

    if (sameMonth) {
      return `${start.getDate()}–${end.getDate()} ${monthShort(end)} ${end.getFullYear()}`;
    }
    if (sameYear) {
      return `${start.getDate()} ${monthShort(start)} – ${end.getDate()} ${monthShort(end)} ${end.getFullYear()}`;
    }
    return `${start.getDate()} ${monthShort(start)} ${start.getFullYear()} – ${end.getDate()} ${monthShort(end)} ${end.getFullYear()}`;
  }

  function slugify(text) {
    return text
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'mi-viaje';
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ------------------------------------------------------------------------
     PERSISTENCIA LOCAL
     ------------------------------------------------------------------------ */

  function loadData() {
    try {
      const savedTrips = JSON.parse(localStorage.getItem(STORAGE_KEYS.TRIPS));
      state.trips = Array.isArray(savedTrips) && savedTrips.length ? savedTrips : [...DEFAULT_TRIPS];
    } catch {
      state.trips = [...DEFAULT_TRIPS];
    }

    try {
      const savedSettings = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS));
      state.settings = { ...DEFAULT_SETTINGS, ...(savedSettings || {}) };
    } catch {
      state.settings = { ...DEFAULT_SETTINGS };
    }

    try {
      const savedPacking = JSON.parse(localStorage.getItem(STORAGE_KEYS.PACKING));
      state.packing = Array.isArray(savedPacking) ? savedPacking : [...DEFAULT_PACKING];
    } catch {
      state.packing = [...DEFAULT_PACKING];
    }

    state.selectedDayKey = toISODate(getTodayMidnight());
  }

  function saveTrips() {
    localStorage.setItem(STORAGE_KEYS.TRIPS, JSON.stringify(state.trips));
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
  }

  function savePacking() {
    localStorage.setItem(STORAGE_KEYS.PACKING, JSON.stringify(state.packing));
  }

  function collectTripDetails() {
    const tripDetails = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(TRIP_DETAIL_PREFIX)) continue;

      const rawValue = localStorage.getItem(key);
      if (rawValue === null) continue;

      try {
        tripDetails[key] = JSON.parse(rawValue);
      } catch {
        tripDetails[key] = rawValue;
      }
    }
    return tripDetails;
  }

  function restoreTripDetails(tripDetails) {
    if (!tripDetails || typeof tripDetails !== 'object' || Array.isArray(tripDetails)) {
      return 0;
    }

    let restoredCount = 0;
    Object.entries(tripDetails).forEach(([key, value]) => {
      if (!key.startsWith(TRIP_DETAIL_PREFIX)) return;
      if (value === undefined || value === null) return;

      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, serialized);
      restoredCount++;
    });

    return restoredCount;
  }

  /* ------------------------------------------------------------------------
     TEMA Y ENTORNO PWA
     ------------------------------------------------------------------------ */

  const THEME_META_COLORS = {
    light: '#F5F5F7',
    dark: '#0A0A0C',
    cartoon: '#FFF8E7',
    pixel: '#1A1C2C',
    journal: '#F4EDE0',
    cyber: '#090B1A'
  };

  function resolveTheme(pref) {
    if (pref && pref !== 'auto' && THEME_META_COLORS[pref]) return pref;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme() {
    const theme = resolveTheme(state.settings.theme || 'auto');
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', THEME_META_COLORS[theme] || '#F5F5F7');
  }

  function updateNetworkAndPWAStatus() {
    const online = navigator.onLine;
    const dot = document.getElementById('network-dot');
    const label = document.getElementById('network-label');
    if (dot) dot.classList.toggle('offline', !online);
    if (label) label.textContent = online ? 'En línea' : 'Sin conexión';

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    const pwaBadge = document.getElementById('pwa-mode-badge');
    const pwaDesc = document.getElementById('pwa-mode-desc');
    if (pwaBadge && pwaDesc) {
      pwaBadge.textContent = isStandalone ? 'App instalada' : 'Navegador';
      pwaDesc.textContent = isStandalone
        ? 'Ejecutándose a pantalla completa desde tu pantalla de inicio.'
        : 'En iPhone, pulsa Compartir en Safari y selecciona «Añadir a pantalla de inicio».';
    }
  }

  let swRegistration = null;
  let waitingWorker = null;
  let isRefreshingForUpdate = false;

  function showUpdateBanner() {
    document.getElementById('update-banner')?.classList.add('show');
  }

  function hideUpdateBanner() {
    document.getElementById('update-banner')?.classList.remove('show');
  }

  function registerServiceWorker() {
    if (
      !('serviceWorker' in navigator) ||
      (window.location.protocol !== 'https:' && window.location.protocol !== 'http:')
    ) {
      return;
    }

    navigator.serviceWorker
      .register('./service-worker.js')
      .then((reg) => {
        swRegistration = reg;

        // Si ya había una versión esperando al abrir la app
        if (reg.waiting) {
          waitingWorker = reg.waiting;
          showUpdateBanner();
        }

        // Detectar cuando GitHub sirve una nueva versión
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = newWorker;
              showUpdateBanner();
            }
          });
        });

        // En iPhone, comprobar actualizaciones cada vez que vuelves a abrir la app
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});

    // Recargar automáticamente una sola vez cuando el nuevo SW toma el control
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isRefreshingForUpdate) return;
      isRefreshingForUpdate = true;
      window.location.reload();
    });
  }

  async function forceRefreshAppCache(buttonEl) {
    if (!navigator.onLine) {
      showToast('Necesitas conexión a internet para actualizar');
      return;
    }

    if (buttonEl) {
      buttonEl.disabled = true;
      buttonEl.textContent = 'Actualizando...';
    }

    try {
      // 1. Borra únicamente la caché de archivos (localStorage queda intacto)
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }

      // 2. Desregistra el Service Worker antiguo para forzar descarga limpia desde GitHub
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }

      showToast('Caché actualizada. Recargando...');
      setTimeout(() => {
        window.location.reload();
      }, 450);
    } catch {
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.textContent = 'Actualizar app';
      }
      showToast('No se pudo actualizar. Inténtalo de nuevo');
    }
  }

  /* ------------------------------------------------------------------------
     NAVEGACIÓN ENTRE VISTAS
     ------------------------------------------------------------------------ */

  const VIEW_TITLES = {
    trips: 'Atlas',
    calendar: 'Calendario',
    summary: 'Resumen',
    settings: 'Ajustes'
  };

  function switchView(viewName) {
    state.activeView = viewName;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    const mobileTitle = document.getElementById('mobile-header-title');
    if (mobileTitle) mobileTitle.textContent = VIEW_TITLES[viewName] || 'Atlas';

    if (viewName === 'calendar') renderCalendar();
    if (viewName === 'summary') renderSummary();
    if (viewName === 'settings') syncSettingsUI();

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------------
     RENDERIZADO DE LA PANTALLA PRINCIPAL (VIAJES)
     ------------------------------------------------------------------------ */

  function renderGreeting() {
    const hour = new Date().getHours();
    let timeGreeting = 'Buenas noches';
    if (hour >= 6 && hour < 13) timeGreeting = 'Buenos días';
    else if (hour >= 13 && hour < 20) timeGreeting = 'Buenas tardes';

    const name = state.settings.username ? `, ${state.settings.username}` : '';
    const eyebrow = document.getElementById('greeting-eyebrow');
    if (eyebrow) eyebrow.textContent = `${timeGreeting}${name}`;

    const counts = { current: 0, upcoming: 0, past: 0 };
    state.trips.forEach((t) => counts[getTripStatus(t)]++);

    const parts = [];
    if (counts.current) parts.push(`${counts.current} en curso`);
    if (counts.upcoming) parts.push(`${counts.upcoming} ${counts.upcoming === 1 ? 'próximo' : 'próximos'}`);
    if (counts.past) parts.push(`${counts.past} ${counts.past === 1 ? 'realizado' : 'realizados'}`);

    const summaryEl = document.getElementById('welcome-summary');
    if (summaryEl) {
      summaryEl.textContent = parts.length
        ? `Tienes ${state.trips.length} ${state.trips.length === 1 ? 'viaje organizado' : 'viajes organizados'}: ${parts.join(' · ')}.`
        : 'Empieza añadiendo tu primer destino para organizar tus viajes.';
    }

    const badge = document.getElementById('sidebar-trips-count');
    if (badge) badge.textContent = String(state.trips.length);
  }

  function getDecorativePatternSVG() {
    return `
      <svg class="cover-pattern" viewBox="0 0 120 120" fill="none" aria-hidden="true">
        <circle cx="60" cy="60" r="52" stroke="white" stroke-width="1.5"/>
        <circle cx="60" cy="60" r="34" stroke="white" stroke-width="1" stroke-dasharray="4 6"/>
        <path d="M60 12 L72 60 L60 108 L48 60 Z" fill="white"/>
      </svg>
    `;
  }

  function createTripCardHTML(trip) {
    const status = getTripStatus(trip);
    const duration = getTripDuration(trip.startDate, trip.endDate);
    const countdown = getTripCountdownLabel(trip, status);
    const dateRange = formatDateRange(trip.startDate, trip.endDate);

    const statusText =
      status === 'current' ? 'En curso' : status === 'upcoming' ? 'Próximo' : 'Finalizado';

    const coverContent = trip.coverImage
      ? `<img src="${trip.coverImage}" alt="${escapeHTML(trip.destination)}" class="trip-cover-img">`
      : getDecorativePatternSVG();

    const hrefAttr = trip.hasHtmlFile ? `href="${escapeHTML(trip.file)}"` : `href="#viaje-${escapeHTML(trip.id)}"`;
    const customAttr = trip.hasHtmlFile ? '' : `data-custom-trip="${escapeHTML(trip.id)}"`;

    return `
      <article class="trip-card">
        <a class="trip-card-link" ${hrefAttr} ${customAttr}>
          <div class="trip-cover ${escapeHTML(trip.coverClass || 'cover-ocean')}">
            ${coverContent}
            <div class="trip-cover-top">
              <span class="status-pill on-cover ${status}">
                <span class="dot"></span>${statusText}
              </span>
              <span class="duration-badge tabular">${duration} ${duration === 1 ? 'día' : 'días'}</span>
            </div>
            <div class="trip-cover-bottom">
              <div class="trip-destination-wrap">
                <span class="trip-country">${escapeHTML(trip.country)}</span>
                <h3 class="trip-name">${escapeHTML(trip.destination)}</h3>
              </div>
            </div>
          </div>

          <div class="trip-body">
            <div class="trip-dates-row tabular">
              <span class="trip-dates-label">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                ${dateRange}
              </span>
              <span class="trip-countdown ${status}">${countdown}</span>
            </div>

            <div class="trip-meta-grid">
              ${trip.tag ? `<span class="meta-chip">${escapeHTML(trip.tag)}</span>` : ''}
              ${trip.budget ? `<span class="meta-chip tabular">${escapeHTML(trip.budget)}</span>` : ''}
              ${trip.transport ? `<span class="meta-chip">${escapeHTML(trip.transport)}</span>` : ''}
            </div>

            <div class="trip-footer">
              <span>${trip.hasHtmlFile ? escapeHTML(trip.file.replace('./', '')) : 'Plantilla lista para exportar'}</span>
              <span class="trip-open-cue">
                Abrir
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </span>
            </div>
          </div>
        </a>
      </article>
    `;
  }

  function renderTrips() {
    renderGreeting();

    const container = document.getElementById('trips-container');
    if (!container) return;

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = state.trips.filter((trip) => {
      const status = getTripStatus(trip);
      if (state.activeFilter !== 'all' && status !== state.activeFilter) return false;
      if (!query) return true;
      const haystack = `${trip.destination} ${trip.country} ${trip.tag || ''} ${trip.transport || ''}`.toLowerCase();
      return haystack.includes(query);
    });

    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-tertiary);"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
          <h3>No se encontraron viajes</h3>
          <p>Prueba con otro filtro o añade un nuevo destino a tu colección.</p>
          <button type="button" class="btn btn-primary" id="btn-empty-add">Añadir nuevo viaje</button>
        </div>
      `;
      const btnEmpty = document.getElementById('btn-empty-add');
      if (btnEmpty) btnEmpty.addEventListener('click', openNewTripModal);
      return;
    }

    const groups = [
      {
        key: 'current',
        title: 'En curso ahora',
        items: filtered
          .filter((t) => getTripStatus(t) === 'current')
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
      },
      {
        key: 'upcoming',
        title: 'Próximos viajes',
        items: filtered
          .filter((t) => getTripStatus(t) === 'upcoming')
          .sort((a, b) => a.startDate.localeCompare(b.startDate))
      },
      {
        key: 'past',
        title: 'Viajes pasados',
        items: filtered
          .filter((t) => getTripStatus(t) === 'past')
          .sort((a, b) => b.startDate.localeCompare(a.startDate))
      }
    ].filter((g) => g.items.length > 0);

    container.innerHTML = groups
      .map(
        (group) => `
        <section class="trip-group" aria-label="${group.title}">
          <div class="trip-group-header">
            <h2 class="trip-group-title">${group.title}</h2>
            <span class="trip-group-count tabular">${group.items.length}</span>
          </div>
          <div class="trips-grid">
            ${group.items.map(createTripCardHTML).join('')}
          </div>
        </section>
      `
      )
      .join('');

    // Interceptar solo viajes personalizados cuyo archivo HTML aún no ha sido creado en /viajes/
    container.querySelectorAll('[data-custom-trip]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openCustomTripModal(link.dataset.customTrip);
      });
    });
  }

  /* ------------------------------------------------------------------------
     CALENDARIO INTERACTIVO
     ------------------------------------------------------------------------ */

  function getTripsOnDate(dateIso) {
    return state.trips.filter((t) => dateIso >= t.startDate && dateIso <= t.endDate);
  }

  function renderCalendar() {
    const grid = document.getElementById('cal-grid');
    const monthLabel = document.getElementById('cal-month-label');
    if (!grid || !monthLabel) return;

    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const todayKey = toISODate(getTodayMidnight());

    monthLabel.textContent = new Date(year, month, 1).toLocaleDateString('es-ES', {
      month: 'long',
      year: 'numeric'
    });

    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Lunes = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push('<div class="cal-day empty"></div>');
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(year, month, day);
      const iso = toISODate(dateObj);
      const dayTrips = getTripsOnDate(iso);

      const classes = ['cal-day'];
      if (iso === todayKey) classes.push('today');
      if (iso === state.selectedDayKey) classes.push('selected');

      if (dayTrips.length) {
        const primaryStatus = getTripStatus(dayTrips[0]);
        classes.push('has-trip', `has-trip-${primaryStatus}`);
      }

      const dots = dayTrips
        .slice(0, 3)
        .map((t) => `<span class="cal-dot ${getTripStatus(t)}"></span>`)
        .join('');

      cells.push(`
        <button type="button" class="${classes.join(' ')}" data-date="${iso}">
          <span>${day}</span>
          ${dots ? `<span class="cal-dots">${dots}</span>` : ''}
        </button>
      `);
    }

    grid.innerHTML = cells.join('');

    grid.querySelectorAll('[data-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDayKey = btn.dataset.date;
        renderCalendar();
      });
    });

    renderCalendarDayDetail();
  }

  function renderCalendarDayDetail() {
    const titleEl = document.getElementById('cal-selected-date');
    const subEl = document.getElementById('cal-selected-sub');
    const listEl = document.getElementById('cal-event-list');
    if (!titleEl || !subEl || !listEl) return;

    const selectedDate = parseLocalDate(state.selectedDayKey);
    titleEl.textContent = selectedDate.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    const trips = getTripsOnDate(state.selectedDayKey);
    if (!trips.length) {
      subEl.textContent = 'No hay viajes programados para esta fecha.';
      listEl.innerHTML = `
        <button type="button" class="btn btn-secondary btn-block" id="btn-plan-this-day">
          Planificar un viaje desde esta fecha
        </button>
      `;
      const btn = document.getElementById('btn-plan-this-day');
      if (btn) {
        btn.addEventListener('click', () => {
          openNewTripModal(state.selectedDayKey);
        });
      }
      return;
    }

    subEl.textContent = `${trips.length} ${trips.length === 1 ? 'viaje activo' : 'viajes activos'} en esta fecha`;
    listEl.innerHTML = trips
      .map((trip) => {
        const status = getTripStatus(trip);
        const href = trip.hasHtmlFile ? trip.file : `#viaje-${trip.id}`;
        const customAttr = trip.hasHtmlFile ? '' : `data-cal-custom="${escapeHTML(trip.id)}"`;
        return `
          <a class="cal-event-item" href="${escapeHTML(href)}" ${customAttr}>
            <div style="display:flex;align-items:center;gap:12px;">
              <span class="cal-event-bar ${status}"></span>
              <div>
                <div style="font-weight:700;font-size:15px;">${escapeHTML(trip.destination)}</div>
                <div style="font-size:12.5px;color:var(--text-secondary);">${escapeHTML(trip.country)} · ${formatDateRange(trip.startDate, trip.endDate)}</div>
              </div>
            </div>
            <span class="trip-open-cue">Abrir</span>
          </a>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-cal-custom]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        openCustomTripModal(a.dataset.calCustom);
      });
    });
  }

  /* ------------------------------------------------------------------------
     RESUMEN Y EQUIPAJE UNIVERSAL
     ------------------------------------------------------------------------ */

  function renderSummary() {
    const statsGrid = document.getElementById('stats-grid');
    const spotlight = document.getElementById('spotlight-container');

    const totalTrips = state.trips.length;
    const totalDays = state.trips.reduce((acc, t) => acc + getTripDuration(t.startDate, t.endDate), 0);
    const uniqueCountries = new Set(state.trips.map((t) => t.country.trim().toLowerCase())).size;
    const upcomingCount = state.trips.filter((t) => getTripStatus(t) === 'upcoming').length;

    if (statsGrid) {
      statsGrid.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Total de viajes</div>
          <div class="stat-value">${totalTrips}</div>
          <div class="stat-hint">Registrados en Atlas</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Días de viaje</div>
          <div class="stat-value">${totalDays}</div>
          <div class="stat-hint">Entre pasados y futuros</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Países</div>
          <div class="stat-value">${uniqueCountries}</div>
          <div class="stat-hint">Destinos distintos</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Próximas salidas</div>
          <div class="stat-value">${upcomingCount}</div>
          <div class="stat-hint">En tu horizonte</div>
        </div>
      `;
    }

    if (spotlight) {
      const currentTrip = state.trips.find((t) => getTripStatus(t) === 'current');
      const nextTrip = state.trips
        .filter((t) => getTripStatus(t) === 'upcoming')
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];

      const featured = currentTrip || nextTrip || state.trips[0];

      if (featured) {
        const status = getTripStatus(featured);
        const eyebrow =
          status === 'current'
            ? 'Viaje en curso ahora'
            : status === 'upcoming'
            ? 'Próxima aventura'
            : 'Último viaje registrado';
        const href = featured.hasHtmlFile ? featured.file : `#viaje-${featured.id}`;
        const customAttr = featured.hasHtmlFile ? '' : `data-spotlight-custom="${escapeHTML(featured.id)}"`;

        spotlight.innerHTML = `
          <div class="spotlight-card ${escapeHTML(featured.coverClass || 'cover-paris')}">
            ${getDecorativePatternSVG()}
            <div style="position:relative;z-index:2;">
              <div class="spotlight-eyebrow">${eyebrow}</div>
              <h2 class="spotlight-title">${escapeHTML(featured.destination)}, ${escapeHTML(featured.country)}</h2>
              <div class="spotlight-dates">${formatDateRange(featured.startDate, featured.endDate)} · ${getTripCountdownLabel(featured, status)}</div>
            </div>
            <div class="spotlight-footer" style="position:relative;z-index:2;">
              <span class="duration-badge">${getTripDuration(featured.startDate, featured.endDate)} días · ${escapeHTML(featured.tag || 'Viaje personal')}</span>
              <a class="spotlight-btn" href="${escapeHTML(href)}" ${customAttr}>Abrir ficha del viaje →</a>
            </div>
          </div>
        `;

        const customLink = spotlight.querySelector('[data-spotlight-custom]');
        if (customLink) {
          customLink.addEventListener('click', (e) => {
            e.preventDefault();
            openCustomTripModal(customLink.dataset.spotlightCustom);
          });
        }
      } else {
        spotlight.innerHTML = '';
      }
    }

    renderGlobalPacking();
  }

  function renderGlobalPacking() {
    const list = document.getElementById('global-packing-list');
    if (!list) return;

    list.innerHTML = state.packing
      .map(
        (item) => `
        <li class="checklist-item ${item.done ? 'done' : ''}">
          <input type="checkbox" ${item.done ? 'checked' : ''} data-pack-toggle="${escapeHTML(item.id)}" aria-label="${escapeHTML(item.text)}">
          <span>${escapeHTML(item.text)}</span>
          <button type="button" class="checklist-del" data-pack-del="${escapeHTML(item.id)}" aria-label="Eliminar">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </li>
      `
      )
      .join('');

    list.querySelectorAll('[data-pack-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const item = state.packing.find((p) => p.id === cb.dataset.packToggle);
        if (item) {
          item.done = cb.checked;
          savePacking();
          renderGlobalPacking();
        }
      });
    });

    list.querySelectorAll('[data-pack-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.packing = state.packing.filter((p) => p.id !== btn.dataset.packDel);
        savePacking();
        renderGlobalPacking();
      });
    });
  }

  /* ------------------------------------------------------------------------
     MODAL NUEVO VIAJE Y GENERADOR DE ARCHIVO HTML INDEPENDIENTE
     ------------------------------------------------------------------------ */

  function openNewTripModal(prefillStartDate = '') {
    const modal = document.getElementById('modal-new-trip');
    const form = document.getElementById('form-new-trip');
    if (!modal || !form) return;

    form.reset();
    state.uploadedImageData = '';
    state.selectedCover = 'cover-ocean';
    updateSwatchSelection();

    const startInput = document.getElementById('trip-start');
    const endInput = document.getElementById('trip-end');
    const defaultStart = prefillStartDate || toISODate(new Date(Date.now() + 86400000 * 14));
    const endDateObj = parseLocalDate(defaultStart);
    endDateObj.setDate(endDateObj.getDate() + 4);

    if (startInput) startInput.value = defaultStart;
    if (endInput) endInput.value = toISODate(endDateObj);

    modal.classList.add('open');
    setTimeout(() => document.getElementById('trip-destination')?.focus(), 120);
  }

  function closeNewTripModal() {
    document.getElementById('modal-new-trip')?.classList.remove('open');
  }

  function updateSwatchSelection() {
    document.querySelectorAll('#cover-swatches .swatch-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cover === state.selectedCover);
    });
  }

  function compressUploadedImage(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxW = 900;
          const scale = Math.min(1, maxW / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => resolve('');
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  function buildStandaloneTripHTML(trip) {
    const duration = getTripDuration(trip.startDate, trip.endDate);
    const dateRange = formatDateRange(trip.startDate, trip.endDate);
    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <title>${escapeHTML(trip.destination)} — Atlas</title>
  <link rel="manifest" href="../manifest.json">
  <link rel="icon" type="image/svg+xml" href="../assets/icon.svg">
  <link rel="apple-touch-icon" sizes="180x180" href="../assets/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="Atlas">
  <meta name="theme-color" content="#F5F5F7" id="theme-color-meta">
  <script>
    (function () {
      try {
        var saved = JSON.parse(localStorage.getItem('atlas_settings_v1') || '{}');
        var pref = saved.theme || 'auto';
        var isDark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        var meta = document.getElementById('theme-color-meta');
        if (meta) meta.setAttribute('content', isDark ? '#0A0A0C' : '#F5F5F7');
      } catch (e) {}
    })();
  </script>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=Lora:wght@400;600;700&family=Pixelify+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <script>
    (function () {
      try {
        var saved = JSON.parse(localStorage.getItem('atlas_settings_v1') || '{}');
        var colors = {
          light: '#F5F5F7',
          dark: '#0A0A0C',
          cartoon: '#FFF8E7',
          pixel: '#1A1C2C',
          journal: '#F4EDE0',
          cyber: '#090B1A'
        };
        var pref = saved.theme || 'auto';
        var theme = pref !== 'auto' && colors[pref]
          ? pref
          : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        document.documentElement.setAttribute('data-theme', theme);
        var meta = document.getElementById('theme-color-meta');
        if (meta) meta.setAttribute('content', colors[theme] || '#F5F5F7');
      } catch (e) {}
    })();
  </script>

  <link rel="stylesheet" href="../style.css">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" defer></script>
</head>
<body data-trip-id="${escapeHTML(trip.id)}">
  <header class="trip-page-nav">
    <div class="trip-page-nav-inner">
      <a href="../index.html" class="back-link">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Viajes
      </a>
      <span class="trip-nav-title">${escapeHTML(trip.destination)}</span>
      <button type="button" class="icon-btn" id="btn-share-trip" aria-label="Compartir viaje">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
      </button>
    </div>
  </header>

  <main class="trip-page-container">
    <section class="trip-hero ${escapeHTML(trip.coverClass || 'cover-ocean')}">
      <div class="trip-hero-top">
        <span class="status-pill on-cover upcoming"><span class="dot"></span>${escapeHTML(trip.tag || 'Viaje personal')}</span>
        <span class="duration-badge tabular">${duration} ${duration === 1 ? 'día' : 'días'}</span>
      </div>
      <div class="trip-hero-content">
        <div class="trip-hero-country">${escapeHTML(trip.country)}</div>
        <h1 class="trip-hero-title">${escapeHTML(trip.destination)}</h1>
        <div class="trip-hero-meta tabular">
          <span class="hero-chip">${dateRange}</span>
          ${trip.budget ? `<span class="hero-chip">Presupuesto: ${escapeHTML(trip.budget)}</span>` : ''}
        </div>
      </div>
    </section>

    <div class="trip-tabs-wrap">
      <div class="segmented-control" role="tablist">
        <button class="segment-btn active" data-trip-tab="itinerary" type="button">Itinerario</button>
        <button class="segment-btn" data-trip-tab="logistics" type="button">Logística</button>
        <button class="segment-btn" data-trip-tab="restaurants" type="button">Restaurantes</button>
        <button class="segment-btn" data-trip-tab="expenses" type="button">Gastos</button>
        <button class="segment-btn" data-trip-tab="packing" type="button">Equipaje</button>
        <button class="segment-btn" data-trip-tab="notes" type="button">Notas</button>
      </div>
    </div>

    <section class="trip-tab-panel active" data-panel="itinerary">
      <article class="day-card">
        <div class="day-card-header">
          <h2 class="day-card-title">Día 1 · Llegada a ${escapeHTML(trip.destination)}</h2>
          <span class="day-card-date tabular">${trip.startDate}</span>
        </div>
        <div class="timeline">
          <label class="timeline-item">
            <input type="checkbox" class="timeline-check" data-activity-id="d1-1">
            <span class="timeline-time tabular">10:00</span>
            <div class="timeline-info">
              <div class="timeline-title">Llegada y traslado al alojamiento</div>
              <div class="timeline-desc">Check-in y primer paseo de reconocimiento por el barrio.</div>
            </div>
          </label>
          <label class="timeline-item">
            <input type="checkbox" class="timeline-check" data-activity-id="d1-2">
            <span class="timeline-time tabular">20:30</span>
            <div class="timeline-info">
              <div class="timeline-title">Cena de bienvenida</div>
              <div class="timeline-desc">Añade aquí tu restaurante favorito editando este archivo HTML.</div>
            </div>
          </label>
        </div>
      </article>
    </section>

    <section class="trip-tab-panel" data-panel="logistics">
      <div class="info-grid">
        <div class="info-card">
          <div class="info-card-kicker">Transporte</div>
          <h3>Vuelo / Tren</h3>
          <p>Añade los horarios y terminal en este bloque.</p>
          <button type="button" class="code-pill" data-copy="PENDIENTE">Localizador: PENDIENTE</button>
        </div>
        <div class="info-card">
          <div class="info-card-kicker">Alojamiento</div>
          <h3>Hotel / Apartamento</h3>
          <p>Dirección y horarios de entrada y salida.</p>
          <button type="button" class="code-pill" data-copy="SIN-RESERVA">Reserva: SIN-RESERVA</button>
        </div>
      </div>
    </section>

    <section class="trip-tab-panel" data-panel="restaurants">
      <div class="card-panel" style="margin-bottom:16px;">
        <div class="restaurant-map-header">
          <div>
            <h2 style="margin:0;font-size:16px;">Mapa de restaurantes</h2>
            <p class="restaurant-hint" id="restaurant-map-hint">Elige un país para centrar el mapa o toca en él para fijar un punto exacto.</p>
          </div>
          <div class="restaurant-country-filters" id="restaurant-country-filters"></div>
        </div>

        <div class="restaurant-map" id="restaurant-map" aria-label="Mapa interactivo de restaurantes"></div>
      </div>

      <div class="card-panel">
        <h2 style="margin:0 0 12px;font-size:16px;">Añadir restaurante</h2>
        <form class="restaurant-form-grid" id="restaurant-form">
          <select id="restaurant-country" aria-label="País del mapa">
            <option value="AT">Austria (Viena)</option>
            <option value="HU">Hungría (Budapest)</option>
            <option value="SK">Eslovaquia (Bratislava)</option>
            <option value="ES">España</option>
            <option value="FR">Francia</option>
            <option value="IT">Italia</option>
            <option value="DE">Alemania</option>
            <option value="CZ">República Checa</option>
            <option value="GB">Reino Unido</option>
            <option value="PT">Portugal</option>
            <option value="JP">Japón</option>
            <option value="US">Estados Unidos</option>
          </select>
          <input type="text" id="restaurant-name" placeholder="Nombre (ej. Figlmüller, Mazel Tov)" required>
          <input type="text" id="restaurant-address" placeholder="Dirección o barrio (opcional si marcas en mapa)">
          <input type="text" id="restaurant-note" placeholder="Nota (ej. Schnitzel, reservar)">
          <button class="btn btn-primary" type="submit" id="restaurant-submit-btn">Añadir al mapa</button>
        </form>

        <div class="restaurant-pin-status" id="restaurant-pin-status" hidden>
          <span id="restaurant-pin-text"></span>
          <button type="button" class="restaurant-pin-clear" id="restaurant-pin-clear">Quitar punto</button>
        </div>

        <ul class="expense-list" id="restaurant-list"></ul>
      </div>
    </section>

    <section class="trip-tab-panel" data-panel="expenses">
      <div class="expense-summary-grid tabular">
        <div class="expense-kpi">
          <div class="expense-kpi-label">Gasto total real</div>
          <div class="expense-kpi-value" id="expense-total">0,00 €</div>
          <div class="expense-kpi-sub" id="expense-breakdown"></div>
        </div>
        <div class="expense-kpi">
          <div class="expense-kpi-label">Presupuesto (<span id="expense-base-symbol">€</span>)</div>
          <div class="expense-budget-inline">
            <input type="number" id="expense-budget-input" min="0" step="10" placeholder="Ej. 1000" aria-label="Presupuesto del viaje">
          </div>
        </div>
        <div class="expense-kpi">
          <div class="expense-kpi-label">Restante</div>
          <div class="expense-kpi-value" id="expense-remaining">—</div>
        </div>
      </div>

      <div class="card-panel" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 style="margin:0;font-size:16px;">Estado del presupuesto</h2>
          <span class="meta-chip tabular" id="expense-progress-pct">Sin límite</span>
        </div>
        <div class="progress-bar-track">
          <div class="progress-bar-fill" id="expense-progress-bar" style="width:0%;"></div>
        </div>
        <div class="expense-cat-chips tabular" id="expense-categories"></div>
      </div>

      <div class="card-panel" style="margin-bottom:16px;">
        <h2 style="margin:0 0 12px;font-size:16px;">Registrar gasto</h2>
        <form class="expense-form-grid" id="expense-form">
          <input type="text" id="expense-title" placeholder="Concepto (ej. Tren Viena–Budapest)" required>
          <input type="number" id="expense-amount" step="0.01" min="0.01" placeholder="Importe" required>
          <select id="expense-currency" aria-label="Divisa">
            <option value="EUR">EUR (€)</option>
            <option value="HUF">HUF (Ft)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
          </select>
          <select id="expense-category" aria-label="Categoría">
            <option value="Comida">Comida</option>
            <option value="Transporte">Transporte</option>
            <option value="Alojamiento">Alojamiento</option>
            <option value="Actividades">Actividades</option>
            <option value="Compras">Compras</option>
            <option value="Otros">Otros</option>
          </select>
          <button class="btn btn-primary" type="submit">Añadir</button>
        </form>

        <ul class="expense-list tabular" id="expense-list"></ul>
      </div>

      <div class="card-panel">
        <div class="debt-card-header">
          <div>
            <h2 style="margin:0;font-size:16px;">Deudas con compañeros</h2>
            <p style="margin:2px 0 0;font-size:12.5px;color:var(--text-secondary);">Marca la casilla al saldar una deuda para tacharla y habilitar su borrado.</p>
          </div>
          <div class="debt-summary-chips tabular" id="debt-summary-chips"></div>
        </div>

        <div class="debt-balance-grid tabular" id="debt-net-balances"></div>

        <form class="debt-form-grid" id="debt-form">
          <select id="debt-type" aria-label="Tipo de deuda">
            <option value="owed_to_me">Me debe</option>
            <option value="i_owe">Le debo</option>
          </select>
          <input type="text" id="debt-person" list="debt-people-list" placeholder="Compañero" required>
          <datalist id="debt-people-list"></datalist>
          <input type="text" id="debt-concept" placeholder="Concepto (ej. Cena, entradas...)" required>
          <input type="number" id="debt-amount" step="0.01" min="0.01" placeholder="Importe" required>
          <select id="debt-currency" aria-label="Divisa de la deuda">
            <option value="EUR">EUR (€)</option>
            <option value="HUF">HUF (Ft)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
          </select>
          <button class="btn btn-primary" type="submit">Añadir</button>
        </form>

        <ul class="expense-list tabular" id="debt-list"></ul>
      </div>
    </section>

    <section class="trip-tab-panel" data-panel="packing">
      <div class="card-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 style="margin:0;font-size:17px;">Equipaje para ${escapeHTML(trip.destination)}</h2>
          <span class="meta-chip tabular" id="trip-packing-progress">0%</span>
        </div>
        <div class="progress-bar-track"><div class="progress-bar-fill" id="trip-packing-bar" style="width:0%;"></div></div>
        <ul class="checklist" id="trip-packing-list" data-default-items="Documentación y pasaporte|Cargador y batería externa|Calzado cómodo|Ropa adecuada al clima"></ul>
        <form class="inline-add-form" id="trip-packing-form">
          <input type="text" id="trip-packing-input" placeholder="Añadir artículo..." required>
          <button class="btn btn-primary" type="submit">Añadir</button>
        </form>
      </div>
    </section>

    <section class="trip-tab-panel" data-panel="notes">
      <div class="card-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="margin:0;font-size:17px;">Notas personales</h2>
          <span class="meta-chip" id="notes-status">Guardado</span>
        </div>
        <textarea id="trip-notes" class="notes-textarea" placeholder="Anota recomendaciones, direcciones o recordatorios para ${escapeHTML(trip.destination)}..."></textarea>
      </div>
    </section>
  </main>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <script src="../assets/trip-template.js"></script>
</body>
</html>`;
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openCustomTripModal(tripId) {
    const trip = state.trips.find((t) => t.id === tripId);
    if (!trip) return;

    const modal = document.getElementById('modal-custom-trip');
    const title = document.getElementById('custom-trip-title');
    const body = document.getElementById('custom-trip-body');
    const footer = document.getElementById('custom-trip-footer');

    const filenameOnly = trip.file.split('/').pop() || `${trip.id}.html`;
    title.textContent = `${trip.destination}, ${trip.country}`;
    body.innerHTML = `
      <p style="margin:0;color:var(--text-secondary);font-size:14px;">
        Este viaje está configurado para abrir <code>${escapeHTML(trip.file)}</code>. Puedes descargar su archivo HTML ya maquetado con el diseño de Atlas y colocarlo en la carpeta <code>viajes/</code>.
      </p>
      <div class="info-card" style="padding:14px 16px;">
        <div class="info-card-kicker">Resumen del viaje</div>
        <p><strong>Fechas:</strong> ${formatDateRange(trip.startDate, trip.endDate)} (${getTripDuration(trip.startDate, trip.endDate)} días)</p>
        ${trip.budget ? `<p><strong>Presupuesto:</strong> ${escapeHTML(trip.budget)}</p>` : ''}
        ${trip.tag ? `<p><strong>Etiqueta:</strong> ${escapeHTML(trip.tag)}</p>` : ''}
      </div>
      <button type="button" class="btn btn-primary btn-block" id="btn-download-trip-html">
        Descargar ${escapeHTML(filenameOnly)} listo para /viajes/
      </button>
      <button type="button" class="btn btn-secondary btn-block" id="btn-mark-html-ready">
        Ya lo he colocado en /viajes/ (activar enlace directo)
      </button>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-danger" id="btn-delete-custom-trip">Eliminar viaje</button>
      <button type="button" class="btn btn-secondary" id="btn-close-custom-footer">Cerrar</button>
    `;

    modal.classList.add('open');

    document.getElementById('btn-download-trip-html')?.addEventListener('click', () => {
      downloadFile(filenameOnly, buildStandaloneTripHTML(trip), 'text/html;charset=utf-8');
      showToast(`Archivo ${filenameOnly} descargado`);
    });

    document.getElementById('btn-mark-html-ready')?.addEventListener('click', () => {
      trip.hasHtmlFile = true;
      saveTrips();
      modal.classList.remove('open');
      renderTrips();
      showToast('Enlace directo activado');
    });

    document.getElementById('btn-delete-custom-trip')?.addEventListener('click', () => {
      state.trips = state.trips.filter((t) => t.id !== trip.id);
      saveTrips();
      modal.classList.remove('open');
      renderTrips();
      renderCalendar();
      showToast('Viaje eliminado');
    });

    document.getElementById('btn-close-custom-footer')?.addEventListener('click', () => {
      modal.classList.remove('open');
    });
  }

  /* ------------------------------------------------------------------------
     AJUSTES Y COPIAS DE SEGURIDAD
     ------------------------------------------------------------------------ */

  function syncSettingsUI() {
    const userInput = document.getElementById('setting-username');
    const themeSelect = document.getElementById('setting-theme');
    const currencySelect = document.getElementById('setting-currency');

    if (userInput) userInput.value = state.settings.username || '';
    if (themeSelect) themeSelect.value = state.settings.theme || 'auto';
    if (currencySelect) currencySelect.value = state.settings.currency || '€';

    updateNetworkAndPWAStatus();
  }

  /* ------------------------------------------------------------------------
     EVENTOS E INICIALIZACIÓN
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Navegación (Sidebar + Tab Bar móvil)
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Filtros de viajes
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeFilter = btn.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        renderTrips();
      });
    });

    // Búsqueda
    document.getElementById('trip-search')?.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderTrips();
    });

    // Botones de abrir modal "Nuevo viaje"
    ['btn-new-trip-sidebar', 'btn-new-trip-header', 'btn-new-trip-mobile'].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', () => openNewTripModal());
    });

    // Cierre de modales
    document.getElementById('btn-close-modal')?.addEventListener('click', closeNewTripModal);
    document.getElementById('btn-cancel-modal')?.addEventListener('click', closeNewTripModal);
    document.getElementById('btn-close-custom')?.addEventListener('click', () => {
      document.getElementById('modal-custom-trip')?.classList.remove('open');
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    // Autogenerar ruta viajes/destino.html al escribir el destino
    document.getElementById('trip-destination')?.addEventListener('input', (e) => {
      const fileInput = document.getElementById('trip-file');
      if (fileInput) {
        const slug = slugify(e.target.value);
        fileInput.value = `viajes/${slug}.html`;
      }
    });

    // Selector de portada
    document.querySelectorAll('#cover-swatches .swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedCover = btn.dataset.cover;
        updateSwatchSelection();
      });
    });

    // Subida de fotografía local
    document.getElementById('trip-photo')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) {
        state.uploadedImageData = '';
        return;
      }
      state.uploadedImageData = await compressUploadedImage(file);
      if (state.uploadedImageData) showToast('Fotografía cargada');
    });

    // Guardar nuevo viaje
    document.getElementById('form-new-trip')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const destination = document.getElementById('trip-destination').value.trim();
      const country = document.getElementById('trip-country').value.trim();
      const startDate = document.getElementById('trip-start').value;
      const endDate = document.getElementById('trip-end').value;
      const tag = document.getElementById('trip-tag').value.trim();
      let budget = document.getElementById('trip-budget').value.trim();
      let file = document.getElementById('trip-file').value.trim();
      const hasHtmlFile = document.getElementById('trip-has-file').checked;

      if (!destination || !country || !startDate || !endDate) return;

      if (endDate < startDate) {
        showToast('La fecha de regreso debe ser posterior al inicio');
        return;
      }

      if (budget && /^\d+([.,]\d+)?$/.test(budget)) {
        budget = `${budget} ${state.settings.currency}`;
      }

      if (!file.startsWith('./') && !file.startsWith('../')) {
        file = `./${file}`;
      }

      const newTrip = {
        id: `${slugify(destination)}-${Date.now().toString(36).slice(-4)}`,
        destination,
        country,
        startDate,
        endDate,
        tag: tag || 'Viaje personal',
        budget,
        transport: '',
        coverClass: state.selectedCover,
        coverImage: state.uploadedImageData,
        file,
        hasHtmlFile
      };

      state.trips.push(newTrip);
      saveTrips();
      closeNewTripModal();
      renderTrips();
      if (state.activeView === 'calendar') renderCalendar();
      if (state.activeView === 'summary') renderSummary();
      showToast(`${destination} añadido a tus viajes`);
    });

    // Controles del calendario
    document.getElementById('cal-prev')?.addEventListener('click', () => {
      state.calendarDate.setMonth(state.calendarDate.getMonth() - 1);
      renderCalendar();
    });

    document.getElementById('cal-next')?.addEventListener('click', () => {
      state.calendarDate.setMonth(state.calendarDate.getMonth() + 1);
      renderCalendar();
    });

    document.getElementById('cal-today')?.addEventListener('click', () => {
      const today = getTodayMidnight();
      state.calendarDate = new Date(today.getFullYear(), today.getMonth(), 1);
      state.selectedDayKey = toISODate(today);
      renderCalendar();
    });

    // Lista universal de equipaje
    document.getElementById('global-packing-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('global-packing-input');
      const text = input.value.trim();
      if (!text) return;
      state.packing.push({ id: `p-${Date.now()}`, text, done: false });
      savePacking();
      input.value = '';
      renderGlobalPacking();
    });

    document.getElementById('btn-reset-packing')?.addEventListener('click', () => {
      state.packing.forEach((p) => (p.done = false));
      savePacking();
      renderGlobalPacking();
      showToast('Lista reiniciada');
    });

    // Ajustes
    document.getElementById('setting-username')?.addEventListener('input', (e) => {
      state.settings.username = e.target.value.trim();
      saveSettings();
      renderGreeting();
    });

    document.getElementById('setting-theme')?.addEventListener('change', (e) => {
      state.settings.theme = e.target.value;
      saveSettings();
      applyTheme();
      showToast('Apariencia actualizada');
    });

    document.getElementById('setting-currency')?.addEventListener('change', (e) => {
      state.settings.currency = e.target.value;
      saveSettings();
    });

    // Exportar / Importar JSON
    document.getElementById('btn-export-data')?.addEventListener('click', () => {
      const tripDetails = collectTripDetails();
      const payload = {
        app: 'Atlas',
        version: 2,
        exportedAt: new Date().toISOString(),
        trips: state.trips,
        settings: state.settings,
        packing: state.packing,
        tripDetails
      };
      const filename = `atlas-backup-${toISODate(new Date())}.json`;
      downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json');

      const tripCount = Object.keys(tripDetails).length;
      showToast(
        tripCount > 0
          ? `Copia descargada (${tripCount} ${tripCount === 1 ? 'viaje' : 'viajes'} con sus datos)`
          : 'Copia de seguridad descargada'
      );
    });

    document.getElementById('input-import-data')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('JSON inválido');
          }

          const hasSettings =
            data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings);
          const hasTripDetails =
            data.tripDetails && typeof data.tripDetails === 'object' && !Array.isArray(data.tripDetails);

          if (
            !Array.isArray(data.trips) &&
            !hasSettings &&
            !Array.isArray(data.packing) &&
            !hasTripDetails
          ) {
            showToast('El archivo no contiene datos de Atlas');
            return;
          }

          if (Array.isArray(data.trips)) {
            state.trips = data.trips;
            saveTrips();
          }
          if (hasSettings) {
            state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
            saveSettings();
          }
          if (Array.isArray(data.packing)) {
            state.packing = data.packing;
            savePacking();
          }

          const restoredTrips = restoreTripDetails(data.tripDetails);

          applyTheme();
          renderTrips();
          if (state.activeView === 'calendar') renderCalendar();
          if (state.activeView === 'summary') renderSummary();
          syncSettingsUI();

          showToast(
            restoredTrips > 0
              ? `Copia restaurada (${restoredTrips} ${restoredTrips === 1 ? 'viaje' : 'viajes'} con sus datos)`
              : 'Copia restaurada (sin detalles de viaje en el archivo)'
          );
        } catch {
          showToast('Archivo JSON no válido');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btn-reset-defaults')?.addEventListener('click', () => {
      state.trips = [...DEFAULT_TRIPS];
      saveTrips();
      renderTrips();
      showToast('Viajes de ejemplo restaurados');
    });

    // Botones de actualización de caché y PWA
    document.getElementById('btn-apply-update')?.addEventListener('click', () => {
      if (waitingWorker) {
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      } else {
        window.location.reload();
      }
    });

    document.getElementById('btn-dismiss-update')?.addEventListener('click', hideUpdateBanner);

    document.getElementById('btn-force-update')?.addEventListener('click', (e) => {
      forceRefreshAppCache(e.currentTarget);
    });

    // Cambios de red y tema del sistema
    window.addEventListener('online', updateNetworkAndPWAStatus);
    window.addEventListener('offline', updateNetworkAndPWAStatus);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  }

  function init() {
    loadData();
    applyTheme();
    bindEvents();
    renderTrips();
    updateNetworkAndPWAStatus();
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);
})();