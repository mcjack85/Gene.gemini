// Coordinates are points on the A4 detailed report, measured from the top left.
// The summary's empty boxes are not evidence of a normal result.
const WIDTH = 595.32;
const SCALE = 2.5;
const MODES = ["MALE", "FEMALE"];
const clean = str => str.replace(/\s+/g, "").replace(/[−–]/g, "-").toUpperCase();

export class ReportError extends Error {}

function templates(config) {
  const forms = new Map();
  for (const mode of MODES) {
    for (const [name, ids] of Object.entries(config.tables[mode])) {
      const key = ids.map(clean).join("|");
      if (!forms.has(key)) forms.set(key, { name, ids, modes: [] });
      forms.get(key).modes.push(mode);
    }
  }
  return forms;
}

// Accept only exact values from the active panel. An unmarked, contradictory
// or unreadable row stays empty, including an ambiguous APOE normal group.
export function readLevel(gene, side, variant, apoe) {
  if (side !== "left" && side !== "right") return null;
  if (gene.id === "APOE") {
    if (!Object.hasOwn(gene.levels, apoe)) return null;
    const hasE4 = gene.levels[apoe].count > 0;
    return hasE4 === (side === "right") && variant === (hasE4 ? apoe : "") ? apoe : null;
  }
  if (side === "left") return variant === "" ? "NORMAL" : null;
  for (const key of ["HETERO", "HOMO"]) {
    if (gene.levels[key].genotype === variant) return key;
  }
  return null;
}

export function combinePages(pages, config, sex = null) {
  const sections = new Set();
  const seen = new Map();
  let modes = sex ? [sex] : MODES;
  for (const { form, rows, number } of pages) {
    modes = modes.filter(mode => form.modes.includes(mode));
    if (!modes.length || sections.has(form.name)) {
      throw new ReportError("검사 종류가 서로 다르거나 같은 검사표가 반복됩니다. 한 사람의 결과지 한 부만 선택해 주세요.");
    }
    sections.add(form.name);
    for (const { id, level, preview } of rows) {
      if (!seen.has(id)) seen.set(id, { pages: [], values: new Set(), previews: [] });
      const item = seen.get(id);
      item.pages.push(number);
      if (preview && !item.values.has(level)) item.previews.push({ number, preview });
      item.values.add(level);
    }
  }
  if (!pages.length) throw new ReportError("검사 상세표를 찾지 못했습니다. 유전자 검사 상세표가 포함된 원본 PDF 또는 선명한 스캔본을 선택해 주세요.");
  if (modes.length !== 1) throw new ReportError("남성·여성 검사 구분이 어렵습니다. 성별 전용 항목이 포함된 전체 결과지를 선택해 주세요.");
  const mode = modes[0];
  const levels = {};
  const items = [...config[mode], ...config.methylationIds.map(id => ({ id }))].map(({ id, levels: options }) => {
    const item = seen.get(id);
    const values = item?.values;
    const key = values?.size === 1 ? [...values][0] : null;
    const valid = options ? Object.hasOwn(options, key) : config.methylationCodes.includes(key);
    if (valid) levels[id] = key;
    const issue = valid ? "" : !item ? "찾지 못함" : values.size > 1 ? "쪽별 불일치" : "판독 불가";
    return { id, pages: item?.pages ?? [], previews: item?.previews ?? [], issue };
  });
  if (!Object.keys(levels).length) throw new ReportError("표시된 결과를 확인할 수 없습니다. 색칠된 칸과 글자가 선명한 원본을 사용해 주세요.");
  return {
    mode, items, levels, scanned: pages.some(p => p.scanned),
    incomplete: sections.size !== Object.keys(config.tables[mode]).length || items.some(i => i.issue)
  };
}

