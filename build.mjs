// Bundles src/ (and Three.js) into one self-contained file: elemental-chess.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const js = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2021', write: false, legalComments: 'inline' });
const font = w => `@font-face{font-family:"Chakra Petch";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/chakra-petch/files/chakra-petch-latin-${w}-normal.woff2`).toString('base64')}) format("woff2")}`;
const css = [500, 600, 700].map(font).join('') + readFileSync('src/style.css', 'utf8');
const html = readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js.outputFiles[0].text.replace(/<\/script/g, '<\\/script'));
writeFileSync('elemental-chess.html', html);
console.log(`elemental-chess.html  ${(html.length / 1024).toFixed(0)} KB`);
