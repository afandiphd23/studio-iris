// Studio IRIS v1.5 (Vercel) — fungsi serverless menggantikan api.php kliacustoms.
// Proksi ke upstream TETAP sahaja: text/image.pollinations.ai,
// jarvis-voice-3uj8.onrender.com, api.elevenlabs.io. Tiada URL bebas
// pengguna (bukan open proxy / SSRF), tiada data disimpan, tiada debug.
// Key ElevenLabs BYOK per-request dalam memori sahaja — tidak disimpan,
// tidak dilog, tidak dipantulkan; badan ralat upstream tidak dipantulkan.

export const config = { maxDuration: 60 };

function sendJson(res, code, data) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

function clean(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/\s+/g, " ").trim().slice(0, max);
}

async function fetchUp(url, { method = "GET", body = null, ctype = null, headers = {}, timeout = 40000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, {
      method,
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "StudioIRIS/1.2 (Vercel)",
        Accept: "*/*",
        ...(ctype ? { "Content-Type": ctype } : {}),
        ...headers,
      },
      ...(body !== null ? { body } : {}),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, ct: r.headers.get("content-type") || "", data: buf };
  } catch (e) {
    return { status: 0, ct: "", data: null };
  } finally {
    clearTimeout(t);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  const url = new URL(req.url, "https://studio-iris.vercel.app");
  let action = url.searchParams.get("action") || "";

  if (action === "ping") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return sendJson(res, 200, { ok: true, app: "Studio IRIS", version: "1.5" });
  }

  if (action === "image") {
    const prompt = clean(url.searchParams.get("prompt") || "", 300);
    let seed = parseInt(url.searchParams.get("seed") || "1", 10);
    if (!Number.isFinite(seed) || seed < 0 || seed > 999999) seed = 1;
    const sizes = ["1280x720", "720x1280", "1024x1024", "960x540", "540x960"];
    let size = url.searchParams.get("size") || "1280x720";
    if (!sizes.includes(size)) size = "1280x720";
    if (!prompt) return sendJson(res, 400, { ok: false, error: "Prompt gambar kosong." });
    const [w, h] = size.split("x");
    const up =
      "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
      "?width=" + w + "&height=" + h + "&seed=" + seed + "&nologo=true&model=flux";
    const { status, ct, data } = await fetchUp(up, { timeout: 45000 });
    if (status < 200 || status >= 300 || !data || data.length < 2000 || !ct.startsWith("image/")) {
      return sendJson(res, 502, {
        ok: false, fallback: true,
        error: "Servis gambar AI percuma tidak membalas. Guna visual prosedural.",
      });
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", ct);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Content-Length", data.length);
    return res.end(data);
  }

  // Tindakan POST JSON: script | tts | eleven_tts | eleven_voices
  if (req.method !== "POST") {
    return sendJson(res, 400, { ok: false, error: "Tindakan tidak dikenali." });
  }
  const clen = parseInt(req.headers["content-length"] || "0", 10);
  if (clen > 20000) return sendJson(res, 400, { ok: false, error: "Permintaan tidak sah." });
  let inn = req.body;
  if (typeof inn === "string") {
    try { inn = JSON.parse(inn); } catch (e) { inn = null; }
  }
  if (!inn || typeof inn !== "object" || Array.isArray(inn)) {
    return sendJson(res, 400, { ok: false, error: "JSON tidak sah." });
  }
  action = typeof inn.action === "string" ? inn.action : "";


  if (action === "ideas") {
    const topic = clean(inn.topic, 120);
    const nuance = clean(inn.nuance ?? "Malaysia", 80);
    let mode = typeof inn.mode === "string" ? inn.mode : "fakta";
    if (!["cerita", "fakta", "tahukah"].includes(mode)) mode = "fakta";
    if (!topic) return sendJson(res, 400, { ok: false, error: "Topik kosong." });
    const prompt =
      `Cadangkan 8 tajuk video narasi Bahasa Melayu Malaysia baku tentang topik: "${topic}". ` +
      `Mod: ${mode}. Nuansa: ${nuance}. Tajuk menarik untuk YouTube/TikTok, sebahagian bernombor (cth "7 Fakta..."), ` +
      "tiada clickbait melampau, tiada dakwaan palsu. Balas HANYA JSON array 8 string, tanpa markdown.";
    const up = "https://text.pollinations.ai/" + encodeURIComponent(prompt) + "?model=openai";
    const { status, data } = await fetchUp(up, { timeout: 40000 });
    const text = data ? data.toString("utf8").trim() : "";
    if (status < 200 || status >= 300 || !text)
      return sendJson(res, 502, { ok: false, fallback: true, error: "Servis AI percuma tidak membalas." });
    const a = text.indexOf("["), b = text.lastIndexOf("]");
    if (a < 0 || b <= a) return sendJson(res, 502, { ok: false, fallback: true, error: "Cadangan AI tidak dalam format JSON." });
    let arr; try { arr = JSON.parse(text.slice(a, b + 1)); } catch (e) { arr = null; }
    if (!Array.isArray(arr)) return sendJson(res, 502, { ok: false, fallback: true, error: "Cadangan AI tidak sah." });
    const ideas = arr.filter((x) => typeof x === "string").map((x) => clean(x, 120).replace(/^\d+[.)]\s*/, "")).filter(Boolean).slice(0, 8);
    if (!ideas.length) return sendJson(res, 502, { ok: false, fallback: true, error: "Cadangan AI kosong." });
    return sendJson(res, 200, { ok: true, ideas });
  }

  if (action === "script") {
    const title = clean(inn.title, 120);
    const channel = clean(inn.channel ?? "drfendi studio", 60);
    const nuance = clean(inn.nuance ?? "Malaysia", 80);
    let mode = typeof inn.mode === "string" ? inn.mode : "fakta";
    if (!["cerita", "fakta", "tahukah"].includes(mode)) mode = "fakta";
    let lang = typeof inn.lang === "string" ? inn.lang : "santai";
    if (!["formal", "santai"].includes(lang)) lang = "santai";
    let scenes = parseInt(inn.scenes ?? 8, 10);
    if (!Number.isFinite(scenes)) scenes = 8;
    scenes = Math.min(20, Math.max(2, scenes));
    if (!title) return sendJson(res, 400, { ok: false, error: "Tajuk kosong." });

    const modeText =
      mode === "cerita" ? "cerita naratif berurutan"
      : mode === "tahukah" ? "fakta bernombor gaya Tahukah Kamu, setiap adegan satu fakta bernombor"
      : "fakta menarik tanpa penomboran wajib";
    const prompt =
      `Tulis skrip video narasi Bahasa Melayu Malaysia baku (bukan Indonesia) untuk tajuk: "${title}". ` +
      `Mod: ${modeText}. Bilangan adegan isi: ${scenes}. Nama saluran: ${channel}. Nuansa: ${nuance}. ` +
      `Gaya bahasa: ${lang === "formal" ? "formal dan kemas" : "santai mesra penonton"}. ` +
      "Sertakan satu adegan pembuka menyapa penonton saluran dan satu adegan penutup mengajak like, komen dan subscribe. " +
      "Setiap narasi 2 hingga 4 ayat, sesuai dibaca suara. Fakta jangan direka sebagai sahih; guna ayat berhati-hati jika tidak pasti. " +
      "Balas HANYA JSON array sah, tanpa markdown, format: " +
      '[{"kind":"intro","heading":"...","narration":"...","imagePrompt":"English image prompt"},' +
      '{"kind":"scene","heading":"...","narration":"...","imagePrompt":"..."},' +
      '{"kind":"outro","heading":"...","narration":"...","imagePrompt":"..."}] ' +
      `Jumlah elemen tepat ${scenes + 2}.`;
    const up = "https://text.pollinations.ai/" + encodeURIComponent(prompt) + "?model=openai";
    const { status, data } = await fetchUp(up, { timeout: 45000 });
    const text = data ? data.toString("utf8").trim() : "";
    if (status < 200 || status >= 300 || !text) {
      return sendJson(res, 502, {
        ok: false, fallback: true,
        error: "Servis skrip AI percuma tidak membalas (mungkin had kadar). Guna templat tempatan.",
      });
    }
    const start = text.indexOf("["), end = text.lastIndexOf("]");
    if (start < 0 || end <= start) {
      return sendJson(res, 502, { ok: false, fallback: true, error: "Skrip AI tidak dalam format JSON." });
    }
    let arr;
    try { arr = JSON.parse(text.slice(start, end + 1)); } catch (e) { arr = null; }
    if (!Array.isArray(arr) || arr.length < 3) {
      return sendJson(res, 502, { ok: false, fallback: true, error: "Skrip AI tidak lengkap." });
    }
    const out = [];
    arr.slice(0, scenes + 2).forEach((s, i) => {
      if (!s || typeof s !== "object") return;
      let kind = typeof s.kind === "string" ? s.kind : "scene";
      if (!["intro", "scene", "outro"].includes(kind)) kind = "scene";
      const nar = clean(s.narration, 600);
      if (!nar) return;
      out.push({
        kind,
        heading: clean(s.heading, 90) || "Adegan " + (i + 1),
        narration: nar,
        imagePrompt: clean(s.imagePrompt, 300) || title,
      });
    });
    if (out.length < 3) {
      return sendJson(res, 502, { ok: false, fallback: true, error: "Skrip AI tidak lengkap." });
    }
    return sendJson(res, 200, { ok: true, source: "ai", scenes: out });
  }

  if (action === "tts") {
    const text = clean(inn.text, 600);
    let voice = typeof inn.voice === "string" ? inn.voice : "osman";
    if (!["osman", "yasmin"].includes(voice)) voice = "osman";
    if (!text) return sendJson(res, 400, { ok: false, error: "Teks kosong." });
    const body = JSON.stringify({ text, voice });
    // jarvis-voice (edge-tts) — 2 cubaan untuk cold start Render,
    // dalam had 60 saat fungsi Vercel.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { status, ct, data } = await fetchUp("https://jarvis-voice-3uj8.onrender.com/tts", {
        method: "POST", body, ctype: "application/json",
        timeout: attempt === 0 ? 40000 : 15000,
      });
      if (status >= 200 && status < 300 && data && data.length > 500 &&
          (ct.startsWith("audio/") || ct.startsWith("application/octet-stream"))) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Length", data.length);
        return res.end(data);
      }
      if (attempt === 0) await sleep(2000);
    }
    return sendJson(res, 502, {
      ok: false, fallback: true,
      error: "Servis suara jarvis-voice tidak membalas. Suara pelayar boleh guna untuk pratonton sahaja dan tidak masuk eksport.",
    });
  }

  if (action === "eleven_tts" || action === "eleven_voices") {
    // Proksi BYOK ElevenLabs HANYA bila fetch terus pelayar disekat CORS.
    let key = typeof inn.key === "string" ? inn.key.trim() : "";
    if (key.length < 10 || key.length > 200 || /[^A-Za-z0-9_-]/.test(key)) {
      return sendJson(res, 400, { ok: false, error: "API key ElevenLabs tidak sah formatnya." });
    }
    let up, body = null, method = "GET";
    if (action === "eleven_voices") {
      up = "https://api.elevenlabs.io/v2/voices?page_size=100";
    } else {
      const voiceId = typeof inn.voiceId === "string" ? inn.voiceId : "";
      if (!/^[A-Za-z0-9]{10,40}$/.test(voiceId)) {
        return sendJson(res, 400, { ok: false, error: "ID suara ElevenLabs tidak sah." });
      }
      const text = clean(inn.text, 600);
      if (!text) return sendJson(res, 400, { ok: false, error: "Teks kosong." });
      up = "https://api.elevenlabs.io/v1/text-to-speech/" + voiceId;
      body = JSON.stringify({ text, model_id: "eleven_multilingual_v2" });
      method = "POST";
    }
    const { status, ct, data } = await fetchUp(up, {
      method, body, ctype: "application/json",
      headers: { "xi-api-key": key }, timeout: 50000,
    });
    key = ""; // buang rujukan key secepat mungkin
    if (!data || status === 0) {
      return sendJson(res, 502, { ok: false, error: "ElevenLabs tidak dapat dihubungi dari server." });
    }
    if (status < 200 || status >= 300) {
      return sendJson(res, status, {
        ok: false,
        error: status === 401 || status === 403
          ? "API key ElevenLabs tidak sah atau tiada kebenaran."
          : "ElevenLabs balas " + status + ".",
      });
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", ct || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Length", data.length);
    return res.end(data);
  }

  return sendJson(res, 400, { ok: false, error: "Tindakan tidak dikenali." });
}
