// تعبئة قوالب Excel الجاهزة مع إبقاء التنسيق والمعادلات كما هي، وإعادة حساب المعادلات،
// ورسم معاينة HTML للورقة الأولى. كل شيء يتم داخل المتصفح.
import '../vendor/jszip.min.js';
import { escapeHtml } from './utils.js';

const JSZip = globalThis.JSZip;
const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const SHEET_PATH = 'xl/worksheets/sheet1.xml';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// ---------------------------------------------------------------------------
// XML والعناوين
// ---------------------------------------------------------------------------

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('تعذرت قراءة قالب الاستمارة.');
  return doc;
}
const toXml = doc =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  new XMLSerializer().serializeToString(doc.documentElement);

const all = (parent, name) => Array.from(parent.getElementsByTagNameNS(MAIN_NS, name));
const child = (parent, name) => parent && Array.from(parent.children).find(el => el.localName === name);
const kids = (parent, name) => parent ? Array.from(parent.children).filter(el => el.localName === name) : [];

const colNumber = letters => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
function colLetters(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}
function splitRef(ref) {
  const m = ref.replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/);
  return { col: colNumber(m[1]), row: Number(m[2]) };
}
const makeRef = (col, row) => colLetters(col) + row;
function splitRange(range) {
  const [a, b = a] = range.split(':').map(splitRef);
  return { c1: a.col, r1: a.row, c2: b.col, r2: b.row };
}

// ---------------------------------------------------------------------------
// حساب المعادلات المستخدمة في الاستمارات: + - * / المقارنة و SUM و IF و IFERROR و MOD
// ---------------------------------------------------------------------------

class CellError { constructor(code) { this.code = code; } }
const isError = v => v instanceof CellError;

function shiftFormula(formula, dCol, dRow) {
  return formula.replace(/("[^"]*")|(\$?)([A-Z]{1,3})(\$?)(\d+)/g,
    (m, text, fixCol, col, fixRow, row) => text ? m :
      fixCol + (fixCol ? col : colLetters(colNumber(col) + dCol)) +
      fixRow + (fixRow ? row : Number(row) + dRow));
}

function toNumber(v) {
  if (isError(v)) return v;
  if (v === null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return Number(v);
  return v.trim() && !isNaN(Number(v)) ? Number(v) : new CellError('#VALUE!');
}

function evaluate(formula, valueOf) {
  const tokens = formula.match(
    /"[^"]*"|\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|[A-Z]+(?=\()|\d+(?:\.\d+)?|<>|<=|>=|[-+*/=<>(),]/g) || [];
  if (tokens.join('') !== formula.replace(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/g, ''))
    throw new Error('معادلة غير مدعومة: ' + formula);
  let i = 0;
  const math = (a, b, fn) => {
    a = toNumber(a); if (isError(a)) return a;
    b = toNumber(b); if (isError(b)) return b;
    return fn(a, b);
  };
  const blankLike = (a, b) => a ?? (typeof b === 'string' ? '' : 0);

  function comparison() {
    let left = additive();
    while (['=', '<>', '<', '>', '<=', '>='].includes(tokens[i])) {
      const op = tokens[i++];
      const right = additive();
      if (isError(left)) continue;
      if (isError(right)) { left = right; continue; }
      const a = blankLike(left, right), b = blankLike(right, left);
      left = op === '=' ? a === b : op === '<>' ? a !== b : op === '<' ? a < b
        : op === '>' ? a > b : op === '<=' ? a <= b : a >= b;
    }
    return left;
  }
  function additive() {
    let left = term();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++];
      left = math(left, term(), (a, b) => op === '+' ? a + b : a - b);
    }
    return left;
  }
  function term() {
    let left = factor();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++];
      left = math(left, factor(), (a, b) =>
        op === '*' ? a * b : b === 0 ? new CellError('#DIV/0!') : a / b);
    }
    return left;
  }
  function factor() {
    const token = tokens[i++];
    if (token === '-') return math(0, factor(), (a, b) => a - b);
    if (token === '(') { const v = comparison(); i++; return v; }
    if (token[0] === '"') return token.slice(1, -1);
    if (/^\d/.test(token)) return Number(token);
    if (tokens[i] === '(') return call(token);
    if (token.includes(':')) {
      const { c1, r1, c2, r2 } = splitRange(token), list = [];
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) list.push(valueOf(makeRef(c, r)));
      return list;
    }
    return valueOf(token.replace(/\$/g, ''));
  }
  function call(name) {
    const args = [];
    i++;
    while (tokens[i] !== ')') { args.push(comparison()); if (tokens[i] === ',') i++; }
    i++;
    if (name === 'IF') return isError(args[0]) ? args[0] : args[0] ? args[1] : args[2] ?? false;
    if (name === 'IFERROR') return isError(args[0]) ? args[1] : args[0];
    if (name === 'MOD') return math(args[0], args[1], (a, b) =>
      b === 0 ? new CellError('#DIV/0!') : a - b * Math.floor(a / b));
    if (name === 'SUM') {
      const values = args.flat();
      return values.find(isError) ?? values.reduce((n, v) => typeof v === 'number' ? n + v : n, 0);
    }
    throw new Error('دالة غير مدعومة: ' + name);
  }
  return comparison() ?? 0;
}

