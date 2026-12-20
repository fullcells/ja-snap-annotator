// Used only for a compact-only publication of the current public v1 pack.
// Work from immutable bytes to avoid recompressing v1 on a different Node version.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { name, version } = JSON.parse(readFileSync('package.json'));
assert.equal(name, 'ja-snap-annotator');
assert.match(version, /^\d+\.\d+\.\d+$/);
const dir = 'releases/browser';
const base = 'https://assets.lingo.camp/ja-snap-annotator/';

async function read(path) {
  const res = await fetch(base + path, { redirect: 'error', signal: AbortSignal.timeout(60000) });
  assert.equal(res.status, 200, 'Failed to fetch ' + path);
  return Buffer.from(await res.arrayBuffer());
}

const pinned = await read('v1-' + version + '.json');
assert.ok((await read('v1.json')).equals(pinned), 'Current v1 differs from the requested release');
const manifest = JSON.parse(pinned);
assert.equal(manifest.schema, 1);
assert.equal(manifest.language, 'ja');
assert.equal(manifest.version, version);
assert.deepEqual(Object.keys(manifest.assets).sort(), ['kana', 'readings', 'tokenizer', 'words']);
mkdirSync(join(dir, 'assets'), { recursive: true });
for (const [role, entry] of Object.entries({ ...manifest.assets, notices: manifest.notices })) {
  const suffix = role === 'tokenizer' ? 'dict' : role === 'notices' ? 'txt' : 'gz';
  assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  assert.equal(entry.path, 'assets/' + role + '-' + entry.sha256 + '.' + suffix);
  const data = await read(entry.path);
  assert.equal(data.length, entry.bytes);
  assert.equal(createHash('sha256').update(data).digest('hex'), entry.sha256);
  writeFileSync(join(dir, entry.path), data);
}
writeFileSync(join(dir, 'v1.json'), pinned);
console.log('Staged verified Japanese v1', version);
