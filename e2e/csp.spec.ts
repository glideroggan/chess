import { test, expect, type Page } from '@playwright/test';
import { ROUTE_CSP, SITE_CSP, withLocalReports } from './csp';
import { REPORT_PATH, serveApp, type ServedApp } from './static-server';
import { PUBLISH_DIR } from './global-setup';

// Deployer publishes the app at https://nyviken.se/deployer-api/service/chess/; the app must work under that sub-path.
const MOUNT = '/deployer-api/service/chess/';
const WWWROOT = `${process.env.CHESS_PUBLISH_DIR ?? PUBLISH_DIR}/wwwroot`;
// CHESS_CSP=site runs the main test under the site's policy unchanged: the red check that wasm-unsafe-eval is needed.
const POLICIES = { route: ROUTE_CSP, site: SITE_CSP } as const;
const mainPolicy = (process.env.CHESS_CSP ?? 'route') as keyof typeof POLICIES;
if (!(mainPolicy in POLICIES)) throw new Error(`CHESS_CSP must be one of ${Object.keys(POLICIES).join(', ')}`);

interface Watch {
  violations: string[];
  errors: string[];
}

// Every CSP violation the page sees, from the DOM event and from the console, and every uncaught error.
async function watch(page: Page): Promise<Watch> {
  const seen: Watch = { violations: [], errors: [] };
  await page.exposeFunction('__cspViolation', (text: string) => seen.violations.push(text));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __cspViolation(t: string): void }).__cspViolation(
        `${e.effectiveDirective} blocked ${e.blockedURI || '(inline)'}`,
      ),
    );
  });
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) seen.violations.push(`console: ${m.text()}`);
    // .NET logs an unhandled render exception to the console, not as a page error.
    else if (m.type() === 'error') seen.errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => seen.errors.push(e.message));
  return seen;
}

async function open(page: Page, policy: string): Promise<{ app: ServedApp; seen: Watch }> {
  const app = await serveApp(WWWROOT, MOUNT, withLocalReports(policy, REPORT_PATH));
  // The caller closes the server only once it has it; a failure before that closes it here.
  try {
    const seen = await watch(page);
    await page.goto(app.url);
    return { app, seen };
  } catch (error) {
    await app.close();
    throw error;
  }
}

test(`the game loads and takes a move under the ${mainPolicy} policy with no CSP violation`, async ({ page }) => {
  const { app, seen } = await open(page, POLICIES[mainPolicy]);
  try {
    await expect(page.locator('.chessboard .spot')).toHaveCount(64, { timeout: 60_000 });
    await expect(page.locator('.chessboard .piece')).toHaveCount(32);
    await expect(page.locator('#app')).not.toContainText('Loading');
    await expect(page.locator('#blazor-error-ui')).toBeHidden();
    // Playable, not only drawn: a move is a drag and drop, and a drop needs the cell's dragover default prevented.
    // Cells are drawn rank 8 first, so e2 is cell 52 and e4 is cell 36.
    const cells = page.locator('.chessboard .spot');
    await cells.nth(52).locator('.piece.P').dragTo(cells.nth(36));
    await expect(cells.nth(36).locator('.piece.P')).toHaveCount(1);
    await expect(cells.nth(52).locator('.piece')).toHaveCount(0);
    // Violation events reach the test through an async binding; let the last ones of the move arrive.
    await page.waitForTimeout(1_000);
    expect(seen.violations).toEqual([]);
    expect(seen.errors).toEqual([]);
  } finally {
    // On a failure this says why the board did not come up.
    if (seen.violations.length || seen.errors.length) console.log(JSON.stringify(seen, null, 2));
    await app.close();
  }
});

// The control: the same page under the site's policy unchanged is blocked, and the watch above sees it. Without this,
// an empty violation list could also mean the watch is broken.
test('under the site policy unchanged the runtime is blocked and the violation is seen', async ({ page }) => {
  const { app, seen } = await open(page, SITE_CSP);
  try {
    await expect.poll(() => seen.violations.length, { timeout: 60_000 }).toBeGreaterThan(0);
    expect(seen.violations.join('\n')).toContain('script-src');
    await expect(page.locator('.chessboard .piece')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