// ---------------------------------------------------------------------------
// القالب
// ---------------------------------------------------------------------------

export class XlsxTemplate {

  // buffer: محتوى الملف الأصلي (ArrayBuffer)
  static async load(buffer) {
    const zip = await JSZip.loadAsync(buffer);
    const read = async path => parseXml(await zip.file(path).async('string'));
    const template = new XlsxTemplate();
    template.original = buffer;
    template.zip = zip;
    template.sheet = await read(SHEET_PATH);
    template.workbook = await read('xl/workbook.xml');
    template.styles = await read('xl/styles.xml');
    template.theme = parseXml(await zip.file('xl/theme/theme1.xml').async('string'));
    template.strings = all(await read('xl/sharedStrings.xml'), 'si')
      .map(si => all(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
    template.changed = false;
    template.index();
    return template;
  }

  index() {
    this.cells = new Map(all(this.sheet, 'c').map(el => [el.getAttribute('r'), el]));
    this.formulas = new Map();
    const shared = new Map();
    for (const [ref, el] of this.cells) {
      const f = child(el, 'f');
      if (!f) continue;
      const id = f.getAttribute('si');
      if (f.getAttribute('t') === 'shared') {
        if (f.textContent) shared.set(id, { ref, text: f.textContent });
        const base = shared.get(id), from = splitRef(base.ref), to = splitRef(ref);
        this.formulas.set(ref, shiftFormula(base.text, to.col - from.col, to.row - from.row));
      } else this.formulas.set(ref, f.textContent);
    }
  }

  cellElement(ref) {
    const existing = this.cells.get(ref);
    if (existing) return existing;
    const { col, row } = splitRef(ref);
    const data = all(this.sheet, 'sheetData')[0];
    let rowEl = kids(data, 'row').find(r => Number(r.getAttribute('r')) === row);
    if (!rowEl) {
      rowEl = this.sheet.createElementNS(MAIN_NS, 'row');
      rowEl.setAttribute('r', row);
      data.insertBefore(rowEl, kids(data, 'row').find(r => Number(r.getAttribute('r')) > row) || null);
    }
    const el = this.sheet.createElementNS(MAIN_NS, 'c');
    el.setAttribute('r', ref);
    rowEl.insertBefore(el, kids(rowEl, 'c').find(c => splitRef(c.getAttribute('r')).col > col) || null);
    this.cells.set(ref, el);
    return el;
  }

  // كتابة رقم أو نص مع إبقاء تنسيق الخانة
  set(ref, value) {
    const el = this.cellElement(ref);
    const make = name => this.sheet.createElementNS(MAIN_NS, name);
    el.replaceChildren();
    el.removeAttribute('t');
    if (typeof value === 'number') {
      const v = make('v');
      v.textContent = String(value);
      el.append(v);
    } else {
      const is = make('is'), t = make('t');
      t.textContent = value;
      is.append(t);
      el.append(is);
      el.setAttribute('t', 'inlineStr');
    }
    this.formulas.delete(ref);
    this.changed = true;
  }

  storedValue(ref) {
    const el = this.cells.get(ref);
    if (!el) return null;
    const type = el.getAttribute('t');
    if (type === 'inlineStr') return all(el, 't').map(t => t.textContent).join('');
    const raw = child(el, 'v')?.textContent;
    if (raw == null) return null;
    if (type === 's') return this.strings[Number(raw)];
    if (type === 'str') return raw;
    if (type === 'e') return new CellError(raw);
    return Number(raw);
  }

  // إعادة حساب كل المعادلات وتخزين نتائجها، كي تظهر صحيحة حتى في "العرض المحمي" في Excel
  recalculate() {
    const done = new Map();
    const valueOf = ref => {
      if (!this.formulas.has(ref)) return this.storedValue(ref);
      if (!done.has(ref)) {
        done.set(ref, 0);
        done.set(ref, evaluate(this.formulas.get(ref), valueOf));
      }
      return done.get(ref);
    };
    for (const ref of this.formulas.keys()) {
      const value = valueOf(ref), el = this.cells.get(ref);
      let v = child(el, 'v');
      if (!v) { v = this.sheet.createElementNS(MAIN_NS, 'v'); el.append(v); }
      v.textContent = isError(value) ? value.code : String(typeof value === 'boolean' ? Number(value) : value);
      if (isError(value)) el.setAttribute('t', 'e');
      else if (typeof value === 'string') el.setAttribute('t', 'str');
      else el.removeAttribute('t');
    }
  }

  // إذا لم يُدخل المستخدم أي قيمة يُعاد الملف الأصلي دون أي تغيير
  async toBlob() {
    if (!this.changed) return new Blob([this.original], { type: XLSX_MIME });
    all(this.workbook, 'calcPr')[0]?.setAttribute('fullCalcOnLoad', '1');
    this.zip.file(SHEET_PATH, toXml(this.sheet));
    this.zip.file('xl/workbook.xml', toXml(this.workbook));
    return this.zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: XLSX_MIME });
  }

