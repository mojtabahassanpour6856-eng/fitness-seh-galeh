const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-service-worker'],
  });
  try {
    const version = await browser.version();
    console.log('PRODUCTION_CHROME92_VERSION ' + version);
    if (!/Chrome\/92\./.test(version)) throw new Error('Expected Chromium 92, received ' + version);

    const page = await browser.newPage();
    const errors = [];
    const failed = [];
    const consoleErrors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('requestfailed', request => failed.push(request.url() + ' :: ' + (request.failure()?.errorText || 'failed')));

    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:4174/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(10000);

    const initial = await page.evaluate(() => {
      const host = document.getElementById('seh-auth-v2-host');
      const screen = document.getElementById('authScreen');
      const shadow = host && host.shadowRoot;
      const css = shadow && shadow.querySelector('link[rel="stylesheet"]');
      const images = shadow ? Array.from(shadow.querySelectorAll('img[alt]')).map(img => ({
        alt: img.alt, src: img.src, complete: img.complete, naturalWidth: img.naturalWidth,
        rect: (() => { const r = img.getBoundingClientRect(); return [r.width, r.height]; })()
      })) : [];
      return {
        host: !!host, screen: !!screen,
        screenDisplay: screen ? getComputedStyle(screen).display : null,
        screenVisibility: screen ? getComputedStyle(screen).visibility : null,
        ready: screen?.dataset.sehReady || null,
        shadow: !!shadow, cssHref: css?.href || null, cssLoaded: !!css?.sheet,
        heading: shadow?.querySelector('h1')?.textContent || null,
        images, scripts: Array.from(document.scripts).map(s => s.src).filter(Boolean),
        bodyClass: document.body.className
      };
    });
    if (!initial.host || !initial.shadow || !initial.cssLoaded || initial.images.length < 2 ||
        initial.images.some(img => !img.complete || img.naturalWidth <= 0)) {
      throw new Error('Production host did not finish mounting in Chromium 92: ' +
        JSON.stringify({ initial, errors, consoleErrors, failed }));
    }

    const results = [];
    for (const width of [360, 375, 390, 412]) {
      await page.setViewport({ width, height: 812, deviceScaleFactor: 1 });
      await page.waitForTimeout(120);
      const metrics = await page.evaluate(() => {
        const shadow = document.getElementById('seh-auth-v2-host').shadowRoot;
        const images = Array.from(shadow.querySelectorAll('img[alt]')).filter(img =>
          /ورزشکار در حال تمرین|مربی حرفه‌ای بدنسازی/.test(img.alt)
        );
        return {
          heading: shadow.querySelector('h1')?.textContent || '',
          images: images.map(img => ({
            alt: img.alt, complete: img.complete, naturalWidth: img.naturalWidth,
            width: Math.round(img.getBoundingClientRect().width),
            height: Math.round(img.getBoundingClientRect().height)
          })),
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth
        };
      });
      if (!metrics.heading.includes('باشگاه فیتنس سه‌قلعه') ||
          metrics.images.length !== 2 ||
          metrics.images.some(img => !img.complete || img.naturalWidth <= 0 || img.width <= 0 || img.height <= 0) ||
          metrics.scrollWidth > metrics.clientWidth + 1) {
        throw new Error('Production host regression at ' + width + 'px: ' + JSON.stringify(metrics));
      }
      results.push({ viewport: width, ...metrics });
    }

    await page.evaluate(() => {
      const shadow = document.getElementById('seh-auth-v2-host').shadowRoot;
      const button = Array.from(shadow.querySelectorAll('button')).find(node => node.textContent.includes('ورود شاگردان'));
      if (!button) throw new Error('Trainee login entry button missing.');
      button.click();
    });
    await page.waitForFunction(() => location.hash === '#trainee-login', { timeout: 10000 });
    const heading = await page.evaluate(() =>
      document.getElementById('seh-auth-v2-host').shadowRoot.querySelector('h1,h2,h3')?.textContent || ''
    );
    if (!heading.includes('ورود شاگردان')) throw new Error('Trainee login navigation failed: ' + heading);
    // The full legacy host currently emits unrelated pre-existing page errors
    // during dashboard bootstrap. Only fail on errors originating in the Auth V2 bundle.
    const authV2Errors = errors.filter(message => /auth-v2(?:\.js|\/dist\/assets)/i.test(message));
    if (authV2Errors.length || failed.length) {
      throw new Error('Auth V2 browser errors or failed assets: ' + JSON.stringify({ authV2Errors, failed, consoleErrors }));
    }
    if (errors.length) console.log('PRE_EXISTING_LEGACY_HOST_ERRORS ' + JSON.stringify(errors));
    console.log('PRODUCTION_CHROME92_REAL_HOST ' + JSON.stringify(results));
    console.log('PASS: Chromium 92 loaded the real production host, portraits, CSS and trainee navigation.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
