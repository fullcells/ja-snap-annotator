import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const dist = realpathSync(process.argv[2] === '--dist' ? process.argv[3] : 'dist');
const files = {
  readings: 'readings/jmdict-browser-data.js',
  kana: 'glosses/jmdict-kana-glosses.json',
  words: 'snapshot/japanese-sb-words.snapshot.json',
};

if (process.argv.includes('--assets')) {
  const out = resolve('releases/browser');
  mkdirSync(join(out, 'assets'), { recursive: true });
  const { version } = require('../package.json');
  const assets = {};
  const put = (name, data, ext) => {
    const sha256 = createHash('sha256').update(data).digest('hex');
    const path = 'assets/' + name + '-' + sha256 + '.' + ext;
    writeFileSync(join(out, path), data);
    return { path, bytes: data.length, sha256 };
  };
  for (const [name, path] of Object.entries(files)) {
    assets[name] = put(name, gzipSync(JSON.stringify(require(join(dist, path))), { level: 9 }), 'gz');
  }
  assets.tokenizer = put('tokenizer', readFileSync(require.resolve('kuromojin/dict/kuromojin.dict')), 'dict');
  const notices = ['LICENSE.md', 'THIRD_PARTY_NOTICES.md', 'licenses/kuromojin-dictionary-NOTICE.md',
    'licenses/kuromojin-LICENSE.txt', 'licenses/Apache-2.0.txt', 'licenses/CC-BY-SA-4.0.txt',
    'src/readings/jmdict-furigana-source.json', 'src/glosses/jmdict-glosses-source.json']
    .map(file => file + '\n\n' + readFileSync(file, 'utf8')).join('\n\n');
  const manifest = {
    schema: 1, language: 'ja', version, snapshot: require(join(dist, files.words)).version,
    assets, notices: put('notices', Buffer.from(notices), 'txt'),
  };
  writeFileSync(join(out, 'v1.json'), JSON.stringify(manifest, null, 2) + '\n');
} else {
  // Scope the original CommonJS graph to one factory call. Only the explicitly
  // listed data modules come from the loader. No application bundler aliases.
  const bindings = new Map(Object.entries(files).map(([name, path]) => [join(dist, path), name]));
  const bundle = await build({
    entryPoints: [join(dist, 'annotator/annotate.js')], bundle: true, write: false,
    platform: 'browser', target: 'es2020', format: 'iife', globalName: 'engine',
    nodePaths: [resolve('node_modules')], charset: 'utf8',
    banner: { js: 'module.exports = function (externalData) {' },
    footer: { js: 'return engine;\n};' },
    // The initializer always injects bytes. Prevent downstream bundlers
    // from following Kuromojin's automatic import.meta.url dictionary URL.
    logOverride: { 'empty-import-meta': 'silent' },
    plugins: [{
      name: 'external-dictionaries',
      setup(builder) {
        builder.onLoad({ filter: /\.(js|json)$/ }, ({ path }) => {
          const name = bindings.get(path);
          if (!name) return;
          bindings.delete(path);
          return { contents: 'module.exports = externalData.' + name };
        });
      },
    }],
  });
  const code = bundle.outputFiles[0].contents;
  if (bindings.size || code.length > 1000000) throw new Error('Check external dictionary imports.');
  writeFileSync(join(dist, 'browser-engine.js'), code);
}
