import {readFileSync,writeFileSync} from 'node:fs';

// iso.js（等角棋盤）和個人版共用同一份檔案。
const files=['data.js','finance.js','engine.js','bot.js','sync.js','global-news.js','../personal/iso.js','app.js'];
const pieces=files.map(file=>readFileSync(new URL(file,import.meta.url),'utf8')
  .replace(/^import .*? from '\.\.?\/[^']+';\r?\n/gm,'')
  .replace(/^export (const|function) /gm,'$1 '));
writeFileSync(new URL('game.js',import.meta.url),`// Generated from enterprise source files. Run node build.mjs after source edits.\n'use strict';\n${pieces.join('\n\n')}`);
console.log('Built game.js for direct opening of index.html.');
