/**
 * Manifest-driven asset loader.
 *
 * tech-plan.md s4: only `accepted` jobs are ever loaded or drawn, every crop is derived from
 * the job's own pipeline-meta.json, and no frame count, cell size or grid shape is written in
 * src/. All decoding happens before the first gameplay frame - a loading screen covers it, so
 * pop-in is structurally impossible.
 */

/** One loaded job: the image plus a data-derived slice table. */
class Sheet {
  constructor(id, img, slices, meta) {
    this.id = id;
    this.img = img;
    this.slices = slices;      // 0-based array of {sx, sy, sw, sh, label}
    this.meta = meta;
    this.frames = slices.length;
  }

  /** Pack cells are addressed 1-based row-major, matching the manifest `consumer` text. */
  cell(i1) {
    return this.slices[i1 - 1] ?? this.slices[0];
  }

  frame(i0) {
    return this.slices[((i0 % this.frames) + this.frames) % this.frames];
  }
}

/**
 * Build a slice table from whichever pipeline-meta shape a job emitted.
 *
 * Two shapes occur in this game and both are fully data-derived:
 *   A) top-level  {rows, cols, cell_size, frames:[...]}          - most jobs
 *   B) nested     {sheet:{rows, cols, cell_width, cell_height}}  - bin-socket-pack
 * A single baked plate with no metadata degrades to one full-image slice.
 */
function sliceTable(meta, img) {
  if (!meta) return [{ sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight, label: 'single' }];

  const sheet = meta.sheet ?? meta;
  const rows = sheet.rows ?? 1;
  const cols = sheet.cols ?? 1;
  const cw = sheet.cell_width ?? sheet.cell_size ?? Math.floor(img.naturalWidth / cols);
  const ch = sheet.cell_height ?? sheet.cell_size ?? Math.floor(img.naturalHeight / rows);

  const labels = meta.frame_labels ?? (meta.frames ?? []).map((f) => f?.name).filter(Boolean);
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      out.push({ sx: c * cw, sy: r * ch, sw: cw, sh: ch, label: labels[i] ?? `cell-${i + 1}` });
    }
  }
  return out;
}

/** Opaque bounding box of one decoded cell. */
function alphaBox(data, w, h) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x0: minX, y0: minY, x1: maxX, y1: maxY };
}

/**
 * The largest rectangle of unbroken FLAT surface in a cell, as fractions of the cell.
 *
 * This is what "the usable face of the plaque" actually means, and it is a property of the
 * art. Modelling it as a fixed percentage inset of the frame is a guess, and the guess this
 * game shipped with (8.5% / 10.5%) was far too small: the plaque's rim, light seam and vent
 * eat ~21% of its height at the top and ~18% at the bottom, so overlay copy laid out against
 * the guessed rect ran onto the frame.
 *
 * Method: take the colour at the centre of the opaque box (which, for a plaque whose brief
 * demanded an empty middle, IS the face colour), mask every opaque pixel close to it, and
 * find the maximum-area rectangle in that mask with the standard largest-rectangle-in-a-
 * histogram sweep. Returns null when the cell has no flat interior, which is the normal
 * answer for a character or FX sheet - nothing reads `face` for those.
 */
function flatFace(data, w, h, box) {
  const cx = (box.x0 + box.x1) >> 1;
  const cy = (box.y0 + box.y1) >> 1;
  const s = (cy * w + cx) * 4;
  if (data[s + 3] <= 200) return null;
  const br = data[s], bg = data[s + 1], bb = data[s + 2];
  const TOL = 90;   // manhattan RGB distance still readable as the same flat surface

  const heights = new Int32Array(w);
  const stackX = new Int32Array(w + 1);
  const stackH = new Int32Array(w + 1);
  let best = 0, bx0 = 0, by0 = 0, bx1 = -1, by1 = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const flat = data[i + 3] > 200
        && Math.abs(data[i] - br) + Math.abs(data[i + 1] - bg) + Math.abs(data[i + 2] - bb) < TOL;
      heights[x] = flat ? heights[x] + 1 : 0;
    }
    let sp = 0;
    for (let x = 0; x <= w; x++) {
      const hx = x < w ? heights[x] : 0;
      let start = x;
      while (sp > 0 && stackH[sp - 1] > hx) {
        sp--;
        const rectH = stackH[sp];
        const area = rectH * (x - stackX[sp]);
        if (area > best) {
          best = area;
          bx0 = stackX[sp]; bx1 = x - 1; by0 = y - rectH + 1; by1 = y;
        }
        start = stackX[sp];
      }
      stackX[sp] = start; stackH[sp] = hx; sp++;
    }
  }
  if (bx1 < bx0) return null;
  return { x0: bx0 / w, y0: by0 / h, x1: (bx1 + 1) / w, y1: (by1 + 1) / h };
}

