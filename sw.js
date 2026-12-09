/* Fitness Seh Galeh service worker.
 * Cache only the static application shell. Never cache Supabase/API/user data.
 */
'use strict';

const SHELL_CACHE_NAME = 'seh-shell-v23';
const SHELL_ASSETS = [
  'auth-v2/dist/assets/auth-v2.js',
  'assets/auth/trainee-entry.png',
  'assets/auth/coach-entry.png',
  'auth-v2/dist/assets/coach_entry_1796475961756-DmgxjdzQ.jpg',
  'auth-v2/dist/assets/icon-BP0j2_RN.svg',
  'auth-v2/dist/assets/index-CXDNS5N8.js',
  'auth-v2/dist/assets/index-Cml5tMHB.css',
  'auth-v2/dist/assets/trainee_entry_1796475961687-Dfi2GZ6U.jpg',
  'auth-v2/dist/assets/vazirmatn-arabic-400-normal-C4W5XURk.woff',
  'auth-v2/dist/assets/vazirmatn-arabic-400-normal-DMZFCm7K.woff2',
  'auth-v2/dist/assets/vazirmatn-arabic-500-normal-C_lbnnKa.woff2',
  'auth-v2/dist/assets/vazirmatn-arabic-500-normal-Dqq3-xo3.woff',
  'auth-v2/dist/assets/vazirmatn-arabic-600-normal-CPKvAnd1.woff2',
  'auth-v2/dist/assets/vazirmatn-arabic-600-normal-CWYTfCgi.woff',
  'auth-v2/dist/assets/vazirmatn-arabic-700-normal-B5nPuCFv.woff',
  'auth-v2/dist/assets/vazirmatn-arabic-700-normal-Dge_DOjm.woff2',
  'auth-v2/dist/assets/vazirmatn-arabic-800-normal-BH12s3-y.woff',
  'auth-v2/dist/assets/vazirmatn-arabic-800-normal-Bwnt96zj.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-400-normal-BT_DHTc7.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-400-normal-GKyMcI03.woff',
  'auth-v2/dist/assets/vazirmatn-latin-500-normal-6zZzgpg4.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-500-normal-Bg_BALlD.woff',
  'auth-v2/dist/assets/vazirmatn-latin-600-normal-BxJiDPKT.woff',
  'auth-v2/dist/assets/vazirmatn-latin-600-normal-D-zF-Oec.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-700-normal-9BlbvDRV.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-700-normal-DrB0PBU6.woff',
  'auth-v2/dist/assets/vazirmatn-latin-800-normal-e0EQwLmk.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-800-normal-fM8Xz9cI.woff',
  'auth-v2/dist/assets/vazirmatn-latin-ext-400-normal-BdGhO0lm.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-ext-400-normal-DPxMaNjI.woff',
  'auth-v2/dist/assets/vazirmatn-latin-ext-500-normal-4XgegWYb.woff',
  'auth-v2/dist/assets/vazirmatn-latin-ext-500-normal-CgxvvVrG.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-ext-600-normal-CyxCUfFz.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-ext-600-normal-Di8rk35l.woff',
  'auth-v2/dist/assets/vazirmatn-latin-ext-700-normal-BfoXmNMx.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-ext-700-normal-DMYLqBto.woff',
  'auth-v2/dist/assets/vazirmatn-latin-ext-800-normal-BzH3Tiwu.woff2',
  'auth-v2/dist/assets/vazirmatn-latin-ext-800-normal-HbVXW2Kv.woff',
  'auth-v2/dist/assets/index-CTBtxBb-.js',\n  'auth-v2/dist/assets/index-BU5dMYa4.js',
  'index.html',
  'manifest.json',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'vendor/supabase-2.119.0.js',
  'coach-nutrition-builder.html',
  'coach-nutrition-builder-v2.html',
  'top-genesis-pdf-app-embed.js',
  'top-genesis-pdf-test.html',
  'top-genesis-pdf-parser.js',
  'top-genesis-csv-parser.js',
  'top-genesis-publication.js',
  'top-genesis-archive.js',
];
const SHELL_ASSET_PATHS = new Set(SHELL_ASSETS);
const APP_SCOPE = new URL(self.registration.scope);
const APP_ROOT_PATH = APP_SCOPE.pathname;
const INDEX_URL = new URL('index.html', APP_SCOPE).href;
const NAVIGATION_FALLBACK_DELAY_MS = 800;

