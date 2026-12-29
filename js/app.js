"use strict";
const $ = (id) => document.getElementById(id);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}
function copyText(txt, msg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(txt)
      .then(() => toast(msg || "Kesalin: " + txt))
      .catch(() => fallbackCopy(txt, msg));
  } else fallbackCopy(txt, msg);
}
function fallbackCopy(txt, msg) {
  const ta = document.createElement("textarea");
  ta.value = txt;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    toast(msg || "Kesalin: " + txt);
  } catch (e) {
    toast("Gagal nyalin, salin manual ya");
  }
  ta.remove();
}

/* ---------- pindah tool ---------- */
function openTool(id, scroll = true) {
  $$(".panel").forEach((p) =>
    p.classList.toggle("open", p.id === "panel-" + id),
  );
  $$(".tool-card").forEach((c) =>
    c.classList.toggle("active", c.dataset.tool === id),
  );
  const panel = $("panel-" + id);
  if (panel && scroll)
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
}
$$(".tool-card").forEach((c) =>
  c.addEventListener("click", () => openTool(c.dataset.tool)),
);

/* ---------- helper gambar ---------- */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gambar nggak bisa dibuka"));
    };
    img.src = url;
  });
}
function setupDrop(id, onFiles) {
  const input = $("file-" + id),
    drop = $("drop-" + id);
  if (!input || !drop) return;
  input.addEventListener("change", () => {
    if (input.files.length) onFiles([...input.files]);
  });
  ["dragover", "dragenter"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.style.borderColor = "#0f766e";
    }),
  );
  ["dragleave", "drop"].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      drop.style.borderColor = "";
    }),
  );
  drop.addEventListener("drop", (e) => {
    const f = [...e.dataTransfer.files].filter((x) =>
      x.type.startsWith("image/"),
    );
    if (f.length) onFiles(f);
  });
}
function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * s,
    dh = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
/* Gambar dengan resampling halus: downscale besar dilakukan
   bertahap (setengah-setengah) biar nggak aliasing/kasar. */
function smoothCtx(ctx) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}
function drawScaled(ctx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  smoothCtx(ctx);
  let cur = src,
    cx = sx,
    cy = sy,
    cw = sw,
    ch = sh;
  while (cw > dw * 2 && ch > dh * 2) {
    const nw = Math.max(dw, Math.round(cw / 2)),
      nh = Math.max(dh, Math.round(ch / 2));
    const tmp = makeCanvas(nw, nh),
      tctx = tmp.getContext("2d");
    smoothCtx(tctx);
    tctx.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = tmp;
    cx = 0;
    cy = 0;
    cw = nw;
    ch = nh;
  }
  ctx.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);
}
/* Cover (crop tengah) dengan resampling halus. */
function drawCoverSmooth(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth,
    ih = img.naturalHeight;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s,
    sh = h / s;
  drawScaled(ctx, img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
/* Ukuran canvas dibatasi sisi terpanjangnya, rasio tetap. */
function cappedSize(img, max) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  return [
    Math.max(1, Math.round(img.naturalWidth * s)),
    Math.max(1, Math.round(img.naturalHeight * s)),
  ];
}
function downloadCanvas(canvas, name, type, quality) {
  canvas.toBlob(
    (blob) => {
      if (!blob) {
        toast("Gagal bikin file, coba lagi");
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Ke-download: " + name);
    },
    type || "image/png",
    quality,
  );
}
function sharpen(canvas, amount) {
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  if (w < 3 || h < 3 || amount <= 0) return;
  const src = ctx.getImageData(0, 0, w, h),
    out = ctx.createImageData(w, h);
  const d = src.data,
    o = out.data,
    a = amount;
  const kernel = [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        o[i] = d[i];
        o[i + 1] = d[i + 1];
        o[i + 2] = d[i + 2];
        o[i + 3] = d[i + 3];
        continue;
      }
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0,
          k = 0;
        for (let ky = -1; ky <= 1; ky++)
          for (let kx = -1; kx <= 1; kx++) {
            sum += d[((y + ky) * w + (x + kx)) * 4 + ch] * kernel[k++];
          }
        o[i + ch] = sum < 0 ? 0 : sum > 255 ? 255 : sum;
      }
      o[i + 3] = d[i + 3];
    }
  ctx.putImageData(out, 0, 0);
}
function segValue(id) {
  const b = $(id).querySelector("button.active");
  return b ? b.dataset.v : "";
}
function setupSeg(id, onChange) {
  const seg = $(id);
  if (!seg) return;
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$("button", seg).forEach((x) => x.classList.toggle("active", x === b));
    if (onChange) onChange(b.dataset.v);
  });
}
function fmtKB(bytes) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + " KB"
      : (bytes / 1048576).toFixed(2) + " MB";
}
function extOf(type) {
  return type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
}

/* tool gambar sederhana: satu foto masuk, canvas keluar */
function imageTool(id, render) {
  const state = { img: null, file: null };
  const dl = $("dl-" + id);
  function redraw() {
    if (state.img) return render(state);
  }
  setupDrop(id, async (files) => {
    try {
      state.img = await loadImage(files[0]);
      state.file = files[0];
      await redraw();
      if (dl) dl.disabled = false;
    } catch (e) {
      toast(e.message);
    }
  });
  return { state, redraw };
}

