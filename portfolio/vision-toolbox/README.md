# Vision Toolbox

`index.html` is the project page. `app/` is the application: plain files, no build step, no server code.

| File in `app/` | What it does |
|---|---|
| `catalog.js` | The list of tools and models. The screens are built from it |
| `app.js` | Gallery, tool screen, photo, video, camera, results, downloads, adding a model |
| `engine.js` | Runs the models in a worker and turns their output into results |
| `sw.js` | Keeps used models on the device and allows several processor cores |
| `models/`, `ort/` | Model files and ONNX Runtime Web |
| `samples/` | Example pictures, see `LICENCES.md` |

**Add a built-in detection model:** put the `.onnx` file in `models/` and add an entry to `catalog.js`. Known output formats: `detr`, `yolox`, `yolo8` (v8 to v11), `yolo5` (v5, v7), `boxes6`, `classes`. GitHub refuses files over 100 MB.

**Counting similar objects** (`task: 'count'`) uses two models: GeCo2 finds everything that resembles the example box, then DINOv2 compares the look of each find with the example and leaves out what is clearly something else (`kinds` in `engine.js`). Pictures are scaled to at most 768 pixels for GeCo2 to limit memory use and waiting time.

**When a model file or `ort/` changes under the same name,** raise the number of `MODELS` in `sw.js`. Otherwise returning visitors keep the old file.

**Try it on your computer:** serve the repository folder, for example `python3 -m http.server`, and open `/portfolio/vision-toolbox/app/`.

**Make the double-click version:** `node portfolio/vision-toolbox/pack-local.mjs <output folder>`.
