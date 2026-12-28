import { chromium } from 'playwright';

const [base, movieId, pairsArg = '10'] = process.argv.slice(2);
const pairs = Number(pairsArg);
if (!base || !movieId || !Number.isInteger(pairs) || pairs < 1) {
  throw new Error('Usage: node scripts/benchmark-movie-ssr.js <web-url> <movie-id> [pairs]');
}

const ssrUrl = new URL(`/movies/${encodeURIComponent(movieId)}`, base);
const csrUrl = new URL(ssrUrl);
csrUrl.searchParams.set('render', 'csr');
const browser = await chromium.launch({ channel: process.env.B9_BROWSER_CHANNEL });
const samples = { CSR: [], SSR: [] };

async function measure(mode) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN' });
  try {
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.route('**/*', (route) => new URL(route.request().url()).origin === ssrUrl.origin
      ? route.continue()
      : route.abort());
    await page.addInitScript(() => {
      const state = { movieHeadingMs: null, lcpMs: null };
      globalThis.movieTimings = state;
      const heading = new globalThis.MutationObserver(() => {
        if (globalThis.document.querySelector('main article h1')) {
          state.movieHeadingMs = globalThis.performance.now();
          heading.disconnect();
        }
      });
      heading.observe(globalThis.document, { childList: true, subtree: true });
      new globalThis.PerformanceObserver((list) => {
        state.lcpMs = list.getEntries().at(-1)?.startTime ?? state.lcpMs;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });

    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let movieRequests = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === `/api/movies/${movieId}`) {
        movieRequests += 1;
      }
    });
    const response = await page.goto(mode === 'SSR' ? ssrUrl.href : csrUrl.href);
    if (response?.status() !== 200) {
      throw new Error(`${mode} returned ${response?.status()}`);
    }
    const html = await response.text();
    if (html.includes('id="movie-detail-state"') !== (mode === 'SSR')) {
      throw new Error(`${mode} returned an unexpected HTML document`);
    }
    await page.locator('main article h1').waitFor();
    await page.waitForFunction(() => globalThis.movieTimings?.lcpMs != null);
    await page.waitForTimeout(1000);
    if (errors.length || movieRequests !== (mode === 'CSR' ? 1 : 0)) {
      throw new Error(`${mode} produced ${movieRequests} movie requests and these browser errors: ${errors.join(', ')}`);
    }
    return page.evaluate(() => {
      const navigation = globalThis.performance.getEntriesByType('navigation')[0];
      const fcp = globalThis.performance.getEntriesByName('first-contentful-paint')[0];
      return {
        ttfbMs: navigation.responseStart,
        fcpMs: fcp.startTime,
        ...globalThis.movieTimings,
      };
    });
  } finally {
    await context.close();
  }
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

try {
  await measure('CSR');
  await measure('SSR');
  for (let pair = 0; pair < pairs; pair += 1) {
    const order = pair % 2 ? ['SSR', 'CSR'] : ['CSR', 'SSR'];
    for (const mode of order) {
      samples[mode].push(await measure(mode));
    }
  }
  const medians = Object.fromEntries(Object.entries(samples).map(([mode, rows]) => [
    mode, Object.fromEntries(Object.keys(rows[0]).map((key) => [
      key, Number(median(rows.map((row) => row[key])).toFixed(1)),
    ])),
  ]));
  console.log(JSON.stringify({ browser: browser.version(), movieId, pairs, medians, samples }, null, 2));
} finally {
  await browser.close();
}
