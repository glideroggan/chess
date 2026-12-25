import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const PUBLISH_DIR = path.resolve(__dirname, 'publish');

// The test runs against what `dotnet publish` makes of the current code, the same output the Dockerfile copies into
// the nginx image. CHESS_PUBLISH_DIR points at an output published elsewhere (for example an older build) instead.
export default function globalSetup(): void {
  if (process.env.CHESS_PUBLISH_DIR) return;
  // Publish leaves files it did not write in place, so without this an earlier build's files could be what is tested.
  fs.rmSync(PUBLISH_DIR, { recursive: true, force: true });
  execFileSync(
    'dotnet',
    ['publish', path.resolve(__dirname, '..', 'app', 'app.csproj'), '-c', 'Release', '-o', PUBLISH_DIR, '-nologo'],
    { stdio: 'inherit' },
  );
}
