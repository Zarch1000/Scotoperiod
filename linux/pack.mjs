// Puts the page and the Linux app into one file, out/ScotoperiodSetup.sh. Runs anywhere Node does.
// The same sources always give the same file.
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {gzipSync} from 'node:zlib';
import {icon} from '../windows/icon.mjs';

const root = join(import.meta.dirname, '..');
const text = (path) => Buffer.from(readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n'));

const {version} = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const dist = join(root, 'dist');
const page = readdirSync(dist, {recursive: true, withFileTypes: true})
  .filter((f) => f.isFile())
  .map((f) => relative(dist, join(f.parentPath, f.name)).replaceAll('\\', '/'))
  .sort();
const files = [
  ['scotoperiod', text('linux/scotoperiod.py'), 0o755],
  ['screens.py', text('linux/screens.py'), 0o644],
  ['uninstall.sh', text('linux/uninstall.sh'), 0o755],
  ['scotoperiod.png', icon(), 0o644],
  ['version', Buffer.from(version + '\n'), 0o644],
  ...page.map((name) => ['page/' + name, readFileSync(join(dist, name)), 0o644]),
];

function entry([name, data, mode]) {
  const head = Buffer.alloc(512);
  if (name.length > 100) throw new Error(`Name too long: ${name}`);
  head.write(name, 0);
  const octal = (n, at, size) => head.write(n.toString(8).padStart(size - 1, '0') + '\0', at);
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(data.length, 124, 12);
  octal(1735689600, 136, 12); // 1 January 2025
  head.write('        0', 148);
  head.write('ustar\x0000', 257, 'latin1');
  octal(head.reduce((sum, b) => sum + b, 0), 148, 7);
  return Buffer.concat([head, data, Buffer.alloc(-data.length & 511)]);
}

const zip = gzipSync(Buffer.concat([...files.map(entry), Buffer.alloc(1024)]), {level: 9});
zip[9] = 255; // the byte that says which system made it
const payload = zip.toString('base64').replace(/.{1,76}/g, '$&\n').trimEnd();
const setup = text('linux/install.sh').toString().replace('@PAYLOAD@', () => payload);
mkdirSync(join(root, 'out'), {recursive: true});
writeFileSync(join(root, 'out/ScotoperiodSetup.sh'), setup, {mode: 0o755});
console.log(`out/ScotoperiodSetup.sh ${version}, ${Math.round(setup.length / 1024)} KB`);
