// Writes a new version everywhere it is kept:
//   node scripts/set-version.mjs 1.0.1
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2] ?? '';
if (!/^\d+\.\d+\.\d+(-[0-9a-z]+(\.[0-9a-z]+)*)?$/.test(version)) {
  console.error('Give a version such as 1.0.1 or 1.1.0-beta.1');
  process.exit(1);
}

const places = [
  ['package.json', /^(  "version": ")[^"]+/m, 1],
  ['package-lock.json', /("name": "print-studio",\n\s+"version": ")[^"]+/g, 2],
  ['src-tauri/tauri.conf.json', /^(  "version": ")[^"]+/m, 1],
  ['src-tauri/Cargo.toml', /^(version = ")[^"]+/m, 1],
  ['src-tauri/shop-android/Cargo.toml', /^(version = ")[^"]+/m, 1],
  ['src-tauri/Cargo.lock', /(name = "print-studio(?:-shop-android)?"\nversion = ")[^"]+/g, 2],
];

// Check every file before changing any.
const changed = places.map(([name, pattern, expected]) => {
  const file = new URL(`../${name}`, import.meta.url);
  let count = 0;
  const text = readFileSync(file, 'utf8').replace(pattern, (_, before) => (count++, before + version));
  if (count !== expected) throw new Error(`${name}: found the version ${count} times, not ${expected}`);
  return [file, text];
});
for (const [file, text] of changed) writeFileSync(file, text);
console.log(`Version ${version}`);
