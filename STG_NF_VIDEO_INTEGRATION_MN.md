# Sentinel AI — Видео + Pose Estimation + STG-NF

## Юу өөрчлөгдсөн бэ?

- Видео upload: MP4, MOV, AVI, MKV, WebM (decoder дэмжсэн codec); 100 MB, 120 секунд хүртэл, 15 FPS буюу түүнээс дээш. 2 секундээс урт, бүтэн бие харагдсан бичлэг санал болгоно.
- YOLO11n-pose: COCO17 цэг гаргана. ByteTrack: хүн бүрийг track ID-аар салгана. STG-NF Dec04_1858 (8 epoch): хэвийн бус хөдөлгөөний **цорын ганц** scoring model. Өөр anomaly classifier, fallback байхгүй. YOLO бол нэмэлт pretrained ML боловч зөвхөн оролт бэлтгэнэ.
- 15 FPS, 24 дараалсан кадр, stride 6. Pose алга болбол тухайн хүний buffer тасалдана; дутуу цэг зохиохгүй. Сургалтын normalization болон COCO18 хөрвүүлэлт хэвээр.
- Видео дүн: peak NLL, track, хугацаа, шинжилсэн цонх, хүснэгтээс бичлэгийн хугацаа руу үсрэх, үр дүн JSON татах. Оруулах файл JSON биш.
- Утасны WebRTC видео: browser MediaRecorder ашиглан 4 секундийн тусдаа clip бичиж, нэг нэгээр нь шинжилнэ; боловсруулах хооронд завсар гарна. Энэ нь тасралтгүй real-time биш. Snapshot-only холбоос, RTSP/USB шууд inference энэ patch-д хэрэгжээгүй. Хөтчийн бичлэгийн codec/FPS OpenCV-д танигдахгүй бол алдаа харуулна.
- NLL нь магадлал, хулгайн нотолгоо биш. Босго тохируулах хүртэл эрсдэлийн ангилал үүсэхгүй; автомат alert/Firebase бичилт оруулаагүй. Зөвхөн ажилтан шалгах хугацаа, NLL харуулна.

## Windows / VS Code суулгах

1. Анхны төслийн backup авна. Patch ZIP-г үндсэн хавтас руу задлаад давхардсан файлыг солино. Өмнөх patch тусад нь хэрэггүй. Full ZIP ашиглавал шууд задлаад `Sentinel-AI-Update` дотор terminal нээнэ.
2. Python 3.11 эсвэл 3.12, төслийн Vite 8-д нийцэх Node.js (22.12+ / 20.19+), npm суулгасан байх.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-stg-nf.txt
.\.venv\Scripts\python.exe -m pip install httpx
```

3. Pose model-ийн жинг анх удаа интернэтээс татна (checkpoint ZIP-д байхгүй). Ultralytics-ийн лиценз (AGPL-3.0 эсвэл Enterprise) нь төслийн хэрэглээнд нийцэж буй эсэхийг шалгана. `yolo11n-pose.pt` жин project root-д татагдана.

```powershell
.\.venv\Scripts\python.exe -c "from ultralytics import YOLO; YOLO('yolo11n-pose.pt')"
.\.venv\Scripts\python.exe -m unittest backend.test_stg_nf backend.test_video_analysis
```

4. Terminal 1:

```powershell
$env:SENTINEL_POSE_DEVICE = 'cpu'
.\.venv\Scripts\python.exe -m uvicorn backend.ml_server:app --host 127.0.0.1 --port 8000
```

NVIDIA CUDA PyTorch зөв тохируулсан тохиолдолд pose device-д `0` ашиглаж болно. STG-NF CPU хэвээр.

5. Terminal 2:

```powershell
npm ci
$env:SENTINEL_ML_ORIGIN = 'http://127.0.0.1:8000'
npm run dev
```

`http://localhost:3000` хаягаар орно (terminal дээр гарсан port өөр бол тэр хаягийг ашиглана). Төслийн Firebase/утасны pairing тохиргоо анхныхаар үлдсэн. `npm ci` нь анхны төслийн dependency/lockfile нийцлээс хамаарна; алдаа гарвал эхлээд Node version болон lockfile-ийг шалгана.

