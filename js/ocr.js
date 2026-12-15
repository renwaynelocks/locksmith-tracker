// Reads the text in a photo or screenshot, right on the device (free, private).
// The reader (about 7 MB) downloads the first time it's used, then works offline.
const BASE = new URL('../vendor/tesseract/', import.meta.url).href;
let workerPromise = null;
let progressCb = () => {};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('download'));
    document.head.appendChild(s);
  });
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      await loadScript(BASE + 'tesseract.min.js');
      return window.Tesseract.createWorker('eng', 1, {
        workerPath: BASE + 'worker.min.js',
        corePath: BASE,
        langPath: BASE.replace(/\/$/, ''),
        gzip: true,
        workerBlobURL: false,
        logger: (m) => progressCb(m),
      });
    })().catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

// Turn the picture into clean black-on-white text for the reader.
// Dark-mode screenshots (light text on dark) are flipped.
async function prepare(file) {
  let src;
  try { src = await createImageBitmap(file); } catch {
    src = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img); img.onerror = () => reject(new Error('image'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = src.width, h0 = src.height;
  const scale = Math.min(1, 2400 / Math.max(w0, h0));
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = g;
    total += g;
  }
  const dark = total / (w * h) < 110;
  if (dark) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  ctx.putImageData(img, 0, 0);
  return c;
}

// onProgress(text) gets short status messages for the screen.
export async function readImage(file, onProgress = () => {}) {
  progressCb = (m) => {
    if (m.status === 'recognizing text') onProgress(`Reading… ${Math.round((m.progress || 0) * 100)}%`);
    else if (/load|initializ/.test(m.status || '')) onProgress('Getting the reader ready… (first time takes a moment)');
  };
  onProgress('Getting the reader ready…');
  let worker;
  try { worker = await getWorker(); } catch (e) {
    throw new Error(navigator.onLine ? 'Couldn’t start the photo reader. Try again.' : 'You’re offline. Connect once so the photo reader can download, then it works offline.');
  }
  const canvas = await prepare(file);
  const { data } = await worker.recognize(canvas);
  return data.text || '';
}
