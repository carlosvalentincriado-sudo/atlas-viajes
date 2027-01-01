/* ==========================================================================
   ATLAS — INTERACTIVIDAD PARA PÁGINAS INDIVIDUALES DE VIAJE (viajes/*.html)
   ========================================================================== */

(() => {
  'use strict';

  const tripId = document.body.dataset.tripId || 'trip';
  const isSharedStandalone = document.documentElement.dataset.sharedStandalone === 'true';
  const sharedSeed =
    window.__ATLAS_SHARED_SEED__ && typeof window.__ATLAS_SHARED_SEED__ === 'object'
      ? window.__ATLAS_SHARED_SEED__
      : null;

  const STORAGE_KEY = isSharedStandalone
    ? `atlas_shared_trip_${tripId}_${sharedSeed?.seedId || 'copy'}_v1`
    : `atlas_trip_detail_${tripId}_v1`;

  const FX_STORAGE_KEY = 'atlas_fx_rates_v1';

  const THEME_META_COLORS = {
    light: '#F5F5F7',
    dark: '#0A0A0C',
    cartoon: '#FFF8E7',
    pixel: '#1A1C2C',
    journal: '#F4EDE0',
    cyber: '#090B1A'
  };

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function cloneSharedSeed(seed) {
    const initial = {};
    if (Array.isArray(seed.restaurants)) {
      initial.restaurants = seed.restaurants.map((r) => ({ ...r }));
    }
    if (seed.activities && typeof seed.activities === 'object') {
      initial.activities = { ...seed.activities };
    }
    if (seed.dayAlternatives && typeof seed.dayAlternatives === 'object') {
      initial.dayAlternatives = { ...seed.dayAlternatives };
    }
    initial._seededFrom = seed.seedId || true;
    return initial;
  }

  function saveTripState(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {}
  }

  function loadTripState() {
    let stored = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch {}

    if (stored && typeof stored === 'object') {
      return stored;
    }

    if (isSharedStandalone && sharedSeed) {
      const initial = cloneSharedSeed(sharedSeed);
      saveTripState(initial);
      return initial;
    }

    return {};
  }

  function applyTheme() {
    try {
      const saved = JSON.parse(localStorage.getItem('atlas_settings_v1') || '{}');
      const pref = saved.theme || 'auto';
      const theme =
        pref !== 'auto' && THEME_META_COLORS[pref]
          ? pref
          : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

      document.documentElement.setAttribute('data-theme', theme);
      const meta = document.getElementById('theme-color-meta');
      if (meta) meta.setAttribute('content', THEME_META_COLORS[theme] || '#F5F5F7');
    } catch {}
  }

  applyTheme();
  window.addEventListener('pageshow', applyTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    const tripState = loadTripState();

    // 1. Pestañas segmentadas con delegación (soporta pestañas dinámicas como Mapa y Tiempo)
    const switchTripTab = (target) => {
      if (!target) return;
      document.querySelectorAll('[data-trip-tab]').forEach((b) =>
        b.classList.toggle('active', b.dataset.tripTab === target)
      );
      document.querySelectorAll('.trip-tab-panel').forEach((panel) =>
        panel.classList.toggle('active', panel.dataset.panel === target)
      );
      window.dispatchEvent(new CustomEvent('atlas:tab-changed', { detail: { tab: target } }));
    };

    window.__ATLAS_SWITCH_TAB__ = switchTripTab;

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-trip-tab]');
      if (!btn) return;
      switchTripTab(btn.dataset.tripTab);
    });

    // 1.5 Selector de alternativas por día (ej. Día 30: Opción A / Opción B)
    tripState.dayAlternatives = tripState.dayAlternatives || {};
    document.querySelectorAll('.day-alt-switcher[data-alt-group]').forEach((switcher) => {
      const group = switcher.dataset.altGroup;
      const buttons = switcher.querySelectorAll('[data-alt-target]');
      const panels = document.querySelectorAll(`.day-alt-panel[data-alt-group="${group}"]`);

      const activateAlt = (target) => {
        buttons.forEach((b) => b.classList.toggle('active', b.dataset.altTarget === target));
        panels.forEach((p) => p.classList.toggle('active', p.dataset.altPanel === target));
      };

      if (tripState.dayAlternatives[group]) {
        activateAlt(tripState.dayAlternatives[group]);
      }

      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.altTarget;
          activateAlt(target);
          tripState.dayAlternatives[group] = target;
          saveTripState(tripState);
        });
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

    // 5.5 Control de gastos, deudas y balance neto por viaje (con tipos de cambio actualizables)
    const expenseForm = document.getElementById('expense-form');
    const expenseListEl = document.getElementById('expense-list');
    const expenseTotalEl = document.getElementById('expense-total');
    const expenseBreakdownEl = document.getElementById('expense-breakdown');
    const expenseRemainingEl = document.getElementById('expense-remaining');
    const expenseBudgetInput = document.getElementById('expense-budget-input');
    const expenseBaseSymbolEl = document.getElementById('expense-base-symbol');
    const expensePctEl = document.getElementById('expense-progress-pct');
    const expenseBarEl = document.getElementById('expense-progress-bar');
    const expenseCatsEl = document.getElementById('expense-categories');

    const debtForm = document.getElementById('debt-form');
    const debtListEl = document.getElementById('debt-list');
    const debtBalancesEl = document.getElementById('debt-net-balances');
    const debtSummaryChipsEl = document.getElementById('debt-summary-chips');
    const debtPeopleListEl = document.getElementById('debt-people-list');

    if (expenseForm && expenseListEl) {
      const DEFAULT_FROM_EUR = {
        EUR: 1,
        HUF: 400,
        USD: 1.08,
        GBP: 0.85,
        CZK: 25.2,
        PLN: 4.3,
        CHF: 0.94,
        JPY: 162,
        SEK: 11.4,
        NOK: 11.7,
        DKK: 7.46,
        RON: 4.97,
        TRY: 37.5,
        MXN: 21.5,
        CAD: 1.5,
        AUD: 1.65
      };

      const SYMBOLS = {
        EUR: '€',
        HUF: 'Ft',
        USD: '$',
        GBP: '£',
        CZK: 'Kč',
        PLN: 'zł',
        CHF: 'Fr',
        JPY: '¥',
        SEK: 'kr',
        NOK: 'kr',
        DKK: 'kr',
        RON: 'lei',
        TRY: '₺',
        MXN: '$',
        CAD: '$',
        AUD: '$'
      };

      const SYMBOL_TO_CODE = { '€': 'EUR', '$': 'USD', '£': 'GBP' };

      const getRatesFromEur = () => {
        try {
          const cached = JSON.parse(localStorage.getItem(FX_STORAGE_KEY) || 'null');
          if (cached && cached.rates && typeof cached.rates === 'object') {
            return { ...DEFAULT_FROM_EUR, ...cached.rates, EUR: 1 };
          }
        } catch {}
        return { ...DEFAULT_FROM_EUR };
      };

      let baseCode = 'EUR';
      try {
        const appSettings = JSON.parse(localStorage.getItem('atlas_settings_v1') || '{}');
        baseCode = SYMBOL_TO_CODE[appSettings.currency] || 'EUR';
      } catch {}

      const baseSymbol = SYMBOLS[baseCode] || '€';
      if (expenseBaseSymbolEl) expenseBaseSymbolEl.textContent = baseSymbol;

      if (!Array.isArray(tripState.expenses)) tripState.expenses = [];
      if (!Array.isArray(tripState.debts)) tripState.debts = [];
      if (typeof tripState.budget !== 'number') tripState.budget = 0;
      if (expenseBudgetInput && tripState.budget > 0) {
        expenseBudgetInput.value = tripState.budget;
      }

      const toBaseCurrency = (amount, fromCode) => {
        const rates = getRatesFromEur();
        const fromRate = Number(rates[fromCode]) || 1;
        const baseRate = Number(rates[baseCode]) || 1;
        return (amount / fromRate) * baseRate;
      };

      const formatMoney = (amount, code) => {
        const isZeroDecimals = code === 'HUF' || code === 'JPY';
        const formatted = amount.toLocaleString('es-ES', {
          minimumFractionDigits: isZeroDecimals ? 0 : 2,
          maximumFractionDigits: isZeroDecimals ? 0 : 2
        });
        return `${formatted} ${SYMBOLS[code] || code}`;
      };

      const formatSignedMoney = (amount, code) => {
        const sign = amount > 0 ? '+' : '';
        return `${sign}${formatMoney(amount, code)}`;
      };

      const renderExpenses = () => {
        const items = tripState.expenses;
        let directTotalBase = 0;
        const byCategory = {};

        items.forEach((exp) => {
          const converted = toBaseCurrency(exp.amount, exp.currency);
          directTotalBase += converted;
          byCategory[exp.category] = (byCategory[exp.category] || 0) + converted;
        });

        let debtAdjustmentBase = 0;
        tripState.debts.forEach((debt) => {
          const converted = toBaseCurrency(debt.amount, debt.currency);
          debtAdjustmentBase += debt.type === 'i_owe' ? converted : -converted;
        });

        const totalBase = directTotalBase + debtAdjustmentBase;

        if (expenseTotalEl) expenseTotalEl.textContent = formatMoney(totalBase, baseCode);

        if (expenseBreakdownEl) {
          expenseBreakdownEl.textContent = tripState.debts.length
            ? `Directos: ${formatMoney(directTotalBase, baseCode)} · Deudas: ${formatSignedMoney(debtAdjustmentBase, baseCode)}`
            : '';
        }

        const budget = Number(tripState.budget) || 0;
        if (budget > 0) {
          const remaining = budget - totalBase;
          const pct = Math.max(0, Math.round((totalBase / budget) * 100));

          if (expenseRemainingEl) {
            expenseRemainingEl.textContent = formatMoney(remaining, baseCode);
            expenseRemainingEl.classList.toggle('danger', remaining < 0);
            expenseRemainingEl.classList.toggle('ok', remaining >= 0);
          }
          if (expensePctEl) expensePctEl.textContent = `${pct}%`;
          if (expenseBarEl) {
            expenseBarEl.style.width = `${Math.min(100, pct)}%`;
            expenseBarEl.classList.toggle('over-budget', remaining < 0);
          }
        } else {
          if (expenseRemainingEl) {
            expenseRemainingEl.textContent = '—';
            expenseRemainingEl.classList.remove('danger', 'ok');
          }
          if (expensePctEl) expensePctEl.textContent = 'Sin límite';
          if (expenseBarEl) {
            expenseBarEl.style.width = '0%';
            expenseBarEl.classList.remove('over-budget');
          }
        }

        if (expenseCatsEl) {
          const catEntries = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
          expenseCatsEl.innerHTML = catEntries.length
            ? catEntries
                .map(
                  ([cat, sum]) =>
                    `<span class="expense-cat-chip">${escapeHTML(cat)}<strong>${formatMoney(sum, baseCode)}</strong></span>`
                )
                .join('')
            : '<span style="font-size:12.5px;color:var(--text-tertiary);">Añade gastos para ver el desglose por categoría.</span>';
        }

        if (!items.length) {
          expenseListEl.innerHTML = '<li class="expense-empty">Todavía no has registrado ningún gasto en este viaje.</li>';
          return;
        }

        expenseListEl.innerHTML = items
          .map((exp) => {
            const converted = toBaseCurrency(exp.amount, exp.currency);
            const showConverted = exp.currency !== baseCode;
            return `
              <li class="expense-row">
                <div class="expense-row-main">
                  <div class="expense-row-title">${escapeHTML(exp.title)}</div>
                  <div class="expense-row-meta">${escapeHTML(exp.category)} · ${escapeHTML(exp.date)}</div>
                </div>
                <div class="expense-row-right">
                  <div class="expense-row-amount">
                    ${formatMoney(exp.amount, exp.currency)}
                    ${showConverted ? `<span class="expense-sub-amount">≈ ${formatMoney(converted, baseCode)}</span>` : ''}
                  </div>
                  <button type="button" class="checklist-del" data-exp-del="${escapeHTML(exp.id)}" aria-label="Eliminar gasto">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              </li>
            `;
          })
          .join('');

        expenseListEl.querySelectorAll('[data-exp-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            tripState.expenses = tripState.expenses.filter((e) => e.id !== btn.dataset.expDel);
            saveTripState(tripState);
            renderExpenses();
            showToast('Gasto eliminado');
          });
        });
      };

      const renderDebts = () => {
        if (!debtListEl) return;

        const debts = tripState.debts;
        let pendingOwedToMe = 0;
        let pendingIOwe = 0;
        const peopleMap = new Map();
        const uniqueNames = new Map();

        debts.forEach((d) => {
          const key = d.person.trim().toLowerCase();
          if (!uniqueNames.has(key)) uniqueNames.set(key, d.person.trim());

          if (d.settled) return;

          const converted = toBaseCurrency(d.amount, d.currency);
          if (d.type === 'owed_to_me') pendingOwedToMe += converted;
          else pendingIOwe += converted;

          const entry = peopleMap.get(key) || { name: uniqueNames.get(key), net: 0 };
          entry.net += d.type === 'owed_to_me' ? converted : -converted;
          peopleMap.set(key, entry);
        });

        if (debtPeopleListEl) {
          debtPeopleListEl.innerHTML = Array.from(uniqueNames.values())
            .map((name) => `<option value="${escapeHTML(name)}"></option>`)
            .join('');
        }

        if (debtSummaryChipsEl) {
          if (pendingOwedToMe === 0 && pendingIOwe === 0) {
            debtSummaryChipsEl.innerHTML = '<span class="debt-pill neutral">Sin deudas pendientes</span>';
          } else {
            const chips = [];
            if (pendingOwedToMe > 0) {
              chips.push(`<span class="debt-pill positive">Te deben ${formatMoney(pendingOwedToMe, baseCode)}</span>`);
            }
            if (pendingIOwe > 0) {
              chips.push(`<span class="debt-pill negative">Debes ${formatMoney(pendingIOwe, baseCode)}</span>`);
            }
            debtSummaryChipsEl.innerHTML = chips.join('');
          }
        }

        if (debtBalancesEl) {
          const balances = Array.from(peopleMap.values()).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
          if (!balances.length) {
            debtBalancesEl.style.display = 'none';
            debtBalancesEl.innerHTML = '';
          } else {
            debtBalancesEl.style.display = 'grid';
            debtBalancesEl.innerHTML = balances
              .map((person) => {
                const isZero = Math.abs(person.net) < 0.005;
                const isPositive = person.net > 0;
                const statusLabel = isZero ? 'En paz' : isPositive ? 'Te debe (neto)' : 'Le debes (neto)';
                const amountClass = isZero ? '' : isPositive ? 'positive' : 'negative';
                const displayAmount = isZero
                  ? formatMoney(0, baseCode)
                  : `${isPositive ? '+' : '-'}${formatMoney(Math.abs(person.net), baseCode)}`;

                return `
                  <div class="debt-balance-card">
                    <div>
                      <div class="debt-balance-name">${escapeHTML(person.name)}</div>
                      <div class="debt-balance-status">${statusLabel}</div>
                    </div>
                    <div class="debt-balance-amount ${amountClass}">${displayAmount}</div>
                  </div>
                `;
              })
              .join('');
          }
        }

        if (!debts.length) {
          debtListEl.innerHTML = '<li class="expense-empty">No hay deudas registradas con compañeros.</li>';
          return;
        }

        const sortedDebts = [...debts].sort((a, b) => Number(a.settled) - Number(b.settled));

        debtListEl.innerHTML = sortedDebts
          .map((debt) => {
            const converted = toBaseCurrency(debt.amount, debt.currency);
            const showConverted = debt.currency !== baseCode;
            const dirClass = debt.type === 'owed_to_me' ? 'owed-to-me' : 'i-owe';
            const dirLabel = debt.type === 'owed_to_me' ? 'Te debe' : 'Le debes';

            return `
              <li class="debt-row ${debt.settled ? 'settled' : ''}">
                <input
                  type="checkbox"
                  class="debt-check"
                  ${debt.settled ? 'checked' : ''}
                  data-debt-toggle="${escapeHTML(debt.id)}"
                  aria-label="Marcar deuda con ${escapeHTML(debt.person)} como saldada"
                >
                <div class="expense-row-main">
                  <div class="expense-row-title">
                    <span class="debt-direction-tag ${dirClass}">${dirLabel}</span>${escapeHTML(debt.person)} · ${escapeHTML(debt.concept)}
                    ${debt.settled ? '<span class="debt-settled-tag">Saldada</span>' : ''}
                  </div>
                  <div class="expense-row-meta">${escapeHTML(debt.date)}</div>
                </div>
                <div class="expense-row-right">
                  <div class="expense-row-amount">
                    ${formatMoney(debt.amount, debt.currency)}
                    ${showConverted ? `<span class="expense-sub-amount">≈ ${formatMoney(converted, baseCode)}</span>` : ''}
                  </div>
                  ${
                    debt.settled
                      ? `<button type="button" class="checklist-del" data-debt-del="${escapeHTML(debt.id)}" aria-label="Eliminar deuda saldada">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>`
                      : ''
                  }
                </div>
              </li>
            `;
          })
          .join('');

        debtListEl.querySelectorAll('[data-debt-toggle]').forEach((cb) => {
          cb.addEventListener('change', () => {
            const item = tripState.debts.find((d) => d.id === cb.dataset.debtToggle);
            if (!item) return;
            item.settled = cb.checked;
            saveTripState(tripState);
            renderDebts();
            renderExpenses();
            showToast(item.settled ? 'Deuda saldada (ya puedes eliminarla)' : 'Deuda marcada como pendiente');
          });
        });

        debtListEl.querySelectorAll('[data-debt-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            tripState.debts = tripState.debts.filter((d) => d.id !== btn.dataset.debtDel);
            saveTripState(tripState);
            renderDebts();
            renderExpenses();
            showToast('Deuda eliminada');
          });
        });
      };

      expenseBudgetInput?.addEventListener('input', () => {
        const val = parseFloat(expenseBudgetInput.value);
        tripState.budget = Number.isFinite(val) && val >= 0 ? val : 0;
        saveTripState(tripState);
        renderExpenses();
      });

      expenseForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const titleInput = document.getElementById('expense-title');
        const amountInput = document.getElementById('expense-amount');
        const currencySelect = document.getElementById('expense-currency');
        const categorySelect = document.getElementById('expense-category');

        const title = titleInput.value.trim();
        const amount = parseFloat(amountInput.value);
        if (!title || !Number.isFinite(amount) || amount <= 0) return;

        const todayLabel = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

        tripState.expenses.unshift({
          id: `exp-${Date.now()}`,
          title,
          amount,
          currency: currencySelect.value,
          category: categorySelect.value,
          date: todayLabel
        });

        saveTripState(tripState);
        titleInput.value = '';
        amountInput.value = '';
        renderExpenses();
        showToast('Gasto añadido');
      });

      debtForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        const typeSelect = document.getElementById('debt-type');
        const personInput = document.getElementById('debt-person');
        const conceptInput = document.getElementById('debt-concept');
        const amountInput = document.getElementById('debt-amount');
        const currencySelect = document.getElementById('debt-currency');

        const person = personInput.value.trim();
        const concept = conceptInput.value.trim();
        const amount = parseFloat(amountInput.value);
        if (!person || !concept || !Number.isFinite(amount) || amount <= 0) return;

        const todayLabel = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

        tripState.debts.unshift({
          id: `debt-${Date.now()}`,
          type: typeSelect.value,
          person,
          concept,
          amount,
          currency: currencySelect.value,
          date: todayLabel,
          settled: false
        });

        saveTripState(tripState);
        conceptInput.value = '';
        amountInput.value = '';
        renderDebts();
        renderExpenses();
        showToast('Deuda registrada');
      });

      // Recalcular automáticamente al actualizar tipos de cambio desde el conversor
      window.addEventListener('atlas:rates-updated', () => {
        renderExpenses();
        renderDebts();
      });

      renderExpenses();
      renderDebts();
    }

    // Exponer lista de restaurantes para el mapa unificado
    window.__ATLAS_GET_RESTAURANTS__ = () =>
      Array.isArray(tripState.restaurants) ? tripState.restaurants.map((r) => ({ ...r })) : [];

    // 5.6 Pestaña de Restaurantes y mapa interactivo (Leaflet + OpenStreetMap)
    const restaurantMapEl = document.getElementById('restaurant-map');
    const restaurantForm = document.getElementById('restaurant-form');
    const restaurantListEl = document.getElementById('restaurant-list');
    const restaurantCountrySelect = document.getElementById('restaurant-country');
    const restaurantFiltersEl = document.getElementById('restaurant-country-filters');
    const restaurantPinStatusEl = document.getElementById('restaurant-pin-status');
    const restaurantPinTextEl = document.getElementById('restaurant-pin-text');
    const restaurantPinClearBtn = document.getElementById('restaurant-pin-clear');
    const restaurantSubmitBtn = document.getElementById('restaurant-submit-btn');

    if (restaurantMapEl && restaurantForm && restaurantListEl) {
      const COUNTRY_PRESETS = {
        AT: { label: 'Austria (Viena)', short: 'Viena', center: [48.2082, 16.3738], zoom: 13, query: 'Vienna, Austria' },
        SK: { label: 'Eslovaquia (Bratislava)', short: 'Bratislava', center: [48.1486, 17.1077], zoom: 13, query: 'Bratislava, Slovakia' },
        HU: { label: 'Hungría (Budapest)', short: 'Budapest', center: [47.4979, 19.0402], zoom: 13, query: 'Budapest, Hungary' },
        ES: { label: 'España', short: 'España', center: [40.4168, -3.7038], zoom: 6, query: 'Spain' },
        FR: { label: 'Francia', short: 'Francia', center: [48.8566, 2.3522], zoom: 6, query: 'France' },
        IT: { label: 'Italia', short: 'Italia', center: [41.9028, 12.4964], zoom: 6, query: 'Italy' },
        DE: { label: 'Alemania', short: 'Alemania', center: [52.52, 13.405], zoom: 6, query: 'Germany' },
        CZ: { label: 'República Checa', short: 'Chequia', center: [50.0755, 14.4378], zoom: 12, query: 'Prague, Czechia' },
        GB: { label: 'Reino Unido', short: 'Reino Unido', center: [51.5074, -0.1278], zoom: 6, query: 'United Kingdom' },
        PT: { label: 'Portugal', short: 'Portugal', center: [38.7223, -9.1393], zoom: 7, query: 'Portugal' },
        JP: { label: 'Japón', short: 'Japón', center: [35.6762, 139.6503], zoom: 6, query: 'Japan' },
        US: { label: 'Estados Unidos', short: 'EE. UU.', center: [40.7128, -74.006], zoom: 5, query: 'United States' }
      };

      if (!Array.isArray(tripState.restaurants)) tripState.restaurants = [];

      let map = null;
      let markersLayer = null;
      let draftMarker = null;
      let selectedCoords = null;
      let activeCountryFilter = 'ALL';
      const markerById = new Map();

      const clearSelectedCoords = () => {
        selectedCoords = null;
        if (draftMarker && map) {
          map.removeLayer(draftMarker);
          draftMarker = null;
        }
        if (restaurantPinStatusEl) restaurantPinStatusEl.hidden = true;
      };

      const setDraftCoords = (lat, lng) => {
        selectedCoords = { lat, lng };
        if (map && window.L) {
          if (draftMarker) {
            draftMarker.setLatLng([lat, lng]);
          } else {
            draftMarker = window.L.circleMarker([lat, lng], {
              radius: 9,
              color: '#007aff',
              fillColor: '#007aff',
              fillOpacity: 0.35,
              weight: 2.5
            }).addTo(map);
          }
        }
        if (restaurantPinStatusEl && restaurantPinTextEl) {
          restaurantPinTextEl.textContent = `Punto fijado en el mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
          restaurantPinStatusEl.hidden = false;
        }
      };

      const focusCountryOnMap = (code) => {
        if (!map) return;
        const preset = COUNTRY_PRESETS[code] || COUNTRY_PRESETS.AT;
        map.flyTo(preset.center, preset.zoom, { duration: 0.7 });
      };

      const buildExternalMapsUrl = (rest) => {
        const isApple = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
        if (isApple) {
          return `https://maps.apple.com/?ll=${rest.lat},${rest.lng}&q=${encodeURIComponent(rest.name)}`;
        }
        return `https://www.google.com/maps/search/?api=1&query=${rest.lat},${rest.lng}`;
      };

      const initMapIfNeeded = () => {
        if (map) {
          setTimeout(() => map.invalidateSize(), 120);
          return;
        }

        if (typeof window.L === 'undefined') {
          restaurantMapEl.innerHTML =
            '<div class="restaurant-map-offline">El mapa requiere conexión a internet para cargarse, pero puedes consultar tus restaurantes guardados abajo.</div>';
          return;
        }

        const initialCode = restaurantCountrySelect?.value || 'AT';
        const initialPreset = COUNTRY_PRESETS[initialCode] || COUNTRY_PRESETS.AT;

        map = window.L.map(restaurantMapEl, {
          zoomControl: true,
          scrollWheelZoom: false
        }).setView(initialPreset.center, initialPreset.zoom);

        window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19
        }).addTo(map);

        markersLayer = window.L.layerGroup().addTo(map);

        map.on('click', (e) => {
          setDraftCoords(e.latlng.lat, e.latlng.lng);
        });

        renderMapMarkers(true);
        setTimeout(() => map.invalidateSize(), 120);
      };

      const renderCountryFilters = () => {
        if (!restaurantFiltersEl) return;

        const codes = new Set(['AT', 'SK', 'HU']);
        tripState.restaurants.forEach((r) => {
          if (r.country && COUNTRY_PRESETS[r.country]) codes.add(r.country);
        });

        const buttons = [
          `<button type="button" class="restaurant-filter-btn ${activeCountryFilter === 'ALL' ? 'active' : ''}" data-country-filter="ALL">Todos</button>`,
          ...Array.from(codes).map((code) => {
            const label = COUNTRY_PRESETS[code]?.short || code;
            return `<button type="button" class="restaurant-filter-btn ${activeCountryFilter === code ? 'active' : ''}" data-country-filter="${code}">${escapeHTML(label)}</button>`;
          })
        ];

        restaurantFiltersEl.innerHTML = buttons.join('');

        restaurantFiltersEl.querySelectorAll('[data-country-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeCountryFilter = btn.dataset.countryFilter;
            if (activeCountryFilter !== 'ALL' && restaurantCountrySelect) {
              restaurantCountrySelect.value = activeCountryFilter;
            }
            renderRestaurants(true);
          });
        });
      };

      const renderMapMarkers = (shouldFitBounds = false) => {
        if (!map || !markersLayer || typeof window.L === 'undefined') return;

        markersLayer.clearLayers();
        markerById.clear();

        const visible =
          activeCountryFilter === 'ALL'
            ? tripState.restaurants
            : tripState.restaurants.filter((r) => r.country === activeCountryFilter);

        const coordsList = [];

        visible.forEach((rest) => {
          if (typeof rest.lat !== 'number' || typeof rest.lng !== 'number') return;

          const countryShort = COUNTRY_PRESETS[rest.country]?.short || rest.country;
          const popupHtml = `
            <div style="min-width:150px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
              <strong style="font-size:14px;display:block;margin-bottom:2px;">${escapeHTML(rest.name)}</strong>
              <span style="font-size:12px;color:#666;display:block;">${escapeHTML(countryShort)}${rest.address ? ' · ' + escapeHTML(rest.address) : ''}</span>
              ${rest.note ? `<div style="font-size:12px;margin-top:4px;">${escapeHTML(rest.note)}</div>` : ''}
              <a href="${buildExternalMapsUrl(rest)}" target="_blank" rel="noopener" style="display:inline-block;margin-top:6px;font-size:12px;font-weight:600;color:#007aff;text-decoration:none;">Cómo llegar →</a>
            </div>
          `;

          const marker = window.L.marker([rest.lat, rest.lng]).bindPopup(popupHtml);
          marker.addTo(markersLayer);
          markerById.set(rest.id, marker);
          coordsList.push([rest.lat, rest.lng]);
        });

        if (!shouldFitBounds) return;

        if (coordsList.length === 1) {
          map.flyTo(coordsList[0], 15, { duration: 0.6 });
        } else if (coordsList.length > 1) {
          map.fitBounds(coordsList, { padding: [36, 36], maxZoom: 15 });
        } else if (activeCountryFilter !== 'ALL') {
          focusCountryOnMap(activeCountryFilter);
        }
      };

      const renderRestaurants = (shouldFitMap = false) => {
        renderCountryFilters();
        renderMapMarkers(shouldFitMap);

        const visible =
          activeCountryFilter === 'ALL'
            ? tripState.restaurants
            : tripState.restaurants.filter((r) => r.country === activeCountryFilter);

        if (!visible.length) {
          restaurantListEl.innerHTML =
            '<li class="expense-empty">Todavía no has guardado restaurantes en esta vista. Elige un país y añade tu primero arriba.</li>';
          return;
        }

        restaurantListEl.innerHTML = visible
          .map((rest) => {
            const countryLabel = COUNTRY_PRESETS[rest.country]?.short || rest.country;
            const metaParts = [rest.address, rest.note].filter(Boolean).join(' · ');
            return `
              <li class="restaurant-row" data-rest-focus="${escapeHTML(rest.id)}">
                <div class="expense-row-main">
                  <div class="expense-row-title">
                    <span class="restaurant-country-badge">${escapeHTML(countryLabel)}</span>${escapeHTML(rest.name)}
                  </div>
                  <div class="expense-row-meta">${escapeHTML(metaParts || 'Ubicación guardada en el mapa')}</div>
                </div>
                <div class="restaurant-actions">
                  <a class="restaurant-maps-link" href="${buildExternalMapsUrl(rest)}" target="_blank" rel="noopener" data-stop-focus="true">Mapas</a>
                  <button type="button" class="checklist-del" data-rest-del="${escapeHTML(rest.id)}" aria-label="Eliminar restaurante">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              </li>
            `;
          })
          .join('');

        restaurantListEl.querySelectorAll('[data-stop-focus]').forEach((el) => {
          el.addEventListener('click', (e) => e.stopPropagation());
        });

        restaurantListEl.querySelectorAll('[data-rest-focus]').forEach((row) => {
          row.addEventListener('click', () => {
            const rest = tripState.restaurants.find((r) => r.id === row.dataset.restFocus);
            if (!rest || !map) return;
            map.flyTo([rest.lat, rest.lng], 16, { duration: 0.6 });
            const marker = markerById.get(rest.id);
            if (marker) marker.openPopup();
            restaurantMapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        });

        restaurantListEl.querySelectorAll('[data-rest-del]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            tripState.restaurants = tripState.restaurants.filter((r) => r.id !== btn.dataset.restDel);
            saveTripState(tripState);
            renderRestaurants(false);
            window.dispatchEvent(new CustomEvent('atlas:restaurants-updated'));
            showToast('Restaurante eliminado');
          });
        });
      };

      restaurantCountrySelect?.addEventListener('change', () => {
        const code = restaurantCountrySelect.value;
        clearSelectedCoords();
        if (map) focusCountryOnMap(code);
      });

      restaurantPinClearBtn?.addEventListener('click', clearSelectedCoords);

      const geocodeRestaurant = async (name, address, countryCode) => {
        const preset = COUNTRY_PRESETS[countryCode];
        const cc = countryCode.toLowerCase();
        const queries = [
          address ? `${name}, ${address}` : null,
          address || null,
          preset ? `${name}, ${preset.query}` : name
        ].filter(Boolean);

        for (const q of queries) {
          try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=${encodeURIComponent(cc)}&q=${encodeURIComponent(q)}`;
            const res = await fetch(url, { headers: { Accept: 'application/json' } });
            if (!res.ok) continue;
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
              return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
            }
          } catch {
            return null;
          }
        }
        return null;
      };

      restaurantForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameInput = document.getElementById('restaurant-name');
        const addressInput = document.getElementById('restaurant-address');
        const noteInput = document.getElementById('restaurant-note');

        const country = restaurantCountrySelect.value;
        const name = nameInput.value.trim();
        const address = addressInput.value.trim();
        const note = noteInput.value.trim();
        if (!name) return;

        let coords = selectedCoords;

        if (!coords) {
          if (!navigator.onLine) {
            showToast('Sin conexión: toca el mapa para fijar el punto manualmente');
            return;
          }
          if (restaurantSubmitBtn) {
            restaurantSubmitBtn.disabled = true;
            restaurantSubmitBtn.textContent = 'Buscando...';
          }
          coords = await geocodeRestaurant(name, address, country);
          if (restaurantSubmitBtn) {
            restaurantSubmitBtn.disabled = false;
            restaurantSubmitBtn.textContent = 'Añadir al mapa';
          }
        }

        if (!coords) {
          showToast('No lo encontré automático: toca directamente en el mapa para ubicarlo');
          return;
        }

        const newRest = {
          id: `rest-${Date.now()}`,
          country,
          name,
          address,
          note,
          lat: coords.lat,
          lng: coords.lng
        };

        tripState.restaurants.unshift(newRest);
        saveTripState(tripState);

        nameInput.value = '';
        addressInput.value = '';
        noteInput.value = '';
        clearSelectedCoords();

        if (activeCountryFilter !== 'ALL' && activeCountryFilter !== country) {
          activeCountryFilter = country;
        }

        renderRestaurants(false);
        window.dispatchEvent(new CustomEvent('atlas:restaurants-updated'));

        if (map) {
          map.flyTo([newRest.lat, newRest.lng], 16, { duration: 0.7 });
          const marker = markerById.get(newRest.id);
          if (marker) setTimeout(() => marker.openPopup(), 350);
        }

        showToast('Restaurante añadido al mapa');
      });

      window.addEventListener('atlas:tab-changed', (e) => {
        if (e.detail && e.detail.tab === 'restaurants') {
          setTimeout(() => {
            initMapIfNeeded();
            renderRestaurants(true);
          }, 80);
        }
      });

      renderRestaurants(false);
    }

    // 6. Botón compartir como archivo HTML autocontenido (sin acceso a Atlas)
    const shareBtn = document.getElementById('btn-share-trip');
    if (shareBtn) {
      const assetCache = {
        styles: new Map(),
        scripts: new Map()
      };

      const isLocalRelativeUrl = (rawUrl) =>
        Boolean(rawUrl) && !/^(?:https?:|data:|blob:|mailto:|tel:|\/\/)/i.test(rawUrl.trim());

      const safeInlineStyle = (css) => String(css || '').replace(/<\/(style)/gi, '<\\/$1');
      const safeInlineScript = (code) => String(code || '').replace(/<\/(script)/gi, '<\\/$1');

      const readCssFromStyleSheets = (absHref) => {
        try {
          for (const sheet of Array.from(document.styleSheets)) {
            if (sheet.href === absHref && sheet.cssRules) {
              return Array.from(sheet.cssRules)
                .map((rule) => rule.cssText)
                .join('\n');
            }
          }
        } catch {}
        return '';
      };

      // Precarga en segundo plano los recursos locales (incluido trip-tools.js)
      const preloadLocalAssets = async () => {
        if (isSharedStandalone) return;

        const localStyles = Array.from(document.querySelectorAll('link[rel="stylesheet"][href]')).filter(
          (el) => isLocalRelativeUrl(el.getAttribute('href'))
        );
        const localScripts = Array.from(document.querySelectorAll('script[src]')).filter(
          (el) => isLocalRelativeUrl(el.getAttribute('src'))
        );

        const scriptEntries = localScripts.map((script) => ({
          raw: script.getAttribute('src'),
          abs: script.src
        }));

        if (!scriptEntries.some((s) => s.raw && s.raw.includes('trip-tools.js'))) {
          scriptEntries.push({
            raw: '../assets/trip-tools.js',
            abs: new URL('../assets/trip-tools.js', window.location.href).href
          });
        }

        await Promise.all([
          ...localStyles.map(async (link) => {
            const raw = link.getAttribute('href');
            if (assetCache.styles.has(raw)) return;
            try {
              const res = await fetch(link.href, { cache: 'force-cache' });
              if (res.ok) {
                assetCache.styles.set(raw, await res.text());
                return;
              }
            } catch {}
            const fallbackCss = readCssFromStyleSheets(link.href);
            if (fallbackCss) assetCache.styles.set(raw, fallbackCss);
          }),
          ...scriptEntries.map(async ({ raw, abs }) => {
            if (assetCache.scripts.has(raw)) return;
            try {
              const res = await fetch(abs, { cache: 'force-cache' });
              if (res.ok) assetCache.scripts.set(raw, await res.text());
            } catch {}
          })
        ]);
      };

      const preloadPromise = preloadLocalAssets();

      const buildFileName = () => {
        const rawName = (tripId || document.title || 'viaje')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        return `${rawName || 'viaje'}-compartido.html`;
      };

      const buildStandaloneExportHTML = () => {
        const clone = document.documentElement.cloneNode(true);
        clone.setAttribute('data-shared-standalone', 'true');

        // 1. Limpiar título y metadatos que referencian a Atlas o rutas relativas
        const navTitle = document.querySelector('.trip-nav-title')?.textContent?.trim();
        const cleanTitle =
          navTitle || document.title.replace(/\s*[—-]\s*Atlas\s*$/i, '').trim() || 'Viaje compartido';

        const titleEl = clone.querySelector('title');
        if (titleEl) titleEl.textContent = cleanTitle;

        const appTitleMeta = clone.querySelector('meta[name="apple-mobile-web-app-title"]');
        if (appTitleMeta) appTitleMeta.setAttribute('content', cleanTitle);

        clone.querySelectorAll('link[rel="manifest"]').forEach((el) => el.remove());
        clone
          .querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')
          .forEach((el) => {
            if (isLocalRelativeUrl(el.getAttribute('href'))) el.remove();
          });

        // 2. Eliminar por completo el enlace de vuelta a Atlas (../index.html)
        clone.querySelectorAll('.back-link').forEach((el) => {
          const badge = document.createElement('span');
          badge.className = 'shared-trip-badge';
          badge.textContent = 'Viaje compartido';
          el.replaceWith(badge);
        });
        clone.querySelectorAll('a[href]').forEach((a) => {
          const href = a.getAttribute('href') || '';
          if (isLocalRelativeUrl(href) && /(^|\/)index\.html([?#].*)?$/i.test(href)) {
            a.remove();
          }
        });

        // 2.5 Limpiar elementos dinámicos inyectados por trip-tools.js para reinicializar limpio
        clone.querySelector('#trip-tools-styles')?.remove();
        clone.querySelector('#fx-quick-modal')?.remove();
        clone.querySelector('#trip-fx-inline-root')?.remove();
        clone.querySelector('#btn-open-fx-modal')?.remove();
        const clonedNavActions = clone.querySelector('.trip-nav-actions');
        const clonedShareBtn = clone.querySelector('#btn-share-trip');
        if (clonedNavActions && clonedShareBtn && clonedNavActions.parentNode) {
          clonedNavActions.parentNode.insertBefore(clonedShareBtn, clonedNavActions);
          clonedNavActions.remove();
        }
        clone.querySelector('[data-trip-tab="map"]')?.remove();
        clone.querySelector('[data-trip-tab="weather"]')?.remove();
        clone.querySelector('.trip-tab-panel[data-panel="map"]')?.remove();
        clone.querySelector('.trip-tab-panel[data-panel="weather"]')?.remove();
        clone.querySelector('body')?.removeAttribute('data-tools-initialized');

        // 3. Incrustar hojas de estilo locales (../style.css)
        clone.querySelectorAll('link[rel="stylesheet"][href]').forEach((link) => {
          const rawHref = link.getAttribute('href');
          if (!isLocalRelativeUrl(rawHref)) return;
          const css = assetCache.styles.get(rawHref) || readCssFromStyleSheets(link.href);
          if (css) {
            const styleEl = document.createElement('style');
            styleEl.setAttribute('data-atlas-inlined', 'style');
            styleEl.textContent = safeInlineStyle(css);
            link.replaceWith(styleEl);
          } else {
            link.remove();
          }
        });

        // 4. Incrustar scripts locales (trip-template.js, trip-documents.js, trip-tools.js, etc.)
        let toolsInlined = false;
        clone.querySelectorAll('script[src]').forEach((script) => {
          const rawSrc = script.getAttribute('src');
          if (!isLocalRelativeUrl(rawSrc)) return;
          const code = assetCache.scripts.get(rawSrc);
          if (code) {
            const inlineScript = document.createElement('script');
            const tagName = rawSrc.includes('trip-template')
              ? 'trip-template'
              : rawSrc.includes('trip-documents')
                ? 'trip-documents'
                : rawSrc.includes('trip-tools')
                  ? 'trip-tools'
                  : 'local-script';
            if (tagName === 'trip-tools') toolsInlined = true;
            inlineScript.setAttribute('data-atlas-inlined', tagName);
            inlineScript.textContent = safeInlineScript(code);
            script.replaceWith(inlineScript);
          } else {
            script.remove();
          }
        });

        if (!toolsInlined) {
          const toolsCode = assetCache.scripts.get('../assets/trip-tools.js');
          if (toolsCode) {
            const toolsInline = document.createElement('script');
            toolsInline.setAttribute('data-atlas-inlined', 'trip-tools');
            toolsInline.textContent = safeInlineScript(toolsCode);
            clone.querySelector('body')?.appendChild(toolsInline);
          }
        }

        // 5. Reiniciar estados de interfaz y limpiar datos privados (gastos, deudas, equipaje, notas, documentos)
        const tabButtons = clone.querySelectorAll('[data-trip-tab]');
        const tabPanels = clone.querySelectorAll('.trip-tab-panel');
        const firstTab = tabButtons[0]?.dataset.tripTab || 'itinerary';
        tabButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.tripTab === firstTab));
        tabPanels.forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === firstTab));

        // Limpiar checks visuales del itinerario (se hidratarán desde __ATLAS_SHARED_SEED__)
        clone.querySelectorAll('[data-activity-id]').forEach((cb) => {
          cb.removeAttribute('checked');
          cb.closest('.timeline-item')?.classList.remove('done');
        });

        // Limpiar contenedor Leaflet y UI de restaurantes (se hidratarán desde __ATLAS_SHARED_SEED__)
        const clonedMap = clone.querySelector('#restaurant-map');
        if (clonedMap) {
          clonedMap.innerHTML = '';
          clonedMap.className = 'restaurant-map';
          clonedMap.removeAttribute('style');
          clonedMap.removeAttribute('tabindex');
        }
        const clearHTML = (selector) => {
          const el = clone.querySelector(selector);
          if (el) el.innerHTML = '';
        };
        const clearValue = (selector) => {
          const el = clone.querySelector(selector);
          if (!el) return;
          el.value = '';
          el.removeAttribute('value');
          if (el.tagName === 'TEXTAREA') el.textContent = '';
        };

        clearHTML('#restaurant-list');
        clearHTML('#restaurant-country-filters');
        clearValue('#restaurant-name');
        clearValue('#restaurant-address');
        clearValue('#restaurant-note');
        const clonedPinStatus = clone.querySelector('#restaurant-pin-status');
        if (clonedPinStatus) clonedPinStatus.setAttribute('hidden', '');

        // Limpiar datos privados del remitente para que el destinatario reciba pestañas vacías y funcionales
        clearHTML('#expense-list');
        clearHTML('#expense-categories');
        clearHTML('#debt-list');
        clearHTML('#debt-net-balances');
        clearHTML('#debt-summary-chips');
        clearHTML('#debt-people-list');
        clearValue('#expense-budget-input');
        clearValue('#expense-title');
        clearValue('#expense-amount');
        clearValue('#debt-person');
        clearValue('#debt-concept');
        clearValue('#debt-amount');
        clearHTML('#trip-packing-list');
        clearValue('#trip-packing-input');
        clearValue('#trip-notes');

        const clonedExpTotal = clone.querySelector('#expense-total');
        if (clonedExpTotal) clonedExpTotal.textContent = '0,00 €';
        const clonedExpBreakdown = clone.querySelector('#expense-breakdown');
        if (clonedExpBreakdown) clonedExpBreakdown.textContent = '';
        const clonedExpRemaining = clone.querySelector('#expense-remaining');
        if (clonedExpRemaining) clonedExpRemaining.textContent = '—';

        // Reiniciar módulo de documentos privados (IndexedDB)
        const clonedDocsPanel = clone.querySelector('.trip-tab-panel[data-panel="documents"]');
        if (clonedDocsPanel) {
          clonedDocsPanel.innerHTML = '';
          clonedDocsPanel.removeAttribute('data-docs-initialized');
        }
        clone.querySelector('#doc-preview-modal')?.remove();
        clone.querySelector('#doc-edit-modal')?.remove();
        clone.querySelector('#trip-documents-styles')?.remove();

        const clonedToast = clone.querySelector('#toast');
        if (clonedToast) {
          clonedToast.classList.remove('show');
          clonedToast.textContent = '';
        }

        // 6. Incrustar la semilla compartida (itinerario + opción de día + restaurantes)
        const seedPayload = {
          seedId: Date.now().toString(36),
          tripId,
          exportedAt: new Date().toISOString(),
          activities: tripState.activities && typeof tripState.activities === 'object' ? { ...tripState.activities } : {},
          dayAlternatives:
            tripState.dayAlternatives && typeof tripState.dayAlternatives === 'object'
              ? { ...tripState.dayAlternatives }
              : {},
          restaurants: Array.isArray(tripState.restaurants)
            ? tripState.restaurants.map((r) => ({ ...r }))
            : []
        };

        clone.querySelector('#atlas-shared-seed')?.remove();
        const seedScript = document.createElement('script');
        seedScript.id = 'atlas-shared-seed';
        seedScript.textContent = `window.__ATLAS_SHARED_SEED__ = ${safeInlineScript(JSON.stringify(seedPayload))};`;

        const templateScriptInClone = clone.querySelector('script[data-atlas-inlined="trip-template"]');
        if (templateScriptInClone && templateScriptInClone.parentNode) {
          templateScriptInClone.parentNode.insertBefore(seedScript, templateScriptInClone);
        } else {
          clone.querySelector('body')?.appendChild(seedScript);
        }

        return {
          title: cleanTitle,
          fileName: buildFileName(),
          html: `<!DOCTYPE html>\n${clone.outerHTML}`
        };
      };

      const downloadHTMLFile = (html, fileName) => {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      };

      shareBtn.addEventListener('click', async () => {
        if (!isSharedStandalone && assetCache.scripts.size === 0) {
          await preloadPromise;
        }

        const { title, fileName, html } = buildStandaloneExportHTML();

        try {
          const file = new File([html], fileName, { type: 'text/html' });
          if (
            typeof navigator.share === 'function' &&
            typeof navigator.canShare === 'function' &&
            navigator.canShare({ files: [file] })
          ) {
            await navigator.share({
              title,
              text: `Te comparto la guía interactiva de ${title} (itinerario, mapa, tiempo, información y restaurantes).`,
              files: [file]
            });
            return;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }

        downloadHTMLFile(html, fileName);
        showToast(`Archivo descargado: ${fileName}`);
      });
    }

    // 7. Autocarga de herramientas del viaje (Conversor, Tiempo por ciudad y Mapa unificado)
    if (
      !isSharedStandalone &&
      !window.__ATLAS_TRIP_TOOLS_LOADED__ &&
      !document.querySelector('script[src*="trip-tools.js"]')
    ) {
      const toolsScript = document.createElement('script');
      toolsScript.src = '../assets/trip-tools.js';
      toolsScript.defer = true;
      document.body.appendChild(toolsScript);
    }
  });
})();