// صفحة الاستمارات: إدخال البيانات، معاينة الاستمارات، وتنزيلها بصيغة Excel.
import { getRows, getFormInputs, saveFormInputs, clearFormInputs } from './storage.js';
import { calculateStatistics } from './statistics.js';
import { degreesOrder, escapeHtml, showMessage as showIn } from './utils.js';
import { formFileUrl } from './routes.js';
import { DEPARTMENTS, HOSPITALS, FORMS, BIRTH_TYPES, T6_ROWS } from './forms-config.js';
import {
  emptyInputs, digitsOnly, birthSummary, operationSummary, cellValues, formTitle, reportPeriod
} from './forms-data.js';
import { XlsxTemplate } from './xlsx-template.js';

const MAX_UNREGISTERED = 200;
const $ = id => document.getElementById(id);
const showMessage = (msg, type) => showIn(msg, type, 'forms-status');

let inputs = emptyInputs();
let specialties = [];
let period = reportPeriod([]); // الشهر والسنة من تاريخ الدخول في جدول العمليات
let activeForm = FORMS[0].id;
let refreshTimer = null, renderToken = 0;
let enteredBirths = []; // يبقي ما أُدخل للولادات أثناء تعديل العدد
const originals = new Map();

// ---------------------------------------------------------------------------
// الملفات
// ---------------------------------------------------------------------------

function originalFile(form) {
  if (!originals.has(form.id)) {
    const request = fetch(formFileUrl(form.file)).then(r => {
      if (!r.ok) throw new Error(`تعذر تحميل ملف ${form.name} (HTTP ${r.status}).`);
      return r.arrayBuffer();
    });
    request.catch(() => originals.delete(form.id));
    originals.set(form.id, request);
  }
  return originals.get(form.id);
}

async function filledTemplate(form) {
  const values = cellValues(inputs, specialties, period)[form.id];
  const template = await XlsxTemplate.load(await originalFile(form));
  for (const [ref, value] of values) template.set(ref, value);
  template.recalculate();
  return { template, filled: new Set(values.keys()) };
}

