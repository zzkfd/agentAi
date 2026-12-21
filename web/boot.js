// Apply the language before paint and share it with requests and return pages.
(() => {
  const root = document.documentElement;
  // Chinese is the workspace default. A cookie alone may have been inferred
  // by older clients. Preserve a deliberate choice from the language switch.
  const valid = value => value === 'en' || value === 'zh';
  let lang = 'zh';
  try {
    const saved = localStorage.getItem('loopforge.lang');
    if (valid(saved)) lang = saved;
  } catch (_) { /* Restricted storage defaults to Chinese. */ }
  window.lfLanguageCookie = value => {
    if (!valid(value)) return;
    try {
      document.cookie = `loopforge_lang=${value}; Path=/; Max-Age=31536000; SameSite=Lax${window.location?.protocol === 'https:' ? '; Secure' : ''}`;
    } catch (_) { /* The browser can restrict cookies in embedded views. */ }
  };
  window.lfLanguageCookie(lang);
  window.lfT = (zh, en) => (lang === 'en' && en !== undefined ? en : zh);
  root.dataset.lang = lang;
  root.lang = lang === 'en' ? 'en' : 'zh-CN';
  try {
    if (sessionStorage.getItem('loopforge.lang.motion') === 'in') {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) sessionStorage.removeItem('loopforge.lang.motion');
      else root.classList.add('lang-enter');
    }
  } catch (_) { /* Enter animation is optional when storage is blocked. */ }
})();
