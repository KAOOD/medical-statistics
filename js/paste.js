// قراءة جدول العمليات من نص منسوخ (أعمدة مفصولة بـ Tab) كما يُنسخ من برنامج المستشفى أو من أي جدول.
import { cleanString, normalizeDegree, degreesOrder, normalizeAdmissionDate } from './utils.js';

const RECORD_HEADERS = Object.freeze([
  'المريض', 'الدخول', 'التشخيص الأولي', 'تصنيف العملية', 'اسم العملية', 'درجة العملية', 'الطبيب المعالج'
]);

const cleanHeader = value => cleanString(value)
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/\s+/g, '')
  .replace(/[أإآ]/g, 'ا');
const HEADER_KEYS = RECORD_HEADERS.map(cleanHeader);

const cleanCell = value => cleanString(
  value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s*\r?\n\s*/g, ' '));

// خلية بين علامتي اقتباس، كما ينسخها Excel عندما تحتوي على سطر جديد
const QUOTED_CELL = /"((?:[^"\t]|"")*)"(?=\t|\r?\n|$)/y;

// يعيد الأسطر غير الفارغة مع رقم كل سطر في النص الملصوق
function splitLines(source) {
  let text = source.trim();
  QUOTED_CELL.lastIndex = 0;
  // النص كله موضوع بين علامتي اقتباس
  if (text.length > 1 && text.startsWith('"') && text.endsWith('"') && !QUOTED_CELL.test(text))
    text = text.slice(1, -1);
  else text = source;

  const lines = [];
  let cells = [], lineNumber = 1, startLine = 1, i = 0;
  while (i <= text.length) {
    let cell;
    QUOTED_CELL.lastIndex = i;
    const quoted = QUOTED_CELL.exec(text);
    if (quoted) {
      cell = quoted[1].replace(/""/g, '"');
      lineNumber += cell.split('\n').length - 1;
      i += quoted[0].length;
    } else {
      const end = text.slice(i).search(/[\t\r\n]/);
      cell = end < 0 ? text.slice(i) : text.slice(i, i + end);
      i += cell.length;
    }
    cells.push(cleanCell(cell));
    if (text[i] === '\t') { i++; continue; }
    if (cells.some(Boolean)) lines.push({ number: startLine, cells });
    cells = [];
    i += text.startsWith('\r\n', i) ? 2 : 1;
    startLine = ++lineNumber;
  }
  return lines;
}

// موقع كل عمود إذا كان السطر سطر عناوين، وإلا null
function headerPositions(cells) {
  const names = cells.map(cleanHeader);
  const positions = HEADER_KEYS.map(key => names.indexOf(key));
  if (positions.filter(p => p >= 0).length < 4) return null;
  const missing = RECORD_HEADERS.filter((_, i) => positions[i] < 0);
  if (missing.length) throw new Error('أعمدة ناقصة في سطر العناوين: ' + missing.join(' | '));
  return positions;
}

export function parsePastedRecords(text) {
  if (!cleanString(text)) throw new Error('الصق بيانات العمليات في المربع أولاً.');
  const lines = splitLines(text);
  if (!lines.some(line => line.cells.length > 1))
    throw new Error('لم أجد أعمدة في النص. انسخ الجدول من البرنامج مباشرة كي تبقى الأعمدة مفصولة بـ Tab.');

  const records = [], errors = [];
  let positions = RECORD_HEADERS.map((_, i) => i), hasHeader = false;
  for (const { number, cells } of lines) {
    const header = headerPositions(cells);
    if (header) { positions = header; hasHeader = true; continue; }

    const [patient, admission, initialDiagnosis, specialty, operation, degreeText, doctor] =
      positions.map(p => cells[p] ?? '');
    const admissionDate = normalizeAdmissionDate(admission);
    const degree = normalizeDegree(degreeText);
    const problems = [];
    if (!hasHeader && cells.slice(RECORD_HEADERS.length).some(Boolean)) problems.push('عدد الأعمدة أكثر من 7');
    if (admissionDate === null) problems.push('تاريخ الدخول غير صالح');
    if (!specialty) problems.push('الاختصاص فارغ');
    if (!operation) problems.push('اسم العملية فارغ');
    if (!degreesOrder.includes(degree)) problems.push('درجة العملية غير معروفة');
    if (!doctor) problems.push('اسم الطبيب فارغ');
    if (problems.length) errors.push(`السطر ${number}${patient ? ` (${patient})` : ''}: ${problems.join('، ')}`);
    else records.push({ patient, admissionDate, initialDiagnosis, specialty, operation, degree, doctor });
  }

  if (errors.length)
    throw new Error(`لم يُضف شيء. عدد الأسطر التي تحتاج إلى تصحيح: ${errors.length}\n${errors.slice(0, 8).join('\n')}` +
      (errors.length > 8 ? '\n...وبقية الأسطر' : ''));
  if (!records.length) throw new Error('النص يحتوي على العناوين فقط، ولا توجد عمليات تحتها.');
  return records;
}
