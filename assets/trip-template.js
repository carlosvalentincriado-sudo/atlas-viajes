/* ==========================================================================
   ATLAS — INTERACTIVIDAD PARA PÁGINAS INDIVIDUALES DE VIAJE (viajes/*.html)
   ========================================================================== */

(() => {
  'use strict';

  const tripId = document.body.dataset.tripId || 'trip';
  const STORAGE_KEY = `atlas_trip_detail_${tripId}_v1`;

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function loadTripState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveTripState(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  function applyTheme() {
    try {
      const saved = JSON.parse(localStorage.getItem('atlas_settings_v1') || '{}');
      const pref = saved.theme || 'auto';
      const isDark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      const meta = document.getElementById('theme-color-meta');
      if (meta) meta.setAttribute('content', isDark ? '#0A0A0C' : '#F5F5F7');
    } catch {}
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    const tripState = loadTripState();

    // 1. Pestañas segmentadas (Itinerario, Logística, Equipaje, Notas)
    document.querySelectorAll('[data-trip-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tripTab;
        document.querySelectorAll('[data-trip-tab]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        document.querySelectorAll('.trip-tab-panel').forEach((panel) =>
          panel.classList.toggle('active', panel.dataset.panel === target)
        );
      });
    });

    // 2. Actividades del itinerario marcables con persistencia
    tripState.activities = tripState.activities || {};
    document.querySelectorAll('[data-activity-id]').forEach((checkbox) => {
      const id = checkbox.dataset.activityId;
      const row = checkbox.closest('.timeline-item');
      if (tripState.activities[id]) {
        checkbox.checked = true;
        row?.classList.add('done');
      }

      checkbox.addEventListener('change', () => {
        tripState.activities[id] = checkbox.checked;
        row?.classList.toggle('done', checkbox.checked);
        saveTripState(tripState);
      });
    });

    // 3. Copiar localizadores o direcciones
    document.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const text = btn.dataset.copy;
        try {
          await navigator.clipboard.writeText(text);
          showToast(`Copiado: ${text}`);
        } catch {
          showToast(text);
        }
      });
    });

    // 4. Checklist de equipaje específica del viaje
    const packingListEl = document.getElementById('trip-packing-list');
    const packingForm = document.getElementById('trip-packing-form');
    const packingInput = document.getElementById('trip-packing-input');
    const progressText = document.getElementById('trip-packing-progress');
    const progressBar = document.getElementById('trip-packing-bar');

    if (packingListEl) {
      if (!Array.isArray(tripState.packing)) {
        const defaults = (packingListEl.dataset.defaultItems || '')
          .split('|')
          .filter(Boolean)
          .map((text, idx) => ({ id: `i-${idx}`, text, done: false }));
        tripState.packing = defaults;
        saveTripState(tripState);
      }

      const renderPacking = () => {
        const items = tripState.packing;
        const doneCount = items.filter((i) => i.done).length;
        const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;

        if (progressText) progressText.textContent = `${pct}%`;
        if (progressBar) progressBar.style.width = `${pct}%`;

        packingListEl.innerHTML = items
          .map(
            (item) => `
            <li class="checklist-item ${item.done ? 'done' : ''}">
              <input type="checkbox" ${item.done ? 'checked' : ''} data-tp-toggle="${escapeHTML(item.id)}">
              <span>${escapeHTML(item.text)}</span>
              <button type="button" class="checklist-del" data-tp-del="${escapeHTML(item.id)}" aria-label="Eliminar">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </li>
          `
          )
          .join('');

        packingListEl.querySelectorAll('[data-tp-toggle]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const item = tripState.packing.find((i) => i.id === cb.dataset.tpToggle);
            if (item) {
              item.done = cb.checked;
              saveTripState(tripState);
              renderPacking();
            }
          });
        });

        packingListEl.querySelectorAll('[data-tp-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            tripState.packing = tripState.packing.filter((i) => i.id !== btn.dataset.tpDel);
            saveTripState(tripState);
            renderPacking();
          });
        });
      };

      renderPacking();

      packingForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = packingInput.value.trim();
        if (!text) return;
        tripState.packing.push({ id: `i-${Date.now()}`, text, done: false });
        saveTripState(tripState);
        packingInput.value = '';
        renderPacking();
      });
    }

    // 5. Notas personales con autoguardado
    const notesEl = document.getElementById('trip-notes');
    const notesStatus = document.getElementById('notes-status');
    if (notesEl) {
      if (typeof tripState.notes === 'string') {
        notesEl.value = tripState.notes;
      }
      let saveTimeout = null;
      notesEl.addEventListener('input', () => {
        if (notesStatus) notesStatus.textContent = 'Guardando...';
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
          tripState.notes = notesEl.value;
          saveTripState(tripState);
          if (notesStatus) notesStatus.textContent = 'Guardado';
        }, 350);
      });
    }

    // 6. Botón compartir (nativo en iPhone)
    document.getElementById('btn-share-trip')?.addEventListener('click', async () => {
      const shareData = {
        title: document.title,
        text: `Itinerario y detalles de mi viaje: ${document.title}`,
        url: window.location.href
      };
      if (navigator.share) {
        try {
          await navigator.share(shareData);
        } catch {}
      } else {
        try {
          await navigator.clipboard.writeText(window.location.href);
          showToast('Enlace del viaje copiado');
        } catch {
          showToast('Enlace listo para compartir');
        }
      }
    });
  });
})();