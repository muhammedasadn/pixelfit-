/* ==========================================================================
   PixelFit — Photo & Signature Resizer (Optimized, works on http:// & file://)
   100% client-side: decoding, resizing, compression, and ZIP export all run
   in your browser. Files never leave your device.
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
  const {
    initCommon,
    formatBytes,
    stripExtension,
    showToast,
    openProModal
  } = window.PixelFit;

/* --------------------------------------------------------------------------
   PRESETS — Edit this array to add, modify, or remove quick presets.
   Fields:
     id     : unique identifier string
     label  : short chip label
     width  : exact output width in px (null for Custom)
     height : exact output height in px (null for Custom)
     maxKB  : optional target max file size in KB (null for no limit)
     fit    : default fit mode ('cover' | 'contain' | 'stretch' | null)
   -------------------------------------------------------------------------- */
const PRESETS = [
  { id: 'passport',  label: 'Passport Photo',     width: 200,  height: 230,  maxKB: 50,  fit: 'cover' },
  { id: 'signature', label: 'Signature',          width: 140,  height: 60,   maxKB: 30,  fit: 'contain' },
  { id: 'photo-35',  label: 'Photo 3.5 × 4.5 cm', width: 413,  height: 531,  maxKB: 100, fit: 'cover' },
  { id: 'aadhaar',   label: 'Aadhaar/ID Upload',  width: 600,  height: 600,  maxKB: 200, fit: 'contain' },
  { id: 'custom',    label: 'Custom',             width: null, height: null, maxKB: null, fit: null }
];

const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SUPPORTED_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const FORMAT_META = {
  'image/jpeg': { ext: 'jpg', label: 'JPG' },
  'image/png':  { ext: 'png', label: 'PNG' },
  'image/webp': { ext: 'webp', label: 'WebP' }
};

const FIT_HINTS = {
  stretch: 'Stretches the image to fill exact width and height.',
  contain: 'Fits the whole image inside the box with background padding.',
  cover:   'Crops the center cleanly to fill exact dimensions.'
};

const state = {
  items: [],
  selectedId: null,
  activePresetId: 'passport',
  width: 200,
  height: 230,
  lockRatio: false,
  lockedRatio: 200 / 230,
  fitMode: 'cover',
  format: 'image/jpeg',
  maxSizeValue: 50,
  sizeUnit: 'KB',
  bgColor: '#ffffff',
  runId: 0,
  isProcessing: false,
  nextId: 1
};

const els = {
  dropzone: document.getElementById('dropzone'),
  chooseFilesBtn: document.getElementById('choose-files-btn'),
  fileInput: document.getElementById('file-input'),
  presetGrid: document.getElementById('preset-grid'),
  inputWidth: document.getElementById('input-width'),
  inputHeight: document.getElementById('input-height'),
  lockRatioBtn: document.getElementById('lock-ratio-btn'),
  fitBtns: Array.from(document.querySelectorAll('[data-fit]')),
  fitHint: document.getElementById('fit-hint'),
  formatBtns: Array.from(document.querySelectorAll('[data-format]')),
  inputMaxSize: document.getElementById('input-max-size'),
  inputSizeUnit: document.getElementById('input-size-unit'),
  inputBgColor: document.getElementById('input-bg-color'),
  bgColorHex: document.getElementById('bg-color-hex'),
  pngHint: document.getElementById('png-hint'),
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
  statResized: document.getElementById('stat-resized'),
  resultsCount: document.getElementById('results-count'),
  resultsEmpty: document.getElementById('results-empty'),
  resultsList: document.getElementById('results-list'),
  downloadZipBtn: document.getElementById('download-zip-btn'),
  clearAllBtn: document.getElementById('clear-all-btn'),
  srStatus: document.getElementById('sr-status')
};

let reprocessTimer = null;

/* --------------------------------------------------------------------------
   EXIF-Aware Decoding & Reusable Canvas Rendering
   -------------------------------------------------------------------------- */
