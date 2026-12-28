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
    if (state.img) render(state);
  }
  setupDrop(id, async (files) => {
    try {
      state.img = await loadImage(files[0]);
      state.file = files[0];
      redraw();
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
  const gap = 14 * s;
  const totalH = pillH + gap + bubbleH + gap + menuH;
  let y = Math.max(86 * s, (H - totalH) / 2 + 18 * s);
  const x = 26 * s;
  const panelBg = dark ? "rgba(38,48,54,.97)" : "rgba(255,255,255,.97)";
  const panelFg = dark ? "#e9edef" : "#111b21";
  const shadow = () => {
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 18 * s;
    ctx.shadowOffsetY = 6 * s;
  };

  /* --- pill reaksi emoji --- */
  ctx.save();
  shadow();
  ctx.fillStyle = panelBg;
  rr(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.restore();
  const emojis = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
  ctx.font =
    27 * s +
    "px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";
  ctx.textAlign = "center";
  emojis.forEach((e, i) => {
    ctx.fillText(e, x + (pillW * (i + 0.5)) / 7, y + pillH / 2 + 1 * s);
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
const hdTool = imageTool("hd", ({ img }) => {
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
  const actx = after.getContext("2d");
  actx.imageSmoothingEnabled = true;
  actx.imageSmoothingQuality = "high";
  actx.drawImage(img, 0, 0, w, h);
  sharpen(after, 0.55);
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
    ". Geser slider buat bandingin sebelum/sesudah.";
  updateBA();
});
function updateBA() {
  const wrap = $("ba-hd"),
    before = $("ba-hd-before"),
    pct = +$("hd-slider").value;
  before.style.width = pct + "%";
  const bc = $("cv-hd-before");
  bc.style.width = wrap.clientWidth + "px";
  bc.style.height = "auto";
}
$("hd-slider").addEventListener("input", updateBA);
window.addEventListener("resize", updateBA);
$("dl-hd").addEventListener("click", () =>
  downloadCanvas($("cv-hd-after"), "hd-fatzz.png"),
);

/* ================= 3. Hapus background ================= */
const bgTool = imageTool("bg", ({ img }) => {
  const max = 1600,
    scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale),
    h = Math.round(img.naturalHeight * scale);
  const cv = $("cv-bg");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h),
    d = data.data;
  /* warna background: rata-rata 4 pojok */
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  [
    [2, 2],
    [w - 3, 2],
    [2, h - 3],
    [w - 3, h - 3],
  ].forEach(([x, y]) => {
    for (let dy = 0; dy < 4; dy++)
      for (let dx = 0; dx < 4; dx++) {
        const i = ((y + dy) * w + (x + dx)) * 4;
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        n++;
      }
  });
  r /= n;
  g /= n;
  b /= n;
  const tol = +$("bg-tol").value,
    feather = 28;
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.sqrt(
      (d[i] - r) ** 2 + (d[i + 1] - g) ** 2 + (d[i + 2] - b) ** 2,
    );
    if (dist < tol) d[i + 3] = 0;
    else if (dist < tol + feather)
      d[i + 3] = Math.round((255 * (dist - tol)) / feather);
  }
  ctx.putImageData(data, 0, 0);
});
$("bg-tol").addEventListener("input", (e) => {
  $("bg-tol-val").textContent = e.target.value;
  bgTool.redraw();
});
$("dl-bg").addEventListener("click", () =>
  downloadCanvas($("cv-bg"), "tanpa-background.png"),
);

/* ================= 4. Kompres foto ================= */
const kompresTool = imageTool("kompres", ({ img, file }) => {
  const cv = $("cv-kompres");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0);
  updateKompresInfo(file);
});
function updateKompresInfo(file) {
  const cv = $("cv-kompres");
  if (!cv.width) return;
  cv.toBlob(
    (blob) => {
      if (blob)
        $("info-kompres").textContent =
          "Ukuran awal " +
          fmtKB(file ? file.size : 0) +
          " jadi sekitar " +
          fmtKB(blob.size) +
          ".";
    },
    $("kompres-fmt").value,
    +$("kompres-q").value / 100,
  );
}
$("kompres-q").addEventListener("input", (e) => {
  $("kompres-q-val").textContent = e.target.value;
  updateKompresInfo(kompresTool.state.file);
});
$("kompres-fmt").addEventListener("change", () =>
  updateKompresInfo(kompresTool.state.file),
);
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
  $("info-konverter").textContent =
    "Ukuran foto " +
    img.naturalWidth +
    "x" +
    img.naturalHeight +
    ", diubah ke " +
    extOf($("konverter-fmt").value).toUpperCase() +
    ".";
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
    w = +$("resize-w").value || 1080;
    h = +$("resize-h").value || 1080;
  } else [w, h] = $("resize-preset").value.split("x").map(Number);
  const cv = $("cv-resize");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (segValue("resize-mode") === "crop") {
    drawCover(ctx, img, 0, 0, w, h);
  } else {
    ctx.save();
    ctx.filter = "blur(30px) brightness(.85)";
    drawCover(ctx, img, -40, -40, w + 80, h + 80);
    ctx.restore();
    const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * s,
      dh = img.naturalHeight * s;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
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
  const cv = $("cv-stiker");
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, 512, 512);
  const border = $("stiker-border").checked;
  const pad = border ? 18 : 0;
  ctx.save();
  rr(ctx, pad, pad, 512 - pad * 2, 512 - pad * 2, border ? 42 : 0);
  ctx.clip();
  drawCover(ctx, img, pad, pad, 512 - pad * 2, 512 - pad * 2);
  ctx.restore();
  if (border) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 18;
    rr(ctx, 9, 9, 494, 494, 48);
    ctx.stroke();
  }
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
  cv.width = Math.round(cw);
  cv.height = Math.round(ch);
  cv.getContext("2d").drawImage(img, sx, sy, cw, ch, 0, 0, cv.width, cv.height);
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
  const cv = $("cv-filter");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  const filters = {
    none: "none",
    grayscale: "grayscale(1)",
    sepia: "sepia(.85)",
    vintage: "sepia(.45) contrast(1.08) brightness(1.05) saturate(.8)",
    blur: "blur(6px)",
    invert: "invert(1)",
  };
  if (kind === "pixelate") {
    const px = Math.max(6, Math.round(img.naturalWidth / 90));
    const small = makeCanvas(
      Math.ceil(img.naturalWidth / px),
      Math.ceil(img.naturalHeight / px),
    );
    small.getContext("2d").drawImage(img, 0, 0, small.width, small.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, cv.width, cv.height);
  } else {
    ctx.filter = filters[kind] || "none";
    ctx.drawImage(img, 0, 0);
    ctx.filter = "none";
  }
});
setupSeg("filter-kind", () => filterTool.redraw());
$("dl-filter").addEventListener("click", () =>
  downloadCanvas($("cv-filter"), "filter-fatzz.png"),
);

