// Makes a version of the app that opens by double-click, without a server.
// Browsers do not let a local file read its neighbours, so models are wrapped in script files.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const app = path.join(path.dirname(fileURLToPath(import.meta.url)), 'app'), out = process.argv[2];
if (!out) { console.error('Usage: node pack-local.mjs <output folder>'); process.exit(1); }
const b64 = f => fs.readFileSync(path.join(app, f)).toString('base64');
fs.mkdirSync(path.join(out, 'data'), { recursive: true });
for (const f of ['app.js', 'catalog.js', 'colors.js', 'tools.js', 'style.css', 'icon.svg', 'LICENCES.md']) fs.copyFileSync(path.join(app, f), path.join(out, f));
const html = fs.readFileSync(path.join(app, 'index.html'), 'utf8').replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g, '').replace('<script src="catalog.js">', '<script>window.EMBED = {};</script>\n<script src="catalog.js">');
fs.writeFileSync(path.join(out, 'Vision Toolbox.html'), html);
const write = (f, o) => fs.writeFileSync(path.join(out, 'data', f), `Object.assign(EMBED, ${JSON.stringify(o)});`);
write('runtime.js', { engine: b64('engine.js'), ort: b64('ort/ort.wasm.bundle.min.mjs'), wasm: b64('ort/ort-wasm-simd-threaded.wasm'), dict: b64('models/ocr_dict.txt') });
write('samples.js', { samples: Object.fromEntries(fs.readdirSync(path.join(app, 'samples')).map(f => [f, b64('samples/' + f)])) });
for (const f of fs.readdirSync(path.join(app, 'models')).filter(f => f.endsWith('.onnx') && f !== 'count_gpu.onnx')) write(f.replace('.onnx', '.js'), { [f.replace('.onnx', '')]: b64('models/' + f) });
fs.mkdirSync(path.join(out, 'models'), { recursive: true });
fs.copyFileSync(path.join(app, 'models/count-licence.txt'), path.join(out, 'models/count-licence.txt'));
fs.writeFileSync(path.join(out, 'READ ME.txt'), 'Vision Toolbox\n\nDouble-click "Vision Toolbox.html". Chrome is recommended.\nKeep all files of this folder together. The first use of a tool takes a few seconds.\nPhotos and video stay on this computer.\n');