function isSupportedImage(file) {
  if (file.type && SUPPORTED_TYPES.has(file.type.toLowerCase())) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return SUPPORTED_EXTS.has(ext);
}

/**
 * Decode an image file while honoring EXIF orientation so phone photos
 * remain upright. Closes ImageBitmap immediately after use to free RAM.
 */
async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close()
      };
    } catch {
      // Fallback for older engines that reject createImageBitmap options
    }
  }

  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(tempUrl);
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => {}
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error(`Could not decode ${file.name}`));
    };
    img.src = tempUrl;
  });
}

function renderToCanvas(canvas, ctx, decoded, targetW, targetH, fitMode, format, bgColor) {
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Always fill background for JPG (no alpha) and for Contain padding.
  if (format === 'image/jpeg' || fitMode === 'contain') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, targetW, targetH);
  } else {
    ctx.clearRect(0, 0, targetW, targetH);
  }

  const srcW = decoded.width;
  const srcH = decoded.height;

  if (fitMode === 'stretch') {
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);
  } else if (fitMode === 'contain') {
    const scale = Math.min(targetW / srcW, targetH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    ctx.drawImage(decoded.source, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
  } else {
    const scale = Math.max(targetW / srcW, targetH / srcH);
    const cropW = targetW / scale;
    const cropH = targetH / scale;
    ctx.drawImage(
      decoded.source,
      (srcW - cropW) / 2,
      (srcH - cropH) / 2,
      cropW,
      cropH,
      0,
      0,
      targetW,
      targetH
    );
  }
}

function canvasToBlob(canvas, format, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`Encoding failed for ${format}`))),
      format,
      format === 'image/png' ? undefined : quality
    );
  });
}

/* --------------------------------------------------------------------------
   Compression Loop (Binary Search Quality + Dimension Step-Down Fallback)
   -------------------------------------------------------------------------- */
function getTargetBytes() {
  if (state.format === 'image/png') return null;
  const val = Number(state.maxSizeValue);
  if (!Number.isFinite(val) || val <= 0) return null;
  return Math.round(val * (state.sizeUnit === 'MB' ? 1024 * 1024 : 1024));
}

/**
 * Binary-search JPEG/WebP quality across [0.1, 0.95] to return the largest
 * encoded Blob that fits within targetBytes.
 */
async function binarySearchQuality(canvas, format, targetBytes) {
  const MIN_Q = 0.1;
  const MAX_Q = 0.95;

  // Fast path: highest quality already fits under limit.
  const high = await canvasToBlob(canvas, format, MAX_Q);
  if (high.size <= targetBytes) return { blob: high, quality: MAX_Q, overLimit: false };

  // Lower-bound check: decide quickly if pixel scaling down is required.
  const low = await canvasToBlob(canvas, format, MIN_Q);
  if (low.size > targetBytes) return { blob: low, quality: MIN_Q, overLimit: true };

  let lo = MIN_Q;
  let hi = MAX_Q;
  let bestBlob = low;
  let bestQ = MIN_Q;

  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    const candidate = await canvasToBlob(canvas, format, mid);
    if (candidate.size <= targetBytes) {
      bestBlob = candidate;
      bestQ = mid;
      lo = mid;
    } else {
      hi = mid;
    }
    if (hi - lo < 0.01) break;
  }

  return { blob: bestBlob, quality: bestQ, overLimit: false };
}

/**
 * Compress a single decoded image using a single reusable canvas.
 * When even quality 0.1 exceeds targetBytes, dimensions step down by 10%
 * per pass until the limit is met (down to a safe 16px floor).
 */