/* ================= 1. IQC Generator ================= */
const iqcBg = { img: null };
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function wrapText(ctx, text, maxW) {
  const lines = [];
  text.split("\n").forEach((par) => {
    const words = par.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      return;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + " " + words[i];
      if (ctx.measureText(test).width > maxW) {
        lines.push(line);
        line = words[i];
      } else line = test;
    }
    lines.push(line);
  });
  return lines;
}
const emojiCache = {};
function emojiImg(code) {
  if (!emojiCache[code]) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => refreshIQC();
    img.src =
      "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/" +
      code +
      ".png";
    emojiCache[code] = img;
  }
  return emojiCache[code];
}
function drawIQC(canvas) {
  const W = canvas.width,
    H = canvas.height,
    s = W / 390;
  const ctx = canvas.getContext("2d");
  const dark = segValue("iqc-theme") === "dark";
  const bgType = segValue("iqc-bgtype");
  let sender = $("iqc-name").value.trim();
  if (sender && !sender.startsWith("@")) sender = "@" + sender;
  const quote = $("iqc-quote").value.trim() || " ";
  const time = ($("iqc-time").value.trim() || "21:47").replace(".", ":");
  const batt = Math.min(100, Math.max(1, parseInt($("iqc-batt").value) || 87));
  const op = $("iqc-op").value.trim().toUpperCase();
  const font = (w, px) =>
    (w ? w + " " : "") +
    px * s +
    "px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

  /* --- adegan chat di belakang, nanti diburamkan --- */
  const scene = makeCanvas(W, H);
  const g = scene.getContext("2d");
  if (bgType === "image" && iqcBg.img) {
    drawCover(g, iqcBg.img, 0, 0, W, H);
  } else if (bgType === "color") {
    g.fillStyle = $("iqc-bg1").value;
    g.fillRect(0, 0, W, H);
  } else if (bgType === "gradient") {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, $("iqc-bg1").value);
    grad.addColorStop(1, $("iqc-bg2").value);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  } else {
    g.fillStyle = dark ? "#0b141a" : "#ece5dd";
    g.fillRect(0, 0, W, H);
    g.fillStyle = dark ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.05)";
    for (let y = 0; y < H; y += 34 * s)
      for (let x = ((y / (34 * s)) % 2) * 17 * s; x < W; x += 34 * s) {
        g.beginPath();
        g.arc(x, y, 1.6 * s, 0, 7);
        g.fill();
      }
  }
  /* header + bubble-bubble lain + input bar (semuanya ikut blur) */
  g.fillStyle = dark ? "#1f2c34" : "#f6f6f6";
  g.fillRect(0, 0, W, 108 * s);
  g.fillRect(0, H - 78 * s, W, 78 * s);
  g.fillStyle = dark ? "#2a3942" : "#ffffff";
  rr(g, 12 * s, H - 64 * s, W - 76 * s, 40 * s, 20 * s);
  g.fill();
  const dummy = [
    [26, 140, 210, 54, false],
    [150, 212, 214, 54, true],
    [26, 560, 240, 54, false],
    [170, 632, 194, 54, true],
    [26, 704, 180, 44, false],
  ];
  dummy.forEach(([x, y, w, h, out]) => {
    g.fillStyle = out
      ? dark
        ? "#005c4b"
        : "#d9fdd3"
      : dark
        ? "#1f2c34"
        : "#ffffff";
    rr(g, x * s, y * s, w * s, h * s, 10 * s);
    g.fill();
    g.fillStyle = dark ? "rgba(233,237,239,.55)" : "rgba(17,27,33,.45)";
    rr(g, (x + 14) * s, (y + 14) * s, (w - 60) * s, 9 * s, 4 * s);
    g.fill();
    rr(g, (x + 14) * s, (y + 30) * s, (w - 110) * s, 9 * s, 4 * s);
    g.fill();
  });

  /* buramkan + gelapkan background */
  ctx.save();
  let blurred = false;
  try {
    ctx.filter = "blur(" + 16 * s + "px)";
    blurred = ctx.filter !== "none";
  } catch (e) {
    blurred = false;
  }
  const m = blurred ? 40 * s : 0;
  ctx.drawImage(scene, -m, -m, W + m * 2, H + m * 2);
  ctx.restore();
  ctx.filter = "none";
  ctx.fillStyle = dark
    ? "rgba(0,0,0," + (blurred ? 0.28 : 0.55) + ")"
    : "rgba(60,60,60," + (blurred ? 0.14 : 0.3) + ")";
  ctx.fillRect(0, 0, W, H);

  /* --- status bar iPhone (tetap jelas) --- */
  const ink = dark || bgType === "image" ? "#ffffff" : "#111b21";
  ctx.fillStyle = ink;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (op) {
    ctx.font = font("600", 12.5);
    ctx.fillText(op + " LTE", 24 * s, 27 * s);
  }
  ctx.font = font("700", 15.5);
  ctx.textAlign = "center";
  ctx.fillText(time, W / 2, 27 * s);
  ctx.textAlign = "left";
  ctx.font = font("600", 12.5);
  const battTxt = batt + "%";
  const battW = ctx.measureText(battTxt).width;
  ctx.fillText(battTxt, W - 70 * s - battW, 28 * s);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.1 * s;
  rr(ctx, W - 62 * s, 20 * s, 25 * s, 13 * s, 4 * s);
  ctx.stroke();
  rr(ctx, W - 60.5 * s, 21.5 * s, (22 * s * batt) / 100, 10 * s, 3 * s);
  ctx.fill();
  rr(ctx, W - 35.5 * s, 24 * s, 2.6 * s, 5 * s, 1.3 * s);
  ctx.fill();

  /* --- ukur bubble quote --- */
  let fs = 19;
  ctx.font = font("", fs);
  let lines = wrapText(ctx, quote, 252 * s);
  if (lines.length > 5) {
    fs = 16.5;
    ctx.font = font("", fs);
    lines = wrapText(ctx, quote, 262 * s);
  }
  if (lines.length > 9) {
    fs = 14.5;
    ctx.font = font("", fs);
    lines = wrapText(ctx, quote, 270 * s);
  }
  let tw = 0;
  lines.forEach((l) => (tw = Math.max(tw, ctx.measureText(l).width)));
  if (sender) {
    ctx.font = font("", fs * 0.92);
    tw = Math.max(tw, ctx.measureText(sender).width);
  }
  const padX = 16 * s,
    lh = fs * 1.3 * s;
  const bubbleW = Math.min(300 * s, Math.max(150 * s, tw + padX * 2));
  const bubbleH = lines.length * lh + (sender ? lh : 0) + 30 * s;
  const menuItems = [
    ["Beri Bintang", "star", false],
    ["Balas", "reply", false],
    ["Teruskan", "forward", false],
    ["Salin", "copy", false],
    ["Ucapkan", "speak", false],
    ["Laporkan", "warn", true],
    ["Hapus", "trash", true],
  ];
  /* ikon menu outline tipis ala WA iOS, digambar manual */
  function menuIcon(kind, cx, cy, color) {
    const u = s;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6 * u;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    if (kind === "star") {
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 === 0 ? 10 : 4.2) * u;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = cx + r * Math.cos(a);
        const py = cy + r * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (kind === "reply" || kind === "forward") {
      const d = kind === "reply" ? -1 : 1;
      ctx.moveTo(cx + d * 9 * u, cy + 7 * u);
      ctx.quadraticCurveTo(cx + d * 9 * u, cy - 2 * u, cx, cy - 2 * u);
      ctx.lineTo(cx - d * 8 * u, cy - 2 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - d * 3 * u, cy - 8 * u);
      ctx.lineTo(cx - d * 9 * u, cy - 2 * u);
      ctx.lineTo(cx - d * 3 * u, cy + 4 * u);
      ctx.stroke();
    } else if (kind === "copy") {
      rr(ctx, cx - 3 * u, cy - 9 * u, 12 * u, 14 * u, 2.5 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 6 * u, cy + 5 * u);
      ctx.lineTo(cx - 6 * u, cy - 5 * u);
      ctx.quadraticCurveTo(cx - 6 * u, cy - 8 * u, cx - 3 * u, cy - 8 * u);
      ctx.stroke();
    } else if (kind === "speak") {
      rr(ctx, cx - 10 * u, cy - 8 * u, 20 * u, 13 * u, 4 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5 * u, cy + 5 * u);
      ctx.lineTo(cx - 5 * u, cy + 10 * u);
      ctx.lineTo(cx + 1 * u, cy + 5 * u);
      ctx.stroke();
    } else if (kind === "warn") {
      ctx.moveTo(cx, cy - 10 * u);
      ctx.lineTo(cx + 10 * u, cy + 8 * u);
      ctx.lineTo(cx - 10 * u, cy + 8 * u);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3 * u);
      ctx.lineTo(cx, cy + 3 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + 6 * u, 1.1 * u, 0, 7);
      ctx.fill();
    } else if (kind === "trash") {
      ctx.moveTo(cx - 9 * u, cy - 6 * u);
      ctx.lineTo(cx + 9 * u, cy - 6 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 3 * u, cy - 6 * u);
      ctx.lineTo(cx - 3 * u, cy - 9 * u);
      ctx.lineTo(cx + 3 * u, cy - 9 * u);
      ctx.lineTo(cx + 3 * u, cy - 6 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 7 * u, cy - 6 * u);
      ctx.lineTo(cx - 5.5 * u, cy + 9 * u);
      ctx.lineTo(cx + 5.5 * u, cy + 9 * u);
      ctx.lineTo(cx + 7 * u, cy - 6 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 2.5 * u, cy - 2 * u);
      ctx.lineTo(cx - 2 * u, cy + 6 * u);
      ctx.moveTo(cx + 2.5 * u, cy - 2 * u);
      ctx.lineTo(cx + 2 * u, cy + 6 * u);
      ctx.stroke();
    }
    ctx.restore();
  }
  const rowH = 47 * s,
    menuW = 258 * s,
    menuH = rowH * menuItems.length;
  const pillH = 54 * s,
    pillW = 322 * s;
  const gap = 12 * s;
  const totalH = pillH + gap + bubbleH + gap + menuH;
  let y = Math.max(86 * s, (H - totalH) / 2 + 18 * s);
  const x = 16 * s;
  const panelBg = dark ? "rgba(38,48,54,.97)" : "rgba(255,255,255,.97)";
  const panelFg = dark ? "#e9edef" : "#111b21";
  const shadow = () => {
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 18 * s;
    ctx.shadowOffsetY = 6 * s;
  };

  /* --- pill reaksi emoji --- */
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)";
  ctx.shadowBlur = 24 * s;
  ctx.shadowOffsetY = 8 * s;
  /* semi-transparan di atas background blur, kayak material iOS */
  ctx.fillStyle = dark ? "rgba(32,42,48,.84)" : "rgba(255,255,255,.86)";
  rr(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = dark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.08)";
  ctx.lineWidth = 1 * s;
  rr(ctx, x + 0.5 * s, y + 0.5 * s, pillW - 1 * s, pillH - 1 * s, pillH / 2);
  ctx.stroke();
  ctx.restore();
  /* emoji Apple asli dari gambar biar gaya-nya sama di semua perangkat,
     besar mengisi pill kayak WA iPhone asli */
  const emojis = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
  const emojiCodes = ["1f44d", "2764-fe0f", "1f602", "1f62e", "1f622", "1f64f"];
  const emojiSize = 38 * s;
  ctx.font =
    36 * s +
    "px 'Apple Color Emoji','Noto Color Emoji','Segoe UI Emoji',sans-serif";
  ctx.textAlign = "center";
  emojis.forEach((e, i) => {
    const cx = x + (pillW * (i + 0.5)) / 7;
    const img = emojiImg(emojiCodes[i]);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.25)";
    ctx.shadowBlur = 3 * s;
    ctx.shadowOffsetY = 1.5 * s;
    if (img && img.complete && img.naturalWidth) {
      ctx.drawImage(
        img,
        cx - emojiSize / 2,
        y + pillH / 2 - emojiSize / 2,
        emojiSize,
        emojiSize,
      );
    } else {
      ctx.fillText(e, cx, y + pillH / 2 + 2 * s);
    }
    ctx.restore();
  });
  const plusX = x + (pillW * 6.5) / 7;
  ctx.fillStyle = dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.07)";
  ctx.beginPath();
  ctx.arc(plusX, y + pillH / 2, 16 * s, 0, 7);
  ctx.fill();
  ctx.fillStyle = panelFg;
  ctx.font = font("", 22);
  ctx.fillText("+", plusX, y + pillH / 2 + 1 * s);
  ctx.textAlign = "left";
  y += pillH + gap;

  /* --- bubble quote (jelas, tidak blur) --- */
  ctx.save();
  shadow();
  ctx.fillStyle = dark ? "#1f2c34" : "#ffffff";
  rr(ctx, x, y, bubbleW, bubbleH, 14 * s);
  ctx.fill();
  ctx.restore();
  /* ekor kecil kiri atas bubble */
  ctx.fillStyle = dark ? "#1f2c34" : "#ffffff";
  ctx.beginPath();
  ctx.moveTo(x + 8 * s, y + 4 * s);
  ctx.quadraticCurveTo(x - 8 * s, y - 2 * s, x - 5 * s, y + 14 * s);
  ctx.quadraticCurveTo(x + 2 * s, y + 12 * s, x + 10 * s, y + 16 * s);
  ctx.closePath();
  ctx.fill();
  ctx.textBaseline = "top";
  ctx.fillStyle = panelFg;
  ctx.font = font("", fs);
  lines.forEach((l, i) => ctx.fillText(l, x + padX, y + 12 * s + i * lh));
  let textBottom = y + 12 * s + lines.length * lh;
  if (sender) {
    ctx.font = font("", fs * 0.92);
    ctx.fillStyle = dark ? "#aebac1" : "#54656f";
    ctx.fillText(sender, x + padX, textBottom + 1 * s);
    textBottom += lh;
  }
  ctx.font = font("", 11.5);
  ctx.fillStyle = dark ? "#8696a0" : "#667781";
  const timeW = ctx.measureText(time).width;
  ctx.fillText(time, x + bubbleW - padX - timeW, y + bubbleH - 19 * s);
  ctx.textBaseline = "middle";
  y += bubbleH + gap;

  /* --- menu konteks WA iPhone --- */
  ctx.save();
  shadow();
  ctx.fillStyle = panelBg;
  rr(ctx, x, y, menuW, menuH, 16 * s);
  ctx.fill();
  ctx.restore();
  menuItems.forEach(([label, icon, danger], i) => {
    const ry = y + i * rowH;
    if (i > 0) {
      ctx.strokeStyle = dark ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.08)";
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.moveTo(x + 16 * s, ry);
      ctx.lineTo(x + menuW - 16 * s, ry);
      ctx.stroke();
    }
    ctx.fillStyle = danger ? "#e5484d" : panelFg;
    ctx.font = font("", 16);
    ctx.fillText(label, x + 18 * s, ry + rowH / 2 + 1 * s);
    menuIcon(
      icon,
      x + menuW - 30 * s,
      ry + rowH / 2,
      danger ? "#e5484d" : panelFg,
    );
  });
}
function refreshIQC() {
  drawIQC($("cv-iqc"));
}
[
  "iqc-name",
  "iqc-quote",
  "iqc-time",
  "iqc-batt",
  "iqc-op",
  "iqc-bg1",
  "iqc-bg2",
].forEach((id) => $(id).addEventListener("input", refreshIQC));
$("iqc-op").addEventListener("change", refreshIQC);
setupSeg("iqc-theme", refreshIQC);
setupSeg("iqc-bgtype", (v) => {
  $("iqc-bgcolor-row").style.display =
    v === "color" || v === "gradient" ? "flex" : "none";
  $("iqc-bgimg-row").style.display = v === "image" ? "block" : "none";
  refreshIQC();
});
setupDrop("iqcbg", async (files) => {
  try {
    iqcBg.img = await loadImage(files[0]);
    refreshIQC();
  } catch (e) {
    toast(e.message);
  }
});
$("dl-iqc").addEventListener("click", () => {
  const c = makeCanvas(1170, 2532);
  drawIQC(c);
  downloadCanvas(c, "iqc-fatzz.png");
});
refreshIQC();

/* ================= 2. HD-in foto ================= */
/* Unsharp mask: hasil = asli + amount * (asli - versi blur).
   Jauh lebih kerasa daripada sharpen kernel kecil. */
