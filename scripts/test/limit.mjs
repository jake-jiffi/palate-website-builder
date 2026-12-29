// node limit.mjs <seconds> <command...>: runs it, and past the limit stops it and everything it started.
// macOS has no `timeout` of its own. It exits 124 when it had to stop something, as that does.
import { spawn } from 'node:child_process';
const [seconds, command, ...args] = process.argv.slice(2);
const child = spawn(command, args, { stdio: 'inherit', detached: true }), stop = signal => { try { process.kill(-child.pid, signal); } catch { /* gone already */ } };
let late = false; const timer = setTimeout(() => { late = true; stop('SIGTERM'); setTimeout(() => stop('SIGKILL'), 2000); }, Number(seconds) * 1000);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stop(signal); process.exit(130); });
child.on('error', error => { console.error(error.message); process.exit(127); });
child.on('exit', code => { clearTimeout(timer); if (late) { stop('SIGKILL'); process.exit(124); } process.exit(code ?? 1); });