/* ================= 11. Atur cahaya ================= */
const cahayaTool = imageTool("cahaya", ({ img }) => {
  const cv = $("cv-cahaya");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  ctx.filter =
    "brightness(" +
    $("cahaya-b").value +
    "%) contrast(" +
    $("cahaya-c").value +
    "%) saturate(" +
    $("cahaya-s").value +
    "%)";
  ctx.drawImage(img, 0, 0);
  ctx.filter = "none";
  const sh = +$("cahaya-sh").value;
  if (sh > 0) sharpen(cv, sh / 140);
});
[
  ["cahaya-b", "cahaya-b-val"],
  ["cahaya-c", "cahaya-c-val"],
  ["cahaya-s", "cahaya-s-val"],
  ["cahaya-sh", "cahaya-sh-val"],
].forEach(([id, val]) => {
  $(id).addEventListener("input", (e) => {
    $(val).textContent = e.target.value;
    cahayaTool.redraw();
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
  const cv = $("cv-teks");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const text = $("teks-text").value;
  if (!text) return;
  const fs = Math.max(14, (cv.width * +$("teks-size").value) / 100);
  ctx.font =
    "700 " +
    fs +
    "px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  ctx.globalAlpha = +$("teks-op").value / 100;
  ctx.fillStyle = $("teks-color").value;
  ctx.shadowColor = "rgba(0,0,0,.45)";
  ctx.shadowBlur = fs * 0.18;
  ctx.shadowOffsetY = fs * 0.05;
  const tw = ctx.measureText(text).width,
    pad = fs * 0.7,
    pos = $("teks-pos").value;
  let x, y;
  if (pos === "br") {
    x = cv.width - tw - pad;
    y = cv.height - pad;
  } else if (pos === "bl") {
    x = pad;
    y = cv.height - pad;
  } else if (pos === "tr") {
    x = cv.width - tw - pad;
    y = pad + fs;
  } else if (pos === "tl") {
    x = pad;
    y = pad + fs;
  } else {
    x = (cv.width - tw) / 2;
    y = cv.height / 2 + fs / 3;
  }
  ctx.textBaseline = "alphabetic";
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
      ctx.beginPath();
      ctx.rect(cx, cy, cellW, cellH);
      ctx.clip();
      drawCover(ctx, img, cx, cy, cellW, cellH);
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
  const scale = Math.min(1, 480 / img.naturalWidth);
  cv.width = Math.round(img.naturalWidth * scale);
  cv.height = Math.round(img.naturalHeight * scale);
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  const small = makeCanvas(
    80,
    Math.max(1, Math.round((80 * img.naturalHeight) / img.naturalWidth)),
  );
  const sctx = small.getContext("2d");
  sctx.drawImage(img, 0, 0, small.width, small.height);
  const d = sctx.getImageData(0, 0, small.width, small.height).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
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
  const top = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 8);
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
