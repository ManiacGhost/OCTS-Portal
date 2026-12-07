// `npm run dev`: starts Tagging360 and the CM360 mock together with one command.
//
// They stay two separate applications (separate processes, separate ports, talking only over HTTP); this script only
// launches both, prefixes their output, and stops both when either is stopped (Ctrl+C).
//
//   Tagging360   http://localhost:3000   (server.ts, via tsx)
//   CM360 mock   http://localhost:4360   (cm360-mock/server.js)

import { spawn } from 'node:child_process';

const apps = [
  { name: 'tagging360', color: '\x1b[34m', args: ['--import', 'tsx', 'server.ts'] },
  { name: 'cm360-mock', color: '\x1b[35m', args: ['cm360-mock/server.js'], optional: true },
];

const children = [];
let stopping = false;

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (c.exitCode === null) c.kill();
  setTimeout(() => process.exit(code), 300);
}

for (const app of apps) {
  const child = spawn(process.execPath, app.args, { stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
  const tag = `${app.color}[${app.name}]\x1b[0m `;
  const pipe = (stream, out) =>
    stream.on('data', buf =>
      buf
        .toString()
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach(line => out.write(tag + line + '\n'))
    );
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', code => {
    if (stopping) return;
    if (app.optional) {
      // e.g. the mock is already running on its port: Tagging360 keeps going
      process.stdout.write(`${tag}stopped (exit code ${code}); Tagging360 keeps running\n`);
      return;
    }
    process.stdout.write(`${tag}stopped (exit code ${code}); stopping everything\n`);
    stopAll(code ?? 1);
  });
  children.push(child);
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