async function compressImage(decoded, settings) {
  const { width, height, fitMode, format, bgColor, targetBytes } = settings;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: format !== 'image/jpeg' });
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  // PNG (lossless) or no target limit → single encode pass at exact pixels.
  if (format === 'image/png' || !targetBytes) {
    renderToCanvas(canvas, ctx, decoded, width, height, fitMode, format, bgColor);
    const quality = format === 'image/png' ? null : 0.92;
    const blob = await canvasToBlob(canvas, format, quality);
    return { blob, outW: width, outH: height, quality, scaledDown: false };
  }

  let curW = width;
  let curH = height;
  let scaledDown = false;
  let lastResult = null;

  for (let step = 0; step <= 20; step++) {
    renderToCanvas(canvas, ctx, decoded, curW, curH, fitMode, format, bgColor);
    const attempt = await binarySearchQuality(canvas, format, targetBytes);
    lastResult = { blob: attempt.blob, outW: curW, outH: curH, quality: attempt.quality, scaledDown };

    if (!attempt.overLimit || (curW <= 16 && curH <= 16)) return lastResult;

    const nextW = Math.max(16, Math.round(curW * 0.9));
    const nextH = Math.max(16, Math.round(curH * 0.9));
    if (nextW === curW && nextH === curH) return lastResult;

    curW = nextW;
    curH = nextH;
    scaledDown = true;
  }

  return lastResult;
}

/* --------------------------------------------------------------------------
   Sequential Non-Blocking Batch Processing
   -------------------------------------------------------------------------- */
function getSettingsSnapshot() {
  return {
    width: Math.min(8000, Math.max(16, Math.round(Number(state.width) || 200))),
    height: Math.min(8000, Math.max(16, Math.round(Number(state.height) || 230))),
    fitMode: state.fitMode,
    format: state.format,
    bgColor: state.bgColor,
    targetBytes: getTargetBytes()
  };
}

function setProgress(visible, done = 0, total = 0, label = 'Processing…') {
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
  const settings = getSettingsSnapshot();
  const total = itemsToProcess.length;
  let scaledDownCount = 0;
  let failedCount = 0;

  setProgress(true, 0, total, 'Processing images…');
  els.srStatus.textContent = `Processing ${total} ${total === 1 ? 'image' : 'images'}.`;

  for (let i = 0; i < total; i++) {
    if (currentRun !== state.runId) return;

    const item = itemsToProcess[i];
    setProgress(true, i, total, `Processing ${item.name}…`);

    // Yield once per file so the UI & progress bar remain responsive.
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    let decoded = null;
    try {
      decoded = await decodeImage(item.file);
      item.origW = decoded.width;
      item.origH = decoded.height;

      const output = await compressImage(decoded, settings);
      if (currentRun !== state.runId) {
        decoded.cleanup();
        return;
      }

      revokeResultUrl(item);
      item.resultBlob = output.blob;
      item.resultUrl = URL.createObjectURL(output.blob);
      item.outW = output.outW;
      item.outH = output.outH;
      item.scaledDown = output.scaledDown;
      item.format = settings.format;
      item.targetBytes = settings.targetBytes;
      item.error = null;
      if (output.scaledDown) scaledDownCount++;
    } catch (err) {
      item.error = err?.message || 'Processing failed';
      failedCount++;
    } finally {
      if (decoded) decoded.cleanup();
    }

    setProgress(true, i + 1, total, i + 1 === total ? 'Done!' : `Processed ${item.name}`);
    render();
  }

  if (currentRun !== state.runId) return;
  state.isProcessing = false;
  window.setTimeout(() => {
    if (!state.isProcessing) setProgress(false);
  }, 850);

  if (scaledDownCount > 0) {
    showToast(
      `Pixel size was reduced on ${scaledDownCount} ${scaledDownCount === 1 ? 'image' : 'images'} to fit under the limit.`,
      'warning',
      5200
    );
  }
  if (failedCount > 0) {
    showToast(`Could not process ${failedCount} ${failedCount === 1 ? 'image' : 'images'}.`, 'error');
  }
  els.srStatus.textContent = `Finished processing ${total} ${total === 1 ? 'image' : 'images'}.`;
}

function scheduleReprocess(immediate = false) {
  clearTimeout(reprocessTimer);
  if (state.items.length === 0) return;
  if (immediate) processAllItems();
  else reprocessTimer = window.setTimeout(() => processAllItems(), 200);
}

