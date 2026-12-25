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

    // 5.5 Control de gastos, deudas y balance neto por viaje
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
      // Tipos de cambio aproximados respecto a 1 EUR (funcionan sin conexión)
      const RATES_TO_EUR = { EUR: 1, HUF: 0.0025, USD: 0.92, GBP: 1.18 };
      const SYMBOLS = { EUR: '€', HUF: 'Ft', USD: '$', GBP: '£' };
      const SYMBOL_TO_CODE = { '€': 'EUR', '$': 'USD', '£': 'GBP' };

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
        const eurValue = amount * (RATES_TO_EUR[fromCode] || 1);
        return eurValue / (RATES_TO_EUR[baseCode] || 1);
      };

      const formatMoney = (amount, code) => {
        const isZeroDecimals = code === 'HUF';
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

        // Ajuste de deudas sobre tu gasto real:
        // Lo que debes suma a tu gasto; lo que te deben lo reduce.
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

        // Autocompletado de nombres ya usados
        if (debtPeopleListEl) {
          debtPeopleListEl.innerHTML = Array.from(uniqueNames.values())
            .map((name) => `<option value="${escapeHTML(name)}"></option>`)
            .join('');
        }

        // Resumen global de pendientes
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

        // Balance neto agrupado por compañero (solo deudas pendientes)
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

        // Pendientes arriba, saldadas (tachadas) debajo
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

      renderExpenses();
      renderDebts();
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