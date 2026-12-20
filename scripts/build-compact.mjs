// Generate a separate manifest alongside a verified Japanese v1 release.
// All JSON objects contain raw compressed bytes, without HTTP Content-Encoding.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, brotliDecompressSync, constants, gunzipSync, gzipSync } from 'node:zlib';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

export function compactReadings(raw) {
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows) || !rows.length) throw new Error('Missing Japanese readings');
  for (const row of rows) {
    const [surface, parts] = row;
    if (!Array.isArray(parts) || !parts.length ||
        parts.some(p => !Array.isArray(p) || typeof p[0] !== 'string') ||
        parts.map(p => p[0]).join('') !== surface) {
      throw new Error('Cannot reconstruct Japanese spelling');
    }
    row.shift();
  }
  return Buffer.from(JSON.stringify(rows));
}

export function buildCompact(directory, { brotli = false } = {}) {
  const v1 = JSON.parse(readFileSync(join(directory, 'v1.json')));
  if (v1.language !== 'ja' || v1.schema !== 1 || Object.keys(v1.assets).length !== 4) {
    throw new Error('Expected a Japanese v1 pack');
  }
  const assets = {};
  const store = (role, bytes, suffix) => {
    const sha256 = hash(bytes);
    const path = 'assets/' + role + '-' + sha256 + '.' + suffix;
    writeFileSync(join(directory, path), bytes);
    return { path, bytes: bytes.length, sha256 };
  };
  for (const role of ['readings', 'kana', 'words', 'tokenizer', 'notices']) {
    const item = role === 'notices' ? v1.notices : v1.assets[role];
    const ext = role === 'tokenizer' ? 'dict' : role === 'notices' ? 'txt' : 'gz';
    if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.path !== 'assets/' + role + '-' + item.sha256 + '.' + ext) {
      throw new Error('Invalid v1 path for ' + role);
    }
    const bytes = readFileSync(join(directory, item.path));
    if (bytes.length !== item.bytes || hash(bytes) !== item.sha256) throw new Error('Corrupt ' + role);
    if (role === 'notices') continue;
    assets[role] = item;
    if (role === 'tokenizer') continue;
    let raw = gunzipSync(bytes);
    if (role === 'readings') {
      raw = compactReadings(raw);
      const gzip = gzipSync(raw, { level: 9 });
      if (!gunzipSync(gzip).equals(raw)) throw new Error('Invalid compact gzip');
      assets[role] = store(role, gzip, 'gz');
    }
    if (brotli) {
      const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
      if (!brotliDecompressSync(br).equals(raw)) throw new Error('Invalid Brotli data');
      assets[role] = { ...assets[role], brotli: store(role, br, 'br') };
    }
  }
  const manifest = { ...v1, schema: 2, assets };
  writeFileSync(join(directory, 'v2.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { assets } = buildCompact('releases/browser', { brotli: process.argv.includes('--brotli') });
  const files = Object.values(assets);
  console.log('Japanese v2 gzip bytes', files.reduce((n, f) => n + f.bytes, 0));
  if (assets.readings.brotli) console.log('Japanese v2 Brotli bytes', files.reduce((n, f) => n + (f.brotli ?? f).bytes, 0));
}
