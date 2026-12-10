const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-service-worker'],
  });
  try {
    const version = await browser.version();
    console.log('PRODUCTION_CHROME92_VERSION ' + version);
    if (!/Chrome\\/92\\./.test(version)) throw new Error('Expected Chromium 92, received ' + version);

    const page = await browser.newPage();
    const errors = [];
    const failed = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => {
      if (/auth-v2|index-.*\\.css|vazirmatn|coach_entry|trainee_entry/i.test(request.url())) {
        failed.push(request.url() + ' :: ' + (request.failure()?.errorText || 'failed'));
      }
    });

    await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:4174/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => {
      const host = document.getElementById('seh-auth-v2-host');
      const shadow = host && host.shadowRoot;
      const css = shadow && shadow.querySelector('link[rel="stylesheet"]');
      const images = shadow ? Array.from(shadow.querySelectorAll('.fsg-role-image-frame img')) : [];
      return !!(shadow && shadow.querySelector('h1') && css && css.sheet &&
        images.length === 2 && images.every(img => img.complete && img.naturalWidth > 0));
    }, { timeout: 35000 });

    const results = [];
    for (const width of [360, 375, 390, 412]) {
      await page.setViewport({ width, height: 812, deviceScaleFactor: 1 });
      await page.waitForTimeout(120);
      const metrics = await page.evaluate(() => {
        const shadow = document.getElementById('seh-auth-v2-host').shadowRoot;
        const frames = Array.from(shadow.querySelectorAll('.fsg-role-image-frame'));
        const images = Array.from(shadow.querySelectorAll('.fsg-role-image-frame img'));
        return {
          heading: shadow.querySelector('h1')?.textContent || '',
          frames: frames.map(node => {
            const r = node.getBoundingClientRect();
            return { width: Math.round(r.width), height: Math.round(r.height) };
          }),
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
          metrics.frames.length !== 2 ||
          metrics.frames.some(frame => frame.width !== 68 || frame.height !== 68) ||
          metrics.images.length !== 2 ||
          metrics.images.some(img => !img.complete || img.naturalWidth <= 0 || img.width !== 68 || img.height !== 68) ||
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
    if (errors.length || failed.length) {
      throw new Error('Browser runtime errors: ' + JSON.stringify({ errors, failed }));
    }
    console.log('PRODUCTION_CHROME92_REAL_HOST ' + JSON.stringify(results));
    console.log('PASS: Chromium 92 loaded the real production host, CSS, images and trainee navigation.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
