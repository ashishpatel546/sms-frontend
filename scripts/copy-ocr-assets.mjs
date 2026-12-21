/**
 * Copies the files the UTR reader (src/lib/utr-read.ts) needs into
 * public/ocr/<tesseract.js version>/, so text recognition loads them from
 * the portal itself instead of the jsdelivr CDN. Downloading ~7 MB from a
 * third-party CDN on a parent's first read was slow on mobile data and
 * sometimes failed outright.
 *
 * Runs before `dev` and `build` (package.json). The output is gitignored:
 * it is rebuilt from node_modules, so upgrading tesseract.js upgrades it.
 * The version in the path changes with every upgrade, so browsers never mix
 * an old engine with a new worker.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mod = (...p) => join(root, 'node_modules', ...p);
const { version } = JSON.parse(readFileSync(mod('tesseract.js', 'package.json'), 'utf8'));

const outRoot = join(root, 'public', 'ocr');
const out = join(outRoot, version);

// Only the LSTM engines are used (the default recognition mode). The browser
// picks one by what the device supports; each has its wasm built in.
const files = [
    [mod('tesseract.js', 'dist', 'worker.min.js'), 'worker.min.js'],
    [mod('tesseract.js-core', 'tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
    [mod('tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
    [mod('tesseract.js-core', 'tesseract-core-relaxedsimd-lstm.wasm.js'), 'tesseract-core-relaxedsimd-lstm.wasm.js'],
    // The same English model the CDN serves for LSTM-only recognition.
    [mod('@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), 'eng.traineddata.gz'],
];

// Drop the folders of earlier versions.
if (existsSync(outRoot)) {
    for (const d of readdirSync(outRoot)) if (d !== version) rmSync(join(outRoot, d), { recursive: true, force: true });
}
mkdirSync(out, { recursive: true });
for (const [from, name] of files) {
    if (!existsSync(from)) throw new Error(`copy-ocr-assets: missing ${from} (run npm install)`);
    copyFileSync(from, join(out, name));
}
console.log(`copy-ocr-assets: public/ocr/${version} ready`);