async function downloadForm(form) {
  const name = formTitle(form, period) + '.xlsx';
  const { template } = await filledTemplate(form);
  const url = URL.createObjectURL(await template.toBlob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

// ---------------------------------------------------------------------------
// رسم حقول الإدخال
// ---------------------------------------------------------------------------

function fillSelect(id, names) {
  $(id).replaceChildren(new Option('— بدون اختيار —', ''), ...names.map(name => new Option(name, name)));
}

const choice = (index, field, label, options, value) =>
  `<label class="field">${label}<select data-birth="${index}" data-field="${field}">` +
  `<option value="">— اختر —</option>` +
  options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('') +
  '</select></label>';

function renderUnregistered() {
  $('unregistered-section').classList.toggle('hidden', inputs.hasUnregistered !== 'yes');
  $('unregistered-list').innerHTML = inputs.unregistered.map((birth, i) =>
    `<fieldset class="birth-card"><legend>ولادة رقم ${i + 1}</legend>` +
    choice(i, 'method', 'نوع العملية', [['natural', 'طبيعية'], ['cesarean', 'قيصرية']], birth.method) +
    choice(i, 'sex', 'الجنس', [['male', 'ذكر'], ['female', 'انثى']], birth.sex) +
    '</fieldset>').join('');
}

function renderBirthTotals() {
  const { types, natural, cesarean, incomplete } = birthSummary(inputs);
  const show = v => v ?? '—';
  $('birth-totals').innerHTML =
    `<table><thead><tr><th>المجموع (تلقائي)</th>${types.map(t => `<th>${t.label}</th>`).join('')}` +
    '<th>جميع الطبيعية</th><th>جميع القيصرية</th></tr></thead><tbody><tr><td>منظم لها شهادة + غير منظم</td>' +
    types.map(t => `<td class="number">${show(t.total)}</td>`).join('') +
    `<td class="total">${show(natural)}</td><td class="total">${show(cesarean)}</td></tr></tbody></table>`;
  const warning = $('birth-warning');
  warning.classList.toggle('hidden', !incomplete.length);
  warning.textContent = `لم تكتمل بيانات الولادة رقم ${incomplete.join('، ')} (نوع العملية والجنس)، لذلك لا تُحتسب حتى تكتمل.`;
}

function renderPeriod() {
  const { month, year, others, undated } = period;
  const notes = [];
  if (others.length) notes.push('يوجد في جدول العمليات أكثر من شهر، واعتُمد الشهر الأكثر عمليات. الأشهر الأخرى: ' +
    others.map(o => `${o.month} ${o.year} (${o.count})`).join('، ') + '.');
  if (month && undated) notes.push(`عدد العمليات التي ليس لها تاريخ دخول: ${undated}.`);
  if (!month && undated) notes.push('العمليات في الجدول ليس لها تاريخ دخول، لذلك يبقى الشهر والسنة فارغين في الاستمارات.');
  $('forms-period').textContent = month ? `شهر الاستمارات: ${month} ${year} (من تاريخ الدخول في جدول العمليات)` : '';
  $('forms-period').classList.toggle('hidden', !month);
  $('period-warning').textContent = notes.join('\n');
  $('period-warning').classList.toggle('hidden', !notes.length);
}

function renderOperations() {
  const box = $('operations-summary');
  if (!specialties.length) {
    box.innerHTML = `<p class="muted">لا توجد عمليات مدخلة، لذلك تبقى خانات العمليات والشهر والسنة كما في الملف الأصلي. ` +
      `<a class="text-link" href="#dashboard">إدخال العمليات من جدول العمليات</a></p>`;
    return;
  }
  const { groups, byDegree, total, unmatched } = operationSummary(specialties, inputs.rowChoices);
  const rowSelect = group =>
    `<select class="role-select" data-specialty="${escapeHtml(group.label)}" aria-label="حقل ط6 لاختصاص ${escapeHtml(group.label)}">` +
    `<option value="">— اختر الحقل —</option>` +
    T6_ROWS.map(r => `<option value="${r.row}"${r.row === group.row ? ' selected' : ''}>${escapeHtml(r.label)}</option>`).join('') +
    '</select>';
  box.innerHTML =
    (unmatched.length ? `<p class="alert warning">لا يوجد في استمارة ط6 حقل مطابق تماماً لـ: ${escapeHtml(unmatched.map(g => g.label).join('، '))}. ` +
      'اختر الحقل المناسب من الجدول؛ وإلى أن تختار تدخل هذه العمليات في المجموع الكلي فقط ولا تُكتب في صفوف الاختصاصات.</p>' : '') +
    '<div class="table-wrap"><table><thead><tr><th>الاختصاص في الموقع</th><th>الحقل في استمارة ط6</th>' +
    degreesOrder.map(d => `<th>${d}</th>`).join('') + '<th>المجموع</th></tr></thead><tbody>' +
    groups.map(g => `<tr${g.row ? '' : ' class="unmatched"'}><td>${escapeHtml(g.label)}</td><td>${rowSelect(g)}</td>` +
      degreesOrder.map(d => `<td class="number">${g.counts[d] || '—'}</td>`).join('') +
      `<td class="total">${g.total}</td></tr>`).join('') +
    `</tbody><tfoot><tr><td colspan="2">المجموع الكلي</td>${degreesOrder.map(d => `<td class="number">${byDegree[d]}</td>`).join('')}` +
    `<td class="total">${total}</td></tr></tfoot></table></div>`;
}

function renderInputs() {
  for (const id of ['department', 'hospital']) $(id).value = inputs[id];
  for (const { key } of BIRTH_TYPES) $(key).value = inputs.registered[key];
  document.querySelectorAll('[name="hasUnregistered"]').forEach(r => { r.checked = r.value === inputs.hasUnregistered; });
  $('unregistered-count').value = inputs.unregistered.length || '';
  renderUnregistered();
  renderBirthTotals();
  renderOperations();
}

// ---------------------------------------------------------------------------
// المعاينة والتنزيل
// ---------------------------------------------------------------------------

function fitPreview() {
  const table = $('form-preview').querySelector('.sheet-preview');
  if (!table) return;
  const scale = ($('form-preview').clientWidth - 4) / Number(table.dataset.width);
  table.style.zoom = Math.min(1, Math.max(0.42, scale));
}

async function renderResults() {
  const token = ++renderToken;
  $('form-tabs').innerHTML = FORMS.map(f =>
    `<button type="button" role="tab" class="form-tab" data-tab="${f.id}" aria-selected="${f.id === activeForm}">${escapeHtml(formTitle(f, period))}</button>`).join('');
  $('form-downloads').innerHTML = FORMS.map(f =>
    `<li><span>${escapeHtml(formTitle(f, period))}</span><button type="button" class="btn btn-primary" data-download="${f.id}">تنزيل Excel</button></li>`).join('');
  const form = FORMS.find(f => f.id === activeForm);
  try {
    const { template, filled } = await filledTemplate(form);
    if (token !== renderToken) return;
    $('form-preview').innerHTML = template.previewHtml(filled);
    fitPreview();
  } catch (error) {
    if (token === renderToken) $('form-preview').innerHTML = `<p class="alert error">${escapeHtml(error.message)}</p>`;
  }
}

const resultsVisible = () => !$('form-results').classList.contains('hidden');

function changed() {
  try { saveFormInputs(inputs); } catch (error) { showMessage(error.message, 'error'); }
  renderBirthTotals();
  if (!resultsVisible()) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(renderResults, 250);
}

// ---------------------------------------------------------------------------
// الأحداث
// ---------------------------------------------------------------------------

function onInput(event) {
  const el = event.target;
  if (el.inputMode === 'numeric') {
    const clean = digitsOnly(el.value).slice(0, Number(el.maxLength));
    if (el.value !== clean) el.value = clean;
  }
  if (['department', 'hospital'].includes(el.id)) inputs[el.id] = el.value;
  else if (el.dataset.registered) inputs.registered[el.dataset.registered] = el.value;
  else if (el.name === 'hasUnregistered') {
    inputs.hasUnregistered = el.value;
    renderUnregistered();
  } else if (el.id === 'unregistered-count') {
    const count = Math.min(Number(el.value), MAX_UNREGISTERED);
    if (el.value && Number(el.value) !== count) el.value = count;
    inputs.unregistered.forEach((birth, i) => { enteredBirths[i] = birth; });
    inputs.unregistered = Array.from({ length: count }, (_, i) => enteredBirths[i] || { method: '', sex: '' });
    renderUnregistered();
  } else if (el.dataset.birth) inputs.unregistered[Number(el.dataset.birth)][el.dataset.field] = el.value;
  else if (el.dataset.specialty !== undefined) {
    // 0 تعني أن المستخدم ألغى الاختيار عمداً
    inputs.rowChoices[el.dataset.specialty] = Number(el.value);
    renderOperations();
  } else return;
  changed();
}

export function initForms() {
  inputs = { ...emptyInputs(), ...getFormInputs() };

  fillSelect('department', DEPARTMENTS.map(d => d.name));
  fillSelect('hospital', HOSPITALS.map(h => h.name));
  $('registered-fields').innerHTML = BIRTH_TYPES.map(t =>
    `<label class="field">${t.label}<input id="${t.key}" data-registered="${t.key}" type="text" inputmode="numeric" maxlength="5" autocomplete="off"></label>`).join('');
  $('original-files').innerHTML = FORMS.map(f =>
    `<a class="btn btn-outline" href="${escapeHtml(formFileUrl(f.file))}" download="${escapeHtml(f.name)}.xlsx">${escapeHtml(f.name)}</a>`).join('');
  renderInputs();

  const form = $('forms-inputs');
  form.addEventListener('input', onInput);
  form.addEventListener('submit', event => {
    event.preventDefault();
    $('form-results').classList.remove('hidden');
    renderResults();
    $('form-results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('clear-inputs').addEventListener('click', () => {
    if (!confirm('مسح كل ما أدخلته في صفحة الاستمارات؟ لن تتأثر بيانات جدول العمليات.')) return;
    clearTimeout(refreshTimer);
    renderToken++;
    clearFormInputs();
    inputs = emptyInputs();
    enteredBirths = [];
    renderInputs();
    $('form-results').classList.add('hidden');
  });

  $('form-tabs').addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    activeForm = tab.dataset.tab;
    renderResults();
  });

  $('form-downloads').addEventListener('click', async event => {
    const button = event.target.closest('[data-download]');
    if (!button) return;
    button.disabled = true;
    try { await downloadForm(FORMS.find(f => f.id === button.dataset.download)); }
    catch (error) { showMessage(error.message, 'error'); }
    finally { button.disabled = false; }
  });

  window.addEventListener('resize', fitPreview);
}

// في كل فتح للصفحة: قراءة آخر عمليات من جدول العمليات وتحديث المعاينة
export function showForms() {
  try {
    const rows = getRows();
    specialties = calculateStatistics(rows).specialties;
    period = reportPeriod(rows);
  }
  catch (error) { showMessage(error.message, 'error'); }
  renderPeriod();
  renderOperations();
  if (resultsVisible()) renderResults();
}