function unsharpMask(canvas, amount, radius) {
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  if (w < 3 || h < 3 || amount <= 0) return;
  const blurCv = makeCanvas(w, h),
    bctx = blurCv.getContext("2d");
  bctx.filter = "blur(" + radius + "px)";
  bctx.drawImage(canvas, 0, 0);
  bctx.filter = "none";
  const src = ctx.getImageData(0, 0, w, h),
    blur = bctx.getImageData(0, 0, w, h),
    d = src.data,
    b = blur.data;
  for (let i = 0; i < d.length; i += 4) {
    for (let ch = 0; ch < 3; ch++) {
      /* Falloff halus: beda kecil (noise/kulit) nyaris nggak
         disentuh, beda besar (tepi) dipertajam penuh tapi
         dibatasi biar nggak muncul halo kasar. */
      const diff = d[i + ch] - b[i + ch];
      const ad = Math.abs(diff);
      const gate = ad / (ad + 6);
      const capped = Math.sign(diff) * Math.min(ad, 42);
      const v = d[i + ch] + amount * gate * capped;
      d[i + ch] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  ctx.putImageData(src, 0, 0);
}
/* Naikin kontras + saturasi dikit biar foto kelihatan lebih "hidup". */
function boostColor(canvas, contrast, saturation) {
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h),
    d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i],
      g = d[i + 1],
      bl = d[i + 2];
    const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
    r = gray + (r - gray) * saturation;
    g = gray + (g - gray) * saturation;
    bl = gray + (bl - gray) * saturation;
    d[i] = Math.min(255, Math.max(0, (r - 128) * contrast + 128));
    d[i + 1] = Math.min(255, Math.max(0, (g - 128) * contrast + 128));
    d[i + 2] = Math.min(255, Math.max(0, (bl - 128) * contrast + 128));
  }
  ctx.putImageData(imgData, 0, 0);
}
const hdTool = imageTool("hd", ({ img }) => {
  const power = +$("hd-power").value / 100; /* 0.01 - 1 */
  const scale = Math.min(
    2,
    4000 / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const w = Math.round(img.naturalWidth * scale),
    h = Math.round(img.naturalHeight * scale);
  const after = $("cv-hd-after"),
    before = $("cv-hd-before");
  after.width = w;
  after.height = h;
  before.width = w;
  before.height = h;

  /* Upscale bertahap 1.5x lalu 2x, hasilnya lebih halus
     daripada sekali lompat langsung 2x. */
  let step = makeCanvas(img.naturalWidth, img.naturalHeight);
  step.getContext("2d").drawImage(img, 0, 0);
  const stages = scale > 1.5 ? [1.5, scale] : [scale];
  stages.forEach((s) => {
    const sw = Math.round(img.naturalWidth * s),
      sh = Math.round(img.naturalHeight * s);
    const next = makeCanvas(sw, sh),
      nctx = next.getContext("2d");
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(step, 0, 0, sw, sh);
    step = next;
  });

  const actx = after.getContext("2d");
  actx.drawImage(step, 0, 0, w, h);

  /* Denoise ringan: campur versi blur tipis biar noise JPEG
     nggak ikut dipertajam. */
  const soft = makeCanvas(w, h),
    sctx = soft.getContext("2d");
  sctx.filter = "blur(1.2px)";
  sctx.drawImage(after, 0, 0);
  sctx.filter = "none";
  actx.globalAlpha = 0.38;
  actx.drawImage(soft, 0, 0);
  actx.globalAlpha = 1;

  /* Tajam tapi smooth: unsharp radius besar, tanpa kernel
     kasar yang bikin halo. Warna naik dikit aja. */
  unsharpMask(after, 0.6 + power * 1.9, 3);
  boostColor(after, 1 + power * 0.08, 1 + power * 0.1);

  before.getContext("2d").drawImage(img, 0, 0, w, h);
  $("ba-hd").style.display = "block";
  $("info-hd").textContent =
    "Ukuran awal " +
    img.naturalWidth +
    "x" +
    img.naturalHeight +
    " jadi " +
    w +
    "x" +
    h +
    ". Naikin Kekuatan HD kalau kurang kerasa, geser slider bawah buat bandingin.";
  updateBA();
});
function updateBA() {
  const wrap = $("ba-hd"),
    before = $("ba-hd-before"),
    pct = +$("hd-slider").value;
  /* Satu gambar: sesudah full, sebelum cuma kelihatan di kiri
     garis pembatas. Canvas sebelum selebar container penuh,
     dipotong oleh lebar div .before. */
  before.style.width = pct + "%";
  $("ba-hd-line").style.left = pct + "%";
  /* Label memudar saat areanya menyempit, kayak di Wink:
     garis jauh ke kiri -> "Sebelum" hilang, jauh ke kanan
     -> "Sesudah" hilang. */
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  $("ba-hd-tag-before").style.opacity = clamp01((pct - 5) / 15);
  $("ba-hd-tag-after").style.opacity = clamp01((95 - pct) / 15);
  const bc = $("cv-hd-before");
  bc.style.width = wrap.clientWidth + "px";
  bc.style.height = wrap.clientHeight + "px";
}
$("hd-slider").addEventListener("input", updateBA);
window.addEventListener("resize", updateBA);
/* Garisnya juga bisa diseret langsung di gambar. */
let baDrag = false;
function baMove(e) {
  const wrap = $("ba-hd"),
    r = wrap.getBoundingClientRect();
  if (!r.width) return;
  const pct = Math.min(
    100,
    Math.max(0, ((e.clientX - r.left) / r.width) * 100),
  );
  $("hd-slider").value = pct;
  updateBA();
}
$("ba-hd").addEventListener("pointerdown", (e) => {
  baDrag = true;
  $("ba-hd").setPointerCapture(e.pointerId);
  baMove(e);
});
$("ba-hd").addEventListener("pointermove", (e) => {
  if (baDrag) baMove(e);
});
$("ba-hd").addEventListener("pointerup", () => (baDrag = false));
$("ba-hd").addEventListener("pointercancel", () => (baDrag = false));
let hdTimer;
$("hd-power").addEventListener("input", () => {
  $("hd-power-val").textContent = $("hd-power").value;
  clearTimeout(hdTimer);
  hdTimer = setTimeout(() => hdTool.redraw(), 120);
});
$("dl-hd").addEventListener("click", () =>
  downloadCanvas($("cv-hd-after"), "hd-fatzz.png"),
);

/* Hapus background: yang dihapus cuma area yang nyambung
   ke tepi foto (flood fill dari pinggir). Warna mirip
   background di tengah foto, misalnya kulit atau baju,
   nggak ikut hilang karena nggak nyambung ke tepi. */
function hapusBackground(d, w, h, tol) {
  const total = w * h;
  if (!total) return;

  function jarak2(i, r, g, b) {
    const dr = d[i] - r;
    const dg = d[i + 1] - g;
    const db = d[i + 2] - b;
    return dr * dr + dg * dg + db * db;
  }

  /* Ambil contoh warna dari sekeliling tepi foto, lalu
     kelompokkan warna yang mirip jadi palet background. */
  const kelompok = [];
  function contoh(p, sisi) {
    const i = p * 4;
    for (const k of kelompok) {
      if (jarak2(i, k.r / k.n, k.g / k.n, k.b / k.n) <= 24 * 24) {
        k.r += d[i];
        k.g += d[i + 1];
        k.b += d[i + 2];
        k.n++;
        k.sisi |= sisi;
        return;
      }
    }
    kelompok.push({ r: d[i], g: d[i + 1], b: d[i + 2], n: 1, sisi });
  }
  const langkah = Math.max(1, Math.floor((2 * w + 2 * h) / 1600));
  for (let x = 0; x < w; x += langkah) {
    contoh(x, 1);
    contoh((h - 1) * w + x, 2);
  }
  for (let y = 0; y < h; y += langkah) {
    contoh(y * w, 4);
    contoh(y * w + w - 1, 8);
  }
  for (const k of kelompok) {
    k.r /= k.n;
    k.g /= k.n;
    k.b /= k.n;
  }
  /* Warna yang muncul di minimal dua sisi foto lebih
     mungkin background beneran. Orang yang nempel di satu
     tepi saja (misalnya baju di tepi bawah) jadi nggak
     ikut dianggap background. */
  let palet = kelompok.filter((k) => {
    let sisi = 0;
    for (let bit = 1; bit <= 8; bit <<= 1) if (k.sisi & bit) sisi++;
    return sisi >= 2;
  });
  if (!palet.length) palet = kelompok;
  palet.sort((a, b) => b.n - a.n);
  palet = palet.slice(0, 16);
  if (!palet.length) return;

  function paletTerdekat(p) {
    const i = p * 4;
    let terbaik = 0;
    let jarak = Infinity;
    for (let k = 0; k < palet.length; k++) {
      const j = jarak2(i, palet[k].r, palet[k].g, palet[k].b);
      if (j < jarak) {
        jarak = j;
        terbaik = k;
      }
    }
    return [terbaik, Math.sqrt(jarak)];
  }

  /* Flood fill dari tepi. Piksel tetangga ikut background
     kalau warnanya dekat dengan piksel background di
     sebelahnya DAN masih dekat dengan warna palet asalnya.
     Syarat kedua itu yang mencegah area hapus merembet
     pelan-pelan masuk ke orang lewat gradasi warna. */
  /* Piksel di garis tepi subjek (beda warna besar dengan
     tetangganya, misalnya batas rambut/lengan dengan
     dinding) dilindungi: nggak boleh jadi background dan
     flood fill nggak bisa menyeberang lewat situ. Ini yang
     menjaga lengan yang warnanya mirip dinding tetap utuh
     walau toleransi dinaikkan tinggi. */
  const dilindungi = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      if (
        x < w - 1 &&
        jarak2((p + 1) * 4, d[i], d[i + 1], d[i + 2]) > 16 * 16
      ) {
        dilindungi[p] = 1;
        dilindungi[p + 1] = 1;
      }
      if (
        y < h - 1 &&
        jarak2((p + w) * 4, d[i], d[i + 1], d[i + 2]) > 16 * 16
      ) {
        dilindungi[p] = 1;
        dilindungi[p + w] = 1;
      }
    }
  }

  const bg = new Uint8Array(total);
  const asal = new Int16Array(total).fill(-1);
  const antre = new Int32Array(total);
  let kepala = 0;
  let ekor = 0;
  function tanam(p) {
    if (bg[p] || dilindungi[p]) return;
    const [k, jarak] = paletTerdekat(p);
    if (jarak > Math.max(tol * 0.9, 24)) return;
    bg[p] = 1;
    asal[p] = k;
    antre[ekor++] = p;
  }
  for (let x = 0; x < w; x++) {
    tanam(x);
    tanam((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    tanam(y * w);
    tanam(y * w + w - 1);
  }
  const batasLangkah = Math.min(12, Math.max(7, tol * 0.12));
  const batasLangkah2 = batasLangkah * batasLangkah;
  const tol2 = tol * 0.9 * (tol * 0.9);
  while (kepala < ekor) {
    const p = antre[kepala++];
    const x = p % w;
    const y = (p / w) | 0;
    const tetangga = [];
    if (x > 0) tetangga.push(p - 1);
    if (x < w - 1) tetangga.push(p + 1);
    if (y > 0) tetangga.push(p - w);
    if (y < h - 1) tetangga.push(p + w);
    for (const q of tetangga) {
      if (bg[q] || dilindungi[q]) continue;
      const k = asal[p];
      if (jarak2(q * 4, d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) > batasLangkah2)
        continue;
      if (jarak2(q * 4, palet[k].r, palet[k].g, palet[k].b) > tol2) continue;
      bg[q] = 1;
      asal[q] = k;
      antre[ekor++] = q;
    }
  }

  /* Alpha: subjek selalu utuh (alpha 1), termasuk piksel
     tepinya. Mask background dikikis 1-2 piksel di batas
     subjek: piksel background yang nempel subjek dibuat
     setengah transparan dan warnanya diambil dari piksel
     subjek sebelahnya, jadi rambut dan lengan nggak
     kemakan sedikit pun. Feather-nya cuma ke arah luar
     (sisi background). Kalau ada sisa fringe tipis, itu
     lebih baik daripada subjek ikut hilang. */
  const alpha = new Float32Array(total).fill(1);
  const jarakKeSubjek = new Int16Array(total).fill(99);
  const antreTepi = new Int32Array(total);
  let kepalaTepi = 0;
  let ekorTepi = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!bg[p]) continue;
      const tetangga = [];
      if (x > 0) tetangga.push(p - 1);
      if (x < w - 1) tetangga.push(p + 1);
      if (y > 0) tetangga.push(p - w);
      if (y < h - 1) tetangga.push(p + w);
      const subjek = tetangga.filter((q) => !bg[q]);
      if (!subjek.length) continue;
      jarakKeSubjek[p] = 1;
      antreTepi[ekorTepi++] = p;
      /* Warna fringe ikut warna subjek sebelahnya biar
         siluet rambut/lengan tetap kelihatan penuh. */
      let r = 0;
      let g = 0;
      let b = 0;
      for (const q of subjek) {
        r += d[q * 4];
        g += d[q * 4 + 1];
        b += d[q * 4 + 2];
      }
      d[p * 4] = r / subjek.length;
      d[p * 4 + 1] = g / subjek.length;
      d[p * 4 + 2] = b / subjek.length;
    }
  }
  while (kepalaTepi < ekorTepi) {
    const p = antreTepi[kepalaTepi++];
    if (jarakKeSubjek[p] >= 3) continue;
    const x = p % w;
    const y = (p / w) | 0;
    const tetangga = [];
    if (x > 0) tetangga.push(p - 1);
    if (x < w - 1) tetangga.push(p + 1);
    if (y > 0) tetangga.push(p - w);
    if (y < h - 1) tetangga.push(p + w);
    for (const q of tetangga) {
      if (!bg[q] || jarakKeSubjek[q] !== 99) continue;
      jarakKeSubjek[q] = jarakKeSubjek[p] + 1;
      antreTepi[ekorTepi++] = q;
    }
  }
  for (let p = 0; p < total; p++) {
    if (!bg[p]) continue;
    if (jarakKeSubjek[p] === 1) alpha[p] = 0.65;
    else if (jarakKeSubjek[p] === 2) alpha[p] = 0.22;
    else if (jarakKeSubjek[p] === 3) alpha[p] = 0.07;
    else alpha[p] = 0;
  }
  /* Piksel terlindungi di sisi background (warnanya persis
     warna palet) jangan dibiarkan opak penuh, cukup jadi
     fringe tipis. Piksel subjek warnanya lebih jauh dari
     palet, jadi tetap utuh. */
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (bg[p] || !dilindungi[p]) continue;
      const nempelBg =
        (x > 0 && bg[p - 1]) ||
        (x < w - 1 && bg[p + 1]) ||
        (y > 0 && bg[p - w]) ||
        (y < h - 1 && bg[p + w]);
      if (!nempelBg) continue;
      if (paletTerdekat(p)[1] <= 14) alpha[p] = 0.55;
    }
  }
  for (let p = 0; p < total; p++) {
    d[p * 4 + 3] = Math.round(alpha[p] * d[p * 4 + 3]);
  }
}

