// إعدادات صفحة الاستمارات: الأشهر، الدوائر، المستشفيات، وعناوين الخانات داخل كل ملف Excel.
// لإضافة دائرة أو مستشفى جديد أضف سطراً باسمه ورقمه إلى القائمة المناسبة.

// الكتابة مطابقة لأسماء الأشهر داخل معادلات إشغال الأسرة في استمارة ط6
export const MONTHS = Object.freeze([
  'كانون الثاني', 'شباط', 'اذار', 'نيسان', 'ايار', 'حزيران',
  'تموز', 'اب', 'ايلول', 'تشرين الاول', 'تشرين الثاني', 'كانون الاول'
]);

// code: الرقم الرسمي للدائرة أو المستشفى، ويُكتب في الاستمارات عند اختيار الاسم
export const DEPARTMENTS = Object.freeze([
  { name: 'دائرة صحة بغداد الرصافة', code: 13 }
]);
export const HOSPITALS = Object.freeze([
  { name: 'مستشفى العلوية الأهلي', code: 72 }
]);

// أنواع الولادات الأربعة وعناوين خاناتها
export const BIRTH_TYPES = Object.freeze([
  {
    key: 'naturalMale', method: 'natural', sex: 'male', label: 'طبيعية ذكر',
    cells: { registered: 'K6', unregistered: 'D27', total: 'D6', annex: 'E13', t6: 'F73' }
  },
  {
    key: 'naturalFemale', method: 'natural', sex: 'female', label: 'طبيعية انثى',
    cells: { registered: 'K7', unregistered: 'D28', total: 'D7', annex: 'F13', t6: 'H73' }
  },
  {
    key: 'cesareanMale', method: 'cesarean', sex: 'male', label: 'قيصرية ذكر',
    cells: { registered: 'K10', unregistered: 'D31', total: 'D10', annex: 'E14', t6: 'F74' }
  },
  {
    key: 'cesareanFemale', method: 'cesarean', sex: 'female', label: 'قيصرية انثى',
    cells: { registered: 'K11', unregistered: 'D32', total: 'D11', annex: 'F14', t6: 'H74' }
  }
]);

// المجموع الكلي للولادات الحية في ط6 (طبيعية + قيصرية) لكل جنس
export const T6_LIVE_BIRTHS_TOTAL = Object.freeze({ male: 'F75', female: 'H75' });

export const MOTHER_CHILD_BIRTHS = Object.freeze({ natural: 'C8', cesarean: 'D8' });

// قائمة الاستمارات. الملفات الأصلية محفوظة كما هي في مجلد forms
// codes: خانات الأرقام. خانة واحدة يُكتب فيها الرقم كاملاً، أو [خانة الآحاد، خانة العشرات]
export const FORMS = Object.freeze([
  {
    id: 't6', name: 'استمارة ط6', file: 't6.xlsx',
    // في الاستمارة: "لسنة" في الصف 7 و"لشهر" في الصف 8، ومعادلات إشغال الأسرة تقرأ منهما عدد الأيام
    cells: { month: 'S8', year: 'S7', department: 'C7', hospital: 'C8' },
    codes: { department: ['A7', 'B7'], hospital: ['A8', 'B8'], year: ['P7', 'Q7'], month: ['P8', 'Q8'] }
  },
  {
    id: 'births', name: 'استمارة الولادات', file: 'births.xlsx',
    cells: { month: 'V2', year: 'V3', department: 'C2', hospital: 'C3' },
    codes: { department: 'A2', hospital: 'A3', month: ['S2', 'T2'], year: ['S3', 'T3'] }
  },
  {
    id: 'mother-child', name: 'استمارة الام والطفل', file: 'mother-child.xlsx',
    cells: { month: 'P3', year: 'P4', department: 'B4', hospital: 'B8' }
  },
  {
    id: 't6-annex', name: 'استمارة مرفقة لاستمارة ط6 خاصة باعداد البرامج', file: 't6-annex.xlsx',
    // خانتا "الشهر" و"السنة" في الاستمارة هما B4 وB5 (أسفل اسم المستشفى B3)
    cells: { month: 'B4', year: 'B5', hospital: 'B3' }
  },
  {
    id: 'deaths', name: 'استمارة الوفيات', file: 'deaths.xlsx',
    cells: { month: 'V2', year: 'V3', department: 'C2', hospital: 'C3' },
    codes: { department: 'A2', hospital: 'A3', month: ['S2', 'T2'], year: ['S3', 'T3'] },
    hospitalPrefix: 'المؤسسة الصحية: '
  }
]);