/* --------------------------------------------------------------------------
   File Actions & Bulk ZIP
   -------------------------------------------------------------------------- */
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
    showToast(`Unsupported file type: ${preview}${more}. Use JPG, PNG, or WebP.`, 'error', 5000);
  }
  if (valid.length === 0) return;

  // Monetization hook: active only when CONFIG.PRO_ENABLED is true.
  let filesToAdd = valid;
  if (CONFIG.PRO_ENABLED) {
    const remaining = CONFIG.FREE_BATCH_LIMIT - state.items.length;
    if (remaining <= 0) {
      openProModal(`Free mode supports up to ${CONFIG.FREE_BATCH_LIMIT} images per batch. Upgrade to Pro for unlimited resizing.`);
      return;
    }
    if (valid.length > remaining) {
      openProModal(`Free mode supports up to ${CONFIG.FREE_BATCH_LIMIT} images per batch. Adding the first ${remaining}.`);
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
    scaledDown: false,
    format: state.format,
    targetBytes: getTargetBytes(),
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
  const ext = FORMAT_META[item.format]?.ext || 'jpg';
  return `${stripExtension(item.name)}-resized.${ext}`;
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
    showToast('No resized images ready to download yet.', 'warning');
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
    a.download = 'pixelfit-resized.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(zipUrl), 10000);
    showToast(`Downloaded ${ready.length} images as ZIP.`, 'success');
  } catch (err) {
    showToast(`ZIP export failed: ${err?.message || 'unknown error'}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

/* --------------------------------------------------------------------------
   Rendering (Batched with DocumentFragment)
   -------------------------------------------------------------------------- */
function renderPresets() {
  const frag = document.createDocumentFragment();
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-chip${preset.id === state.activePresetId ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(preset.id === state.activePresetId));

    const label = document.createElement('span');
    label.className = 'preset-chip-label';
    label.textContent = preset.label;

    const meta = document.createElement('span');
    meta.className = 'preset-chip-meta tabular';
    meta.textContent = preset.width ? `${preset.width}×${preset.height} px • ${preset.maxKB} KB` : 'Your own size';

    btn.append(label, meta);
    btn.addEventListener('click', () => applyPreset(preset));
    frag.appendChild(btn);
  }
  els.presetGrid.replaceChildren(frag);
}

function applyPreset(preset) {
  state.activePresetId = preset.id;
  if (preset.id !== 'custom') {
    state.width = preset.width;
    state.height = preset.height;
    state.lockedRatio = preset.width / preset.height;
    state.maxSizeValue = preset.maxKB;
    state.sizeUnit = 'KB';
    if (preset.fit) state.fitMode = preset.fit;

    els.inputWidth.value = String(state.width);
    els.inputHeight.value = String(state.height);
    els.inputMaxSize.value = String(state.maxSizeValue);
    els.inputSizeUnit.value = state.sizeUnit;
    syncSegmentedControls();
  }
  renderPresets();
  scheduleReprocess(true);
}

function syncSegmentedControls() {
  for (const btn of els.fitBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.fit === state.fitMode));
  }
  els.fitHint.textContent = FIT_HINTS[state.fitMode] || '';

  for (const btn of els.formatBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.format === state.format));
  }
  els.pngHint.hidden = state.format !== 'image/png';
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
    const scaled = selected.scaledDown ? ' (scaled)' : '';
    els.statResized.textContent = `${selected.outW}×${selected.outH} px${scaled} • ${formatBytes(selected.resultBlob.size)} ${fmt}`;
  } else if (selected.error) {
    els.statResized.textContent = `Error: ${selected.error}`;
  } else {
    els.statResized.textContent = 'Processing…';
  }
}

function createStatusBadge(item) {
  const badge = document.createElement('span');
  badge.className = 'badge';
  if (item.error) {
    badge.classList.add('badge-over');
    badge.textContent = 'Error';
  } else if (!item.resultBlob) {
    badge.classList.add('badge-neutral');
    badge.textContent = 'Processing…';
  } else if (item.format === 'image/png') {
    badge.classList.add('badge-neutral');
    badge.textContent = 'PNG lossless';
  } else if (!item.targetBytes) {
    badge.classList.add('badge-neutral');
    badge.textContent = 'Ready';
  } else if (item.resultBlob.size <= item.targetBytes) {
    badge.classList.add('badge-under');
    badge.textContent = 'Under limit';
  } else {
    badge.classList.add('badge-over');
    badge.textContent = 'Over limit';
  }
  return badge;
}

function renderResults() {
  const count = state.items.length;
  els.resultsCount.textContent = `${count} ${count === 1 ? 'file' : 'files'}`;
  els.resultsEmpty.hidden = count > 0;
  els.clearAllBtn.hidden = count === 0;
  els.downloadZipBtn.hidden = count <= 1;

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
    nameBtn.textContent = item.name;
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
    badges.appendChild(createStatusBadge(item));
    if (item.scaledDown) {
      const s = document.createElement('span');
      s.className = 'badge badge-soon';
      s.textContent = 'Size reduced';
      badges.appendChild(s);
    }

    info.append(nameBtn, meta, badges);

    const actions = document.createElement('div');
    actions.className = 'result-item-actions';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'btn btn-secondary btn-sm';
    dlBtn.textContent = 'Download';
    dlBtn.disabled = !item.resultBlob;
    dlBtn.setAttribute('aria-label', `Download resized ${item.name}`);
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

/* --------------------------------------------------------------------------
   Event Wiring
   -------------------------------------------------------------------------- */
function initEvents() {
  // Prevent accidentally dropping a file outside the dropzone from navigating away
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

  els.inputWidth.addEventListener('input', () => {
    const val = Math.round(Number(els.inputWidth.value));
    if (!Number.isFinite(val) || val < 16) return;
    state.width = Math.min(8000, val);
    if (state.lockRatio && state.lockedRatio > 0) {
      state.height = Math.min(8000, Math.max(16, Math.round(state.width / state.lockedRatio)));
      els.inputHeight.value = String(state.height);
    }
    state.activePresetId = 'custom';
    renderPresets();
    scheduleReprocess(false);
  });

  els.inputHeight.addEventListener('input', () => {
    const val = Math.round(Number(els.inputHeight.value));
    if (!Number.isFinite(val) || val < 16) return;
    state.height = Math.min(8000, val);
    if (state.lockRatio && state.lockedRatio > 0) {
      state.width = Math.min(8000, Math.max(16, Math.round(state.height * state.lockedRatio)));
      els.inputWidth.value = String(state.width);
    }
    state.activePresetId = 'custom';
    renderPresets();
    scheduleReprocess(false);
  });

  els.lockRatioBtn.addEventListener('click', () => {
    state.lockRatio = !state.lockRatio;
    if (state.lockRatio) {
      const sel = state.items.find((item) => item.id === state.selectedId);
      if (sel?.origW && sel?.origH) state.lockedRatio = sel.origW / sel.origH;
      else if (state.width > 0 && state.height > 0) state.lockedRatio = state.width / state.height;
    }
    els.lockRatioBtn.setAttribute('aria-pressed', String(state.lockRatio));
  });

  for (const btn of els.fitBtns) {
    btn.addEventListener('click', () => {
      state.fitMode = btn.dataset.fit;
      syncSegmentedControls();
      scheduleReprocess(true);
    });
  }

  for (const btn of els.formatBtns) {
    btn.addEventListener('click', () => {
      state.format = btn.dataset.format;
      syncSegmentedControls();
      scheduleReprocess(true);
    });
  }

  els.inputMaxSize.addEventListener('input', () => {
    const raw = els.inputMaxSize.value.trim();
    state.maxSizeValue = raw === '' ? null : Number(raw);
    state.activePresetId = 'custom';
    renderPresets();
    scheduleReprocess(false);
  });

  els.inputSizeUnit.addEventListener('change', () => {
    state.sizeUnit = els.inputSizeUnit.value;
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
  renderPresets();
  syncSegmentedControls();
  initEvents();
  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
})();
