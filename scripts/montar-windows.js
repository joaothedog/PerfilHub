'use strict';
// Monta a versão portátil para Windows (x64) a partir do pacote oficial do Electron.
// Uso: node scripts/montar-windows.js <electron-vX-win32-x64.zip> <pasta de saída>
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const [zip, outDir] = process.argv.slice(2).map((p) => path.resolve(p));
if (!outDir) throw new Error('Informe o pacote do Electron e a pasta de saída.');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const app = path.join(outDir, 'PerfilHub');
if (fs.existsSync(app)) throw new Error(`${app} já existe. Apague ou escolha outra pasta.`);

// Troca os ícones do executável no mesmo lugar, sem mudar o tamanho do arquivo.
function replaceIcons(exe, png) {
  const b = fs.readFileSync(exe);
  const pe = b.readUInt32LE(0x3c);
  const opt = pe + 24;
  if (b.readUInt16LE(opt) !== 0x20b) throw new Error('Executável inesperado.');
  const resourceRva = b.readUInt32LE(opt + 112 + 16);
  const first = opt + b.readUInt16LE(pe + 20);
  const sections = Array.from({ length: b.readUInt16LE(pe + 6) }, (_, i) => first + i * 40);
  const offset = (rva) => {
    const s = sections.find((x) => rva >= b.readUInt32LE(x + 12) && rva < b.readUInt32LE(x + 12) + b.readUInt32LE(x + 16));
    return rva - b.readUInt32LE(s + 12) + b.readUInt32LE(s + 20);
  };
  const base = offset(resourceRva);
  const list = (at) => Array.from({ length: b.readUInt16LE(at + 12) + b.readUInt16LE(at + 14) }, (_, i) => ({
    id: b.readUInt32LE(at + 16 + i * 8), at: base + (b.readUInt32LE(at + 20 + i * 8) & 0x7fffffff),
  }));
  const type = (id) => list(list(base).find((e) => e.id === id).at);
  const icons = new Map(type(3).map((e) => [e.id, list(e.at)[0].at]));
  let count = 0;
  for (const group of type(14)) {
    const g = offset(b.readUInt32LE(list(group.at)[0].at));
    for (let i = 0; i < b.readUInt16LE(g + 4); i++) {
      const item = g + 6 + i * 14;
      const entry = icons.get(b.readUInt16LE(item + 12));
      const data = png(b[item] || 256);
      if (data.length > b.readUInt32LE(entry + 4)) { console.warn(`Ícone ${b[item] || 256} mantido: o novo não cabe.`); continue; }
      data.copy(b, offset(b.readUInt32LE(entry)));
      b.writeUInt32LE(data.length, entry + 4);
      b.writeUInt16LE(1, item + 4);
      b.writeUInt16LE(32, item + 6);
      b.writeUInt32LE(data.length, item + 8);
      count++;
    }
  }
  fs.writeFileSync(exe, b);
  return count;
}

fs.mkdirSync(app, { recursive: true });
execFileSync('unzip', ['-q', zip, '-d', app]);
fs.renameSync(path.join(app, 'electron.exe'), path.join(app, 'PerfilHub.exe'));
fs.rmSync(path.join(app, 'resources/default_app.asar'), { force: true });
const target = path.join(app, 'resources/app');
fs.mkdirSync(target);
fs.cpSync(path.join(root, 'src'), path.join(target, 'src'), { recursive: true });
fs.copyFileSync(path.join(root, 'package.json'), path.join(target, 'package.json'));
fs.copyFileSync(path.join(root, 'scripts/LEIA-ME-Windows.txt'), path.join(app, 'LEIA-ME.txt'));
const icons = path.join(root, 'scripts/icones');
console.log('ícones trocados:', replaceIcons(path.join(app, 'PerfilHub.exe'), (size) => {
  const file = path.join(icons, `${size}.png`);
  if (!fs.existsSync(file)) throw new Error(`Falta o ícone ${size}.`);
  return fs.readFileSync(file);
}));
const out = path.join(outDir, `PerfilHub-${version}-windows-x64.zip`);
fs.rmSync(out, { force: true });
execFileSync('zip', ['-qr', '-6', out, 'PerfilHub'], { cwd: outDir });
console.log(out);