/* Segmentasi orang pakai MediaPipe, dimuat cuma pas
   tool ini dipakai. Kalau gagal, balik ke cara lama. */
let bgSeg = null;
let bgSegPromise = null;
let bgSegGagal = false;
let bgSegPercobaan = 0;
let bgMaskCache = null;
let bgMaskPromise = null;
let bgHalusCache = null;
let bgProses = 0;
let bgSegAntre = Promise.resolve();

function muatSegmentasi() {
  if (bgSeg) return Promise.resolve(bgSeg);
  /* Gagal sekali (mis. CDN lagi lambat) jangan dikunci
     selamanya, coba lagi sampai 3 kali. */
  if (bgSegGagal && bgSegPercobaan >= 3)
    return Promise.reject(new Error("segmentasi gagal"));
  bgSegGagal = false;
  if (bgSegPromise) return bgSegPromise;
  bgSegPromise = new Promise((resolve, reject) => {
    const batas = setTimeout(() => reject(new Error("kelamaan")), 20000);
    function siap() {
      try {
        const seg = new window.SelfieSegmentation({
          locateFile: (file) =>
            "https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/" +
            file,
        });
        seg.setOptions({ modelSelection: 0, selfieMode: false });
        seg.onResults((hasil) => {
          if (seg._tunggu) {
            const selesai = seg._tunggu;
            seg._tunggu = null;
            selesai(hasil);
          }
        });
        bgSeg = seg;
        clearTimeout(batas);
        resolve(seg);
      } catch (e) {
        clearTimeout(batas);
        reject(e);
      }
    }
    if (window.SelfieSegmentation) {
      siap();
      return;
    }
    const script = document.createElement("script");
    script.src =
      "https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js";
    script.onload = siap;
    script.onerror = () => {
      clearTimeout(batas);
      reject(new Error("script gagal dimuat"));
    };
    document.head.appendChild(script);
  }).catch((e) => {
    bgSegGagal = true;
    bgSegPercobaan++;
    bgSegPromise = null;
    throw e;
  });
  return bgSegPromise;
}

function ambilMaskOrang(sumber, w, h) {
  const jalan = bgSegAntre.then(() => ambilMaskSebenarnya(sumber, w, h));
  bgSegAntre = jalan.catch(() => {});
  return jalan;
}

async function ambilMaskSebenarnya(sumber, w, h) {
  const seg = await muatSegmentasi();
  let hasil;
  try {
    hasil = await new Promise((resolve, reject) => {
      const batas = setTimeout(() => {
        seg._tunggu = null;
        reject(new Error("kelamaan"));
      }, 30000);
      seg._tunggu = (r) => {
        clearTimeout(batas);
        resolve(r);
      };
      seg.send({ image: sumber }).catch((e) => {
        clearTimeout(batas);
        seg._tunggu = null;
        reject(e);
      });
    });
  } catch (e) {
    bgSegGagal = true;
    bgSegPercobaan++;
    bgSeg = null;
    throw e;
  }
  if (!hasil || !hasil.segmentationMask) throw new Error("mask kosong");
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(hasil.segmentationMask, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  let orang = 0;
  for (let p = 0; p < mask.length; p++) {
    mask[p] = data[p * 4];
    if (mask[p] > 128) orang++;
  }
  const porsi = orang / mask.length;
  if (porsi < 0.005 || porsi > 0.95) throw new Error("mask nggak masuk akal");
  return mask;
}

/* Foto kolase: cari garis pemisah hitam/gelap yang lurus
   membentang penuh, lalu pecah jadi panel-panelnya.
   Segmentasi per panel biasanya lebih rapi daripada
   sekali jalan untuk foto grid, karena modelnya memang
   dibuat untuk satu orang dalam satu frame. */
function deteksiPanelKolase(data, w, h) {
  if (w < 120 || h < 120) return null;
  const gelap = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    gelap[p] =
      data[i + 3] < 16 ||
      (data[i] <= 60 && data[i + 1] <= 60 && data[i + 2] <= 60)
        ? 1
        : 0;
  }

  function cariGaris(rect) {
    const langkahX = Math.max(1, Math.ceil(rect.w / 900));
    const langkahY = Math.max(1, Math.ceil(rect.h / 900));
    const pecahanBaris = new Float32Array(rect.h);
    const pecahanKolom = new Float32Array(rect.w);
    for (let y = 0; y < rect.h; y++) {
      let gelapCount = 0;
      let total = 0;
      const baris = (rect.y + y) * w;
      for (let x = 0; x < rect.w; x += langkahX) {
        gelapCount += gelap[baris + rect.x + x];
        total++;
      }
      pecahanBaris[y] = total ? gelapCount / total : 0;
    }
    for (let x = 0; x < rect.w; x++) {
      let gelapCount = 0;
      let total = 0;
      for (let y = 0; y < rect.h; y += langkahY) {
        gelapCount += gelap[(rect.y + y) * w + rect.x + x];
        total++;
      }
      pecahanKolom[x] = total ? gelapCount / total : 0;
    }

    const calon = [];
    function kumpulkan(pecahan, panjang, arah) {
      const minSisi = Math.max(36, Math.round(panjang * 0.06));
      const maksTebal = Math.min(64, Math.max(14, Math.round(panjang * 0.1)));
      let i = minSisi;
      while (i < panjang - minSisi) {
        if (pecahan[i] < 0.88) {
          i++;
          continue;
        }
        const awal = i;
        let jumlah = 0;
        while (i < panjang - minSisi && pecahan[i] >= 0.88) {
          jumlah += pecahan[i];
          i++;
        }
        const tebal = i - awal;
        const rata = jumlah / tebal;
        if ((tebal >= 2 || rata >= 0.98) && tebal <= maksTebal) {
          const tengah = (awal + i) / 2;
          const seimbang = 1 - Math.abs(tengah - panjang / 2) / panjang;
          calon.push({ arah, awal, akhir: i, skor: rata + seimbang * 0.02 });
        }
      }
    }
    kumpulkan(pecahanBaris, rect.h, "baris");
    kumpulkan(pecahanKolom, rect.w, "kolom");
    calon.sort((a, b) => b.skor - a.skor);
    return calon[0] || null;
  }

  let jumlahPanel = 0;
  let terlaluBanyak = false;
  function bagi(rect) {
    if (terlaluBanyak) return [];
    const garis = cariGaris(rect);
    if (!garis) {
      jumlahPanel++;
      if (jumlahPanel > 8) terlaluBanyak = true;
      return [rect];
    }
    if (garis.arah === "baris") {
      return [
        ...bagi({ x: rect.x, y: rect.y, w: rect.w, h: garis.awal }),
        ...bagi({
          x: rect.x,
          y: rect.y + garis.akhir,
          w: rect.w,
          h: rect.h - garis.akhir,
        }),
      ];
    }
    return [
      ...bagi({ x: rect.x, y: rect.y, w: garis.awal, h: rect.h }),
      ...bagi({
        x: rect.x + garis.akhir,
        y: rect.y,
        w: rect.w - garis.akhir,
        h: rect.h,
      }),
    ];
  }

  const panel = bagi({ x: 0, y: 0, w, h });
  if (terlaluBanyak || panel.length < 2 || panel.length > 8) return null;
  if (
    panel.some(
      (rect) => rect.w < 48 || rect.h < 48 || rect.w * rect.h < w * h * 0.015,
    )
  )
    return null;
  panel.sort((a, b) => a.y - b.y || a.x - b.x);
  return panel;
}

function buatSumberModel(cv, x, y, w, h) {
  /* Input model diperbesar 1,5-2x (maks 1536px) biar
     mask-nya lebih halus, lalu mask dipetakan balik
     ke ukuran panel/foto di ambilMaskOrang. */
  const skala = Math.min(2, 1536 / Math.max(w, h));
  const sumber = makeCanvas(
    Math.max(w, Math.round(w * skala)),
    Math.max(h, Math.round(h * skala)),
  );
  const ctx = sumber.getContext("2d");
  smoothCtx(ctx);
  ctx.drawImage(cv, x, y, w, h, 0, 0, sumber.width, sumber.height);
  return sumber;
}

/* Sisa background kadang muncul sebagai pulau kecil yang
   terpisah dari orangnya. Buang cuma komponen yang ukurannya
   di bawah batas (6% standar, 10% di kerapihan tinggi)
   komponen terbesar di panel yang sama, jadi orang kedua
   yang ukurannya wajar tetap aman. Komponen yang nempel
   subjek, termasuk nempel diagonal, tidak disentuh. */
