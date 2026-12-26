// تحويل مدخلات المستخدم وإحصائيات العمليات إلى قيم الخانات في كل استمارة.
import { degreesOrder } from './utils.js';
import {
  FORMS, BIRTH_TYPES, MOTHER_CHILD_BIRTHS, T6_LIVE_BIRTHS_TOTAL, T6_DEGREE_COLUMNS, T6_OPERATIONS_TOTAL,
  ANNEX_OPERATIONS_TOTAL, ANNEX_DEGREE_CELLS, t6RowFor
} from './forms-config.js';

export const emptyInputs = () => ({
  month: '', year: '', department: '', hospital: '',
  registered: Object.fromEntries(BIRTH_TYPES.map(t => [t.key, ''])),
  hasUnregistered: '', unregistered: [], rowChoices: {}
});

// أرقام لاتينية فقط، أو نص فارغ إذا لم يُدخل شيء
export const digitsOnly = value => String(value ?? '')
  .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660))
  .replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x6f0))
  .replace(/\D/g, '');

const add = (a, b) => a === null && b === null ? null : (a ?? 0) + (b ?? 0);

// null تعني "لم يُدخل" فتبقى الخانة كما في الملف الأصلي
export function birthSummary(inputs) {
  const listed = inputs.hasUnregistered === 'yes' ? inputs.unregistered : [];
  const types = BIRTH_TYPES.map(type => {
    const text = inputs.registered[type.key];
    const registered = text === '' ? null : Number(text);
    const count = listed.filter(b => b.method === type.method && b.sex === type.sex).length;
    const unregistered = count || null;
    return { ...type, registered, unregistered, total: add(registered, unregistered) };
  });
  const totalOf = (field, value) =>
    types.filter(t => t[field] === value).reduce((n, t) => add(n, t.total), null);
  return {
    types,
    natural: totalOf('method', 'natural'),
    cesarean: totalOf('method', 'cesarean'),
    male: totalOf('sex', 'male'),
    female: totalOf('sex', 'female'),
    incomplete: listed.flatMap((b, i) => b.method && b.sex ? [] : [i + 1])
  };
}

// specialties: ناتج calculateStatistics(...).specialties
export function operationSummary(specialties, rowChoices = {}) {
  const groups = specialties.map(group => {
    const chosen = Object.hasOwn(rowChoices, group.label) ? rowChoices[group.label] : null;
    return { ...group, row: chosen ?? t6RowFor(group.label) };
  });
  const byDegree = Object.fromEntries(
    degreesOrder.map(d => [d, groups.reduce((n, g) => n + g.counts[d], 0)]));
  return {
    groups, byDegree,
    total: groups.reduce((n, g) => n + g.total, 0),
    unmatched: groups.filter(g => !g.row)
  };
}

export const formTitle = (form, inputs) =>
  [form.name, inputs.month, inputs.year].filter(Boolean).join(' ');

// { معرف الاستمارة: Map(عنوان الخانة -> القيمة) }
export function cellValues(inputs, specialties) {
  const values = Object.fromEntries(FORMS.map(f => [f.id, new Map()]));
  const put = (form, ref, value) => { if (value !== null) values[form].set(ref, value); };

  for (const form of FORMS) {
    const { month, year, department, hospital } = form.cells;
    if (inputs.month) put(form.id, month, inputs.month);
    if (inputs.year) put(form.id, year, Number(inputs.year));
    if (inputs.department && department) put(form.id, department, inputs.department);
    if (inputs.hospital) put(form.id, hospital, (form.hospitalPrefix || '') + inputs.hospital);
  }

  const births = birthSummary(inputs);
  for (const { cells, registered, unregistered, total } of births.types) {
    put('births', cells.registered, registered);
    put('births', cells.unregistered, unregistered);
    put('births', cells.total, total);
    put('t6-annex', cells.annex, total);
    put('t6', cells.t6, total);
  }
  put('t6', T6_LIVE_BIRTHS_TOTAL.male, births.male);
  put('t6', T6_LIVE_BIRTHS_TOTAL.female, births.female);
  put('mother-child', MOTHER_CHILD_BIRTHS.natural, births.natural);
  put('mother-child', MOTHER_CHILD_BIRTHS.cesarean, births.cesarean);

  const operations = operationSummary(specialties, inputs.rowChoices);
  if (operations.total) {
    for (const { row, counts } of operations.groups) {
      if (!row) continue;
      for (const degree of degreesOrder) {
        if (!counts[degree]) continue;
        const ref = T6_DEGREE_COLUMNS[degree] + row;
        values.t6.set(ref, (values.t6.get(ref) || 0) + counts[degree]);
      }
    }
    put('t6', T6_OPERATIONS_TOTAL, operations.total);
    for (const ref of ANNEX_OPERATIONS_TOTAL) put('t6-annex', ref, operations.total);
    for (const [ref, degrees] of Object.entries(ANNEX_DEGREE_CELLS))
      put('t6-annex', ref, degrees.reduce((n, d) => n + operations.byDegree[d], 0));
  }
  return values;
}
