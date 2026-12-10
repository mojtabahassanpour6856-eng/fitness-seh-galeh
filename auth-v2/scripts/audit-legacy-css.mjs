import fs from 'node:fs';
import path from 'node:path';

const assetsDir = path.resolve('dist/assets');
if (!fs.existsSync(assetsDir)) throw new Error('Build output dist/assets is missing.');
const cssFiles = fs.readdirSync(assetsDir).filter((name) => name.endsWith('.css'));
if (!cssFiles.length) throw new Error('No generated CSS assets were found.');

const forbidden = [
  ['CSS @property registration', /@property\s/],
  ['color-mix()', /color-mix\s*\(/i],
  ['OKLab color function', /oklab\s*\(/i],
  ['OKLCH color function', /oklch\s*\(/i],
  ['CSS :has() selector', /:has\s*\(/i],
  ['CSS container query', /@container\b/i],
];
const failures = [];
let totalBytes = 0;
for (const name of cssFiles) {
  const css = fs.readFileSync(path.join(assetsDir, name), 'utf8');
  totalBytes += Buffer.byteLength(css);
  for (const [label, pattern] of forbidden) {
    if (pattern.test(css)) failures.push(name + ': contains unsupported modern CSS feature ' + label);
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('PASS: inspected ' + cssFiles.length + ' CSS asset(s), ' + totalBytes + ' bytes; no flagged modern CSS constructs for Chrome 92.');
