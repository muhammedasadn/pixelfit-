/* ==========================================================================
   PixelFit — Batch Image Converter (Client-side, http:// & file:// safe)
   ========================================================================== */

(function () {
  'use strict';

  const CONFIG = window.PIXELFIT_CONFIG || {
    PRO_ENABLED: false,
    FREE_BATCH_LIMIT: 5,
    ANALYTICS_ID: '',
    DONATE_URL: '',
    SITE_NAME: 'PixelFit'
  };
  const { initCommon, formatBytes, stripExtension, showToast, openProModal } = window.PixelFit;

  const SUPPORTED_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/bmp',
    'image/svg+xml'
  ]);
  const SUPPORTED_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg']);

  const FORMAT_META = {
    'image/webp': { ext: 'webp', label: 'WebP' },
    'image/jpeg': { ext: 'jpg', label: 'JPG' },
    'image/png':  { ext: 'png', label: 'PNG' }
  };

  const state = {
    items: [],
    selectedId: null,
    format: 'image/webp',
    quality: 0.9,
    scale: 1,
    bgColor: '#ffffff',
    runId: 0,
    isProcessing: false,
    nextId: 1
  };

  const els = {
    dropzone: document.getElementById('dropzone'),
    chooseFilesBtn: document.getElementById('choose-files-btn'),
    fileInput: document.getElementById('file-input'),
    formatBtns: Array.from(document.querySelectorAll('[data-format]')),
    qualityField: document.getElementById('quality-field'),
    inputQuality: document.getElementById('input-quality'),
    qualityValue: document.getElementById('quality-value'),
    pngHint: document.getElementById('png-hint'),
    inputScale: document.getElementById('input-scale'),
    inputBgColor: document.getElementById('input-bg-color'),
    bgColorHex: document.getElementById('bg-color-hex'),
    progressWrap: document.getElementById('progress-wrap'),
    progressLabel: document.getElementById('progress-label'),
    progressCount: document.getElementById('progress-count'),
    progressRole: document.getElementById('progress-role'),
    progressBar: document.getElementById('progress-bar'),
    emptyPreview: document.getElementById('empty-preview'),
    compareSection: document.getElementById('compare-section'),
    compareStage: document.getElementById('compare-stage'),
    compareBefore: document.getElementById('compare-before'),
    compareAfter: document.getElementById('compare-after'),
    compareSlider: document.getElementById('compare-slider'),
    compareFilename: document.getElementById('compare-filename'),
    statOriginal: document.getElementById('stat-original'),
    statConverted: document.getElementById('stat-converted'),
    resultsCount: document.getElementById('results-count'),
    resultsEmpty: document.getElementById('results-empty'),
    resultsList: document.getElementById('results-list'),
    downloadZipBtn: document.getElementById('download-zip-btn'),
    clearAllBtn: document.getElementById('clear-all-btn'),
    srStatus: document.getElementById('sr-status')
  };

  let reprocessTimer = null;

  function isSupportedImage(file) {
    if (file.type && SUPPORTED_TYPES.has(file.type.toLowerCase())) return true;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    return SUPPORTED_EXTS.has(ext);
  }

  async function decodeImage(file) {
    if (typeof createImageBitmap === 'function' && file.type !== 'image/svg+xml') {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close()
        };
      } catch {
        // Fallback to HTMLImageElement
      }
    }

    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({
          source: img,
          width: img.naturalWidth || 800,
          height: img.naturalHeight || 600,
          cleanup: () => {}
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not decode ${file.name}`));
      };
      img.src = url;
    });
  }

  function convertDecoded(decoded, settings) {
    const outW = Math.max(1, Math.round(decoded.width * settings.scale));
    const outH = Math.max(1, Math.round(decoded.height * settings.scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { alpha: settings.format !== 'image/jpeg' });
    if (!ctx) return Promise.reject(new Error('Canvas 2D context unavailable'));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (settings.format === 'image/jpeg') {
      ctx.fillStyle = settings.bgColor;
      ctx.fillRect(0, 0, outW, outH);
    } else {
      ctx.clearRect(0, 0, outW, outH);
    }

    ctx.drawImage(decoded.source, 0, 0, outW, outH);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error(`Browser could not encode ${settings.format}`));
          else resolve({ blob, outW, outH });
        },
        settings.format,
        settings.format === 'image/png' ? undefined : settings.quality
      );
    });
  }

  function setProgress(visible, done = 0, total = 0, label = 'Converting…') {
    els.progressWrap.classList.toggle('is-visible', visible);
    if (!visible) return;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    els.progressLabel.textContent = label;
    els.progressCount.textContent = `${done} / ${total}`;
    els.progressRole.setAttribute('aria-valuenow', String(pct));
    els.progressBar.style.transform = `scaleX(${total > 0 ? done / total : 0})`;
  }

  function revokeResultUrl(item) {
    if (item.resultUrl) {
      URL.revokeObjectURL(item.resultUrl);
      item.resultUrl = null;
    }
  }

  function revokeAllUrls(item) {
    revokeResultUrl(item);
    if (item.originalUrl) {
      URL.revokeObjectURL(item.originalUrl);
      item.originalUrl = null;
    }
  }

  async function processAllItems(itemsToProcess = state.items) {
    if (itemsToProcess.length === 0) {
      setProgress(false);
      render();
      return;
    }

    const currentRun = ++state.runId;
    state.isProcessing = true;
    const settings = {
      format: state.format,
      quality: state.quality,
      scale: state.scale,
      bgColor: state.bgColor
    };
    const total = itemsToProcess.length;
    let failedCount = 0;

    setProgress(true, 0, total, 'Converting images…');
    els.srStatus.textContent = `Converting ${total} ${total === 1 ? 'image' : 'images'}.`;

    for (let i = 0; i < total; i++) {
      if (currentRun !== state.runId) return;
      const item = itemsToProcess[i];
      setProgress(true, i, total, `Converting ${item.name}…`);

      await new Promise((r) => window.setTimeout(r, 0));

      let decoded = null;
      try {
        decoded = await decodeImage(item.file);
        item.origW = decoded.width;
        item.origH = decoded.height;

        const out = await convertDecoded(decoded, settings);
        if (currentRun !== state.runId) {
          decoded.cleanup();
          return;
        }

        revokeResultUrl(item);
        item.resultBlob = out.blob;
        item.resultUrl = URL.createObjectURL(out.blob);
        item.outW = out.outW;
        item.outH = out.outH;
        item.format = settings.format;
        item.error = null;
      } catch (err) {
        item.error = err?.message || 'Conversion failed';
        failedCount++;
      } finally {
        if (decoded) decoded.cleanup();
      }

      setProgress(true, i + 1, total, i + 1 === total ? 'Done!' : `Converted ${item.name}`);
      render();
    }

    if (currentRun !== state.runId) return;
    state.isProcessing = false;
    window.setTimeout(() => {
      if (!state.isProcessing) setProgress(false);
    }, 850);

    if (failedCount > 0) {
      showToast(`Could not convert ${failedCount} ${failedCount === 1 ? 'image' : 'images'}.`, 'error');
    }
    els.srStatus.textContent = `Finished converting ${total} ${total === 1 ? 'image' : 'images'}.`;
  }

  function scheduleReprocess(immediate = false) {
    clearTimeout(reprocessTimer);
    if (state.items.length === 0) return;
    if (immediate) processAllItems();
    else reprocessTimer = window.setTimeout(() => processAllItems(), 200);
  }

  function handleIncomingFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const unsupported = [];
    const valid = [];
    for (const file of files) {
      if (isSupportedImage(file)) valid.push(file);
      else unsupported.push(file.name);
    }

    if (unsupported.length > 0) {
      const preview = unsupported.slice(0, 2).join(', ');
      const more = unsupported.length > 2 ? ` and ${unsupported.length - 2} more` : '';
      showToast(`Unsupported file type: ${preview}${more}.`, 'error', 4800);
    }
    if (valid.length === 0) return;

    let filesToAdd = valid;
    if (CONFIG.PRO_ENABLED) {
      const remaining = CONFIG.FREE_BATCH_LIMIT - state.items.length;
      if (remaining <= 0) {
        openProModal(`Free mode supports up to ${CONFIG.FREE_BATCH_LIMIT} images per batch.`);
        return;
      }
      if (valid.length > remaining) {
        openProModal(`Free mode supports up to ${CONFIG.FREE_BATCH_LIMIT} images per batch. Adding first ${remaining}.`);
        filesToAdd = valid.slice(0, remaining);
      }
    }

    const newItems = filesToAdd.map((file) => ({
      id: state.nextId++,
      file,
      name: file.name,
      originalUrl: URL.createObjectURL(file),
      origW: null,
      origH: null,
      resultBlob: null,
      resultUrl: null,
      outW: null,
      outH: null,
      format: state.format,
      error: null
    }));

    state.items.push(...newItems);
    if (!state.selectedId && newItems.length > 0) state.selectedId = newItems[0].id;
    render();
    processAllItems(newItems);
  }

  function removeItem(id) {
    const idx = state.items.findIndex((item) => item.id === id);
    if (idx === -1) return;
    const [removed] = state.items.splice(idx, 1);
    revokeAllUrls(removed);
    if (state.selectedId === id) state.selectedId = state.items[0]?.id ?? null;
    render();
    showToast(`Removed ${removed.name}`, 'info', 2400);
  }

  function clearAllItems() {
    state.runId++;
    state.isProcessing = false;
    for (const item of state.items) revokeAllUrls(item);
    state.items = [];
    state.selectedId = null;
    els.fileInput.value = '';
    setProgress(false);
    render();
    showToast('Cleared all images', 'info', 2400);
  }

  function buildOutputFilename(item) {
    const ext = FORMAT_META[item.format]?.ext || 'webp';
    return `${stripExtension(item.name)}.${ext}`;
  }

  function downloadSingle(item) {
    if (!item.resultUrl) return;
    const a = document.createElement('a');
    a.href = item.resultUrl;
    a.download = buildOutputFilename(item);
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function downloadAllZip() {
    if (CONFIG.PRO_ENABLED) {
      openProModal('Bulk ZIP download is locked behind Pro in config.js.');
      return;
    }

    const ready = state.items.filter((item) => item.resultBlob);
    if (ready.length === 0) {
      showToast('No converted images ready yet.', 'warning');
      return;
    }
    if (typeof window.JSZip !== 'function') {
      showToast('JSZip failed to load. Check your connection or download files individually.', 'error');
      return;
    }

    const btn = els.downloadZipBtn;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Building ZIP…';

    try {
      const zip = new window.JSZip();
      const seen = new Map();
      for (const item of ready) {
        let name = buildOutputFilename(item);
        if (seen.has(name)) {
          const n = seen.get(name) + 1;
          seen.set(name, n);
          const dot = name.lastIndexOf('.');
          name = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
        } else {
          seen.set(name, 1);
        }
        zip.file(name, item.resultBlob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = zipUrl;
      a.download = 'pixelfit-converted.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(zipUrl), 10000);
      showToast(`Downloaded ${ready.length} converted images as ZIP.`, 'success');
    } catch (err) {
      showToast(`ZIP export failed: ${err?.message || 'unknown error'}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  function syncControls() {
    for (const btn of els.formatBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.format === state.format));
    }
    const isPng = state.format === 'image/png';
    els.qualityField.hidden = isPng;
    els.pngHint.hidden = !isPng;
  }

  function setCompareSplit(percent) {
    const clamped = Math.max(0, Math.min(100, Number(percent) || 50));
    els.compareStage.style.setProperty('--split', `${clamped}%`);
    els.compareSlider.value = String(Math.round(clamped));
  }

  function renderPreview() {
    const selected = state.items.find((item) => item.id === state.selectedId) || null;
    if (!selected) {
      els.emptyPreview.hidden = false;
      els.compareSection.hidden = true;
      els.compareFilename.textContent = '';
      return;
    }

    els.emptyPreview.hidden = true;
    els.compareSection.hidden = false;
    els.compareFilename.textContent = selected.name;

    if (els.compareBefore.src !== selected.originalUrl) els.compareBefore.src = selected.originalUrl;
    if (selected.resultUrl) {
      if (els.compareAfter.src !== selected.resultUrl) els.compareAfter.src = selected.resultUrl;
      els.compareAfter.hidden = false;
    } else {
      els.compareAfter.hidden = true;
    }

    const origDims = selected.origW ? `${selected.origW}×${selected.origH} px` : 'Decoding…';
    els.statOriginal.textContent = `${origDims} • ${formatBytes(selected.file.size)}`;

    if (selected.resultBlob) {
      const fmt = FORMAT_META[selected.format]?.label || '';
      els.statConverted.textContent = `${selected.outW}×${selected.outH} px • ${formatBytes(selected.resultBlob.size)} ${fmt}`;
    } else if (selected.error) {
      els.statConverted.textContent = `Error: ${selected.error}`;
    } else {
      els.statConverted.textContent = 'Converting…';
    }
  }

  function createDeltaBadge(item) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    if (item.error) {
      badge.classList.add('badge-over');
      badge.textContent = 'Error';
      return badge;
    }
    if (!item.resultBlob) {
      badge.classList.add('badge-neutral');
      badge.textContent = 'Converting…';
      return badge;
    }
    const fmt = FORMAT_META[item.format]?.label || '';
    const diffPct = Math.round(((item.file.size - item.resultBlob.size) / Math.max(1, item.file.size)) * 100);
    if (diffPct > 0) {
      badge.classList.add('badge-under');
      badge.textContent = `${fmt} • ${diffPct}% smaller`;
    } else {
      badge.classList.add('badge-neutral');
      badge.textContent = fmt;
    }
    return badge;
  }

  function renderResults() {
    const count = state.items.length;
    els.resultsCount.textContent = `${count} ${count === 1 ? 'file' : 'files'}`;
    els.resultsEmpty.hidden = count > 0;
    els.clearAllBtn.hidden = count === 0;
    els.downloadZipBtn.hidden = count < 2;

    const frag = document.createDocumentFragment();
    for (const item of state.items) {
      const row = document.createElement('article');
      row.className = `result-item${item.id === state.selectedId ? ' is-selected' : ''}`;

      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'result-thumb-btn';
      thumbBtn.setAttribute('aria-label', `Preview ${item.name}`);
      const img = document.createElement('img');
      img.src = item.resultUrl || item.originalUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      thumbBtn.appendChild(img);
      thumbBtn.addEventListener('click', () => {
        state.selectedId = item.id;
        render();
      });

      const info = document.createElement('div');
      info.className = 'result-info';

      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'result-name-btn';
      nameBtn.textContent = buildOutputFilename(item);
      nameBtn.title = item.name;
      nameBtn.addEventListener('click', () => {
        state.selectedId = item.id;
        render();
      });

      const meta = document.createElement('div');
      meta.className = 'result-meta tabular';
      const newSize = item.resultBlob ? formatBytes(item.resultBlob.size) : '—';
      const dims = item.outW ? `${item.outW}×${item.outH} px` : '—';
      meta.textContent = `${formatBytes(item.file.size)} → ${newSize} • ${dims}`;

      const badges = document.createElement('div');
      badges.className = 'result-badges';
      badges.appendChild(createDeltaBadge(item));

      info.append(nameBtn, meta, badges);

      const actions = document.createElement('div');
      actions.className = 'result-item-actions';

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn btn-secondary btn-sm';
      dlBtn.textContent = 'Download';
      dlBtn.disabled = !item.resultBlob;
      dlBtn.setAttribute('aria-label', `Download converted ${item.name}`);
      dlBtn.addEventListener('click', () => downloadSingle(item));

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-danger-ghost btn-sm btn-icon';
      rmBtn.setAttribute('aria-label', `Remove ${item.name}`);
      rmBtn.title = 'Remove';
      rmBtn.textContent = '×';
      rmBtn.style.fontSize = '1.35rem';
      rmBtn.addEventListener('click', () => removeItem(item.id));

      actions.append(dlBtn, rmBtn);
      row.append(thumbBtn, info, actions);
      frag.appendChild(row);
    }
    els.resultsList.replaceChildren(frag);
  }

  function render() {
    renderPreview();
    renderResults();
  }

  function initEvents() {
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      if (!els.dropzone.contains(e.target)) e.preventDefault();
    });

    els.chooseFilesBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      els.fileInput.click();
    });
    els.dropzone.addEventListener('click', (e) => {
      if (e.target === els.fileInput || e.target.closest('#choose-files-btn')) return;
      els.fileInput.click();
    });
    els.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });
    els.fileInput.addEventListener('change', (e) => {
      handleIncomingFiles(e.target.files);
      els.fileInput.value = '';
    });

    let dragDepth = 0;
    els.dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      els.dropzone.classList.add('is-dragover');
    });
    els.dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    els.dropzone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) els.dropzone.classList.remove('is-dragover');
    });
    els.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      els.dropzone.classList.remove('is-dragover');
      if (e.dataTransfer?.files) handleIncomingFiles(e.dataTransfer.files);
    });

    for (const btn of els.formatBtns) {
      btn.addEventListener('click', () => {
        state.format = btn.dataset.format;
        syncControls();
        scheduleReprocess(true);
      });
    }

    els.inputQuality.addEventListener('input', () => {
      const pct = Number(els.inputQuality.value);
      state.quality = Math.max(0.1, Math.min(1, pct / 100));
      els.qualityValue.textContent = `${pct}%`;
      scheduleReprocess(false);
    });

    els.inputScale.addEventListener('change', () => {
      state.scale = Number(els.inputScale.value) || 1;
      scheduleReprocess(true);
    });

    els.inputBgColor.addEventListener('input', () => {
      state.bgColor = els.inputBgColor.value;
      els.bgColorHex.textContent = state.bgColor.toUpperCase();
      scheduleReprocess(false);
    });

    els.compareSlider.addEventListener('input', () => setCompareSplit(els.compareSlider.value));

    let dragging = false;
    const moveSplit = (clientX) => {
      const rect = els.compareStage.getBoundingClientRect();
      if (rect.width > 0) setCompareSplit(((clientX - rect.left) / rect.width) * 100);
    };
    els.compareStage.addEventListener('pointerdown', (e) => {
      dragging = true;
      els.compareStage.setPointerCapture(e.pointerId);
      moveSplit(e.clientX);
    });
    els.compareStage.addEventListener('pointermove', (e) => { if (dragging) moveSplit(e.clientX); });
    els.compareStage.addEventListener('pointerup', () => { dragging = false; });
    els.compareStage.addEventListener('pointercancel', () => { dragging = false; });

    els.downloadZipBtn.addEventListener('click', downloadAllZip);
    els.clearAllBtn.addEventListener('click', clearAllItems);

    window.addEventListener('pagehide', () => {
      for (const item of state.items) revokeAllUrls(item);
    });
  }

  function boot() {
    initCommon();
    syncControls();
    initEvents();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
