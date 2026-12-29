// Runs beside the browser and outlives whatever started it, for one job: if the check is stopped partway
// (Ctrl-C, a timeout, a closed window, a kill), close the browser and delete its folder. It learns that from
// the pipe between them, which the system closes however the check ended.
import path from 'node:path';
import { alive, holders, PREFIX, remove, userOf } from './leftovers.mjs';

const folder = process.argv[2]; let said = '';
if (!path.basename(folder || '').startsWith(PREFIX)) process.exit(1);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {});
const finish = async () => {
  if (/^done$/m.test(said)) process.exit(0);
  const pid = Number(/^browser (\d+)$/m.exec(said)?.[1]) || userOf(folder);
  if (pid) {
    try { process.kill(pid); } catch {}
    for (let i = 0; i < 20 && alive(pid); i++) await new Promise(resolve => setTimeout(resolve, 100));
    if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {}
  }
  // Stopped in the instant it was starting the browser, the check may never have said which one it was.
  for (let calm = 0; calm < 3; await new Promise(resolve => setTimeout(resolve, 300))) { const left = holders(folder); calm = left.length ? 0 : calm + 1; for (const one of left) try { process.kill(one, 'SIGKILL'); } catch {} }
  await remove(folder); process.exit(0);
};
process.stdin.on('data', chunk => { said += chunk; }).on('end', finish).on('error', finish);
