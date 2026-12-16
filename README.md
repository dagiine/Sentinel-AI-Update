# SENTINEL AI

**Хүний хөдөлгөөний хэв маягт үндэслэн дэлгүүрийн сэжигтэй үйлдлийг AI-аар урьдчилан таамаглах систем**

Монголын дэлгүүр, супермаркетуудад (CU, GS25 гэх мэт) зориулсан **камер төвтэй (Camera-First)** хяналт, утасны WebRTC шууд камер болон үйл явдлын удирдлагын систем.

---

## 1. Архитектур ба Төслийн бүтэц

Өгөгдөл дамжих урсгал:
`Утасны камер (Browser) → WebRTC (aiortc) → Python Backend → PoseLift AI шинжилгээ → WebSocket (/ws/alerts) → Streamlit Frontend`

```text
├── app.py                         # Streamlit үндсэн эхлэл ба хуудас чиглүүлэлт
├── requirements.txt               # Шаардлагатай бүх Python багцууд
├── .streamlit/
│   └── config.toml                # Цайвар enterprise өнгөний тохиргоо
├── styles/
│   └── custom.css                 # Enterprise UI, камерын хүрээ ба зөөлөн бүдгэрүүлэлт
├── backend/
│   ├── server.py                  # FastAPI REST, WebSocket signaling (/ws/mobile, /ws/alerts)
│   ├── webrtc_receiver.py         # aiortc WebRTC видео хүлээн авагч ба хязгаарлагдсан буфер
│   ├── ai_inference.py            # PoseLift (1, 2, 24, 18) шинжилгээ ба Anomaly Score
│   ├── mobile_camera.html         # Гар утасны хөтөч дээр нээгдэх WebRTC клиент хуудас
│   └── generate_dev_cert.py       # Орон нутгийн HTTPS туршилтын гэрчилгээ үүсгэгч
├── components/
│   ├── sidebar.py                 # Зүүн талын үндсэн цэс
│   ├── camera_view.py             # 16:9 CCTV болон WebRTC утасны камерын харагдац
│   ├── phone_connect_dialog.py    # QR код + 6 оронтой кодтой утас холбох цонх
│   ├── alert_panel.py             # Баруун талын анхааруулгын жагсаалт
│   ├── incident_card.py           # Видео тоглуулагч, шалгалтын хэсэг ба түүхэн карт
│   └── charts.py                  # Тайлан хуудасны Plotly графикууд
├── pages/
│   ├── dashboard.py               # 1. Нүүр хуудас (2×2 камер + Утасны камерууд + Popup)
│   ├── monitoring.py              # 2. Камерын хяналт (Том харагдац + Start/Stop AI)
│   ├── alerts.py                  # 3. Анхааруулгын хүснэгт ба шүүлтүүр
│   ├── incident_details.py        # 4. Бичлэг шалгах ба ажилтны тэмдэглэл
│   ├── reports.py                 # 5. Статистик ба CSV экспорт
│   └── settings.py                # 6. Backend HTTPS хаяг ба демо тохиргоо
└── services/
    ├── api.py                     # Үндсэн REST API хүсэлтүүд
    ├── mobile_camera.py           # Утасны WebRTC холболт ба AI удирдлагын функцүүд
    ├── qr_svg.py                  # Офлайн SVG QR код үүсгэгч
    └── mock_data.py               # Демо горимын жишээ өгөгдөл
```

---

## 2. Суулгах ба ажиллуулах заавар (Алхам алхмаар)

**Шаардлага:** Python 3.11+

```bash
python3 -m venv .venv
source .venv/bin/activate      # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### Зөвхөн Демо горимд үзэх бол:
```bash
streamlit run app.py
```

### Бодит утасны WebRTC камер холбож ажиллуулах бол:
1. Орон нутгийн HTTPS гэрчилгээ үүсгэнэ (утасны камер зөвхөн HTTPS дээр ажилладаг):
   ```bash
   python backend/generate_dev_cert.py
   ```
2. FastAPI + WebRTC серверийг асаана:
   ```bash
   uvicorn backend.server:app --host 0.0.0.0 --port 8000 --ssl-keyfile backend/certs/key.pem --ssl-certfile backend/certs/cert.pem
   ```
3. Өөр терминал дээр Streamlit frontend асаана:
   ```bash
   streamlit run app.py
   ```
4. Компьютер ба утсаа ижил Wi-Fi сүлжээнд холбоод Streamlit-ийн **Тохиргоо** хэсэгт:
   - `API_BASE_URL`: `https://localhost:8000`
   - `Утас холбох HTTPS хаяг`: `https://<компьютерийн-LAN-IP>:8000` гэж хадгална.
5. Нүүр хуудсан дээр **`+ Утасны камер холбох`** товчийг дарж QR код уншуулах эсвэл `/mobile` хуудсанд 6 оронтой кодыг оруулж холбоно.

---

## 3. HTTPS, STUN/TURN болон PoseLift тохиргоо

- `SENTINEL_STUN_URL`: Анхдагчаар `stun:stun.l.google.com:19302`
- `SENTINEL_TURN_URL`, `SENTINEL_TURN_USERNAME`, `SENTINEL_TURN_CREDENTIAL`: Өөр сүлжээнээс (NAT цаанаас) холбогдох бол тохируулна.
- `SENTINEL_POSELIFT_MODEL_PATH`: Бэлэн PoseLift ONNX загварын файлын зам (тохируулаагүй бол бодит WebRTC кадрууд дээр суурилсан хөдөлгөөний шинжилгээний pipeline ажиллана).

---

## 4. Ёс зүй ба аюулгүй байдал

- AI таамаглал нь урьдчилсан дохио бөгөөд эцсийн дүгнэлт биш — ажилтан бичлэгийг заавал шалгана.
- Pairing token болон 6 оронтой код сервер дээр зөвхөн `SHA-256` hash хэлбэрээр хадгалагдаж, төхөөрөмж холбогдмогц хүчингүй болно.
- Утасны камер зөвхөн хэрэглэгчийн зөвшөөрлөөр асна; дуу (`audio: false`) дамжуулахгүй.
