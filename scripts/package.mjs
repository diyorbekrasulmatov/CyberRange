// Packs dist/ into release/cyberrange-v<version>.zip. Run through `npm run package`, which builds first.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const root = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const top = `cyberrange-v${version}`;
if (!existsSync(join(root, 'dist/index.html'))) throw new Error('dist/ is missing. Run npm run build first.');

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : join(dir, e.name)));

/** License texts of every package that ends up in the bundle. */
function licenses() {
  const dirs = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: root, encoding: 'utf8' }).split('\n').filter((d) => d.includes('node_modules'));
  return dirs.sort().map((d) => {
    const p = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
    const file = readdirSync(d).find((f) => /^(licen[sc]e|ofl)/i.test(f));
    // react-compiler-runtime comes from the React repository but leaves out its license file.
    const text = file ? readFileSync(join(d, file), 'utf8').trim() : p.name === 'react-compiler-runtime' ? readFileSync(join(root, 'node_modules/react/LICENSE'), 'utf8').trim() : '';
    return `${'='.repeat(72)}\n${p.name} ${p.version} (${p.license ?? 'see text'})\n${'='.repeat(72)}\n${text || `The package ships no license file. Its declared license is ${p.license}.`}\n`;
  }).join('\n');
}

const files = [
  ...walk(join(root, 'dist')).map((f) => ({ name: `app/${relative(join(root, 'dist'), f)}`, data: readFileSync(f) })),
  { name: 'serve.mjs', data: readFileSync(join(root, 'release-assets/serve.mjs')) },
  { name: 'start.sh', data: readFileSync(join(root, 'release-assets/start.sh')), exec: true },
  { name: 'LICENSE', data: readFileSync(join(root, 'LICENSE')) },
  { name: 'README.md', data: readFileSync(join(root, 'README.md')) },
  { name: 'RELEASE_NOTES.md', data: readFileSync(join(root, 'RELEASE_NOTES.md')) },
  ...walk(join(root, 'docs/screenshots')).map((f) => ({ name: relative(root, f), data: readFileSync(f) })),
  { name: 'docs/INTERVIEW_GUIDE.md', data: readFileSync(join(root, 'docs/INTERVIEW_GUIDE.md')) },
  { name: 'THIRD_PARTY_LICENSES.txt', data: Buffer.from(licenses()) },
].sort((a, b) => (a.name < b.name ? -1 : 1));

// A small ZIP writer. The fixed date keeps the archive identical for identical input.
const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const parts = [];
const central = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(`${top}/${f.name}`);
  const body = deflateRawSync(f.data, { level: 9 });
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0); common.writeUInt16LE(0x800, 2); common.writeUInt16LE(8, 4); common.writeUInt16LE(DATE, 8);
  common.writeUInt32LE(crc32(f.data), 10); common.writeUInt32LE(body.length, 14); common.writeUInt32LE(f.data.length, 18); common.writeUInt16LE(name.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, body]);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(((f.exec ? 0o100755 : 0o100644) << 16) >>> 0, 6); tail.writeUInt32LE(offset, 10);
  central.push(Buffer.concat([Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 3]), common, tail, name]));
  parts.push(local);
  offset += local.length;
}
const dir = Buffer.concat(central);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...parts, dir, end]);

mkdirSync(join(root, 'release'), { recursive: true });
writeFileSync(join(root, 'release', `${top}.zip`), zip);
const sum = createHash('sha256').update(zip).digest('hex');
writeFileSync(join(root, 'release', `${top}.zip.sha256`), `${sum}  ${top}.zip\n`);
console.log(`release/${top}.zip  ${files.length} files, ${(zip.length / 1024).toFixed(0)} KB\nsha256 ${sum}`);
