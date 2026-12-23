// The 256 pixel picture inside scotoperiod.ico, for the Linux and Mac apps.
// node windows/icon.mjs <file.png> writes it out.
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

export function icon() {
  const ico = readFileSync(join(import.meta.dirname, 'scotoperiod.ico'));
  for (let i = 6; i < 6 + 16 * ico.readUInt16LE(4); i += 16)
    if (ico[i] === 0) return ico.subarray(ico.readUInt32LE(i + 12), ico.readUInt32LE(i + 12) + ico.readUInt32LE(i + 8));
  throw new Error('No 256 pixel icon');
}

if (import.meta.main) writeFileSync(process.argv[2], icon());