function buangPulauKecil(nilai, w, h, panel, batasPersen = 0.06) {
  const daerah = panel && panel.length ? panel : [{ x: 0, y: 0, w, h }];
  const label = new Int32Array(w * h).fill(-1);
  const antre = new Int32Array(w * h);
  let idBerikut = 0;

  for (const rect of daerah) {
    const komponen = [];
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const awal = y * w + x;
        if (label[awal] !== -1 || nilai[awal] <= 128) continue;
        const id = idBerikut++;
        let kepala = 0;
        let ekor = 0;
        let jumlah = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        antre[ekor++] = awal;
        label[awal] = id;
        while (kepala < ekor) {
          const px = antre[kepala++];
          const cx = px % w;
          const cy = (px / w) | 0;
          jumlah++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < rect.y || ny >= rect.y + rect.h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              if (nx < rect.x || nx >= rect.x + rect.w) continue;
              const np = ny * w + nx;
              if (label[np] === -1 && nilai[np] > 128) {
                label[np] = id;
                antre[ekor++] = np;
              }
            }
          }
        }
        komponen.push({ id, jumlah, minX, maxX, minY, maxY });
      }
    }
    if (komponen.length < 2) continue;
    let utama = komponen[0];
    for (const k of komponen) if (k.jumlah > utama.jumlah) utama = k;
    const batas = utama.jumlah * batasPersen;
    const buang = new Set();
    for (const k of komponen) {
      if (k === utama) continue;
      if (k.jumlah < batas) {
        buang.add(k.id);
        continue;
      }
      /* Di kerapihan tinggi, potongan yang letaknya jauh
         terpisah dari subjek utama (mis. segitiga sisa
         background di atas kepala) ikut dibuang walau
         ukurannya sedikit di atas batas, asal masih jauh
         lebih kecil dari subjeknya. */
      if (batasPersen >= 0.1 && k.jumlah < utama.jumlah * 0.15) {
        const jarakX = Math.max(utama.minX - k.maxX, k.minX - utama.maxX, 0);
        const jarakY = Math.max(utama.minY - k.maxY, k.minY - utama.maxY, 0);
        if (Math.hypot(jarakX, jarakY) > Math.max(rect.w, rect.h) * 0.04)
          buang.add(k.id);
      }
    }
    if (!buang.size) continue;
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const px = y * w + x;
        if (buang.has(label[px])) nilai[px] = 0;
      }
    }
  }
}

async function ambilMaskFoto(cv, asli, w, h) {
  /* Deteksi panel cuma bonus kerapihan. Kalau dia error,
     segmentasi foto utuh tetap harus jalan, bukan jatuh
     ke cara lama yang background-nya tidak terhapus. */
  let panel = null;
  try {
    panel = deteksiPanelKolase(asli.data, w, h);
  } catch (e) {
    panel = null;
  }
  if (panel) {
    try {
      const mask = new Uint8Array(w * h);
      for (const rect of panel) {
        const sumber = buatSumberModel(cv, rect.x, rect.y, rect.w, rect.h);
        const maskPanel = await ambilMaskOrang(sumber, rect.w, rect.h);
        buangPulauKecil(maskPanel, rect.w, rect.h, null);
        for (let y = 0; y < rect.h; y++) {
          mask.set(
            maskPanel.subarray(y * rect.w, (y + 1) * rect.w),
            (rect.y + y) * w + rect.x,
          );
        }
      }
      return { mask, panel };
    } catch (e) {
      /* Kalau modelnya sendiri gagal dimuat/dijalankan,
         sekali jalan pun akan gagal. Selain itu, coba
         segmentasi foto utuh sebagai cadangan. */
      if (bgSegGagal) throw e;
    }
  }
  const mask = await ambilMaskOrang(buatSumberModel(cv, 0, 0, w, h), w, h);
  buangPulauKecil(mask, w, h, null);
  return { mask, panel: null };
}

/* Dilate (max) atau erode (min) mask, terpisah per arah.
   Radius 0 berarti mask dikembalikan apa adanya. */
function geserMask(nilai, w, h, radius, lebarkan) {
  if (radius <= 0) return Float32Array.from(nilai);
  const tahapH = new Float32Array(w * h);
  const tahap = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const baris = y * w;
    for (let x = 0; x < w; x++) {
      const kiri = Math.max(0, x - radius);
      const kanan = Math.min(w - 1, x + radius);
      let m = nilai[baris + kiri];
      for (let xx = kiri + 1; xx <= kanan; xx++) {
        const v = nilai[baris + xx];
        if (lebarkan ? v > m : v < m) m = v;
      }
      tahapH[baris + x] = m;
    }
  }
  for (let y = 0; y < h; y++) {
    const atas = Math.max(0, y - radius);
    const bawahY = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      let m = tahapH[atas * w + x];
      for (let yy = atas + 1; yy <= bawahY; yy++) {
        const v = tahapH[yy * w + x];
        if (lebarkan ? v > m : v < m) m = v;
      }
      tahap[y * w + x] = m;
    }
  }
  return tahap;
}

/* Mask orang jadi alpha. Dilebarkan 2px biar rambut
   dan lengan tidak kemakan, lalu dihaluskan pelan.
   Makin tinggi kerapihan, makin rapat tepinya. */
function pakaiMaskOrang(data, mask, w, h, rapi, panel) {
  const total = w * h;
  /* Slider harus kelihatan bedanya:
     0   = mask dilebarkan 4px, ambang rendah,
           fringe masih ikut, rambut paling aman.
     50  = dilebarkan 2px, hasil standar.
     100 = mask dikikis 3px, ambang tinggi,
           fringe hilang, tepi paling rapat. */
  const geser = rapi <= 50 ? 4 - rapi * 0.04 : 2 - (rapi - 50) * 0.1;
  const radius = Math.round(Math.abs(geser));
  const lebarkan = geser >= 0;
  /* Kerapihan tinggi sekalian memutus jembatan tipis ke
     pulau background yang nempel subjek. Di bawah 70
     tidak dipakai, biar rambut tipis tetap aman. */
  const buka = rapi >= 70;
  /* Radius opening ikut ukuran foto: di kerapihan 100
     sekitar 3-4px untuk foto lebar, di 70 lebih kecil
     biar rambut tetap aman. */
  const radiusBuka = buka
    ? Math.max(
        2,
        Math.min(4, Math.round((w / 1000) * (2 + ((rapi - 70) / 30) * 2))),
      )
    : 0;
  let halus;
  if (
    bgHalusCache &&
    bgHalusCache.mask === mask &&
    bgHalusCache.w === w &&
    bgHalusCache.h === h &&
    bgHalusCache.radius === radius &&
    bgHalusCache.lebarkan === lebarkan &&
    bgHalusCache.buka === radiusBuka
  ) {
    halus = bgHalusCache.halus;
  } else {
    let dasar = mask;
    if (buka) {
      /* Opening: erode lalu dilate radius yang sama.
         Tonjolan dan jembatan sempit putus, badan subjek
         balik seperti semula, lalu pulau yang baru
         terpisah dibuang dengan batas 10%. */
      dasar = geserMask(
        geserMask(mask, w, h, radiusBuka, false),
        w,
        h,
        radiusBuka,
        true,
      );
      buangPulauKecil(dasar, w, h, panel, 0.1);
    }
    const tahap = geserMask(dasar, w, h, radius, lebarkan);

    /* Cek lagi setelah mask dilebarkan/dikikis, per panel
       kalau fotonya kolase. */
    buangPulauKecil(tahap, w, h, panel, buka ? 0.1 : 0.06);

    /* Blur gaussian kecil biar tepi tidak bergerigi. */
    const blurH = new Float32Array(total);
    halus = new Float32Array(total);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const kiri = tahap[y * w + Math.max(0, x - 1)];
        const tengah = tahap[y * w + x];
        const kanan = tahap[y * w + Math.min(w - 1, x + 1)];
        blurH[y * w + x] = (kiri + tengah * 2 + kanan) / 4;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const atas = blurH[Math.max(0, y - 1) * w + x];
        const tengah = blurH[y * w + x];
        const bawahPx = blurH[Math.min(h - 1, y + 1) * w + x];
        halus[y * w + x] = (atas + tengah * 2 + bawahPx) / 4;
      }
    }

    bgHalusCache = { mask, w, h, radius, lebarkan, buka: radiusBuka, halus };
  }
  /* Ambang ikut slider dengan rentang lebar, jadi
     beda 0 dan 100 kelihatan, bukan cuma 1 piksel. */
  const bawah = 10 + rapi * 1.8;
  const rentang = Math.max(30, 140 - rapi * 1.1);
  const gamma = 0.85 + rapi * 0.006;
  for (let p = 0; p < total; p++) {
    let a = (halus[p] - bawah) / rentang;
    if (a <= 0) {
      data[p * 4 + 3] = 0;
      continue;
    }
    if (a >= 1) continue;
    a = a * a * (3 - 2 * a);
    a = Math.pow(a, gamma);
    if (a > 0 && a < 0.95) {
      const i = p * 4;
      const abu = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      const campur = (1 - a) * 0.35;
      data[i] += (abu - data[i]) * campur;
      data[i + 1] += (abu - data[i + 1]) * campur;
      data[i + 2] += (abu - data[i + 2]) * campur;
    }
    data[p * 4 + 3] = Math.round(a * data[p * 4 + 3]);
  }
}

const bgTool = imageTool("bg", async ({ img }) => {
  const proses = ++bgProses;
  const [w, h] = cappedSize(img, 1600);
  const cv = $("cv-bg");
  const info = $("bg-info");
  const dl = $("dl-bg");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  drawScaled(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, w, h);
  const asli = ctx.getImageData(0, 0, w, h);
  const rapi = +$("bg-tol").value;
  dl.disabled = true;
  info.textContent = "Memproses...";
  try {
    if (
      !bgMaskCache ||
      bgMaskCache.img !== img ||
      (bgMaskCache.gagal && (bgMaskCache.percobaan || 0) < 3)
    ) {
      /* Geser slider pas model masih jalan tidak boleh
         menjalankan segmentasi panel berulang-ulang. */
      if (!bgMaskPromise || bgMaskPromise.img !== img) {
        const janji = { img, promise: null };
        janji.promise = ambilMaskFoto(cv, asli, w, h)
          .then(({ mask, panel }) => {
            if (bgMaskPromise === janji)
              bgMaskCache = { img, mask, panel, w, h };
            return mask;
          })
          .catch((e) => {
            if (bgMaskPromise === janji)
              bgMaskCache = {
                img,
                gagal: true,
                percobaan:
                  bgMaskCache && bgMaskCache.img === img
                    ? (bgMaskCache.percobaan || 0) + 1
                    : 1,
              };
            throw e;
          })
          .finally(() => {
            if (bgMaskPromise === janji) bgMaskPromise = null;
          });
        bgMaskPromise = janji;
      }
      await bgMaskPromise.promise;
      if (proses !== bgProses) return;
    }
    if (bgMaskCache.gagal) throw new Error("mask nggak masuk akal");
    const data = new ImageData(new Uint8ClampedArray(asli.data), w, h);
    try {
      pakaiMaskOrang(
        data.data,
        bgMaskCache.mask,
        w,
        h,
        rapi,
        bgMaskCache.panel,
      );
    } catch (e) {
      /* Mask-nya sudah dapat, jangan sampai background
         balik utuh cuma karena tahap kerapihan error.
         Pakai mask apa adanya. */
      for (let p = 0; p < w * h; p++)
        data.data[p * 4 + 3] = bgMaskCache.mask[p] > 128 ? 255 : 0;
    }
    if (proses !== bgProses) return;
    ctx.putImageData(data, 0, 0);
  } catch (e) {
    if (proses !== bgProses) return;
    /* Cara lama, buat background polos. */
    if (!bgMaskCache || bgMaskCache.img !== img)
      bgMaskCache = { img, gagal: true };
    const data = new ImageData(new Uint8ClampedArray(asli.data), w, h);
    hapusBackground(data.data, w, h, 25 + rapi);
    ctx.putImageData(data, 0, 0);
  } finally {
    if (proses === bgProses) {
      info.textContent =
        "Background dihapus otomatis. Hasil paling bagus kalau background-nya polos.";
      dl.disabled = false;
    }
  }
});

