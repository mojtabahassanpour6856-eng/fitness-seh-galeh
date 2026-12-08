/* Production adapter for the approved Auth V2 UI.
   Keeps Supabase phone/email authentication and the existing app login pipeline. */
(function () {
  'use strict';
  if (window.__sehAuthV2ProductionBridgeInstalled) return;

  function normalizePhone(value) {
    let phone = String(value || '').trim()
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[\s()-]/g, '');
    if (phone.indexOf('0098') === 0) phone = '+98' + phone.slice(4);
    else if (phone.indexOf('98') === 0 && phone.charAt(0) !== '+') phone = '+' + phone;
    else if (phone.indexOf('0') === 0) phone = '+98' + phone.slice(1);
    else if (phone.charAt(0) === '9') phone = '+98' + phone;
    return phone;
  }

  function appLoginCompleted() {
    const screen = document.getElementById('authScreen');
    return !!(
      document.body &&
      !document.body.classList.contains('locked') &&
      screen &&
      screen.style.display === 'none'
    );
  }

  function authErrorText() {
    const error = document.getElementById('authError');
    return error && error.textContent ? error.textContent.trim() : '';
  }

  // The Auth V2 trainee adapter owns session persistence and calls finishLogin.
  // This function only performs the same phone/password Supabase sign-in used
  // by the existing production trainee login; it does not create a new auth flow.
  window.sehTraineeSignInWithPassword = async function (phone, password) {
    const auth = window.AUTH_SUPABASE && window.AUTH_SUPABASE.auth;
    if (!auth || typeof auth.signInWithPassword !== 'function') {
      throw new Error('اتصال امن ورود شاگرد در دسترس نیست؛ صفحه را تازه‌سازی کنید.');
    }
    const normalizedPhone = normalizePhone(phone);
    if (!/^\+989\d{9}$/.test(normalizedPhone)) {
      throw new Error('شماره موبایل معتبر نیست. نمونه: 09121234567');
    }
    return auth.signInWithPassword({ phone: normalizedPhone, password: String(password || '') });
  };

  // The legacy finishLogin catches some internal errors and reports them in the
  // existing auth error panel. Re-throw only when the authenticated app did not open,
  // so Auth V2 cannot mistake a failed profile handoff for a successful login.
  const originalFinishLogin = window.finishLogin;
  if (typeof originalFinishLogin === 'function') {
    window.finishLogin = async function () {
      const result = await originalFinishLogin.apply(this, arguments);
      if (!appLoginCompleted()) {
        throw new Error(authErrorText() || 'ورود انجام شد اما تکمیل پروفایل و انتقال به پنل کامل نشد.');
      }
      return result;
    };
  }

  // The Auth V2 adapter clicks the hidden legacy bridge button. That button is
  // created by the bundle without an inline handler, so delegate its click to the
  // original production loginApp function here.
  document.addEventListener('click', function (event) {
    const button = event.target && event.target.closest
      ? event.target.closest('#coachLoginBox button')
      : null;
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    Promise.resolve(window.loginApp && window.loginApp()).catch(function (error) {
      const diagnostics = window.__sehCoachLoginDiagnostics ||
        (window.__sehCoachLoginDiagnostics = {});
      diagnostics.stage = 'error';
      diagnostics.lastError = error && error.message ? error.message : String(error);
    });
  }, true);

  // Auth V2 waits for this event. The app's original coach login handler remains
  // responsible for email/password authentication and the coach profile pipeline.
  const originalCoachLogin = window.loginApp;
  if (typeof originalCoachLogin === 'function') {
    window.loginApp = async function () {
      const diagnostics = window.__sehCoachLoginDiagnostics || (window.__sehCoachLoginDiagnostics = {});
      diagnostics.stage = 'authenticating';
      diagnostics.lastError = '';
      try {
        const result = await originalCoachLogin.apply(this, arguments);
        if (!appLoginCompleted()) {
          throw new Error(authErrorText() || 'ورود مربی کامل نشد؛ اطلاعات ورود را بررسی کنید.');
        }
        diagnostics.stage = 'complete';
        window.dispatchEvent(new Event('seh:coach-login-complete'));
        return result;
      } catch (error) {
        diagnostics.stage = 'error';
        diagnostics.lastError = error && error.message ? error.message : String(error);
        throw error;
      }
    };
  }

  window.__sehAuthV2ProductionBridgeInstalled = true;
})();