// Starts the school server for the e2e test: built web app, fresh database, fast lecture.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dataDir = `${root}.e2e-data`;
rmSync(dataDir, { recursive: true, force: true });

const server = spawn('uv', ['run', 'saha-server'], {
  cwd: `${root}apps/server`,
  stdio: 'inherit',
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: process.argv[2] ?? '8799',
    LAN_HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    WEB_DIST: `${root}apps/web/dist`,
    LECTURE_PACE_SECONDS: '0.3',
  },
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.kill(signal);
  });
}
server.on('exit', (code) => {
  process.exit(code ?? 0);
});
