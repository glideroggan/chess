// The enforced Content-Security-Policy nyviken.se's front nginx sends on /deployer-api/service/<app>/ (the
// "deployer" policy of Deployer's ops/edge scripts), copied as the live site sends it. When the site's policy
// changes, change it here too, or this test proves nothing about the real route.
export const SITE_CSP =
  "default-src 'self'; script-src 'self'; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://netdna.bootstrapcdn.com; " +
  "font-src 'self' https://fonts.gstatic.com https://netdna.bootstrapcdn.com; img-src 'self' data:; " +
  "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; " +
  'report-uri https://nyviken.se/deployer-api/csp-report; report-to csp-endpoint';

// The only change chess's route may make: .NET's WebAssembly runtime compiles its .wasm, which script-src 'self'
// alone blocks. No 'unsafe-eval', no 'unsafe-inline'.
export const ROUTE_CSP = withScriptSource(SITE_CSP, "'wasm-unsafe-eval'");

// Reports go to the test server, never to the live site's report endpoint.
export function withLocalReports(policy: string, reportPath: string): string {
  return policy.replace(/report-uri [^;]+/, `report-uri ${reportPath}`);
}

function withScriptSource(policy: string, source: string): string {
  const next = policy.replace(/script-src ([^;]+)/, (_, sources: string) => `script-src ${sources} ${source}`);
  if (next === policy) throw new Error('policy has no script-src');
  return next;
}