function isInAppScope(url) {
  return url.origin === APP_SCOPE.origin && url.pathname.startsWith(APP_ROOT_PATH);
}

function relativeAppPath(url) {
  return url.pathname.slice(APP_ROOT_PATH.length).replace(/^\/+/, '');
}

async function cacheShellAsset(cache, relativePath) {
  const url = new URL(relativePath, APP_SCOPE).href;
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (response && response.ok && response.type !== 'opaque') {
      await cache.put(url, response.clone());
      return true;
    }
  } catch (_) {
    // Optional assets may be fetched when first needed.
  }
  return false;
}

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    // Build a new cache beside the active one. Never mutate the active version
    // during installation: an interrupted update must leave the old shell intact.
    const cache = await caches.open(SHELL_CACHE_NAME);
    try {
      const indexCached = await cacheShellAsset(cache, 'index.html');
      if (!indexCached) {
        throw new Error('Required app shell index.html could not be cached');
      }

      await Promise.allSettled(
        SHELL_ASSETS.filter(path => path !== 'index.html')
          .map(path => cacheShellAsset(cache, path))
      );
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(SHELL_CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith('seh-shell-') && name !== SHELL_CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function serveNavigation(request) {
  const cachedShell = caches.open(SHELL_CACHE_NAME).then(cache => cache.match(INDEX_URL));
  const network = fetch(request).then(async response => {
    if (response && !response.ok) {
      return await cachedShell || response;
    }
    if (response && response.ok && response.type !== 'opaque') {
      const cache = await caches.open(SHELL_CACHE_NAME);
      await cache.put(INDEX_URL, response.clone());
    }
    return response;
  });

  const delayedCache = new Promise(resolve => {
    setTimeout(() => resolve(null), NAVIGATION_FALLBACK_DELAY_MS);
  }).then(async () => await cachedShell);

  try {
    const response = await Promise.race([network, delayedCache]);
    return response || await network;
  } catch (_) {
    return await cachedShell || Response.error();
  }
}

async function serveStaticAsset(request, relativePath) {
  const key = new URL(relativePath, APP_SCOPE).href;
  const cache = await caches.open(SHELL_CACHE_NAME);
  const cached = await cache.match(key);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok && response.type !== 'opaque') {
      await cache.put(key, response.clone());
    }
    return response;
  } catch (_) {
    return await cache.match(key) || Response.error();
  }
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (!request || request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (!isInAppScope(url)) return;

  const relativePath = relativeAppPath(url);
  if (request.mode === 'navigate' && (relativePath === '' || relativePath === 'index.html')) {
    event.respondWith(serveNavigation(request));
    return;
  }

  if (SHELL_ASSET_PATHS.has(relativePath)) {
    event.respondWith(serveStaticAsset(request, relativePath));
  }
});

self.addEventListener('push', function (event) {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'فیتنس سه‌قلعه';
  const options = {
    body: data.body || 'یک پیام جدید از شاگرد دریافت کردید.',
    tag: data.tag || 'fitness-seh-galeh-chat',
    renotify: false,
    data: {
      url: './',
      trainee_id: data.trainee_id || null
    }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  event.waitUntil((async function () {
    const notificationData = event.notification.data || {};
    let targetUrl = new URL(notificationData.url || './', self.registration.scope);
    const traineeId = notificationData.trainee_id;

    if (traineeId && /^[0-9a-f-]{36}$/i.test(String(traineeId))) {
      targetUrl.searchParams.set('openChatTrainee', String(traineeId));
    }
    if (targetUrl.origin !== self.location.origin) {
      targetUrl = new URL(self.registration.scope);
    }

    const clientList = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      if (new URL(client.url).origin !== self.location.origin || !('focus' in client)) continue;

      if (traineeId && /^[0-9a-f-]{36}$/i.test(String(traineeId)) && 'postMessage' in client) {
        try {
          client.postMessage({ type: 'OPEN_CHAT_TRAINEE', trainee_id: String(traineeId) });
          return client.focus();
        } catch (error) {}
      }

      if ('navigate' in client && client.url !== targetUrl.href) {
        try { await client.navigate(targetUrl.href); } catch (error) {}
      }
      return client.focus();
    }
    return clients.openWindow(targetUrl.href);
  })());
});
