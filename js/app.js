import { getSignedInUser, login, logout, friendlyAuthError, watchSignedOut } from './auth.js';
import { isFirebaseConfigured } from './firebase-config.js';
import { VIEW_TITLES } from './routes.js';
import { setActiveUser, clearAllMedicalSessionData } from './storage.js';
import { showMessage } from './utils.js';
import { initDashboard } from './dashboard.js';
import { initReport, showReport } from './reports.js';
import { initForms, showForms } from './forms.js';
import { initAdmin, showAdmin } from './admin.js';

const $ = id => document.getElementById(id);
let session = null; // { user, role } بعد تسجيل الدخول

// init تعمل مرة واحدة عند أول فتح للصفحة، وshow في كل فتح لتحديث الأرقام
const report = page => ({ init: () => initReport(page), show: () => showReport(page) });
const VIEWS = {
  dashboard: { init: initDashboard },
  specialties: report('specialties'),
  doctors: report('doctors'),
  'doctor-details': report('doctor-details'),
  forms: { init: initForms, show: showForms },
  admin: { init: () => initAdmin(session.user.uid), show: showAdmin }
};
const opened = new Set();

function setScreen(state, title) {
  document.body.dataset.auth = state;
  document.title = title + ' | MedMetrics';
}

function currentView() {
  const name = location.hash.slice(1);
  const allowed = Object.hasOwn(VIEWS, name) && (name !== 'admin' || session.role === 'admin');
  if (allowed) return name;
  history.replaceState(null, '', '#dashboard');
  return 'dashboard';
}

function openView(moveFocus) {
  if (!session) return;
  // حفظ الخانة التي ما زالت قيد التعديل وإغلاق أي نافذة مفتوحة قبل الانتقال
  document.activeElement?.blur();
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());

  const name = currentView();
  let section;
  document.querySelectorAll('[data-view]').forEach(el => {
    el.hidden = el.dataset.view !== name;
    if (!el.hidden) section = el;
  });
  document.querySelectorAll('[data-route]').forEach(link => {
    const active = link.dataset.route === name;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  setScreen('ready', VIEW_TITLES[name]);
  window.scrollTo(0, 0);
  if (moveFocus) section.focus({ preventScroll: true });

  section.querySelector('.view-error')?.remove();
  try {
    if (!opened.has(name)) {
      VIEWS[name].init();
      opened.add(name);
    }
    VIEWS[name].show?.();
  } catch (error) {
    console.error(error);
    const box = document.createElement('div');
    box.className = 'alert error view-error';
    box.textContent = 'تعذر فتح الصفحة: ' + error.message;
    section.prepend(box);
  }
}

// إعادة تحميل كاملة عند الخروج كي لا يبقى أي أثر لبيانات المرضى في ذاكرة الصفحة
function leave() {
  if (session) {
    session = null;
    clearAllMedicalSessionData();
    setScreen('pending', 'تسجيل الخروج');
    history.replaceState(null, '', location.pathname + location.search);
    location.reload();
  }
}

function enter(signed) {
  session = signed;
  setActiveUser(signed.user.uid);
  watchSignedOut(leave);
  $('session-email').textContent = signed.user.email || '';
  $('role-chip').textContent = signed.role === 'admin' ? 'Admin' : 'User';
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', signed.role !== 'admin'));
  openView(false);
}

async function onLogin(event) {
  event.preventDefault();
  const form = event.currentTarget, button = $('login-submit');
  button.disabled = true;
  $('login-error').classList.add('hidden');
  try {
    const fields = new FormData(form);
    const signed = await login(String(fields.get('email')).trim(), String(fields.get('password')));
    form.reset();
    history.replaceState(null, '', '#dashboard');
    enter(signed);
  } catch (error) {
    showMessage(friendlyAuthError(error), 'error', 'login-error');
  } finally {
    button.disabled = false;
  }
}

async function onLogout(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await logout();
    leave();
  } catch (error) {
    button.disabled = false;
    alert('تعذر تسجيل الخروج: ' + error.message);
  }
}

async function start() {
  $('login-form').addEventListener('submit', onLogin);
  $('logout-button').addEventListener('click', onLogout);
  window.addEventListener('hashchange', () => openView(true));

  let signed = null;
  if (!isFirebaseConfigured())
    showMessage('أدخل إعدادات تطبيق Firebase أولاً في ملف js/firebase-config.js.', 'warning', 'config-notice');
  else try {
    signed = await getSignedInUser();
    if (!signed?.role) clearAllMedicalSessionData();
  } catch (error) {
    console.error(error);
    showMessage(friendlyAuthError(error) + ' أعد تحميل الصفحة ثم حاول مجدداً.', 'error', 'login-error');
  }
  if (signed?.role) enter(signed);
  else setScreen('login', 'تسجيل الدخول');
}

start();
