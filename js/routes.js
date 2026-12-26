// كل الصفحات أقسام داخل index.html، وعنوان كل صفحة هو الجزء بعد علامة # (مثلاً index.html#forms).
export const VIEW_TITLES = Object.freeze({
  dashboard: 'الصفحة الرئيسية',
  specialties: 'إحصائيات الاختصاصات',
  doctors: 'إحصائيات الأطباء',
  'doctor-details': 'تفاصيل الأطباء حسب الاختصاص',
  forms: 'الاستمارات',
  admin: 'إدارة المستخدمين'
});

// يعمل أيضاً داخل المسارات الفرعية في GitHub Pages
const root = new URL('../', import.meta.url);
export const formFileUrl = filename => new URL('forms/' + filename, root).href;
