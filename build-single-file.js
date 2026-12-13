// Bundles index.html + app.css + lib/*.js + demo.js + app.js into ONE self-contained file:
//   Employees-Assistance.html  (double-click to open; works offline; easy to share)
// Run after editing the source files:  node build-single-file.js
const fs = require('fs'), path = require('path');
const dir = __dirname;
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
// The offline file is not installable: drop the manifest/icon links (they would point at missing files).
html = html.replace(/<!--pwa-start-->[\s\S]*?<!--pwa-end-->\n?/, '');
html = html.replace('<link rel="stylesheet" href="app.css">', () => `<style>\n${read('app.css')}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => `<script>/* ${src} */\n${safe(read(src))}\n</script>`);
fs.writeFileSync(path.join(dir, 'Employees-Assistance.html'), html);
console.log('Built Employees-Assistance.html (' + Math.round(html.length / 1024) + ' KB)');