  // -------------------------------------------------------------------------
  // المعاينة
  // -------------------------------------------------------------------------

  color(el, fallback = '') {
    if (!el) return fallback;
    const rgb = el.getAttribute('rgb'), theme = el.getAttribute('theme'), indexed = el.getAttribute('indexed');
    let hex;
    if (rgb) hex = rgb.slice(-6);
    else if (theme !== null) {
      const order = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
      const node = this.theme.getElementsByTagNameNS('*', order[Number(theme)])[0]?.firstElementChild;
      hex = node?.getAttribute('lastClr') || node?.getAttribute('val');
    } else hex = { 8: '000000', 9: 'FFFFFF', 13: 'FFFF00', 22: 'C0C0C0', 23: '808080' }[indexed];
    if (!hex || !/^[0-9A-Fa-f]{6}$/.test(hex)) return fallback;
    const tint = Number(el.getAttribute('tint') || 0);
    const parts = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16))
      .map(c => Math.round(tint < 0 ? c * (1 + tint) : c + (255 - c) * tint));
    return `rgb(${parts.join(',')})`;
  }

  styleReader() {
    const root = this.styles.documentElement;
    const xfs = kids(child(root, 'cellXfs'), 'xf');
    const fonts = kids(child(root, 'fonts'), 'font');
    const fills = kids(child(root, 'fills'), 'fill');
    const borders = kids(child(root, 'borders'), 'border');
    const side = (border, name) => {
      const el = child(border, name), kind = el?.getAttribute('style');
      if (!kind || kind === 'none') return '';
      const width = ['medium', 'thick', 'double'].includes(kind) ? 2 : 1;
      return `${width}px solid ${this.color(child(el, 'color'), '#000')}`;
    };
    return index => {
      const xf = xfs[index] || xfs[0];
      const font = fonts[xf.getAttribute('fontId')], fill = child(fills[xf.getAttribute('fillId')], 'patternFill');
      const border = borders[xf.getAttribute('borderId')], align = child(xf, 'alignment');
      const pattern = fill?.getAttribute('patternType') || 'none';
      return {
        size: Number(child(font, 'sz')?.getAttribute('val') || 11),
        bold: Boolean(child(font, 'b')) && child(font, 'b').getAttribute('val') !== '0',
        color: this.color(child(font, 'color'), '#000'),
        background: pattern === 'none' ? '#fff'
          : pattern === 'solid' ? this.color(child(fill, 'fgColor'), '#fff') : '#c4c4c4',
        top: side(border, 'top'), bottom: side(border, 'bottom'),
        left: side(border, 'left'), right: side(border, 'right'),
        horizontal: align?.getAttribute('horizontal') || '',
        vertical: align?.getAttribute('vertical') || 'bottom',
        rotated: ['90', '180', '255'].includes(align?.getAttribute('textRotation')),
        wrap: ['1', 'true'].includes(align?.getAttribute('wrapText')),
        decimals: xf.getAttribute('numFmtId') === '2'
      };
    };
  }

  // جدول HTML للورقة ضمن منطقة الطباعة. highlight: عناوين الخانات المعبأة لتمييزها
  previewHtml(highlight = new Set()) {
    const area = all(this.workbook, 'definedName')
      .find(n => n.getAttribute('name') === '_xlnm.Print_Area')?.textContent.split('!').pop()
      || all(this.sheet, 'dimension')[0].getAttribute('ref');
    const { c1, r1, c2, r2 } = splitRange(area);
    const styleOf = this.styleReader(), cache = new Map();
    const style = ref => {
      const id = Number(this.cells.get(ref)?.getAttribute('s') || 0);
      if (!cache.has(id)) cache.set(id, styleOf(id));
      return cache.get(id);
    };

    const spans = new Map(), hidden = new Set();
    for (const m of all(this.sheet, 'mergeCell')) {
      const box = splitRange(m.getAttribute('ref'));
      for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) hidden.add(makeRef(c, r));
      hidden.delete(makeRef(box.c1, box.r1));
      spans.set(makeRef(box.c1, box.r1), box);
    }

    const widths = [];
    const cols = all(this.sheet, 'col');
    for (let c = c1; c <= c2; c++) {
      const el = cols.find(x => Number(x.getAttribute('min')) <= c && c <= Number(x.getAttribute('max')));
      widths.push(Math.round(Number(el?.getAttribute('width') || 8.89) * 7 + 5));
    }
    const heights = new Map(all(this.sheet, 'row').map(r => [Number(r.getAttribute('r')), Number(r.getAttribute('ht') || 14.4)]));

    let html = '';
    for (let r = r1; r <= r2; r++) {
      html += `<tr style="height:${Math.round((heights.get(r) || 14.4) * 4 / 3)}px">`;
      for (let c = c1; c <= c2; c++) {
        const ref = makeRef(c, r);
        if (hidden.has(ref)) continue;
        const box = spans.get(ref), s = style(ref);
        const end = box ? style(makeRef(box.c2, box.r2)) : s;
        let value = this.storedValue(ref);
        const numeric = typeof value === 'number';
        if (isError(value)) value = value.code;
        else if (numeric) value = s.decimals ? value.toFixed(2) : Number(value.toFixed(2));
        const align = { center: 'center', centerContinuous: 'center', left: 'left', right: 'right' }[s.horizontal]
          || (numeric ? 'left' : 'right');
        // ورقة من اليمين إلى اليسار: بداية الخانة على اليمين
        const css = [
          `font-size:${s.size}pt`, s.bold ? 'font-weight:700' : 'font-weight:400', `color:${s.color}`,
          `background:${s.background}`, `text-align:${align}`,
          `vertical-align:${{ center: 'middle', top: 'top' }[s.vertical] || 'bottom'}`,
          s.top && `border-top:${s.top}`, end.bottom && `border-bottom:${end.bottom}`,
          s.left && `border-right:${s.left}`, end.right && `border-left:${end.right}`,
          s.wrap ? '' : 'white-space:nowrap'
        ].filter(Boolean).join(';');
        const text = escapeHtml(value ?? '').replace(/\n/g, '<br>');
        html += `<td${box ? ` colspan="${box.c2 - box.c1 + 1}" rowspan="${box.r2 - box.r1 + 1}"` : ''}` +
          `${highlight.has(ref) ? ' class="filled"' : ''} data-cell="${ref}" style="${css}">` +
          `${s.rotated && text ? `<span class="rotated">${text}</span>` : text}</td>`;
      }
      html += '</tr>';
    }
    const total = widths.reduce((a, b) => a + b, 0);
    return `<table class="sheet-preview" style="width:${total}px" data-width="${total}">` +
      `<colgroup>${widths.map(w => `<col style="width:${w}px">`).join('')}</colgroup><tbody>${html}</tbody></table>`;
  }
}
