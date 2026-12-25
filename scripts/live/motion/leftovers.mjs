// The browser's throwaway folder: deleting it, and finding ones that an earlier check never got to delete.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PREFIX = 'palate-browser-';
const HOUR = 3600000;

export const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
/** The browser holding a folder. Chrome leaves a link in it that ends in its process number. */
export function userOf(folder) {
  for (const name of [folder, path.join(folder, 'profile')]) try { const pid = Number(/-(\d+)$/.exec(fs.readlinkSync(path.join(name, 'SingletonLock')))?.[1]); if (pid && alive(pid)) return pid; } catch {}
  return 0;
}
/** A browser that has just closed can still be writing its last files, so this keeps at it for a few seconds. */
export async function remove(folder) {
  for (let i = 0; i < 40; i++) {
    try { fs.rmSync(folder, { recursive: true, force: true }); } catch {}
    if (!fs.existsSync(folder)) return true;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return false;
}
/** Folders over an hour old that nothing is using. */
export function sweep(root = os.tmpdir(), now = Date.now()) {
  let names = []; try { names = fs.readdirSync(root); } catch {}
  for (const name of names.filter(item => item.startsWith(PREFIX))) {
    const folder = path.join(root, name);
    try {
      const stat = fs.lstatSync(folder); if (!stat.isDirectory() || now - stat.mtimeMs < HOUR || userOf(folder)) continue;
      const note = path.join(folder, 'owner'), owner = fs.existsSync(note) ? Number(fs.readFileSync(note, 'utf8')) : 0; if (owner && alive(owner)) continue;
      // Windows won't rename a folder something has open, so this fails there instead of deleting half of it.
      const going = `${folder}-going`; fs.renameSync(folder, going); fs.rmSync(going, { recursive: true, force: true });
    } catch {}
  }
}
