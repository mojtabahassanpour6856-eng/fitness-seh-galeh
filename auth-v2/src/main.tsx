import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import authCssUrl from './index.css?url';

// Embedded Auth V2 entry: stylesheet and media resolve relative to this bundle.
const HOST_ID = 'seh-auth-v2-host';
const BRIDGE_ID = 'seh-auth-v2-legacy-bridge';
type AuthHostWindow = Window & {__sehAuthRedesignConnected?: boolean; __sehAuthV2SkippedAfterSessionRestore?: boolean};

function createLegacyCoachBridge(authScreen: HTMLElement): void {
  if (document.getElementById(BRIDGE_ID)) return;
  const bridge = document.createElement('div');
  bridge.id = BRIDGE_ID;
  bridge.setAttribute('aria-hidden', 'true');
  bridge.style.cssText = [
    'position:fixed!important','left:-10000px!important','top:0!important',
    'width:1px!important','height:1px!important','overflow:hidden!important',
    'opacity:0!important','pointer-events:none!important','z-index:-1!important'
  ].join(';');
  bridge.innerHTML = `<div id="coachLoginBox" data-auth-role="coach">
    <input id="loginEmail" type="email" autocomplete="username" />
    <input id="loginPassword" type="password" autocomplete="current-password" />
    <button type="button">ورود مربی</button>
  </div><div id="authError" role="alert"></div>`;
  authScreen.appendChild(bridge);
}

function stylesheetUrl(): string {
  return new URL(authCssUrl, import.meta.url).href;
}

function mountIntoExistingAuthScreen(): boolean {
  const authScreen = document.getElementById('authScreen');
  if (!authScreen) return false;
  (window as AuthHostWindow).__sehAuthRedesignConnected = true;
  if (document.getElementById(HOST_ID)) return true;

  // Keep the legacy controls intact until the isolated stylesheet is ready.
  // The host page's first-paint guard prevents the old card from flashing.
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'display:block;width:100%;min-height:100dvh;position:relative;isolation:isolate;visibility:hidden;';
  authScreen.appendChild(host);
  createLegacyCoachBridge(authScreen);

  const shadow = host.attachShadow({mode:'open'});
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = stylesheetUrl();
  shadow.appendChild(css);
  const mountPoint = document.createElement('div');
  mountPoint.id = 'root';
  mountPoint.style.cssText = 'min-height:100dvh;width:100%;';
  shadow.appendChild(mountPoint);

  let settled = false;
  const releaseLegacyFallback = () => {
    if (settled) return;
    settled = true;
    host.remove();
    document.getElementById(BRIDGE_ID)?.remove();
    document.getElementById('seh-auth-first-paint-guard')?.remove();
    authScreen.dataset.sehReady = 'fallback';
    authScreen.style.visibility = 'visible';
  };
  const mountV2 = () => {
    if (settled) return;
    settled = true;
    // Remove only visible legacy cards. The hidden bridge must retain its inputs,
    // button and authError node because legacy login/recovery handlers still
    // resolve these IDs through document.getElementById during fallback paths.
    authScreen.querySelectorAll('.auth-card,#authTabs,#coachLoginBox,#traineeLoginBox')
      .forEach(node => { if (!node.closest(`#${BRIDGE_ID}`)) node.remove(); });
    createRoot(mountPoint).render(<App />);
    host.style.visibility = 'visible';
    authScreen.dataset.sehReady = 'true';
    document.getElementById('seh-auth-first-paint-guard')?.remove();
    authScreen.style.visibility = 'visible';
  };
  css.addEventListener('load', mountV2, {once:true});
  css.addEventListener('error', releaseLegacyFallback, {once:true});
  // Avoid leaving the user with a hidden login screen if a cached stylesheet
  // or an offline request fails unexpectedly.
  window.setTimeout(releaseLegacyFallback, 10000);
  return true;
}
function mountStandalone(): void {
  const mountPoint = document.getElementById('root');
  if (!mountPoint || mountPoint.hasAttribute('data-seh-mounted')) return;
  mountPoint.setAttribute('data-seh-mounted','true');
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = stylesheetUrl();
  document.head.appendChild(css);
  createRoot(mountPoint).render(<App />);
}

function boot(): void {
  // A legacy session restore may finish just before this deferred module boots.
  // In that case the existing app is already authenticated: do not remount the
  // V2 login UI over the restored dashboard.
  const authScreen = document.getElementById('authScreen');
  if (authScreen && authScreen.style.display === 'none' && !document.body.classList.contains('locked')) {
    (window as AuthHostWindow).__sehAuthV2SkippedAfterSessionRestore = true;
    // The restored dashboard is now the intended first screen; release the
    // startup visibility guard instead of leaving the app hidden.
    document.getElementById('seh-auth-first-paint-guard')?.remove();
    return;
  }
  if (!mountIntoExistingAuthScreen()) mountStandalone();
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded',()=>window.setTimeout(boot,0),{once:true});
} else window.setTimeout(boot,0);