let bgTimer;
$("bg-tol").addEventListener("input", (e) => {
  $("bg-tol-val").textContent = e.target.value;
  clearTimeout(bgTimer);
  bgTimer = setTimeout(() => bgTool.redraw(), 80);
});
$("dl-bg").addEventListener("click", () =>
  downloadCanvas($("cv-bg"), "tanpa-background.png"),
);

/* ================= 4. Kompres foto ================= */
const kompresTool = imageTool("kompres", ({ img, file }) => {
  const scale = +$("kompres-scale").value / 100;
  const w = Math.max(1, Math.round(img.naturalWidth * scale)),
    h = Math.max(1, Math.round(img.naturalHeight * scale));
  const cv = $("cv-kompres");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  drawScaled(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, w, h);
  updateKompresInfo(file);
});
let kompresTimer;
function updateKompresInfo(file) {
  const cv = $("cv-kompres");
  if (!cv.width || !kompresTool.state.img) return;
  clearTimeout(kompresTimer);
  kompresTimer = setTimeout(() => {
    cv.toBlob(
      (blob) => {
        if (!blob) return;
        const awal = file ? file.size : 0;
        const hemat =
          awal > 0
            ? " (hemat " +
              Math.max(0, Math.round((1 - blob.size / awal) * 100)) +
              "%)"
            : "";
        /* Preview diganti hasil encode beneran, jadi beda
           kualitas 10 dan 100 kelihatan di gambar, bukan
           cuma angka ukuran file. */
        const url = URL.createObjectURL(blob);
        const pratinjau = new Image();
        pratinjau.onload = () => {
          const pctx = cv.getContext("2d");
          pctx.fillStyle = "#fff";
          pctx.fillRect(0, 0, cv.width, cv.height);
          pctx.drawImage(pratinjau, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
        };
        pratinjau.src = url;
        $("info-kompres").textContent =
          "Ukuran awal " +
          fmtKB(awal) +
          " jadi sekitar " +
          fmtKB(blob.size) +
          hemat +
          ", dimensi " +
          cv.width +
          "x" +
          cv.height +
          ".";
      },
      $("kompres-fmt").value,
      +$("kompres-q").value / 100,
    );
  }, 150);
}
$("kompres-q").addEventListener("input", (e) => {
  $("kompres-q-val").textContent = e.target.value;
  /* Gambar ulang dari foto asli dulu, biar preview hasil
     encode tidak terkompres berulang-ulang. */
  kompresTool.redraw();
});
$("kompres-fmt").addEventListener("change", () => kompresTool.redraw());
$("kompres-scale").addEventListener("change", () => kompresTool.redraw());
$("dl-kompres").addEventListener("click", () => {
  const type = $("kompres-fmt").value;
  downloadCanvas(
    $("cv-kompres"),
    "kompres-fatzz." + extOf(type),
    type,
    +$("kompres-q").value / 100,
  );
});

/* ================= 5. Konverter format ================= */
const konverterTool = imageTool("konverter", ({ img }) => {
  const cv = $("cv-konverter");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  if ($("konverter-fmt").value === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  ctx.drawImage(img, 0, 0);
  const fmt = extOf($("konverter-fmt").value).toUpperCase();
  $("info-konverter").textContent =
    "Ukuran foto " +
    img.naturalWidth +
    "x" +
    img.naturalHeight +
    ", diubah ke " +
    fmt +
    "…";
  cv.toBlob(
    (blob) => {
      if (blob)
        $("info-konverter").textContent =
          "Ukuran foto " +
          img.naturalWidth +
          "x" +
          img.naturalHeight +
          ", diubah ke " +
          fmt +
          " sekitar " +
          fmtKB(blob.size) +
          ".";
    },
    $("konverter-fmt").value,
    0.92,
  );
});
$("konverter-fmt").addEventListener("change", () => konverterTool.redraw());
$("dl-konverter").addEventListener("click", () => {
  const type = $("konverter-fmt").value;
  downloadCanvas(
    $("cv-konverter"),
    "konversi-fatzz." + extOf(type),
    type,
    0.92,
  );
});

/* ================= 6. Resize sosmed ================= */
const resizeTool = imageTool("resize", ({ img }) => {
  let w, h;
  if ($("resize-preset").value === "custom") {
    w = Math.min(8000, Math.max(16, +$("resize-w").value || 1080));
    h = Math.min(8000, Math.max(16, +$("resize-h").value || 1080));
  } else [w, h] = $("resize-preset").value.split("x").map(Number);
  const cv = $("cv-resize");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  if (segValue("resize-mode") === "crop") {
    drawCoverSmooth(ctx, img, 0, 0, w, h);
  } else {
    /* Pinggiran blur: kecilkan dulu lalu perbesar + blur,
       hasilnya jauh lebih smooth daripada blur langsung. */
    const kecil = makeCanvas(96, Math.max(1, Math.round((96 * h) / w)));
    drawCoverSmooth(
      kecil.getContext("2d"),
      img,
      0,
      0,
      kecil.width,
      kecil.height,
    );
    ctx.save();
    ctx.filter = "blur(24px) brightness(.82) saturate(1.1)";
    smoothCtx(ctx);
    ctx.drawImage(kecil, -48, -48, w + 96, h + 96);
    ctx.restore();
    const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = Math.round(img.naturalWidth * s),
      dh = Math.round(img.naturalHeight * s);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 24;
    drawScaled(
      ctx,
      img,
      0,
      0,
      img.naturalWidth,
      img.naturalHeight,
      Math.round((w - dw) / 2),
      Math.round((h - dh) / 2),
      dw,
      dh,
    );
    ctx.restore();
  }
  $("info-resize").textContent = "Hasil " + w + "x" + h + " px.";
});
$("resize-preset").addEventListener("change", (e) => {
  $("resize-custom").style.display =
    e.target.value === "custom" ? "flex" : "none";
  resizeTool.redraw();
});
["resize-w", "resize-h"].forEach((id) =>
  $(id).addEventListener("input", () => resizeTool.redraw()),
);
setupSeg("resize-mode", () => resizeTool.redraw());
$("dl-resize").addEventListener("click", () =>
  downloadCanvas($("cv-resize"), "resize-fatzz.jpg", "image/jpeg", 0.92),
);

/* ================= 7. Fancy fonts ================= */
function mapRange(text, upper, lower, digit) {
  return [...text]
    .map((ch) => {
      if (ch >= "A" && ch <= "Z" && upper)
        return String.fromCodePoint(upper + ch.charCodeAt(0) - 65);
      if (ch >= "a" && ch <= "z" && lower)
        return String.fromCodePoint(lower + ch.charCodeAt(0) - 97);
      if (ch >= "0" && ch <= "9" && digit)
        return String.fromCodePoint(digit + ch.charCodeAt(0) - 48);
      return ch;
    })
    .join("");
}
function mapTable(text, table) {
  return [...text]
    .map((ch) => table[ch] || table[ch.toLowerCase()] || ch)
    .join("");
}
const FONT_STYLES = [
  ["Bold", (t) => mapRange(t, 0x1d400, 0x1d41a, 0x1d7ce)],
  ["Italic", (t) => mapRange(t, 0x1d434, 0x1d44e, null).replace(/ℎ/g, "h")],
  ["Bold Italic", (t) => mapRange(t, 0x1d468, 0x1d482, null)],
  ["Sans", (t) => mapRange(t, 0x1d5a0, 0x1d5ba, 0x1d7e2)],
  ["Sans Bold", (t) => mapRange(t, 0x1d5d4, 0x1d5ee, 0x1d7ec)],
  ["Sans Italic", (t) => mapRange(t, 0x1d608, 0x1d622, null)],
  ["Monospace", (t) => mapRange(t, 0x1d670, 0x1d68a, 0x1d7f6)],
  [
    "Double",
    (t) =>
      mapRange(t, 0x1d538, 0x1d552, 0x1d7d8)
        .replace(/ℂ/g, "C")
        .replace(/ℍ/g, "H")
        .replace(/ℕ/g, "N")
        .replace(/ℙ/g, "P")
        .replace(/ℚ/g, "Q")
        .replace(/ℝ/g, "R")
        .replace(/ℤ/g, "Z"),
  ],
  ["Script", (t) => mapRange(t, 0x1d49c, 0x1d4b6, null)],
  ["Script Bold", (t) => mapRange(t, 0x1d4d0, 0x1d4ea, null)],
  ["Fraktur", (t) => mapRange(t, 0x1d504, 0x1d51e, null)],
  ["Fraktur Bold", (t) => mapRange(t, 0x1d56c, 0x1d586, null)],
  [
    "Lingkaran",
    (t) =>
      mapTable(
        t,
        Object.fromEntries(
          [..."abcdefghijklmnopqrstuvwxyz"].map((c, i) => [
            c,
            String.fromCodePoint(0x24d0 + i),
          ]),
        ),
      ),
  ],
  [
    "Kotak",
    (t) =>
      mapTable(
        t,
        Object.fromEntries(
          [..."abcdefghijklmnopqrstuvwxyz"].map((c, i) => [
            c,
            String.fromCodePoint(0x1f130 + i),
          ]),
        ),
      ),
  ],
  [
    "Small Caps",
    (t) =>
      mapTable(t, {
        a: "ᴀ",
        b: "ʙ",
        c: "ᴄ",
        d: "ᴅ",
        e: "ᴇ",
        f: "ꜰ",
        g: "ɢ",
        h: "ʜ",
        i: "ɪ",
        j: "ᴊ",
        k: "ᴋ",
        l: "ʟ",
        m: "ᴍ",
        n: "ɴ",
        o: "ᴏ",
        p: "ᴘ",
        q: "ǫ",
        r: "ʀ",
        s: "ꜱ",
        t: "ᴛ",
        u: "ᴜ",
        v: "ᴠ",
        w: "ᴡ",
        x: "x",
        y: "ʏ",
        z: "ᴢ",
      }),
  ],
  [
    "Terbalik",
    (t) =>
      mapTable(t, {
        a: "ɐ",
        b: "q",
        c: "ɔ",
        d: "p",
        e: "ǝ",
        f: "ɟ",
        g: "ƃ",
        h: "ɥ",
        i: "ᴉ",
        j: "ɾ",
        k: "ʞ",
        l: "l",
        m: "ɯ",
        n: "u",
        o: "o",
        p: "d",
        q: "b",
        r: "ɹ",
        s: "s",
        t: "ʇ",
        u: "n",
        v: "ʌ",
        w: "ʍ",
        x: "x",
        y: "ʎ",
        z: "z",
        " ": " ",
      })
        .split("")
        .reverse()
        .join(""),
  ],
  ["Spasi Lebar", (t) => [...t].join(" ")],
  ["Garis Bawah", (t) => [...t].map((c) => (c === " " ? c : c + "̲")).join("")],
  ["Coret", (t) => [...t].map((c) => (c === " " ? c : c + "̶")).join("")],
  ["Bintang", (t) => "★ " + t + " ★"],
  ["Hati", (t) => "♡ " + t + " ♡"],
  ["Kurung Aesthetic", (t) => "『 " + t + " 』"],
];
function renderFonts() {
  const text = $("fonts-input").value || "fatzz";
  $("fonts-list").innerHTML = "";
  FONT_STYLES.forEach(([name, fn]) => {
    const out = fn(text);
    const div = document.createElement("div");
    div.className = "font-item";
    div.innerHTML = "<small></small><span></span>";
    div.querySelector("small").textContent = name;
    div.querySelector("span").textContent = out;
    div.addEventListener("click", () => copyText(out));
    $("fonts-list").appendChild(div);
  });
}
$("fonts-input").addEventListener("input", renderFonts);
renderFonts();

/* ================= 8. Stiker WA ================= */
const stikerTool = imageTool("stiker", ({ img }) => {
  /* Render 2x (1024) lalu turunkan halus ke 512: border dan
     sudut melengkung jadi anti-aliased, nggak bergerigi. */
  const big = makeCanvas(1024, 1024),
    bctx = big.getContext("2d");
  const border = $("stiker-border").checked;
  const pad = border ? 36 : 0;
  bctx.save();
  rr(bctx, pad, pad, 1024 - pad * 2, 1024 - pad * 2, border ? 84 : 0);
  bctx.clip();
  drawCoverSmooth(bctx, img, pad, pad, 1024 - pad * 2, 1024 - pad * 2);
  bctx.restore();
  if (border) {
    bctx.strokeStyle = "#ffffff";
    bctx.lineWidth = 36;
    rr(bctx, 18, 18, 988, 988, 96);
    bctx.stroke();
  }
  const cv = $("cv-stiker");
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, 512, 512);
  drawScaled(ctx, big, 0, 0, 1024, 1024, 0, 0, 512, 512);
});
$("stiker-border").addEventListener("change", () => stikerTool.redraw());
$("dl-stiker").addEventListener("click", () => {
  const type = $("stiker-fmt").value;
  downloadCanvas($("cv-stiker"), "stiker-fatzz." + extOf(type), type, 0.92);
});

/* ================= 9. Crop foto ================= */
const cropTool = imageTool("crop", ({ img }) => {
  const ratio = segValue("crop-ratio"),
    zoom = +$("crop-zoom").value / 100;
  let rw, rh;
  if (ratio === "bebas") {
    rw = img.naturalWidth;
    rh = img.naturalHeight;
  } else {
    const [a, b] = ratio.split(":").map(Number);
    rw = a;
    rh = b;
  }
  const target = rw / rh,
    src = img.naturalWidth / img.naturalHeight;
  let cw, ch;
  if (src > target) {
    ch = img.naturalHeight;
    cw = ch * target;
  } else {
    cw = img.naturalWidth;
    ch = cw / target;
  }
  cw /= zoom;
  ch /= zoom;
  const sx = (img.naturalWidth - cw) / 2,
    sy = (img.naturalHeight - ch) / 2;
  const cv = $("cv-crop");
  const outScale = Math.min(1, 2560 / Math.max(cw, ch));
  cv.width = Math.max(1, Math.round(cw * outScale));
  cv.height = Math.max(1, Math.round(ch * outScale));
  drawScaled(
    cv.getContext("2d"),
    img,
    sx,
    sy,
    cw,
    ch,
    0,
    0,
    cv.width,
    cv.height,
  );
  $("info-crop").textContent =
    "Hasil crop " + cv.width + "x" + cv.height + " px.";
});
setupSeg("crop-ratio", () => cropTool.redraw());
$("crop-zoom").addEventListener("input", (e) => {
  $("crop-zoom-val").textContent = e.target.value;
  cropTool.redraw();
});
$("dl-crop").addEventListener("click", () =>
  downloadCanvas($("cv-crop"), "crop-fatzz.png"),
);

/* ================= 10. Filter foto ================= */
const filterTool = imageTool("filter", ({ img }) => {
  const kind = segValue("filter-kind");
  const [w, h] = cappedSize(img, 2048);
  const cv = $("cv-filter");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  const filters = {
    none: "none",
    grayscale: "grayscale(1) contrast(1.05)",
    sepia: "sepia(.9) contrast(1.03)",
    vintage: "sepia(.5) contrast(1.12) brightness(1.06) saturate(.75)",
    blur: "blur(" + Math.max(3, Math.round(w / 220)) + "px)",
    invert: "invert(1)",
  };
  if (kind === "pixelate") {
    const px = Math.max(8, Math.round(w / 72));
    const small = makeCanvas(Math.ceil(w / px), Math.ceil(h / px));
    drawScaled(
      small.getContext("2d"),
      img,
      0,
      0,
      img.naturalWidth,
      img.naturalHeight,
      0,
      0,
      small.width,
      small.height,
    );
    /* Pixelate memang sengaja kotak-kotak, tanpa smoothing. */
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, w, h);
  } else {
    ctx.filter = filters[kind] || "none";
    drawScaled(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, w, h);
    ctx.filter = "none";
  }
});
setupSeg("filter-kind", () => filterTool.redraw());
$("dl-filter").addEventListener("click", () =>
  downloadCanvas($("cv-filter"), "filter-fatzz.png"),
);

