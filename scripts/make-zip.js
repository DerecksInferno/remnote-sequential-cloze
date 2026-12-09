// Empaqueta dist/ en PluginZip.zip (formato que acepta RemNote al subir un plugin).
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const zip = path.join(root, 'PluginZip.zip');
if (fs.existsSync(zip)) fs.unlinkSync(zip);
execSync(`npx bestzip ${JSON.stringify(zip)} ./*`, { cwd: path.join(root, 'dist'), stdio: 'inherit' });
console.log('PluginZip.zip listo');
