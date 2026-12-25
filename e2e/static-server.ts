import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

// Serves the published wwwroot the way the image does (nginx.conf: try_files $uri $uri/ /index.html, but only $uri
// under /_framework/, nginx's mime.types plus wav, no default_type so anything else is text/plain, no gzip_static),
// mounted under the sub-path the site proxies to the container, with the route's Content-Security-Policy on every
// answer like the front nginx's `add_header ... always`.
const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.eot': 'application/vnd.ms-fontobject',
  '.wav': 'audio/wav',
};
const DEFAULT_TYPE = 'text/plain';

// Where the policy's report-uri points in the test, so no report leaves the machine. Not asserted on: with report-to
// in the policy Chromium sends no report-uri reports, and Reporting API reports arrive late and batched; the page's
// securitypolicyviolation events are what the test checks.
export const REPORT_PATH = '/csp-report';

export interface ServedApp {
  url: string;
  close(): Promise<void>;
}

export async function serveApp(root: string, mountPath: string, csp: string): Promise<ServedApp> {
  const rootDir = path.resolve(root);
  if (!fs.existsSync(path.join(rootDir, 'index.html'))) throw new Error(`no index.html in ${rootDir}`);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'POST' && url.pathname === REPORT_PATH) {
      req.resume();
      res.writeHead(204).end();
      return;
    }
    res.setHeader('Content-Security-Policy', csp);
    if (!url.pathname.startsWith(mountPath)) {
      res.writeHead(404).end();
      return;
    }
    const file = resolveFile(rootDir, decodeURIComponent(url.pathname.slice(mountPath.length)));
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? DEFAULT_TYPE });
    fs.createReadStream(file).pipe(res);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${mountPath}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// try_files $uri $uri/ /index.html, or $uri alone under /_framework/; never a file outside the root.
function resolveFile(rootDir: string, relative: string): string | undefined {
  const uri = path.posix.normalize('/' + relative);
  const candidate = path.resolve(rootDir, '.' + uri);
  if (candidate !== rootDir && !candidate.startsWith(rootDir + path.sep)) return undefined;
  const fallbacks = uri.startsWith('/_framework/')
    ? []
    : [path.join(candidate, 'index.html'), path.join(rootDir, 'index.html')];
  for (const file of [candidate, ...fallbacks]) {
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return undefined;
}
