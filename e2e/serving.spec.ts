import { test, expect } from '@playwright/test';
import { ROUTE_CSP } from './csp';
import { serveApp, type ServedApp } from './static-server';
import { PUBLISH_DIR } from './global-setup';

// How files are answered, as nginx.conf has it; static-server.ts is the copy of those rules these requests reach.
const MOUNT = '/deployer-api/service/chess/';
const WWWROOT = `${process.env.CHESS_PUBLISH_DIR ?? PUBLISH_DIR}/wwwroot`;

let app: ServedApp;
test.beforeAll(async () => {
  app = await serveApp(WWWROOT, MOUNT, ROUTE_CSP);
});
test.afterAll(async () => {
  await app?.close();
});

// A cached bootstrap asks for files a new runtime no longer ships; index.html with 200 there makes its boot fail.
test('a missing _framework file is a 404, not index.html', async ({ request }) => {
  const response = await request.get(`${app.url}_framework/blazor.boot.json`);
  expect(response.status()).toBe(404);
});

test('a published _framework file and a route of the app are still answered', async ({ request }) => {
  const script = await request.get(`${app.url}_framework/blazor.webassembly.js`);
  expect(script.status()).toBe(200);
  expect(script.headers()['content-type']).toBe('application/javascript');
  const route = await request.get(`${app.url}no/such/page`);
  expect(route.status()).toBe(200);
  expect(route.headers()['content-type']).toBe('text/html');
});

test('a sound is served as audio/wav', async ({ request }) => {
  const response = await request.get(`${app.url}assets/move.wav`);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('audio/wav');
});
