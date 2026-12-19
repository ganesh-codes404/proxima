// Starts the site and the weather service together. Ctrl+C stops both.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('build', { recursive: true }); // the weather service expects this folder to exist
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const running = [
	spawn('npx', ['wrangler', 'dev', '--show-interactive-dev-session=false', '--log-level=warn'], { stdio: 'inherit', env }),
	spawn('npx', ['vite', 'dev', ...process.argv.slice(2)], { stdio: 'inherit', env })
];
let stopping = false;
const stop = (code = 0) => {
	if (stopping) return;
	stopping = true;
	for (const child of running) child.kill();
	process.exitCode = code;
};
for (const child of running) child.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
