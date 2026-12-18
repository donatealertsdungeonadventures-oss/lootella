import fs from 'node:fs';
const h = fs.readFileSync('public/index.html', 'utf8');
const a = fs.readFileSync('public/app.js', 'utf8');
const ids = [...new Set([...h.matchAll(/id="([a-zA-Z0-9_-]+)"/g)].map((m) => m[1]))];
const missing = ids.filter((id) => !a.includes(`#${id}`) && !a.includes(`'${id}'`) && !a.includes(`"${id}"`));
console.log('index ids', ids.length, 'unreferenced in app.js', missing.length);
console.log(missing.join(', '));
for (const [i, line] of a.split('\n').entries()) {
  if (/TODO|скоро|soon|заглуш/i.test(line)) console.log('app', i + 1, line.trim().slice(0, 140));
}
for (const [i, line] of h.split('\n').entries()) {
  if (/TODO|скоро|soon/i.test(line)) console.log('html', i + 1, line.trim().slice(0, 140));
}
