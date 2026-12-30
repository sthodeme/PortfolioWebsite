// The model gallery. Each tool is described here; the screen is built from the description.
// To add a detection model that uses a known output format, add an entry: no other code changes.
const COCO80 = 'person,bicycle,car,motorcycle,airplane,bus,train,truck,boat,traffic light,fire hydrant,stop sign,parking meter,bench,bird,cat,dog,horse,sheep,cow,elephant,bear,zebra,giraffe,backpack,umbrella,handbag,tie,suitcase,frisbee,skis,snowboard,sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass,cup,fork,knife,spoon,bowl,banana,apple,sandwich,orange,broccoli,carrot,hot dog,pizza,donut,cake,chair,couch,potted plant,bed,dining table,toilet,tv,laptop,mouse,remote,keyboard,cell phone,microwave,oven,toaster,sink,refrigerator,book,clock,vase,scissors,teddy bear,hair drier,toothbrush'.split(',');
// RF-DETR uses the original COCO numbers, which have gaps.
const COCO_IDS = [1,2,3,4,5,6,7,8,9,10,11,13,14,15,16,17,18,19,20,21,22,23,24,25,27,28,31,32,33,34,35,36,37,38,39,40,41,42,43,44,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,67,70,72,73,74,75,76,77,78,79,80,81,82,84,85,86,87,88,89,90];
const COCO91 = []; COCO_IDS.forEach((id, i) => { COCO91[id] = COCO80[i]; });
const IMAGENET = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };

window.CATALOG = [
  {
    id: 'objects', task: 'detect', icon: '◳', title: 'Object detection',
    tagline: 'Finds and counts 80 everyday things: people, vehicles, animals, furniture, food.',
    note: 'The app uses the fastest model for the live camera and a better one for photos and videos. You can choose another one above.',
    threshold: 0.5, samples: ['coffee.jpg', 'cat.jpg'],
    models: [
      { id: 'yolox_nano', name: 'Fastest', full: 'YOLOX-Nano', mb: 3.7, licence: 'Apache 2.0', source: 'https://huggingface.co/hr16/yolox-onnx', live: true, threshold: 0.35,
        labels: COCO80, input: { w: 416, h: 416, fit: 'corner', pad: 114, bgr: true, scale: 1 }, output: 'yolox' },
      { id: 'yolox_tiny', name: 'Balanced', full: 'YOLOX-Tiny', photo: true, mb: 20.2, licence: 'Apache 2.0', source: 'https://huggingface.co/hr16/yolox-onnx',
        labels: COCO80, input: { w: 416, h: 416, fit: 'corner', pad: 114, bgr: true, scale: 1 }, output: 'yolox' },
      { id: 'rfdetr', name: 'Accurate', full: 'RF-DETR Nano', mb: 28.8, licence: 'Apache 2.0', source: 'https://huggingface.co/onnx-community/rfdetr_nano-ONNX',
        labels: COCO91, input: { w: 384, h: 384, ...IMAGENET }, output: 'detr' },
    ],
  },
  {
    id: 'count', task: 'count', icon: '#', title: 'Count similar objects',
    tagline: 'Draw a box around one object in a photo. Everything that looks like it is marked and counted.',
    note: 'Check the marks before you use the number. Objects that are very small, overlap or are hidden are often missed, and very similar parts, such as nuts and washers, may be counted together.',
    ask: 'Choose a photo, then draw a box around one of the objects you want to count.',
    threshold: 0.125, thresholdMax: 0.6, samples: ['chickpeas.jpg', 'discs.jpg', 'coins.jpg', 'nuts-drawn.jpg'], examples: { 'chickpeas.jpg': [[376, 358, 54, 49]], 'discs.jpg': [[401, 529, 79, 79]], 'coins.jpg': [[262, 54, 98, 98]] },
    splitDemo: ['discs.jpg'],
    models: [{ id: 'count', name: 'GeCo2 + DINOv2', full: 'GeCo2 and DINOv2 Small', mb: 101.5, licence: 'MIT, Apache 2.0', extra: ['dino'], gpu: 'count_gpu', source: 'https://huggingface.co/theys/geco2-int8-onnx' }],
  },
  {
    id: 'text', task: 'text', icon: 'T', title: 'Read text',
    tagline: 'Reads part labels, serial numbers and dates from photos into a list you can correct and download.',
    note: 'Always check the text: letters and digits that look alike, such as O and 0, are easily mixed up. It reads printed text in Latin letters, not handwriting. Stamped or shiny plates need good light.',
    ask: 'Choose one or more photos of labels, plates or packages.', samples: ['label-drawn.jpg'],
    models: [{ id: 'textdet', name: 'PP-OCRv5', full: 'PP-OCRv5 mobile', mb: 12.7, licence: 'Apache 2.0', source: 'https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx', extra: ['ocr'] }],
  },
  {
    id: 'measure', task: 'measure', icon: '⟷', title: 'Cut out and measure',
    tagline: 'Tap a part to get its outline. With a coin, a bank card or a ruler in the photo, you also get its size.',
    note: 'Take the photo straight from above, with the coin or ruler next to the part and at the same height. Thick parts look larger than they are, because their top is closer to the camera. This is an estimate, not a certified measurement.',
    ask: 'Choose a photo with a coin, a bank card or a ruler next to the part.', samples: ['parts-drawn.jpg'],
    models: [{ id: 'cutenc', name: 'SlimSAM', full: 'SlimSAM', mb: 13.8, licence: 'Apache 2.0', source: 'https://huggingface.co/Xenova/slimsam-77-uniform', extra: ['cutdec'] }],
  },
  {
    id: 'surface', task: 'surface', icon: '◍', title: 'Surface check',
    tagline: 'Learns from photos of good parts, then marks what looks different: scratches, bent pins, missing pieces.',
    note: 'Keep camera, light and part position the same for all photos. Anything unusual is marked, not only defects.',
    samples: ['board-bad-1.jpg', 'board-bad-2.jpg', 'board-bad-3.jpg', 'board-good.jpg'],
    models: [{ id: 'dino', name: 'DINOv2', full: 'DINOv2 Small', mb: 24.4, licence: 'Apache 2.0', source: 'https://huggingface.co/onnx-community/dinov2-small-ONNX', extra: ['match'] }],
  },
  {
    id: 'plates', task: 'plates', icon: '▭', title: 'Number plates',
    tagline: 'Finds number plates, reads the text and keeps a list you can correct and download.',
    note: 'Always check the text: small, tilted or two-line plates are often misread. Number plates can be personal data, so only record them where you are allowed to.',
    threshold: 0.09, thresholdMax: 0.2, samples: ['plate-drawn.jpg'],
    models: [{ id: 'plate', name: 'RT-DETRv2 + PP-OCRv5', full: 'RT-DETRv2 plate detector and PP-OCRv5 reader', mb: 29.3, licence: 'Apache 2.0', source: 'https://huggingface.co/Topurrra/rtdetr-license-plate-detection-onnx',
      extra: ['ocr'], labels: ['plate'], input: { w: 640, h: 640 }, output: 'detr' }],
  },
  {
    id: 'faces', task: 'faces', icon: '☺', title: 'Faces',
    tagline: 'Finds faces and can blur them before you share a photo. It does not recognise who someone is.',
    note: 'Check every photo before you share it: a face can be missed.',
    threshold: 0.6, samples: ['astronaut.jpg'],
    models: [{ id: 'yunet', name: 'YuNet', full: 'YuNet', mb: 0.2, licence: 'MIT', source: 'https://huggingface.co/opencv/face_detection_yunet',
      labels: ['face'], input: { w: 640, h: 640, fit: 'corner', bgr: true, scale: 1 }, output: 'yunet' }],
  },
  {
    id: 'fall', task: 'fall', icon: '⚲', title: 'Fall detection',
    tagline: 'Follows body posture and logs an event when someone stays lying down.',
    note: 'A demonstration, not a safety or medical device. It recognises lying down, not the fall itself, and it misses some positions.',
    threshold: 0.15, samples: ['lying.jpg', 'standing.jpg'],
    models: [{ id: 'pose', name: 'MoveNet', full: 'MoveNet MultiPose Lightning', mb: 19, licence: 'Apache 2.0', source: 'https://huggingface.co/Xenova/movenet-multipose-lightning',
      input: { w: 256, h: 256, fit: 'corner', layout: 'nhwc', type: 'int32', scale: 1 }, output: 'movenet' }],
  },
];