/**
 * Measure a sheet cell, once, at load time: its alpha box, its anchor line, and its flat face.
 *
 * The mitt is anchored by its contact edge rather than by the top-left of its frame
 * (quality-bar s2 / style-bible s7), and where that edge sits inside the cell is a property
 * of the art, not a number to hardcode. Measured from frame 0 and reused for every frame,
 * which is valid precisely because the accepted sheet has 0 px contact-edge drift. The same
 * decoded pixels also give the flat face the modal overlays lay their copy out against.
 */
function measurePlate(img, slice) {
  const c = document.createElement('canvas');
  c.width = slice.sw;
  c.height = slice.sh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, slice.sx, slice.sy, slice.sw, slice.sh, 0, 0, slice.sw, slice.sh);
  const { data } = g.getImageData(0, 0, slice.sw, slice.sh);

  const box = alphaBox(data, slice.sw, slice.sh);
  if (!box) {
    return { x0: 0, y0: 0, x1: slice.sw - 1, y1: slice.sh - 1, bottomFrac: 1, centreFrac: 0.5, face: null };
  }
  return {
    ...box,
    bottomFrac: (box.y1 + 1) / slice.sh,
    centreFrac: ((box.x0 + box.x1) / 2) / slice.sw,
    face: flatFace(data, slice.sw, slice.sh, box),
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.decode ? img.decode().then(() => resolve(img), () => resolve(img)) : resolve(img));
    img.onerror = () => reject(new Error(`failed to load ${src}`));
    img.src = src;
  });
}

async function loadJSON(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`failed to load ${src} (${res.status})`);
  return res.json();
}

/**
 * Load every accepted manifest job. Resolves to { sheets, manifest, waves }.
 * Rejects loudly with the offending path - a missing asset must never degrade into a
 * missing-texture box on screen.
 */
export async function loadAll(onProgress = () => {}) {
  const manifest = await loadJSON('assets/manifest.json');
  const jobs = manifest.jobs.filter((j) => j.status === 'accepted');
  const waves = await loadJSON('data/waves.json');

  const sheets = {};
  let done = 0;
  const total = jobs.length + 1;
  onProgress(0, total);

  for (const job of jobs) {
    const png = job.expect.find((e) => e.endsWith('.png'));
    if (!png) { done++; onProgress(done, total); continue; }

    const imgPath = png.startsWith('assets/') || png.startsWith('data/')
      ? png
      : `${job.output_dir}/${png}`;
    const img = await loadImage(imgPath);

    let meta = null;
    if (job.expect.some((e) => e.endsWith('pipeline-meta.json'))) {
      meta = await loadJSON(`${job.output_dir}/pipeline-meta.json`);
    }

    const slices = sliceTable(meta, img);
    const sheet = new Sheet(job.id, img, slices, meta);
    sheet.anchor = measurePlate(img, slices[0]);
    sheets[job.id] = sheet;

    done++;
    onProgress(done, total);
  }

  onProgress(total, total);
  return { sheets, manifest, waves };
}

/**
 * Frame index for a sheet animation.
 * `frames` comes from the asset's metadata, `fps` from style-bible s8 via tuning.js - so a
 * regenerated sheet with a different frame count needs no code change.
 */
export function frameAt(t, fps, frames, { loop = true, pingpong = false } = {}) {
  if (frames <= 1) return 0;
  const i = Math.floor(t * fps);
  if (pingpong) {
    const period = frames * 2 - 2;
    const k = ((i % period) + period) % period;
    return k < frames ? k : period - k;
  }
  if (loop) return ((i % frames) + frames) % frames;
  return Math.min(i, frames - 1);
}

export function animDone(t, fps, frames) {
  return t * fps >= frames;
}