// ---------------------------------------------------------------------------
// العمليات الجراحية: جدول ط6 (الصفوف 11-37)
// ---------------------------------------------------------------------------

// درجة العملية في الموقع -> عمود ط6
export const T6_DEGREE_COLUMNS = Object.freeze({
  'خاصة': 'S', 'فوق الكبرى': 'T', 'كبرى': 'U', 'متوسطة': 'V', 'صغرى': 'W'
});
export const T6_OPERATIONS_TOTAL = 'G61';

export const ANNEX_OPERATIONS_TOTAL = Object.freeze(['D8', 'E8', 'D10', 'E10']);
export const ANNEX_DEGREE_CELLS = Object.freeze({
  D21: ['خاصة'], E21: ['فوق الكبرى'], F21: ['كبرى'], G21: ['متوسطة', 'صغرى']
});

// صفوف ط6 كما هي في العمود Q، مع أسماء الاختصاصات المستخدمة في الموقع
export const T6_ROWS = Object.freeze([
  { row: 11, label: 'جراحة عامة', aliases: ['الجراحة العامة'] },
  { row: 12, label: 'نسائية وتوليد', aliases: ['نسائية', 'توليد', 'نسائية والتوليد'] },
  { row: 13, label: 'E.N.T.', aliases: ['أنف وأذن وحنجرة', 'الأنف والأذن والحنجرة'] },
  { row: 14, label: 'جراحة القلب المفتوح', aliases: ['جراحة القلب', 'القلب المفتوح'] },
  { row: 15, label: 'الكسور والعظام', aliases: ['كسور وعظام', 'جراحة الكسور', 'جراحة العظام'] },
  { row: 16, label: 'المجاري البولية', aliases: ['مجاري بولية', 'الجراحة البولية'] },
  { row: 17, label: 'جراحة الصدر والاوعية الدموية', aliases: ['جراحة الصدر'] },
  { row: 18, label: 'العيون', aliases: ['عيون', 'جراحة العيون'] },
  { row: 19, label: 'جملة عصبية', aliases: ['جراحة عصبية', 'الجملة العصبية', 'جراحة الجملة العصبية', 'جراحة الأعصاب'] },
  { row: 20, label: 'جراحة الاطفال', aliases: [] },
  { row: 21, label: 'جراحة الوجه والفكين', aliases: ['جراحة الوجه'] },
  { row: 22, label: 'اوعية المخ', aliases: [] },
  { row: 23, label: 'تحليل نخاع العظم', aliases: [] },
  { row: 24, label: 'تداخل قسطاري قلبي', aliases: [] },
  { row: 25, label: 'جراحة الجهاز الهضمي', aliases: [] },
  { row: 26, label: 'اوعية دموية', aliases: ['الأوعية الدموية'] },
  { row: 27, label: 'زرع الكلى', aliases: [] },
  { row: 28, label: 'توسيع الصمام الرئوي', aliases: ['توسيع الصمام'] },
  { row: 29, label: 'تداخل قسطاري بولي', aliases: [] },
  { row: 30, label: 'زرع منظم القلب', aliases: [] },
  { row: 31, label: 'تنظير الجهاز الهضمي (GIT)', aliases: ['تنظير الجهاز الهضمي'] },
  { row: 32, label: 'تنظير الجهاز التنفسي', aliases: [] },
  { row: 33, label: 'تنظير الجهاز البولي', aliases: [] },
  { row: 34, label: 'تنظير جراحي', aliases: [] },
  { row: 35, label: 'زراعة القوقعة', aliases: [] },
  { row: 36, label: 'تجميلية (تقويمية)', aliases: ['تجميلية', 'جراحة تجميلية'] },
  { row: 37, label: 'الخصوبة', aliases: ['خصوبة'] }
]);

const normalizeName = value => String(value ?? '')
  .replace(/[\u064B-\u065F\u0670\u0640\u200e\u200f]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\s.()\-_/،,]/g, '')
  .toUpperCase();

const ROW_BY_NAME = new Map(
  T6_ROWS.flatMap(({ row, label, aliases }) =>
    [label, ...aliases].map(name => [normalizeName(name), row]))
);

// صف ط6 المطابق لاسم الاختصاص، أو null إذا لم يوجد تطابق مؤكد
export function t6RowFor(specialty) {
  return ROW_BY_NAME.get(normalizeName(specialty)) ?? null;
}