## Видео тест

Хяналт → Видео шинжлэх → MP4 сонгох → Model-оор шинжлэх. Үр дүнгийн хугацааг дарж бичлэгийн тухайн хэсэг рүү очно (browser тухайн codec-ийг тоглуулах чадвартай үед).

Python API-г шууд турших:

```powershell
curl.exe -X POST "http://127.0.0.1:8000/api/ml/analyze-video?ext=mp4" -H "Content-Type: application/octet-stream" --data-binary "@C:\Videos\test.mp4"
```

Хэрэв `No valid 24-frame pose sequence` гарвал бүтэн бие харагдах, 2 секундээс урт, 15+ FPS бичлэг туршина. Хөдөлгөөнгүй/халхлагдсан үе мөчид хүчээр оноо үүсгэхгүй. 429 бол өөр видео боловсруулж байна. 503 бол Python terminal дээр dependency/жин/decoder алдааг харна.

## NLL босго

Default: босго байхгүй. Өөрийн хэвийн болон хэвийн бус **бодит камерын** validation бичлэгүүдээр шалгаж, тохирсон raw NLL босгыг олсны дараа Python terminal-д `SENTINEL_NLL_THRESHOLD` environment variable-д утгыг өгөөд серверийг дахин эхлүүлнэ. Түүнийг давсан цонх `review_candidates`-д орно. Өмнөх 0.72 нь raw NLL босго биш. Босго тохируулсан ч автомат alert үүсэхгүй. YOLO болон PoseLift-ийн AlphaPose-ийн координат/итгэлцэл/камерын өнцөг ялгаатай тул calibration зайлшгүй. Хүнийг гэмт хэрэг үйлдсэн гэж автоматаар дүгнэхгүй.

## Файлууд / API

- backend/pose_estimator.py — шинэ, YOLO + ByteTrack
- backend/video_analysis.py — шинэ, video decode, sampling, track buffers, STG-NF scoring
- backend/stg_nf_api.py — POST /api/ml/analyze-video (raw binary)
- backend/ml_server.py — FastAPI app
- backend/requirements-stg-nf.txt — сангууд
- backend/test_video_analysis.py — шинэ тест
- server.ts — same-origin proxy
- src/lib/stgNF.ts — video client
- src/components/VideoUploadModal.tsx — video picker, preview, timeline
- src/hooks/useLiveCameraAnalyzer.ts — WebRTC clip analysis
- src/App.tsx, src/components/MonitoringView.tsx, src/components/HomePage.tsx — UI
- backend/models/stg_nf/ — өмнөх checkpoint, args.json (өөрчлөөгүй)

## Туршилтын үнэн зөв байдал

Энэ орчинд 6 Python unittest амжилттай (3 анхны + 3 видео): бодит STG-NF checkpoint, OpenCV decode, 30→15 FPS, хоёр track тусгаарлах, тасарсан track алгасах, binary API болон хүчингүй файл. Видео тестийн pose координатыг PoseLift fixture-ээс зориуд оруулсан, YOLO бодит хүн дээр ажиллуулсан гэсэн үг биш. 7 TS/TSX файлын transpile syntax шалгасан. Ultralytics package/weights энд суулгагдаагүй тул бодит видео pose extraction, npm build, Firebase, browser, live camera end-to-end тест хийгдээгүй. Төслийн хуучин demo/ONNX файлууд хадгалагдсан боловч шинэ pipeline тэдгээрийг ашиглахгүй. Хөгжүүлэлтийн localhost-д зориулсан; public deployment-д authentication, upload limits, privacy, licensing, worker isolation нэмэлтээр шийднэ.

Албан ёсны лавлагаа:
- https://docs.ultralytics.com/modes/track/
- https://github.com/TeCSAR-UNCC/PoseLift/blob/main/README.md
