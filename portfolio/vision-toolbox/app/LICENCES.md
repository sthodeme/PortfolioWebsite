# Models, software and pictures used in Vision Toolbox

All models run on the visitor's device. The licences below are those stated by the publishers for the model files. The terms of the pictures each model was trained on have not been checked separately.

| Used for | Model | Publisher's page | Licence |
|---|---|---|---|
| Object detection, fastest and balanced | YOLOX-Nano and YOLOX-Tiny (Megvii) | https://huggingface.co/hr16/yolox-onnx | Apache 2.0 |
| Object detection, accurate | RF-DETR Nano (Roboflow), int8 | https://huggingface.co/onnx-community/rfdetr_nano-ONNX | Apache 2.0 |
| Surface check | DINOv2 Small (Meta), int8 | https://huggingface.co/onnx-community/dinov2-small-ONNX | Apache 2.0 |
| Finding number plates | RT-DETRv2 fine-tuned by Topurrra. Changed here: weights reduced to 8 bit | https://huggingface.co/Topurrra/rtdetr-license-plate-detection-onnx | Apache 2.0 |
| Reading number plates | PP-OCRv5 Latin (PaddlePaddle) | https://huggingface.co/ogkalu/ppocr-v5-onnx | Apache 2.0 |
| Faces | YuNet (OpenCV Zoo) | https://huggingface.co/opencv/face_detection_yunet | MIT |
| Body posture | MoveNet MultiPose Lightning (Google) | https://huggingface.co/Xenova/movenet-multipose-lightning | Apache 2.0 |

Software: ONNX Runtime Web 1.31.1 (Microsoft), MIT, https://github.com/microsoft/onnxruntime

Licence texts: Apache 2.0, https://www.apache.org/licenses/LICENSE-2.0 and MIT, https://opensource.org/license/mit

## Example pictures

| Picture | Source | Licence |
|---|---|---|
| Circuit boards | VisA dataset (Amazon Science), resized, https://github.com/amazon-science/spot-diff | CC BY 4.0 |
| Person lying and standing | Fall Detection and Posture Classification Dataset, Patrick O. Ogbuitepu, resized, https://huggingface.co/datasets/pat2echo/fall-detection-posture-classification | CC BY 4.0 |
| Portrait of astronaut Eileen Collins | NASA, from the scikit-image sample pictures | Public domain |
| Coffee cup, cat | scikit-image sample pictures | CC0 |
| Car with number plate | Drawn for this app. The number is invented | - |