// A cell must be filled on exactly one side. Sample the padding rather
// than the printed reference letters, which appear even when unselected.
function sideAt(image, y, methyl = false) {
  const [left, right] = methyl ? [[439, 477], [495, 535]] : [[219, 255], [267, 299]];
  const lightness = xs => {
    const samples = [];
    for (const x of xs) for (let dy = -2; dy <= 2; dy++) {
      const index = 4 * (Math.round((y + dy) * SCALE) * image.width + Math.round(x * SCALE));
      const [r, g, b] = image.data.subarray(index, index + 3);
      samples.push((r + g + b) / 3);
    }
    return samples.sort((a, b) => a - b)[5];
  };
  const a = lightness(left), b = lightness(right);
  if (Math.max(a, b) < 226 || Math.abs(a - b) < (methyl ? 22 : 65)) return null;
  return a < b ? "left" : "right";
}

function pageWords(items, viewport) {
  const words = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    words.push({ text: clean(item.str), x: x + item.width * viewport.scale / 2, y });
  }
  return words.sort((a, b) => a.x - b.x);
}

function textForm(words, forms) {
  const labels = words.filter(w => w.x > 82 && w.x < 161 && w.y > 484 && w.y < 728 && /^[A-Z0-9-]+$/.test(w.text));
  if (!labels.length) return null;
  const lines = [];
  for (const label of labels.sort((a, b) => a.y - b.y)) {
    if (!lines.length || label.y - lines.at(-1).y > 3) lines.push({ y: label.y, text: "" });
    lines.at(-1).text += label.text;
  }
  const form = forms.get(lines.map(line => line.text).join("|"));
  return form && { form, lines };
}

function readTextTable(image, words, { form, lines }, genes, config) {
  const cell = (y, lo, hi) => words.filter(w => w.x > lo && w.x < hi && Math.abs(w.y - y) < 4)
    .map(w => w.text).join("");
  const upper = new Map([256, 305].map(y => [cell(y, 80, 175), cell(y, 245, 303)]));
  const rows = form.ids.map((id, index) => {
    const gene = genes.get(id);
    const { y } = lines[index];
    const pair = id === "APOE" ? "E2E3/E4" : gene.levels.HETERO.genotype.split("").join("/");
    const refsMatch = cell(y, 162, 213) === pair && cell(y, 214, 262) === pair.split("/")[0];
    // The lower APOE reference group is NOT the patient's exact genotype.
    const exact = upper.get(clean(id));
    const level = refsMatch ? readLevel(gene, sideAt(image, y - 4), cell(y, 262, 305), exact) : null;
    const mismatch = exact && exact !== gene.levels[level]?.genotype;
    return { id, level: mismatch ? null : level, y: y - 4 };
  });
  for (const id of config.methylationIds) {
    const label = words.find(w => w.x > 345 && w.x < 430 && w.y > 505 && w.y < 705 && w.text === id);
    if (!label) continue;
    const { y } = label;
    const side = cell(y, 431, 487) === "TG" && cell(y, 488, 544) === "CG" && sideAt(image, y - 4, true);
    rows.push({ id, level: side ? (side === "left" ? "TG" : "CG") : null, y: y - 4 });
  }
  return { form, rows };
}

// Keep only the matching strip in memory for the review dialog. The upper
// APOE call is shown instead of the ambiguous grouped reference below.
function strip(canvas, row, config) {
  const [x, y, w, h] = row.id === "APOE" ? [251, row.apoeY ?? 240, 51, 25]
    : config.methylationIds.includes(row.id) ? [344, row.y - 7, 199, 14] : [81, row.y - 7, 223, 14];
  const preview = document.createElement("canvas");
  preview.width = Math.round(w * SCALE);
  preview.height = Math.round(h * SCALE);
  preview.getContext("2d").drawImage(canvas, -Math.round(x * SCALE), -Math.round(y * SCALE));
  return preview;
}

