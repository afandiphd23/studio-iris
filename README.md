# Studio IRIS v1.1 (Vercel)

Video narasi automatik Bahasa Melayu — taip tajuk, jana skrip, gambar,
suara, thumbnail dan render MP4/WebM. drfendi studio.
Salinan asal: https://kliacustoms.net/studio-iris/

- `index.html` — app penuh (projek + key BYOK dalam localStorage pelayar sahaja)
- `api/index.js` — fungsi serverless ganti api.php; upstream tetap sahaja
  (Pollinations, jarvis-voice Osman/Yasmin, proksi ElevenLabs BYOK bila
  CORS sekat; key tidak disimpan/dilog/dipantulkan)
- `assets/kuih` + `assets/ort` — enjin Rojak Kuih (Suarify, Apache-2.0,
  lihat LICENSE-kuih-tts.txt / NOTICE-kuih-tts.txt) dibundle sama domain,
  termasuk 8 model Fast. Model 9M diambil dari kliacustoms.net/Hugging
  Face (rentas asal, mungkin gagal — guna Fast).
- Tiada API key wajib; Gemini/ElevenLabs BYOK pilihan, kos akaun sendiri.

Deploy: import repo ini di Vercel, Framework Preset "Other", tiada build
command, output root. Tiada env var diperlukan.