/* ================= 11. Atur cahaya ================= */
const cahayaTool = imageTool("cahaya", ({ img }) => {
  const [w, h] = cappedSize(img, 2048);
  const cv = $("cv-cahaya");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.filter =
    "brightness(" +
    $("cahaya-b").value +
    "%) contrast(" +
    $("cahaya-c").value +
    "%) saturate(" +
    $("cahaya-s").value +
    "%)";
  drawScaled(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, w, h);
  ctx.filter = "none";
  const sh = +$("cahaya-sh").value;
  /* Ketajaman pakai unsharp mask halus, bukan kernel kasar. */
  if (sh > 0) unsharpMask(cv, (sh / 100) * 2.4, 2);
});
let cahayaTimer;
function cahayaRedraw() {
  clearTimeout(cahayaTimer);
  cahayaTimer = setTimeout(() => cahayaTool.redraw(), 60);
}
[
  ["cahaya-b", "cahaya-b-val"],
  ["cahaya-c", "cahaya-c-val"],
  ["cahaya-s", "cahaya-s-val"],
  ["cahaya-sh", "cahaya-sh-val"],
].forEach(([id, val]) => {
  $(id).addEventListener("input", (e) => {
    $(val).textContent = e.target.value;
    cahayaRedraw();
  });
});
$("cahaya-reset").addEventListener("click", () => {
  $("cahaya-b").value = 100;
  $("cahaya-c").value = 100;
  $("cahaya-s").value = 100;
  $("cahaya-sh").value = 0;
  $("cahaya-b-val").textContent = 100;
  $("cahaya-c-val").textContent = 100;
  $("cahaya-s-val").textContent = 100;
  $("cahaya-sh-val").textContent = 0;
  cahayaTool.redraw();
});
$("dl-cahaya").addEventListener("click", () =>
  downloadCanvas($("cv-cahaya"), "cahaya-fatzz.png"),
);

