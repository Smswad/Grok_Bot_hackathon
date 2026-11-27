const CTA_KEYWORDS = [
  'buy',
  'checkout',
  'pricing',
  'get started',
  'subscribe',
  'purchase',
  'order',
  'add to cart',
  'cart',
  'upgrade',
  'start trial',
  'sign up',
  'pay',
];

const CTA_HREF_TOKENS = [
  'checkout',
  'pricing',
  'cart',
  'buy',
  'subscribe',
  'order',
  'upgrade',
  'billing',
  'stripe',
];

/**
 * Determine overall funnel health status based on captured audit signals.
 * @param {object} metrics
 * @returns {{ healthStatus: 'PASS' | 'WARNING' | 'FAIL', healthSummary: string }}
 */
function evaluateFunnelHealth({
  navigationError,
  statusCode,
  consoleErrors,
  pageErrors,
  networkFailures,
  detectedCtas,
}) {
  if (navigationError || (statusCode && statusCode >= 400)) {
    return {
      healthStatus: 'FAIL',
      healthSummary:
        navigationError ||
        `Target URL returned HTTP ${statusCode}. Customers cannot complete a checkout flow on an unreachable page.`,
    };
  }

  if (pageErrors.length > 0) {
    return {
      healthStatus: 'FAIL',
      healthSummary: `Detected ${pageErrors.length} uncaught JavaScript runtime exception(s) that may break interactive checkout buttons.`,
    };
  }

  if (consoleErrors.length > 0 && networkFailures.length > 0) {
    return {
      healthStatus: 'FAIL',
      healthSummary: `Detected ${consoleErrors.length} console error(s) and ${networkFailures.length} failed network request(s).`,
    };
  }

  if (consoleErrors.length > 0 || networkFailures.length > 0) {
    return {
      healthStatus: 'WARNING',
      healthSummary: `Page loaded, but ${consoleErrors.length} console error(s) and ${networkFailures.length} network failure(s) were recorded.`,
    };
  }

  if (detectedCtas.length === 0) {
    return {
      healthStatus: 'WARNING',
      healthSummary:
        'Page loaded cleanly with no errors, but no obvious pricing or checkout CTA triggers were detected.',
    };
  }

  return {
    healthStatus: 'PASS',
    healthSummary: `Funnel is healthy. Loaded cleanly with 0 errors and ${detectedCtas.length} conversion CTA trigger(s) detected.`,
  };
}

async function launchBrowser() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_VERSION) {
    const chromiumModule = await import('@sparticuz/chromium');
    const chromium = chromiumModule.default || chromiumModule;
    const puppeteerCoreModule = await import('puppeteer-core');
    const puppeteerCore = puppeteerCoreModule.default || puppeteerCoreModule;
    return puppeteerCore.launch({
      args: chromium.args,
      defaultViewport: chromium.defaultViewport,
      executablePath: await chromium.executablePath(),
      headless: chromium.headless,
    });
  }

  const puppeteerModule = await import('puppeteer');
  const puppeteer = puppeteerModule.default || puppeteerModule;
  return puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

/**
 * Run an automated headless Puppeteer audit against a target URL.
 * @param {string} targetUrl
 * @returns {Promise<object>}
 */
async function runAudit(targetUrl) {
  const startedAt = Date.now();
  const consoleErrors = [];
  const pageErrors = [];
  const networkFailures = [];
  let pageTitle = '';
  let finalUrl = targetUrl;
  let statusCode = null;
  let detectedCtas = [];
  let screenshotBase64 = null;
  let navigationError = null;

  let browser;
  try {
    browser = await launchBrowser();

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 FunnelSleuth/1.0'
    );

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const location = msg.location();
        consoleErrors.push({
          type: msg.type(),
          text: msg.text(),
          url: location?.url || '',
          lineNumber: location?.lineNumber ?? null,
        });
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push({
        message: err?.message || String(err),
        stack: err?.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : '',
      });
    });

    page.on('requestfailed', (request) => {
      networkFailures.push({
        url: request.url(),
        method: request.method(),
        resourceType: request.resourceType(),
        status: null,
        failureReason: request.failure()?.errorText || 'Request failed',
      });
    });

    page.on('response', (response) => {
      const status = response.status();
      if (status >= 400) {
        const req = response.request();
        networkFailures.push({
          url: response.url(),
          method: req.method(),
          resourceType: req.resourceType(),
          status,
          failureReason: `HTTP ${status} ${response.statusText() || ''}`.trim(),
        });
      }
    });

    try {
      const response = await page.goto(targetUrl, {
        waitUntil: 'networkidle2',
        timeout: 15000,
      });
      if (response) {
        statusCode = response.status();
      }
    } catch (navErr) {
      navigationError = navErr?.message || 'Navigation timed out or failed.';
    }

    try {
      finalUrl = page.url() || targetUrl;
      pageTitle = (await page.title()) || '(No title)';
    } catch {
      pageTitle = '(Unavailable)';
    }

    try {
      detectedCtas = await page.evaluate(
        (keywords, hrefTokens) => {
          const selectors = [
            'a',
            'button',
            'input[type="submit"]',
            'input[type="button"]',
            '[role="button"]',
          ].join(',');

          const elements = Array.from(document.querySelectorAll(selectors));
          const seen = new Set();
          const results = [];

          for (const el of elements) {
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            const isVisible =
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              parseFloat(style.opacity || '1') > 0 &&
              (rect.width > 0 || rect.height > 0);

            if (!isVisible) continue;

            const rawText =
              el.tagName === 'INPUT'
                ? el.value || el.getAttribute('aria-label') || ''
                : el.innerText || el.textContent || el.getAttribute('aria-label') || '';
            const text = rawText.replace(/\s+/g, ' ').trim();
            const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
            const resolvedHref = el.tagName === 'A' && el.href ? el.href : '';

            const lowerText = text.toLowerCase();
            const lowerHref = href.toLowerCase();

            const matchedKeyword = keywords.find((kw) => lowerText.includes(kw));
            const matchedHref = hrefTokens.find((tok) => lowerHref.includes(tok));

            if (!matchedKeyword && !matchedHref) continue;

            const key = `${el.tagName}|${text.slice(0, 80)}|${resolvedHref}`;
            if (seen.has(key)) continue;
            seen.add(key);

            results.push({
              tag: el.tagName.toLowerCase(),
              text: text ? text.slice(0, 100) : '(Icon / No text)',
              href: resolvedHref || null,
              matchedSignal: matchedKeyword
                ? `text:"${matchedKeyword}"`
                : `href:"${matchedHref}"`,
            });

            if (results.length >= 25) break;
          }

          return results;
        },
        CTA_KEYWORDS,
        CTA_HREF_TOKENS
      );
    } catch {
      detectedCtas = [];
    }

    try {
      screenshotBase64 = await page.screenshot({
        encoding: 'base64',
        fullPage: false,
        type: 'png',
      });
    } catch {
      screenshotBase64 = null;
    }
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  const { healthStatus, healthSummary } = evaluateFunnelHealth({
    navigationError,
    statusCode,
    consoleErrors,
    pageErrors,
    networkFailures,
    detectedCtas,
  });

  return {
    targetUrl,
    finalUrl,
    statusCode,
    pageTitle,
    healthStatus,
    healthSummary,
    detectedCtas,
    consoleErrors,
    pageErrors,
    networkFailures,
    screenshotBase64,
    navigationError,
    durationMs: Date.now() - startedAt,
    timestamp: new Date().toISOString(),
  };
}

module.exports = {
  runAudit,
};
