(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./identifier"));
  } else {
    root.IUnlockScanner = factory(root.IUnlockIdentifier);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (idMod) {
  const NOISE_WORDS = new Set([
    "SETTINGS",
    "KEYBOARD",
    "SAMSUNG",
    "IPHONE",
    "APPLE",
    "ANDROID",
    "BATTERY",
    "NETWORK",
    "CARRIER",
    "WARRANTY",
    "HARDWARE",
    "SOFTWARE",
    "FIRMWARE",
    "BASEBAND",
    "PROTOCOL",
    "BLUETOOTH",
    "WIFIADDR",
    "UNKNOWN",
    "NOTFOUND",
    "AVAILABLE",
    "CHARGING",
    "MODELNAME",
    "SERIALNO",
    "DEVICEID",
    "UNLOCKED",
    "REGISTERED",
    "CHECKING",
    "VERSION",
    "CAPACITY",
    "STORAGE",
    "SECURITY",
  ]);

  const OCR_DIGIT_MAP = {
    O: "0",
    o: "0",
    Q: "0",
    D: "0",
    I: "1",
    i: "1",
    l: "1",
    L: "1",
    "|": "1",
    "!": "1",
    Z: "2",
    z: "2",
    S: "5",
    s: "5",
    b: "6",
    G: "6",
    T: "7",
    B: "8",
    g: "9",
    q: "9",
  };

  function luhnOk(digits15) {
    return Boolean(idMod && typeof idMod.luhnValid === "function" && idMod.luhnValid(digits15));
  }

  function repairOcrImeiToken(rawToken) {
    const clean = String(rawToken || "")
      .replace(/[\s\-./_:\u00A0]+/g, "")
      .trim();
    if (!clean || clean.length < 15 || clean.length > 17) return "";
    if (/^\d{15}$/.test(clean)) {
      return luhnOk(clean) ? clean : "";
    }
    const mapped = clean
      .split("")
      .map((ch) => (/\d/.test(ch) ? ch : OCR_DIGIT_MAP[ch] || ""))
      .join("");
    if (mapped.length === 15 && luhnOk(mapped)) {
      return mapped;
    }
    return "";
  }

  function isLikelySerial(rawToken) {
    const clean = String(rawToken || "")
      .replace(/[^A-Z0-9]/gi, "")
      .toUpperCase();
    if (clean.length < 8 || clean.length > 20) return false;
    if (/^\d+$/.test(clean)) return false;
    if (NOISE_WORDS.has(clean)) return false;
    // Real device serials normally mix letters and digits (e.g. C02Z91ABCD12, R5CX...)
    if (!/[A-Z]/.test(clean) || !/\d/.test(clean)) return false;
    if (/^IMEI[12]?$/i.test(clean)) return false;
    return true;
  }

  function addCandidate(map, { value, kind, label, source, score }) {
    const clean = String(value || "")
      .replace(/\s+/g, "")
      .toUpperCase();
    if (!clean) return;
    const prev = map.get(clean);
    if (!prev || score > prev.score) {
      map.set(clean, {
        value: clean,
        kind,
        label: label || (kind === "imei" ? "IMEI" : "Serial"),
        source: source || "scan",
        score,
      });
    }
  }

  function cleanBarcodePayload(raw) {
    let val = String(raw || "").trim();
    if (!val) return [];
    const results = [];
    // GS1 / Apple box barcodes occasionally prefix 1P/S before serial or embed key-value params
    if (/^[Ss][A-Z0-9]{9,14}$/.test(val)) {
      results.push(val.slice(1));
    }
    if (/^https?:\/\//i.test(val)) {
      try {
        const u = new URL(val);
        for (const key of ["imei", "imei1", "imei2", "sn", "serial", "s"]) {
          const p = u.searchParams.get(key);
          if (p) results.push(p);
        }
      } catch (e) {}
    }
    results.push(val);
    return results;
  }

  function extractCandidatesFromText(textInputs, options = {}) {
    const inputs = Array.isArray(textInputs) ? textInputs : [textInputs];
    const preferKind = options.preferKind === "serial" ? "serial" : "imei";
    const sourceLabel = options.source || "OCR";
    const map = new Map();

    for (const rawItem of inputs) {
      const text = String(rawItem || "");
      if (!text.trim()) continue;

      // 1. Direct barcode token handling
      for (const variant of cleanBarcodePayload(text)) {
        const compact = variant.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
        if (/^\d{15}$/.test(compact)) {
          addCandidate(map, {
            value: compact,
            kind: "imei",
            label: "IMEI",
            source: sourceLabel,
            score: luhnOk(compact) ? 105 : 72,
          });
        } else if (isLikelySerial(compact) && compact.length <= 14) {
          addCandidate(map, {
            value: compact,
            kind: "serial",
            label: "Serial",
            source: sourceLabel,
            score: sourceLabel === "Barcode" ? 96 : 68,
          });
        }
      }

      // 2. Tagged IMEI / IMEI2 / MEID matches in OCR or screen text
      const taggedImeiRe = /(?:IMEI\s*(?:\(\s*eSIM\s*\)|PRIMARY|SECONDARY|SLOT)?\s*(1|2)?)\s*[:#/\-\s]*([0-9OIlLSBGZTq\s\-.]{14,24})/gi;
      let m;
      while ((m = taggedImeiRe.exec(text)) !== null) {
        const slot = m[1] || "";
        const repaired = repairOcrImeiToken(m[2]);
        if (repaired) {
          addCandidate(map, {
            value: repaired,
            kind: "imei",
            label: slot === "2" ? "IMEI 2" : "IMEI",
            source: sourceLabel,
            score: slot === "2" ? 99 : 110,
          });
        }
      }

      // 3. Any clean 15-digit sequences (spaced or hyphenated or solid)
      const digitChunks = text.match(/(?:\d[\s\-]?){14}\d/g) || [];
      for (const chunk of digitChunks) {
        const d = chunk.replace(/\D/g, "");
        if (d.length === 15 && luhnOk(d)) {
          addCandidate(map, {
            value: d,
            kind: "imei",
            label: "IMEI",
            source: sourceLabel,
            score: 100,
          });
        }
      }

      // 4. OCR lookalike digit tokens verified strictly via Luhn checksum
      const mixedDigitRe = /\b[0-9OIlLSBGZ]{15}\b/g;
      const mixedHits = text.match(mixedDigitRe) || [];
      for (const tok of mixedHits) {
        const repaired = repairOcrImeiToken(tok);
        if (repaired) {
          addCandidate(map, {
            value: repaired,
            kind: "imei",
            label: "IMEI",
            source: sourceLabel,
            score: 92,
          });
        }
      }

      // 5. Tagged Serial / S/N / SEID matches
      const taggedSerialRe = /(?:SERIAL\s*(?:NO|NUMBER)?|S\/N|SN)\s*[:#/\-\s]*([A-Z0-9\-]{8,18})/gi;
      while ((m = taggedSerialRe.exec(text)) !== null) {
        const sn = String(m[1] || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
        if (isLikelySerial(sn)) {
          addCandidate(map, {
            value: sn,
            kind: "serial",
            label: "Serial",
            source: sourceLabel,
            score: 94,
          });
        }
      }

      // 6. Untagged Serial tokens (Apple / Samsung style 10-12 char alphanumeric)
      const serialTokens = text.match(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{10,12}\b/g) || [];
      for (const tok of serialTokens) {
        if (isLikelySerial(tok)) {
          addCandidate(map, {
            value: tok,
            kind: "serial",
            label: "Serial",
            source: sourceLabel,
            score: 76,
          });
        }
      }
    }

    const list = Array.from(map.values()).map((c) => {
      let rank = c.score;
      if (preferKind === "serial" && c.kind === "serial") rank += 25;
      if (preferKind === "imei" && c.kind === "imei") rank += 20;
      return Object.assign({}, c, { rank });
    });

    list.sort((a, b) => b.rank - a.rank || (b.kind === "imei" ? 1 : 0) - (a.kind === "imei" ? 1 : 0));
    return list;
  }

  function resolveVendorUrl(relPath) {
    const clean = String(relPath || "").replace(/^\/+/, "");
    if (typeof window !== "undefined" && window.location && window.location.href) {
      try {
        return new URL(clean, window.location.origin + "/").href;
      } catch (e) {
        try {
          return new URL(clean, window.location.href).href;
        } catch (err) {}
      }
    }
    return "/" + clean;
  }

  let zxingReader = null;
  function getZxingReader() {
    if (zxingReader) return zxingReader;
    const ZX = typeof window !== "undefined" ? window.ZXing : null;
    if (!ZX || !ZX.MultiFormatReader) return null;
    const reader = new ZX.MultiFormatReader();
    const hints = new Map();
    if (ZX.DecodeHintType && ZX.BarcodeFormat) {
      hints.set(ZX.DecodeHintType.TRY_HARDER, true);
      hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [
        ZX.BarcodeFormat.CODE_128,
        ZX.BarcodeFormat.CODE_39,
        ZX.BarcodeFormat.ITF,
        ZX.BarcodeFormat.EAN_13,
        ZX.BarcodeFormat.QR_CODE,
        ZX.BarcodeFormat.DATA_MATRIX,
        ZX.BarcodeFormat.PDF_417,
      ]);
    }
    reader.setHints(hints);
    zxingReader = reader;
    return zxingReader;
  }

  function tryZxingDecodeCanvas(canvas, inverted) {
    const ZX = typeof window !== "undefined" ? window.ZXing : null;
    const reader = getZxingReader();
    if (!ZX || !reader) return [];
    const results = [];
    try {
      const source = new ZX.HTMLCanvasElementLuminanceSource(canvas, Boolean(inverted));
      const binarizers = [new ZX.HybridBinarizer(source)];
      if (ZX.GlobalHistogramBinarizer) {
        binarizers.push(new ZX.GlobalHistogramBinarizer(source));
      }
      for (const bin of binarizers) {
        try {
          const bitmap = new ZX.BinaryBitmap(bin);
          const decoded = reader.decode(bitmap);
          const txt = decoded && (decoded.text || (typeof decoded.getText === "function" ? decoded.getText() : ""));
          if (txt && !results.includes(txt)) results.push(String(txt));
        } catch (err) {
          // NotFoundException / ChecksumException are normal when probing a frame
        } finally {
          try {
            reader.reset();
          } catch (e) {}
        }
      }
    } catch (e) {}
    return results;
  }

  function rotateCanvas(srcCanvas, degrees) {
    const rad = (degrees * Math.PI) / 180;
    const swap = degrees === 90 || degrees === 270;
    const w = swap ? srcCanvas.height : srcCanvas.width;
    const h = swap ? srcCanvas.width : srcCanvas.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
    return out;
  }

  async function detectBarcodesOnCanvas(canvas, options = {}) {
    const rawTexts = [];
    const fastOnly = Boolean(options.fastOnly);

    // 1. Native BarcodeDetector (Chromium / macOS / supported WebViews)
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const detector = new window.BarcodeDetector({
          formats: ["code_128", "code_39", "ean_13", "qr_code", "itf", "data_matrix"],
        });
        const codes = await detector.detect(canvas);
        for (const c of codes || []) {
          if (c && c.rawValue && !rawTexts.includes(c.rawValue)) {
            rawTexts.push(c.rawValue);
          }
        }
      } catch (e) {}
    }

    if (rawTexts.length) return rawTexts;

    // 2. Bundled ZXing decoder (works on iPhone Safari, iOS WKWebView, Firefox, Desktop)
    for (const val of tryZxingDecodeCanvas(canvas, false)) {
      if (!rawTexts.includes(val)) rawTexts.push(val);
    }
    if (!rawTexts.length) {
      for (const val of tryZxingDecodeCanvas(canvas, true)) {
        if (!rawTexts.includes(val)) rawTexts.push(val);
      }
    }

    if (!fastOnly && !rawTexts.length) {
      for (const deg of [90, 270]) {
        const rotated = rotateCanvas(canvas, deg);
        for (const val of tryZxingDecodeCanvas(rotated, false)) {
          if (!rawTexts.includes(val)) rawTexts.push(val);
        }
        if (rawTexts.length) break;
      }
    }

    return rawTexts;
  }

  function buildOcrPreprocessedCanvas(srcCanvas) {
    const minSide = Math.min(srcCanvas.width, srcCanvas.height);
    const maxSide = Math.max(srcCanvas.width, srcCanvas.height);
    let scale = 1;
    if (maxSide < 900 && minSide > 0) {
      scale = Math.min(2.2, 1100 / maxSide);
    } else if (maxSide > 1600) {
      scale = 1600 / maxSide;
    }
    const w = Math.max(1, Math.round(srcCanvas.width * scale));
    const h = Math.max(1, Math.round(srcCanvas.height * scale));
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(srcCanvas, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    let sumLum = 0;
    let sampleCount = 0;
    const step = Math.max(4, Math.floor(d.length / 4000) * 4);
    for (let i = 0; i < d.length; i += step) {
      sumLum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      sampleCount++;
    }
    const avgLum = sampleCount ? sumLum / sampleCount : 128;
    const invert = avgLum < 118;
    const contrast = 1.38;

    for (let i = 0; i < d.length; i += 4) {
      let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (invert) g = 255 - g;
      g = (g - 128) * contrast + 128;
      g = g < 0 ? 0 : g > 255 ? 255 : g;
      d[i] = g;
      d[i + 1] = g;
      d[i + 2] = g;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  let tessWorkerPromise = null;
  async function getTesseractWorker() {
    const T = typeof window !== "undefined" ? window.Tesseract : null;
    if (!T || typeof T.createWorker !== "function") return null;
    if (!tessWorkerPromise) {
      const workerOpts = {
        workerPath: resolveVendorUrl("/vendor/worker.min.js"),
        corePath: resolveVendorUrl("/vendor/tesseract-core-lstm.wasm.js"),
        langPath: resolveVendorUrl("/vendor").replace(/\/+$/, ""),
        workerBlobURL: false,
        gzip: true,
        cacheMethod: "write",
      };
      tessWorkerPromise = T.createWorker("eng", 1, workerOpts).catch((err) => {
        tessWorkerPromise = null;
        throw err;
      });
    }
    return tessWorkerPromise;
  }

  async function runOcrOnCanvas(canvas, options = {}) {
    let worker;
    try {
      worker = await getTesseractWorker();
    } catch (e) {
      return [];
    }
    if (!worker) return [];

    const ocrCanvas = buildOcrPreprocessedCanvas(canvas);
    const texts = [];
    const preferKind = options.preferKind === "serial" ? "serial" : "imei";

    try {
      await worker.setParameters({ tessedit_pageseg_mode: "3" });
      const res1 = await worker.recognize(ocrCanvas);
      const t1 = (res1 && res1.data && res1.data.text) || "";
      if (t1.trim()) texts.push(t1);

      const pass1Hits = extractCandidatesFromText(texts, { preferKind, source: "OCR" });
      if (!pass1Hits.length && !options.singlePass) {
        await worker.setParameters({ tessedit_pageseg_mode: "11" });
        const res2 = await worker.recognize(ocrCanvas);
        const t2 = (res2 && res2.data && res2.data.text) || "";
        if (t2.trim()) texts.push(t2);
      }
    } catch (err) {
      tessWorkerPromise = null;
    }
    return texts;
  }

  async function loadImageSourceToCanvas(source, maxDim = 1600) {
    if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
      return source;
    }
    let width = 0;
    let height = 0;
    let drawable = null;
    let objectUrl = "";

    const dispose = () => {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (e) {}
      }
      if (drawable && typeof drawable.close === "function") {
        try {
          drawable.close();
        } catch (e) {}
      }
    };

    try {
      if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
        width = source.videoWidth || source.clientWidth || 0;
        height = source.videoHeight || source.clientHeight || 0;
        drawable = source;
      } else if (typeof Blob !== "undefined" && source instanceof Blob) {
        if (typeof createImageBitmap === "function") {
          try {
            drawable = await createImageBitmap(source);
            width = drawable.width;
            height = drawable.height;
          } catch (e) {
            drawable = null;
          }
        }
        if (!drawable) {
          objectUrl = URL.createObjectURL(source);
          drawable = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("Failed to decode image"));
            img.src = objectUrl;
          });
          width = drawable.naturalWidth || drawable.width;
          height = drawable.naturalHeight || drawable.height;
        }
      } else if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
        drawable = source;
        width = source.naturalWidth || source.width;
        height = source.naturalHeight || source.height;
      }

      if (!drawable || !width || !height) {
        throw new Error("Image dimensions unavailable");
      }

      const scale = Math.max(width, height) > maxDim ? maxDim / Math.max(width, height) : 1;
      const cw = Math.max(1, Math.round(width * scale));
      const ch = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      canvas.getContext("2d").drawImage(drawable, 0, 0, cw, ch);
      return canvas;
    } finally {
      dispose();
    }
  }

  async function scanImage(source, options = {}) {
    const preferKind = options.preferKind === "serial" ? "serial" : "imei";
    const onStage = typeof options.onStage === "function" ? options.onStage : () => {};
    const allowOcr = options.allowOcr !== false;

    onStage("barcode");
    const canvas = await loadImageSourceToCanvas(source, options.maxDim || 1600);
    const barcodeTexts = await detectBarcodesOnCanvas(canvas, { fastOnly: Boolean(options.fastOnly) });
    let candidates = extractCandidatesFromText(barcodeTexts, {
      preferKind,
      source: "Barcode",
    });

    if (candidates.length) {
      return {
        primary: candidates[0].value,
        candidates,
        method: "barcode",
        rawTexts: barcodeTexts,
      };
    }

    if (!allowOcr) {
      return {
        primary: "",
        candidates: [],
        method: "none",
        rawTexts: [],
      };
    }

    onStage("ocr");
    const ocrTexts = await runOcrOnCanvas(canvas, {
      preferKind,
      singlePass: Boolean(options.singlePass),
    });
    candidates = extractCandidatesFromText(ocrTexts, {
      preferKind,
      source: "OCR",
    });

    return {
      primary: candidates.length ? candidates[0].value : "",
      candidates,
      method: candidates.length ? "ocr" : "none",
      rawTexts: ocrTexts,
    };
  }

  return {
    repairOcrImeiToken,
    isLikelySerial,
    extractCandidatesFromText,
    scanImage,
    detectBarcodesOnCanvas,
    getTesseractWorker,
  };
});
