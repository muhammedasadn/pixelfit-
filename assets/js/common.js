/* ==========================================================================
   PixelFit — Shared UI Helpers (works on http:// and file://)
   Default dark glass theme on first visit; remembers light/dark preference.
   ========================================================================== */

(function () {
  'use strict';

  const THEME_STORAGE_KEY = 'pixelfit-theme';
  const CONFIG = window.PIXELFIT_CONFIG || {
    PRO_ENABLED: false,
    FREE_BATCH_LIMIT: 5,
    ANALYTICS_ID: '',
    DONATE_URL: '',
    SITE_NAME: 'PixelFit'
  };

  function getPreferredTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'dark';
  }

  function applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    const toggleBtn = document.getElementById('theme-toggle');
    if (toggleBtn) {
      const label = next === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      toggleBtn.setAttribute('aria-label', label);
      toggleBtn.setAttribute('title', label);
      toggleBtn.setAttribute('aria-pressed', String(next === 'light'));
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }

  function initThemeToggle() {
    applyTheme(getPreferredTheme());
    const toggleBtn = document.getElementById('theme-toggle');
    if (!toggleBtn) return;
    toggleBtn.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  }

  function stripExtension(filename) {
    const idx = filename.lastIndexOf('.');
    return idx > 0 ? filename.slice(0, idx) : filename;
  }

  function initAnalytics() {
    const domain = (CONFIG.ANALYTICS_ID || '').trim();
    if (!domain || document.querySelector('script[data-pixelfit-analytics]')) return;

    const s = document.createElement('script');
    s.defer = true;
    s.dataset.domain = domain;
    s.dataset.pixelfitAnalytics = 'true';
    s.src = 'https://plausible.io/js/script.js';
    document.head.appendChild(s);
  }

  function initDonateLink() {
    const link = document.getElementById('donate-link');
    if (!link) return;
    const url = (CONFIG.DONATE_URL || '').trim();
    if (url) {
      link.href = url;
      link.hidden = false;
    } else {
      link.hidden = true;
    }
  }

  /* Toast Notifications */
  let toastRegion = null;

  function ensureToastRegion() {
    if (toastRegion) return toastRegion;
    toastRegion = document.createElement('div');
    toastRegion.className = 'toast-region';
    toastRegion.setAttribute('role', 'region');
    toastRegion.setAttribute('aria-label', 'Notifications');
    toastRegion.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastRegion);
    return toastRegion;
  }

  function createToastIcon(type) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.4');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('toast-icon');

    const path = document.createElementNS(ns, 'path');
    if (type === 'success') {
      path.setAttribute('d', 'M20 6L9 17l-5-5');
    } else if (type === 'error') {
      path.setAttribute('d', 'M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z');
    } else if (type === 'warning') {
      path.setAttribute('d', 'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z');
    } else {
      path.setAttribute('d', 'M12 16v-4m0-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z');
    }
    svg.appendChild(path);
    return svg;
  }

  function showToast(message, type = 'info', durationMs = 4000) {
    const region = ensureToastRegion();
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const icon = createToastIcon(type);
    const text = document.createElement('span');
    text.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';

    let timer = null;
    const dismiss = () => {
      clearTimeout(timer);
      toast.classList.remove('is-open');
      window.setTimeout(() => toast.remove(), 200);
    };

    closeBtn.addEventListener('click', dismiss);
    toast.append(icon, text, closeBtn);
    region.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('is-open'));
    if (durationMs > 0) timer = window.setTimeout(dismiss, durationMs);
    return dismiss;
  }

  function initHowItWorks() {
    const dialog = document.getElementById('how-dialog');
    const triggers = document.querySelectorAll('[data-open-how]');
    if (!dialog || triggers.length === 0) return;

    for (const btn of triggers) {
      btn.addEventListener('click', () => {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      });
    }

    dialog.addEventListener('click', (event) => {
      if (event.target === dialog && typeof dialog.close === 'function') dialog.close();
    });
    dialog.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      });
    });
  }

  let proDialog = null;

  function ensureProDialog() {
    if (proDialog) return proDialog;

    const dialog = document.createElement('dialog');
    dialog.className = 'pf-dialog';
    dialog.id = 'pro-dialog';
    dialog.setAttribute('aria-labelledby', 'pro-dialog-title');

    const head = document.createElement('div');
    head.className = 'dialog-head';
    const title = document.createElement('h2');
    title.id = 'pro-dialog-title';
    title.textContent = `Upgrade to ${CONFIG.SITE_NAME} Pro`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dialog-close';
    closeBtn.setAttribute('aria-label', 'Close modal');
    closeBtn.textContent = '×';
    head.append(title, closeBtn);

    const desc = document.createElement('p');
    desc.id = 'pro-dialog-desc';
    desc.style.margin = '0 0 16px';
    desc.style.color = 'var(--ink-secondary)';

    const list = document.createElement('ul');
    list.className = 'privacy-list';
    list.style.marginBottom = '20px';
    for (const itemText of [
      `Process more than ${CONFIG.FREE_BATCH_LIMIT} images per batch`,
      'One-click ZIP export for bulk jobs',
      '100% private in-browser processing'
    ]) {
      const li = document.createElement('li');
      li.textContent = `✓ ${itemText}`;
      list.appendChild(li);
    }

    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'btn btn-secondary btn-sm';
    later.textContent = 'Keep using free';
    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'btn btn-primary btn-sm';
    cta.textContent = 'Pro coming soon';
    actions.append(later, cta);

    dialog.append(head, desc, list, actions);
    document.body.appendChild(dialog);

    const close = () => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    };
    closeBtn.addEventListener('click', close);
    later.addEventListener('click', close);
    cta.addEventListener('click', () => {
      showToast('Pro is disabled in config.js — everything is free right now.', 'info');
      close();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) close();
    });

    proDialog = dialog;
    return dialog;
  }

  function openProModal(reasonText) {
    const dialog = ensureProDialog();
    dialog.querySelector('#pro-dialog-desc').textContent =
      reasonText || 'Unlock unlimited batch resizing and one-click ZIP downloads.';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function initCommon() {
    initThemeToggle();
    initAnalytics();
    initDonateLink();
    initHowItWorks();
    const year = document.getElementById('current-year');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  window.PixelFit = {
    formatBytes,
    stripExtension,
    showToast,
    openProModal,
    initCommon
  };
})();
