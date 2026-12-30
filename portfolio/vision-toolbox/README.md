# Vision Toolbox

`index.html` is the project page. `app/` is the application: plain files, no build step, no server code.

| File in `app/` | What it does |
|---|---|
| `catalog.js` | The list of tools and models. The screens are built from it |
| `app.js` | Gallery, tool screen, photo, video, camera, results, downloads, adding a model |
| `tools.js` | The two tools with a screen of their own: reading text, cutting out and measuring |
| `engine.js` | Runs the models in a worker and turns their output into results |
| `sw.js` | Keeps used models on the device and allows several processor cores |
| `models/`, `ort/` | Model files and ONNX Runtime Web |
| `samples/` | Example pictures, see `LICENCES.md` |

**Add a built-in detection model:** put the `.onnx` file in `models/` and add an entry to `catalog.js`. Known output formats: `detr`, `yolox`, `yolo8` (v8 to v11), `yolo5` (v5, v7), `boxes6`, `classes`. GitHub refuses files over 100 MB.

**Counting similar objects** (`task: 'count'`) uses two models: GeCo2 finds everything that resembles the example box, then DINOv2 compares the look of each find with the example and leaves out what is clearly something else (`kinds` in `engine.js`). Pictures are scaled to at most 640 pixels for GeCo2, and further down when the objects are large, to limit memory use and waiting time.

`colors.js` splits the counted objects by color. The groups come from the picture itself: colors that are close together are joined until the rest differ clearly.

`models/count_gpu.onnx` is the same model for the graphics chip (WebGPU): the same 8-bit weights, but calculated with normal numbers, because the graphics chip has no 8-bit version of these steps. It is loaded only when a visitor chooses "Graphics chip", together with `ort.webgpu.bundle.min.mjs` and `ort-wasm-simd-threaded.asyncify.wasm`. If it fails, the app goes back to `count.onnx` on the processor.

**Reading text** (`task: 'text'`) finds the lines with PP-OCRv5, straightens each one and reads it with the same model as the number plates. `tools.js` sorts them into rows and marks dates and numbers.

**Cutting out and measuring** (`task: 'measure'`): SlimSAM looks at the photo once, then each tap gives an outline in a fraction of a second. Objects smaller than a tenth of the photo get a second, closer look. The known size (coin, card, paper or a drawn length) turns picture points into mm, for the whole photo with one factor. So a tilted camera or a part at another height gives a wrong size.

**When a model file or `ort/` changes under the same name,** raise the number of `MODELS` in `sw.js`. Otherwise returning visitors keep the old file.

**Try it on your computer:** serve the repository folder, for example `python3 -m http.server`, and open `/portfolio/vision-toolbox/app/`.

**Make the double-click version:** `node portfolio/vision-toolbox/pack-local.mjs <output folder>`.