async function readPage(page, forms, genes, config, signal) {
  const scale = WIDTH / page.getViewport({ scale: 1, rotation: 0 }).width;
  const viewport = page.getViewport({ scale, rotation: 0 });
  if (!(viewport.height > 785 && viewport.height < 895)) return {};
  const words = pageWords((await page.getTextContent()).items, viewport);
  const sex = words.find(w => w.x > 457 && w.x < 490 && w.y > 152 && w.y < 163 && /^[MF](?:\/\d{0,3})?$/.test(w.text));
  const table = textForm(words, forms);
  if (!table && sex) return { sex: sex.text[0] };

  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  const view = page.getViewport({ scale: scale * SCALE, rotation: 0 });
  canvas.width = Math.ceil(view.width);
  canvas.height = Math.ceil(view.height);
  try {
    const task = page.render({ canvas, viewport: view, annotationMode: 0 });
    const cancel = () => task.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try { await task.promise; } finally { signal.removeEventListener("abort", cancel); }
    const image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const result = table ? readTextTable(image, words, table, genes, config) : readScan(canvas, image, forms, genes, config);
    if (!result) return {};
    for (const row of result.rows) row.preview = strip(canvas, row, config);
    return result;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function readReport(file, config, { signal = new AbortController().signal, progress } = {}) {
  if (file.size > 40 * 1024 * 1024) throw new ReportError("40MB 이하의 PDF 파일을 선택해 주세요.");
  if (!(await file.slice(0, 1024).text()).includes("%PDF-")) throw new ReportError("PDF 파일을 선택해 주세요.");
  const pdf = await import("/pdfjs/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  const root = location.origin + "/pdfjs/";
  const task = pdf.getDocument({
    data, isEvalSupported: false, enableXfa: false, stopAtErrors: true, verbosity: 0,
    cMapUrl: root + "cmaps/", cMapPacked: true, standardFontDataUrl: root + "standard_fonts/",
    wasmUrl: root + "wasm/", maxImageSize: 24000000
  });
  let destruction;
  const destroy = () => destruction ??= task.destroy();
  signal.addEventListener("abort", destroy, { once: true });
  try {
    const doc = await task.promise;
    if (doc.numPages > 60) throw new ReportError("60쪽 이하의 결과지 한 부를 선택해 주세요.");
    const forms = templates(config);
    const genes = new Map(MODES.flatMap(m => config[m].map(g => [g.id, g])));
    const pages = [];
    let sex;
    for (let number = 1; number <= doc.numPages; number++) {
      signal.throwIfAborted();
      progress?.(number, doc.numPages);
      const page = await doc.getPage(number);
      try {
        const result = await readPage(page, forms, genes, config, signal);
        if (result.sex) {
          if (sex) throw new ReportError("결과지 한 부만 선택해 주세요.");
          sex = result.sex === "M" ? "MALE" : "FEMALE";
        }
        if (result.form) pages.push({ ...result, number });
      } finally { page.cleanup(); }
    }
    signal.throwIfAborted();
    return combinePages(pages, config, sex);
  } catch (error) {
    if (error.name === "PasswordException") throw new ReportError("암호가 걸린 PDF입니다. 잠금을 해제한 사본을 선택해 주세요.");
    if (error.name === "InvalidPDFException") throw new ReportError("PDF가 손상됐거나 비어 있습니다. 원본을 다시 내려받아 선택해 주세요.");
    throw error;
  } finally {
    signal.removeEventListener("abort", destroy);
    await destroy();
  }
}

// Image-only reports. Look for the grey header spanning both tables,
// then locate the actual printed rows instead of assuming a page number.
function locateHeader(image) {
  const { data, width } = image;
  let height = 0;
  for (let y = Math.floor(435 * SCALE); y < 580 * SCALE; y++) {
    let grey = 0;
    for (let x = 50; x <= 540; x += 5) {
      const i = (y * width + Math.round(x * SCALE)) * 4;
      if (data[i] > 148 && data[i] < 221 && Math.abs(data[i] - data[i + 2]) < 20) grey++;
    }
    if (grey >= 65) height++;
    else {
      if (height >= 11 * SCALE && height < 20 * SCALE) {
        const inside = x => {
          let dark = 0;
          for (let row = y - height; row < y; row++) {
            if (data[4 * (row * width + x) + 1] < 220) dark++;
          }
          return dark > height * .65;
        };
        let left = Math.round(115 * SCALE), right = Math.round(474 * SCALE);
        while (left > 0 && inside(left - 1)) left--;
        while (right < width && inside(right)) right++;
        const scale = (right - left) / (544.2 - 43.68);
        if (scale > .85 * SCALE && scale < 1.09 * SCALE) return { left, bottom: y, scale };
      }
      height = 0;
    }
  }
  return null;
}

function scanRows(image, top) {
  const { data, width } = image;
  const bands = [];
  for (let y = Math.round((top + 2) * SCALE); y < (top + 168) * SCALE; y++) {
    let ink = 0;
    for (let x = Math.round(85 * SCALE); x < 158 * SCALE; x++) {
      if (data[(y * width + x) * 4 + 1] < 130) ink++;
    }
    if (ink < 3) continue;
    if (!bands.length || y - bands.at(-1).end > 3) bands.push({ start: y });
    bands.at(-1).end = y;
  }
  const centers = bands.filter(b => b.end - b.start >= 3 * SCALE).map(b => (b.start + b.end) / (2 * SCALE));
  if (!centers.length || centers.some((y, i) => Math.abs(y - top - (i + .5) * 170 / centers.length) > 3)) return null;
  return centers;
}

// Small, closed vocabulary OCR. Compare normalized ink masks against text
// drawn locally from the panel names and allowed genotypes. No patient
// images, sample calls, OCR service or downloaded recognition model.
const W = 42, H = 14;
function mask(image, x0, y0, x1, y1, scale = SCALE) {
  const data = image.data, stride = image.width;
  const x = Math.round(x0 * scale), y = Math.round(y0 * scale);
  const w = Math.round(x1 * scale) - x, h = Math.round(y1 * scale) - y;
  const light = new Uint8Array(w * h);
  let total = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = 4 * ((j + y) * stride + i + x);
    // Max channel keeps black text distinct on red and blue backgrounds.
    total += light[j * w + i] = Math.max(data[k], data[k + 1], data[k + 2]);
  }
  const threshold = total / light.length * 0.58;
  let l = w, r = -1, t = h, b = -1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (light[j * w + i] >= threshold) continue;
    l = Math.min(l, i);
    r = Math.max(r, i);
    t = Math.min(t, j);
    b = Math.max(b, j);
  }
  if (r - l < 3 || b - t < 1) return null;
  const vector = new Float32Array(W * H);
  const dx = (r - l + 1) / W, dy = (b - t + 1) / H;
  for (let j = 0; j < H * 3; j++) for (let i = 0; i < W * 3; i++) {
    const src = (t + Math.floor((j + .5) * dy / 3)) * w + l + Math.floor((i + .5) * dx / 3);
    if (light[src] < threshold) vector[Math.floor(j / 3) * W + Math.floor(i / 3)] += 1 / 9;
  }
  return { vector, ratio: (r - l + 1) / (b - t + 1) };
}

const glyphs = new Map();
function references(text) {
  if (!glyphs.has(text)) {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 50;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const refs = ["Arial", "system-ui"].map(font => {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 400, 50);
      ctx.font = "bold 32px " + font;
      ctx.fillStyle = "black";
      ctx.fillText(text, 5, 36);
      return mask(ctx.getImageData(0, 0, 400, 50), 0, 0, 400, 50, 1);
    });
    glyphs.set(text, refs.filter(Boolean));
    canvas.width = canvas.height = 0;
  }
  return glyphs.get(text);
}

