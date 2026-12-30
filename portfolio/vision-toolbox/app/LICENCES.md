# Models, software and pictures used in Vision Toolbox

All models run on the visitor's device. The licences below are those stated by the publishers for the model files. The terms of the pictures each model was trained on have not been checked separately.

| Used for | Model | Publisher's page | Licence |
|---|---|---|---|
| Object detection, fastest and balanced | YOLOX-Nano and YOLOX-Tiny (Megvii) | https://huggingface.co/hr16/yolox-onnx | Apache 2.0 |
| Object detection, accurate | RF-DETR Nano (Roboflow), int8 | https://huggingface.co/onnx-community/rfdetr_nano-ONNX | Apache 2.0 |
| Counting similar objects | GeCo2 (Pelhan, Lukežič, Kristan, https://github.com/jerpelhan/GECO2), exported to ONNX and reduced to 8 bit by the project "how many?" (EiSiMo, MIT, https://github.com/EiSiMo/howmany). Its picture encoder is from SAM 2 (Meta), Apache 2.0. Changed here: a second version of the file for the graphics chip | https://huggingface.co/theys/geco2-int8-onnx | MIT |
| Surface check, and telling different things apart when counting | DINOv2 Small (Meta), int8 | https://huggingface.co/onnx-community/dinov2-small-ONNX | Apache 2.0 |
| Finding number plates | RT-DETRv2 fine-tuned by Topurrra. Changed here: weights reduced to 8 bit | https://huggingface.co/Topurrra/rtdetr-license-plate-detection-onnx | Apache 2.0 |
| Reading number plates and other text | PP-OCRv5 Latin (PaddlePaddle) | https://huggingface.co/ogkalu/ppocr-v5-onnx | Apache 2.0 |
| Finding text | PP-OCRv5 mobile detection (PaddlePaddle) | https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx | Apache 2.0 |
| Cutting out and measuring | SlimSAM (Chen and others), 8 bit, a smaller version of Segment Anything (Meta) | https://huggingface.co/Xenova/slimsam-77-uniform | Apache 2.0 |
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
| Chickpeas on a plate, colored discs | Photos by the owner of this website | Used with permission |
| Ancient coins | Brooklyn Museum, from the scikit-image sample pictures, enlarged | No known copyright restrictions |
| Tray of nuts | Drawn for this app | - |
| Coffee cup, cat | scikit-image sample pictures | CC0 |
| Part label, and tray of flat parts with a coin | Drawn for this app. The company, numbers and dates are invented | - |
| Car with number plate | Drawn for this app. The number is invented | - |

The licence notices of GeCo2 and "how many?" are in [models/count-licence.txt](models/count-licence.txt).
