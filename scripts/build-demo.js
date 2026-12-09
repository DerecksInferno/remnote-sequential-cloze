// Construye demo/demo.html: un único archivo que se abre con doble clic, sin servidor ni RemNote.
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const result = esbuild.buildSync({
  entryPoints: [path.join(root, 'demo', 'demo.tsx')],
  bundle: true,
  minify: true,
  write: false,
  outdir: 'out',
  loader: { '.css': 'css' },
  define: { 'process.env.NODE_ENV': '"production"' },
  jsx: 'transform',
  target: 'es2019',
});
const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = (result.outputFiles.find((f) => f.path.endsWith('.css')) || { text: '' }).text;
const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Sequential Cloze — demo</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}</style></head>
<body><div id="root"></div><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
fs.writeFileSync(path.join(root, 'demo', 'demo.html'), html);
console.log('demo/demo.html listo (' + Math.round(html.length / 1024) + ' KB)');