/* ================= 12. Tambah teks / watermark ================= */
const teksTool = imageTool("teks", ({ img }) => {
  const [w, h] = cappedSize(img, 2560);
  const cv = $("cv-teks");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  drawScaled(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, w, h);
  const text = $("teks-text").value;
  if (!text) return;
  let fs = Math.max(14, (w * +$("teks-size").value) / 100);
  const setFont = () => {
    ctx.font =
      "700 " +
      fs +
      "px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  };
  setFont();
  /* Teks panjang otomatis mengecil biar nggak keluar foto. */
  while (ctx.measureText(text).width > w * 0.92 && fs > 12) {
    fs *= 0.92;
    setFont();
  }
  ctx.globalAlpha = +$("teks-op").value / 100;
  ctx.fillStyle = $("teks-color").value;
  ctx.shadowColor = "rgba(0,0,0,.45)";
  ctx.shadowBlur = fs * 0.16;
  ctx.shadowOffsetY = fs * 0.04;
  const tw = ctx.measureText(text).width,
    pad = fs * 0.7,
    pos = $("teks-pos").value;
  let x, y;
  if (pos === "br") {
    x = w - tw - pad;
    y = h - pad;
  } else if (pos === "bl") {
    x = pad;
    y = h - pad;
  } else if (pos === "tr") {
    x = w - tw - pad;
    y = pad + fs;
  } else if (pos === "tl") {
    x = pad;
    y = pad + fs;
  } else {
    x = (w - tw) / 2;
    y = h / 2 + fs / 3;
  }
  ctx.textBaseline = "alphabetic";
  /* Outline tipis gelap biar teks tetap kebaca di foto terang. */
  ctx.lineWidth = Math.max(1, fs * 0.045);
  ctx.strokeStyle = "rgba(0,0,0,.35)";
  ctx.lineJoin = "round";
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
});
["teks-text", "teks-color"].forEach((id) =>
  $(id).addEventListener("input", () => teksTool.redraw()),
);
$("teks-pos").addEventListener("change", () => teksTool.redraw());
$("teks-size").addEventListener("input", (e) => {
  $("teks-size-val").textContent = e.target.value;
  teksTool.redraw();
});
$("teks-op").addEventListener("input", (e) => {
  $("teks-op-val").textContent = e.target.value;
  teksTool.redraw();
});
$("dl-teks").addEventListener("click", () =>
  downloadCanvas($("cv-teks"), "teks-fatzz.png"),
);

/* ================= 13. Kolase foto (2-8 foto) ================= */
const kolaseState = { imgs: [], dipilih: 0 };
function renderKolase() {
  const imgs = kolaseState.imgs;
  if (imgs.length < 2) return;
  const layout = segValue("kolase-layout"),
    gap = 12;
  const cv = $("cv-kolase"),
    ctx = cv.getContext("2d");
  const n = imgs.length;
  /* Tentukan jumlah kolom per baris.
     Grid otomatis: 2 foto menyamping, 3-4 jadi 2 kolom,
     5-6 jadi 3 kolom x 2 baris, 7-8 jadi 3 kolom x 3 baris.
     Baris yang isinya lebih sedikit dibuat lebih lebar
     biar nggak ada kotak kosong. */
  let perBaris;
  if (layout === "h") {
    perBaris = [n];
  } else if (layout === "v") {
    perBaris = imgs.map(() => 1);
  } else {
    const cols = n <= 2 ? n : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    perBaris = [];
    let sisa = n;
    for (let r = 0; r < rows; r++) {
      const isi = Math.ceil(sisa / (rows - r));
      perBaris.push(isi);
      sisa -= isi;
    }
  }
  const rows = perBaris.length;
  const maxCols = Math.max(...perBaris);
  if (layout === "h") {
    cv.width = 1600;
    cv.height = (n <= 4 ? 900 : 700) + gap * 2;
  } else if (layout === "v") {
    cv.width = 924;
    cv.height = 1600;
  } else {
    cv.width = 1200;
    const cell = Math.floor((1200 - gap * (maxCols + 1)) / maxCols);
    cv.height = gap * (rows + 1) + cell * rows;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  const cellH = Math.floor((cv.height - gap * (rows + 1)) / rows);
  let idx = 0;
  perBaris.forEach((isi, r) => {
    const cellW = Math.floor((cv.width - gap * (isi + 1)) / isi);
    for (let c = 0; c < isi; c++) {
      const img = imgs[idx++];
      const cx = gap + c * (cellW + gap),
        cy = gap + r * (cellH + gap);
      ctx.save();
      rr(ctx, cx, cy, cellW, cellH, 16);
      ctx.clip();
      drawCoverSmooth(ctx, img, cx, cy, cellW, cellH);
      ctx.restore();
    }
  });
  $("dl-kolase").disabled = false;
  $("info-kolase").textContent =
    n +
    " foto digabung" +
    (kolaseState.dipilih > 8 ? " (maksimal 8, sisanya nggak dipakai)" : "") +
    ". Pilih lagi buat ganti.";
}
setupDrop("kolase", async (files) => {
  try {
    if (files.length < 2) {
      toast("Pilih minimal 2 foto buat kolase.");
      return;
    }
    kolaseState.dipilih = files.length;
    kolaseState.imgs = await Promise.all(files.slice(0, 8).map(loadImage));
    renderKolase();
  } catch (e) {
    toast(e.message);
  }
});
setupSeg("kolase-layout", renderKolase);
$("dl-kolase").addEventListener("click", () =>
  downloadCanvas($("cv-kolase"), "kolase-fatzz.png"),
);

/* ================= 14. Palet warna ================= */
imageTool("palet", ({ img }) => {
  const cv = $("cv-palet");
  const [w, h] = cappedSize(img, 640);
  cv.width = w;
  cv.height = h;
  drawScaled(
    cv.getContext("2d"),
    img,
    0,
    0,
    img.naturalWidth,
    img.naturalHeight,
    0,
    0,
    w,
    h,
  );
  const small = makeCanvas(
    96,
    Math.max(1, Math.round((96 * img.naturalHeight) / img.naturalWidth)),
  );
  drawScaled(
    small.getContext("2d"),
    img,
    0,
    0,
    img.naturalWidth,
    img.naturalHeight,
    0,
    0,
    small.width,
    small.height,
  );
  const d = small
    .getContext("2d")
    .getImageData(0, 0, small.width, small.height).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue; /* lewati piksel transparan */
    const r = d[i] & 0xf0,
      g = d[i + 1] & 0xf0,
      b = d[i + 2] & 0xf0;
    const key = r + "," + g + "," + b;
    const cur = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    cur.r += d[i];
    cur.g += d[i + 1];
    cur.b += d[i + 2];
    cur.n++;
    buckets.set(key, cur);
  }
  /* Ambil 8 warna dominan yang saling beda, biar nggak
     isinya 8 variasi warna yang nyaris sama. */
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
  const top = [];
  for (const c of sorted) {
    const r = c.r / c.n,
      g = c.g / c.n,
      b = c.b / c.n;
    const mirip = top.some(
      (t) =>
        Math.sqrt(
          (r - t.r / t.n) ** 2 + (g - t.g / t.n) ** 2 + (b - t.b / t.n) ** 2,
        ) < 42,
    );
    if (!mirip) top.push(c);
    if (top.length >= 8) break;
  }
  const list = $("palet-list");
  list.innerHTML = "";
  top.forEach((c) => {
    const hex =
      "#" +
      [c.r / c.n, c.g / c.n, c.b / c.n]
        .map((v) => Math.round(v).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
    const div = document.createElement("div");
    div.className = "swatch";
    div.innerHTML = "<i></i><span></span>";
    div.querySelector("i").style.background = hex;
    div.querySelector("span").textContent = hex;
    div.addEventListener("click", () => copyText(hex));
    list.appendChild(div);
  });
});

/* ================= 15. QR Code (encoder lokal) ================= */
const QR_TABLE = {
  /* versi: [total codeword, EC per blok, [[jumlah blok, data per blok]]] level M */
  1: [26, 10, [[1, 16]]],
  2: [44, 16, [[1, 28]]],
  3: [70, 26, [[1, 44]]],
  4: [100, 18, [[2, 32]]],
  5: [134, 24, [[2, 43]]],
  6: [172, 16, [[4, 27]]],
  7: [196, 18, [[4, 31]]],
  8: [
    242,
    22,
    [
      [2, 38],
      [2, 39],
    ],
  ],
  9: [
    292,
    22,
    [
      [3, 36],
      [2, 37],
    ],
  ],
  10: [
    346,
    26,
    [
      [4, 43],
      [1, 44],
    ],
  ],
};
const QR_ALIGN = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};
const GF_EXP = new Array(512),
  GF_LOG = new Array(256);
(function () {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
function gfMul(a, b) {
  return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
}
function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], GF_EXP[i]);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly; /* koefisien pangkat rendah ke tinggi, tanpa suku tertinggi */
}
function rsRemainder(data, deg) {
  const gen = rsGenerator(deg);
  const res = new Array(deg).fill(0);
  data.forEach((byte) => {
    const factor = byte ^ res.shift();
    res.push(0);
    for (let i = 0; i < deg; i++) res[i] ^= gfMul(gen[deg - 1 - i], factor);
  });
  return res;
}
function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0,
    dataCw = 0;
  for (let v = 1; v <= 10; v++) {
    const total = QR_TABLE[v][2].reduce((s, [n, d]) => s + n * d, 0);
    const lenBits = v < 10 ? 8 : 16;
    if (4 + lenBits + bytes.length * 8 <= total * 8) {
      version = v;
      dataCw = total;
      break;
    }
  }
  if (!version)
    throw new Error("Teks kepanjangan, maksimal sekitar 213 karakter");
  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => push(b, 8));
  const cap = dataCw * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const pads = [0xec, 0x11];
  let pi = 0;
  while (bits.length < cap) {
    push(pads[pi++ % 2], 8);
  }
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  /* bagi blok + EC */
  const ecLen = QR_TABLE[version][1],
    blocks = [];
  let offset = 0;
  QR_TABLE[version][2].forEach(([count, per]) => {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + per);
      offset += per;
      blocks.push({ data: block, ec: rsRemainder(block, ecLen) });
    }
  });
  const finalBits = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++)
    blocks.forEach((b) => {
      if (i < b.data.length)
        for (let j = 7; j >= 0; j--) finalBits.push((b.data[i] >>> j) & 1);
    });
  for (let i = 0; i < ecLen; i++)
    blocks.forEach((b) => {
      for (let j = 7; j >= 0; j--) finalBits.push((b.ec[i] >>> j) & 1);
    });
  const remainder = version >= 2 && version <= 6 ? 7 : 0;
  for (let i = 0; i < remainder; i++) finalBits.push(0);
  /* matriks */
  const size = 17 + 4 * version;
  const mod = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (x, y, v) => {
    if (x >= 0 && x < size && y >= 0 && y < size) mod[y][x] = v;
  };
  function finder(cx, cy) {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4 ? 1 : 0);
      }
  }
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0 ? 1 : 0);
    set(6, i, i % 2 === 0 ? 1 : 0);
  }
  const aligns = QR_ALIGN[version];
  aligns.forEach((cy, iy) =>
    aligns.forEach((cx, ix) => {
      const last = aligns.length - 1;
      if (
        (ix === 0 && iy === 0) ||
        (ix === last && iy === 0) ||
        (ix === 0 && iy === last)
      )
        return;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          set(
            cx + dx,
            cy + dy,
            Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0,
          );
    }),
  );
  /* cadangkan area format */
  for (let i = 0; i < 9; i++) {
    if (mod[8][i] === null) mod[8][i] = 0;
    if (mod[i][8] === null) mod[i][8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (mod[8][size - 1 - i] === null) mod[8][size - 1 - i] = 0;
    if (mod[size - 1 - i][8] === null) mod[size - 1 - i][8] = 0;
  }
  mod[size - 8][8] = 1; /* dark module */
  if (version >= 7) {
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        mod[i][size - 11 + j] = 0;
        mod[size - 11 + j][i] = 0;
      }
  }
  /* isi data zigzag, mask 0 */
  let idx = 0,
    up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let n = 0; n < size; n++) {
      const row = up ? size - 1 - n : n;
      for (let k = 0; k < 2; k++) {
        const x = col - k;
        if (mod[row][x] === null) {
          let bit = idx < finalBits.length ? finalBits[idx++] : 0;
          if ((row + x) % 2 === 0) bit ^= 1;
          mod[row][x] = bit;
        }
      }
    }
    up = !up;
  }
  /* format info: EC level M = 00, mask = 000 */
  let fmtData = 0b00000,
    rem = fmtData;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) & 1 ? 0x537 : 0);
  const fmt = ((fmtData << 10) | rem) ^ 0x5412;
  const fmtBit = (i) => (fmt >>> i) & 1;
  const fmtCoords = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  fmtCoords.forEach(([x, y], i) => {
    mod[y][x] = fmtBit(i);
  });
  for (let i = 0; i < 7; i++) mod[8][size - 7 + i] = fmtBit(6 - i);
  for (let i = 0; i < 7; i++) mod[size - 7 + i][8] = fmtBit(8 + i);
  mod[size - 8][8] = 1;
  /* version info */
  if (version >= 7) {
    let vrem = version;
    for (let i = 0; i < 12; i++)
      vrem = (vrem << 1) ^ ((vrem >>> 11) & 1 ? 0x1f25 : 0);
    const vinfo = (version << 12) | vrem;
    for (let i = 0; i < 18; i++) {
      const bit = (vinfo >>> i) & 1;
      mod[Math.floor(i / 3)][size - 11 + (i % 3)] = bit;
      mod[size - 11 + (i % 3)][Math.floor(i / 3)] = bit;
    }
  }
  return mod;
}
function renderQR() {
  const text = $("qr-input").value.trim();
  const cv = $("cv-qr"),
    ctx = cv.getContext("2d");
  if (!text) {
    ctx.clearRect(0, 0, cv.width, cv.height);
    $("info-qr").textContent = "Tulis teks atau link dulu.";
    return;
  }
  try {
    const mod = qrMatrix(text),
      size = mod.length,
      quiet = 4;
    const px = 512,
      cell = px / (size + quiet * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = "#111111";
    mod.forEach((row, y) =>
      row.forEach((v, x) => {
        if (v)
          ctx.fillRect(
            Math.floor((x + quiet) * cell),
            Math.floor((y + quiet) * cell),
            Math.ceil(cell),
            Math.ceil(cell),
          );
      }),
    );
    $("info-qr").textContent =
      "QR siap, versi " +
      (size - 17) / 4 +
      ". Scan pakai kamera HP buat mastiin.";
  } catch (e) {
    $("info-qr").textContent = e.message;
  }
}
$("qr-input").addEventListener("input", renderQR);
renderQR();
$("dl-qr").addEventListener("click", () => {
  const text = $("qr-input").value.trim();
  if (!text) {
    toast("Tulis teks atau link dulu");
    return;
  }
  try {
    const mod = qrMatrix(text),
      size = mod.length,
      quiet = 4,
      out = +$("qr-size").value;
    const c = makeCanvas(out, out),
      ctx = c.getContext("2d"),
      cell = out / (size + quiet * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out, out);
    ctx.fillStyle = "#111111";
    mod.forEach((row, y) =>
      row.forEach((v, x) => {
        if (v)
          ctx.fillRect(
            Math.floor((x + quiet) * cell),
            Math.floor((y + quiet) * cell),
            Math.ceil(cell),
            Math.ceil(cell),
          );
      }),
    );
    downloadCanvas(c, "qr-fatzz.png");
  } catch (e) {
    toast(e.message);
  }
});

/* buka tool pertama secara default */
openTool("iqc", false);