function distance(sample, word) {
  if (!sample) return Infinity;
  return Math.min(...references(word).map(ref => {
    let sum = 0;
    for (let i = 0; i < sample.vector.length; i++) sum += (sample.vector[i] - ref.vector[i]) ** 2;
    return sum / sample.vector.length + .21 * Math.abs(Math.log(sample.ratio / ref.ratio));
  }));
}

function recognize(sample, options) {
  const ranked = options.map(text => ({ text, score: distance(sample, text) })).sort((a, b) => a.score - b.score);
  const [best, next] = ranked;
  // A plus has a vertical stroke, while two minus signs form a much
  // flatter mask. Their widths and spacing vary considerably across fonts.
  const signs = options.includes("+-");
  if (signs && (best.text === "+-" ? sample?.ratio >= 4 : sample?.ratio < 4)) return null;
  if (best.score > (signs ? .31 : .23) || next.score - best.score < (signs ? .15 : .018)) return null;
  return best.text;
}

function readScan(canvas, image, forms, genes, config) {
  const header = locateHeader(image);
  if (!header) return null;
  const { left, bottom, scale } = header;
  let top = bottom / SCALE;
  // Printed copies may be centered or reduced to fit a scanner's margins.
  // Normalize the two tables relative to their shared header.
  if (Math.abs(scale - SCALE) > .008 || Math.abs(left - 43.68 * SCALE) > 2) {
    const ctx = canvas.getContext("2d");
    top = 520;
    ctx.drawImage(canvas, left - 43.68 * scale, bottom - top * scale,
      image.width * scale / SCALE, image.height * scale / SCALE, 0, 0, image.width, image.height);
    image = ctx.getImageData(0, 0, image.width, image.height);
  }
  const centers = scanRows(image, top);
  if (!centers) return null;
  const labels = centers.map(y => mask(image, 84, y - 6, 159, y + 6));
  const matches = [...forms.values()].filter(form => form.ids.length === labels.length).map(form => {
    const scores = labels.map((label, i) => distance(label, form.ids[i]));
    return { form, scores, average: scores.reduce((a, b) => a + b, 0) / scores.length };
  }).sort((a, b) => a.average - b.average);
  const [best, other] = matches;
  if (!best || best.average > .25 || other && other.average - best.average < .025) return null;
  const { form } = best;
  const rows = form.ids.map((id, i) => {
    const gene = genes.get(id), y = centers[i];
    const side = sideAt(image, y);
    const printed = mask(image, 265, y - 6, 302, y + 6);
    let variant = "", exact = null;
    const apoeY = top - 290;
    if (id === "APOE") {
      const alleles = [268.1, 285.3].map(x => recognize(mask(image, x - 8, apoeY, x + 8, apoeY + 25), ["E2", "E3", "E4"]));
      if (alleles.every(Boolean)) exact = alleles.join("");
    }
    if (side === "right") {
      const options = Object.values(gene.levels).filter(v => v.count > 0).map(v => v.genotype);
      variant = recognize(printed, options);
    }
    // A changed row order must not silently transpose similar names such
    // as P53 and TP53. The row itself must support the matched form.
    const differentLabel = [...genes.keys()].some(candidate =>
      candidate !== id && distance(labels[i], candidate) + .025 < best.scores[i]);
    const valid = !differentLabel && best.scores[i] < .32 && !(side === "left" && printed);
    return { id, y, apoeY, level: valid ? readLevel(gene, side, variant, exact) : null };
  });
  config.methylationIds.forEach((id, i) => {
    const y = top + (i + .5) * 85;
    if (distance(mask(image, 348, y - 7, 425, y + 7), id) > .26) return;
    const refsMatch = distance(mask(image, 445, y - 7, 474, y + 7), "TG") < .26 &&
      distance(mask(image, 501, y - 7, 530, y + 7), "CG") < .26;
    const side = refsMatch && sideAt(image, y, true);
    const value = side === "left" ? "TG" : "CG";
    rows.push({ id, y, level: side ? value : null });
  });
  return { form, rows, scanned: true };
}
