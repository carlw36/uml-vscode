'use strict';

const fs = require('fs');
const { generateForProject } = require('../src/generator');

const proj = process.argv[2];
const out = process.argv[3] || '/tmp/opencode/uml-vscode/out-test';
fs.mkdirSync(out, { recursive: true });
const { puml, files } = generateForProject(fs, proj);
fs.writeFileSync(`${out}/proj.uml.puml`, puml);
console.log('inputs:', files.length);
console.log('relationships in puml:');
for (const l of puml.split('\n')) {
  if (/<--|o--|--\s|\bo--/.test(l) && !l.startsWith("'")) { console.log('  ', l); }
}
console.log('classes:');
for (const l of puml.split('\n')) {
  if (/class "/.test(l)) { console.log('  ', l.trim()); }
}

require('../src/dom-env').createRenderer().then(async (render) => {
  const svg = await render(puml.split('\n'));
  fs.writeFileSync(`${out}/proj.uml.svg`, svg);
  console.log('svg bytes:', svg.length, 'syntax error:', /Syntax Error/.test(svg));
  console.log('text elements present:', ['PacMan', 'Boll', 'Kicker', 'Engine', 'Sprite', 'tick', 'direction'].map(t => `${t}=${svg.includes(t)}`).join(' '));
}).catch((e) => { console.error('RENDER FAIL:', String(e).slice(0, 300)); process.exit(1); });
