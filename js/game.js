"use strict";

/* Nyelip Macet - game selap-selip motor di jalanan macet.
   Semua digambar pakai canvas, nggak pakai gambar dari luar. */

(function () {
  const canvas = document.getElementById("cv-nyelip");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const horizon = 205;
  const overlay = document.getElementById("nyelip-overlay");
  const startBtn = document.getElementById("nyelip-start");
  const bestLabel = document.getElementById("nyelip-best");

  const laneX = [-1.5, -0.5, 0.5, 1.5];
  const carColors = [
    "#c0392b",
    "#2471a3",
    "#f39c12",
    "#ecf0f1",
    "#2e4053",
    "#7d3c98",
    "#229954",
    "#b03a2e",
    "#aeb6bf",
    "#154360",
  ];

  let state = "menu"; // menu, main, selesai
  let score = 12000;
  let best = Number(localStorage.getItem("nyelip-best") || 0);
  let speed = 0; // km/jam tampilan
  let distance = 0;
  let playerX = 0; // -1.9 .. 1.9
  let steer = 0;
  let roadOffset = 0;
  let vehicles = [];
  let sideObjects = [];
  let spawnTimer = 0;
  let invuln = 0;
  let shake = 0;
  let flash = 0;
  let nearMissText = "";
  let nearMissTimer = 0;
  let lastTime = 0;
  let rafId = 0;
  const keys = {};

  function showBest() {
    bestLabel.textContent =
      best > 0 ? "Jarak terbaik: " + (best / 1000).toFixed(2) + " km" : "";
  }
  showBest();

  function resetGame() {
    score = 12000;
    speed = 42;
    distance = 0;
    playerX = 0;
    steer = 0;
    vehicles = [];
    spawnTimer = 0.4;
    invuln = 0;
    shake = 0;
    flash = 0;
    sideObjects = [];
    for (let i = 0; i < 26; i++) {
      sideObjects.push({
        z: 4 + i * 3.4,
        side: i % 2 === 0 ? -1 : 1,
        kind: i % 3,
        seed: Math.random(),
      });
    }
  }

  function spawnVehicle() {
    const lane = Math.floor(Math.random() * 4);
    const roll = Math.random();
    let kind = "mobil";
    if (roll > 0.86) kind = "bus";
    else if (roll > 0.7) kind = "truk";
    else if (roll > 0.58) kind = "angkot";
    vehicles.push({
      lane: lane,
      x: laneX[lane] + (Math.random() - 0.5) * 0.12,
      z: 92 + Math.random() * 14,
      kind: kind,
      color: carColors[Math.floor(Math.random() * carColors.length)],
      ownSpeed: 0.32 + Math.random() * 0.22,
      counted: false,
    });
  }

  // posisi layar dari posisi jalan: x menyamping, z jarak ke depan
  function project(x, z) {
    const scale = 9.5 / Math.max(z, 0.6);
    return {
      x: W / 2 + (x - playerX * 0.55) * scale * 52,
      y: horizon + (H - horizon) * (1 - Math.min(1, 7.5 / Math.max(z, 0.6))),
      scale: scale,
    };
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt;
    let g = ((n >> 8) & 255) + amt;
    let b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon + 30);
    sky.addColorStop(0, "#1d3557");
    sky.addColorStop(0.55, "#7b4b6d");
    sky.addColorStop(0.85, "#e8833a");
    sky.addColorStop(1, "#f6b352");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon + 30);

    // matahari terbenam
    const sun = ctx.createRadialGradient(
      W * 0.72,
      horizon - 26,
      4,
      W * 0.72,
      horizon - 26,
      90,
    );
    sun.addColorStop(0, "rgba(255,236,180,0.95)");
    sun.addColorStop(0.35, "rgba(255,190,90,0.55)");
    sun.addColorStop(1, "rgba(255,160,60,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(W * 0.72 - 95, horizon - 121, 190, 190);
    ctx.fillStyle = "#ffe9b0";
    ctx.beginPath();
    ctx.arc(W * 0.72, horizon - 26, 26, 0, Math.PI * 2);
    ctx.fill();

    // awan tipis
    ctx.fillStyle = "rgba(255,205,170,0.35)";
    const clouds = [
      [120, 52, 130],
      [330, 34, 90],
      [620, 66, 150],
      [840, 40, 105],
    ];
    clouds.forEach(function (c) {
      ctx.beginPath();
      ctx.ellipse(c[0], c[1], c[2] / 2, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(c[0] + 26, c[1] - 8, c[2] / 3, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // gedung jauh
    ctx.fillStyle = "#2b2a4a";
    let bx = -10;
    let seed = 7;
    while (bx < W + 20) {
      seed = (seed * 37 + 11) % 97;
      const bw = 34 + (seed % 44);
      const bh = 46 + (seed % 78);
      ctx.fillRect(bx, horizon - bh, bw, bh);
      ctx.fillStyle = "rgba(255,214,120,0.85)";
      for (let wy = horizon - bh + 8; wy < horizon - 8; wy += 13) {
        for (let wx = bx + 5; wx < bx + bw - 5; wx += 11) {
          if ((wx * 3 + wy * 7) % 5 !== 0) ctx.fillRect(wx, wy, 4, 6);
        }
      }
      ctx.fillStyle = "#2b2a4a";
      bx += bw + 4;
    }
  }

  function drawRoad() {
    // tanah / trotoar
    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, "#3d4a3a");
    ground.addColorStop(1, "#24301f");
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, W, H - horizon);

    const leftTop = project(-2.35, 90).x;
    const rightTop = project(2.35, 90).x;
    const leftBot = project(-2.35, 1.2).x;
    const rightBot = project(2.35, 1.2).x;

    // aspal
    const asphalt = ctx.createLinearGradient(0, horizon, 0, H);
    asphalt.addColorStop(0, "#4a4a52");
    asphalt.addColorStop(1, "#2c2c33");
    ctx.fillStyle = asphalt;
    ctx.beginPath();
    ctx.moveTo(leftTop, horizon);
    ctx.lineTo(rightTop, horizon);
    ctx.lineTo(rightBot, H);
    ctx.lineTo(leftBot, H);
    ctx.closePath();
    ctx.fill();

    // pita aspal bergantian biar kerasa jalan
    for (let i = 0; i < 22; i++) {
      const z1 = ((i * 4 + (roadOffset % 4)) % 88) + 1.4;
      const z2 = z1 + 2;
      if (Math.floor((i * 4 + roadOffset) / 4) % 2 === 0) continue;
      const a = project(-2.35, z2);
      const b = project(2.35, z2);
      const c = project(2.35, z1);
      const d = project(-2.35, z1);
      ctx.fillStyle = "rgba(255,255,255,0.045)";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }

    // garis tepi
    [-2.3, 2.3].forEach(function (ex) {
      ctx.strokeStyle = "#e8e3d5";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const top = project(ex, 90);
      const bot = project(ex, 1.2);
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bot.x, bot.y);
      ctx.stroke();
    });

    // garis lajur putus-putus
    [-1, 0, 1].forEach(function (lx) {
      for (let i = 0; i < 20; i++) {
        const z1 = ((i * 4.6 + (roadOffset % 4.6)) % 90) + 1.5;
        const z2 = z1 + 1.7;
        const a = project(lx, z2);
        const b = project(lx, z1);
        ctx.strokeStyle = "rgba(246,220,120,0.9)";
        ctx.lineWidth = Math.max(1, a.scale * 2.4);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    });
  }

  function drawSideObject(obj) {
    const p = project(obj.side * 3.1, obj.z);
    const s = p.scale;
    if (s < 0.06) return;
    const baseY = p.y;

    if (obj.kind === 0) {
      // pohon
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(p.x, baseY, 26 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a4030";
      ctx.fillRect(p.x - 3 * s, baseY - 52 * s, 6 * s, 52 * s);
      const greens = ["#2f6b35", "#3a7d40", "#2a5d30"];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.arc(
          p.x + (i - 1) * 17 * s,
          baseY - (72 + (i % 2) * 14) * s,
          (27 - i * 3) * s,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else if (obj.kind === 1) {
      // lampu jalan
      ctx.strokeStyle = "#39424a";
      ctx.lineWidth = Math.max(1, 3.4 * s);
      ctx.beginPath();
      ctx.moveTo(p.x, baseY);
      ctx.lineTo(p.x, baseY - 92 * s);
      ctx.lineTo(p.x - obj.side * 24 * s, baseY - 98 * s);
      ctx.stroke();
      const glow = ctx.createRadialGradient(
        p.x - obj.side * 26 * s,
        baseY - 98 * s,
        1,
        p.x - obj.side * 26 * s,
        baseY - 98 * s,
        34 * s,
      );
      glow.addColorStop(0, "rgba(255,224,150,0.9)");
      glow.addColorStop(1, "rgba(255,210,110,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(
        p.x - obj.side * 26 * s - 36 * s,
        baseY - 134 * s,
        72 * s,
        72 * s,
      );
      ctx.fillStyle = "#ffe6a8";
      ctx.beginPath();
      ctx.arc(p.x - obj.side * 26 * s, baseY - 98 * s, 4.4 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ruko / bangunan pinggir jalan
      const bw = 92 * s;
      const bh = (96 + obj.seed * 70) * s;
      const tones = ["#8a6a55", "#77655e", "#96755a", "#6e5a68"];
      ctx.fillStyle = tones[Math.floor(obj.seed * 4) % 4];
      ctx.fillRect(p.x - bw / 2, baseY - bh, bw, bh);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(p.x - bw / 2, baseY - bh, bw, 7 * s);
      ctx.fillStyle = "rgba(255,220,150,0.9)";
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          if ((r * 3 + c + Math.floor(obj.seed * 9)) % 3 === 0) continue;
          ctx.fillRect(
            p.x - bw / 2 + (10 + c * 28) * s,
            baseY - bh + (16 + r * 27) * s,
            17 * s,
            19 * s,
          );
        }
      }
      // awning warung
      ctx.fillStyle = obj.seed > 0.5 ? "#c0392b" : "#14957f";
      ctx.beginPath();
      ctx.moveTo(p.x - bw / 2 - 4 * s, baseY - 26 * s);
      ctx.lineTo(p.x + bw / 2 + 4 * s, baseY - 26 * s);
      ctx.lineTo(p.x + bw / 2, baseY - 15 * s);
      ctx.lineTo(p.x - bw / 2, baseY - 15 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawVehicle(v) {
    const p = project(v.x, v.z);
    const s = p.scale;
    let w = 92 * s;
    let h = 62 * s;
    if (v.kind === "bus" || v.kind === "truk") {
      w = 104 * s;
      h = 118 * s;
    } else if (v.kind === "angkot") {
      w = 88 * s;
      h = 82 * s;
    }
    const x = p.x - w / 2;
    const y = p.y - h;
    if (p.y < horizon - 4 || w < 3) return;

    // bayangan
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 3 * s, w * 0.56, 9 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // ban
    ctx.fillStyle = "#14161a";
    const wheelW = w * 0.13;
    const wheelH = h * 0.24;
    roundRect(x + w * 0.04, p.y - wheelH, wheelW, wheelH, 3 * s);
    ctx.fill();
    roundRect(x + w * 0.83, p.y - wheelH, wheelW, wheelH, 3 * s);
    ctx.fill();

    if (v.kind === "mobil") {
      // bodi bawah
      const body = ctx.createLinearGradient(x, y, x, p.y);
      body.addColorStop(0, shade(v.color, 26));
      body.addColorStop(0.55, v.color);
      body.addColorStop(1, shade(v.color, -34));
      ctx.fillStyle = body;
      roundRect(x, y + h * 0.34, w, h * 0.58, 10 * s);
      ctx.fill();
      // kabin
      const cabin = ctx.createLinearGradient(x, y, x, y + h * 0.5);
      cabin.addColorStop(0, shade(v.color, 38));
      cabin.addColorStop(1, shade(v.color, -8));
      ctx.fillStyle = cabin;
      roundRect(x + w * 0.13, y, w * 0.74, h * 0.46, 12 * s);
      ctx.fill();
      // kaca belakang
      const glass = ctx.createLinearGradient(x, y, x + w, y + h * 0.4);
      glass.addColorStop(0, "#9fc4d8");
      glass.addColorStop(0.45, "#33566b");
      glass.addColorStop(1, "#1c2f3d");
      ctx.fillStyle = glass;
      roundRect(x + w * 0.19, y + h * 0.08, w * 0.62, h * 0.3, 8 * s);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.moveTo(x + w * 0.3, y + h * 0.36);
      ctx.lineTo(x + w * 0.52, y + h * 0.09);
      ctx.lineTo(x + w * 0.63, y + h * 0.09);
      ctx.lineTo(x + w * 0.42, y + h * 0.36);
      ctx.closePath();
      ctx.fill();
    } else {
      // bus / truk / angkot: bodi kotak
      const body = ctx.createLinearGradient(x, y, x, p.y);
      body.addColorStop(0, shade(v.color, 30));
      body.addColorStop(0.6, v.color);
      body.addColorStop(1, shade(v.color, -36));
      ctx.fillStyle = body;
      roundRect(x, y, w, h * 0.92, 8 * s);
      ctx.fill();
      // kaca / bak
      if (v.kind === "truk") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        for (let i = 1; i < 5; i++) {
          ctx.fillRect(x + (w / 5) * i, y + 6 * s, 2.4 * s, h * 0.62);
        }
        ctx.fillStyle = "#f2c14e";
        ctx.fillRect(x, y + h * 0.66, w, 7 * s);
      } else {
        const glass = ctx.createLinearGradient(x, y, x + w, y + h * 0.4);
        glass.addColorStop(0, "#a8c9da");
        glass.addColorStop(0.5, "#33566b");
        glass.addColorStop(1, "#1c2f3d");
        ctx.fillStyle = glass;
        roundRect(x + w * 0.07, y + h * 0.07, w * 0.86, h * 0.3, 6 * s);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fillRect(x, y + h * 0.46, w, 8 * s);
        ctx.fillStyle = shade(v.color, -20);
        ctx.fillRect(x, y + h * 0.56, w, 5 * s);
      }
    }

    // lampu belakang menyala
    const lightY = p.y - h * 0.3;
    [x + w * 0.07, x + w * 0.8].forEach(function (lx) {
      const glow = ctx.createRadialGradient(
        lx + w * 0.065,
        lightY,
        1,
        lx + w * 0.065,
        lightY,
        17 * s,
      );
      glow.addColorStop(0, "rgba(255,70,60,0.75)");
      glow.addColorStop(1, "rgba(255,60,50,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 12 * s, lightY - 17 * s, 38 * s, 34 * s);
      ctx.fillStyle = "#e33b32";
      roundRect(lx, lightY - 5 * s, w * 0.13, 10 * s, 3 * s);
      ctx.fill();
      ctx.fillStyle = "#ffb3ab";
      roundRect(lx + 2 * s, lightY - 3.4 * s, w * 0.09, 3.4 * s, 2 * s);
      ctx.fill();
    });

    // plat nomor
    if (s > 0.22) {
      ctx.fillStyle = "#15181c";
      roundRect(p.x - 17 * s, p.y - h * 0.24, 34 * s, 13 * s, 2 * s);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold " + Math.max(6, 9 * s) + "px Arial";
      ctx.textAlign = "center";
      ctx.fillText("B 1234 FZ", p.x, p.y - h * 0.24 + 10 * s);
    }

    // bemper
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    roundRect(x + w * 0.03, p.y - h * 0.13, w * 0.94, h * 0.1, 4 * s);
    ctx.fill();
  }

  function drawPlayer() {
    const base = project(playerX, 1.55);
    const cx = base.x;
    const groundY =
      H - 16 + Math.sin(performance.now() / 90) * (speed > 5 ? 1.6 : 0);
    const lean = steer * 0.16;

    ctx.save();
    ctx.translate(cx, groundY);
    ctx.rotate(lean);

    // bayangan
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 4, 74, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // ban belakang
    ctx.fillStyle = "#101216";
    roundRect(-15, -58, 30, 60, 13);
    ctx.fill();
    ctx.fillStyle = "#262b31";
    roundRect(-8, -52, 16, 50, 8);
    ctx.fill();

    // knalpot
    ctx.fillStyle = "#9aa3ab";
    roundRect(24, -34, 30, 11, 5);
    ctx.fill();
    ctx.fillStyle = "#565e66";
    ctx.beginPath();
    ctx.ellipse(54, -28, 4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // bodi motor
    const bike = ctx.createLinearGradient(-46, -96, 46, -30);
    bike.addColorStop(0, "#1abc9c");
    bike.addColorStop(0.55, "#14957f");
    bike.addColorStop(1, "#0b5c4e");
    ctx.fillStyle = bike;
    ctx.beginPath();
    ctx.moveTo(-42, -38);
    ctx.quadraticCurveTo(-48, -78, -20, -92);
    ctx.lineTo(20, -92);
    ctx.quadraticCurveTo(48, -78, 42, -38);
    ctx.quadraticCurveTo(20, -26, 0, -28);
    ctx.quadraticCurveTo(-20, -26, -42, -38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(-42, -58, 84, 6);

    // lampu belakang
    const tail = ctx.createRadialGradient(0, -66, 2, 0, -66, 42);
    tail.addColorStop(0, "rgba(255,80,70,0.85)");
    tail.addColorStop(1, "rgba(255,60,50,0)");
    ctx.fillStyle = tail;
    ctx.fillRect(-44, -108, 88, 84);
    ctx.fillStyle = "#e33b32";
    roundRect(-17, -74, 34, 13, 6);
    ctx.fill();
    ctx.fillStyle = "#ffc4bd";
    roundRect(-12, -71, 24, 4, 2);
    ctx.fill();

    // jok
    ctx.fillStyle = "#1d2126";
    roundRect(-27, -104, 54, 17, 8);
    ctx.fill();

    // kaki pengendara
    ctx.strokeStyle = "#2c3e50";
    ctx.lineWidth = 17;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-24, -118);
    ctx.lineTo(-46, -72);
    ctx.moveTo(24, -118);
    ctx.lineTo(46, -72);
    ctx.stroke();
    ctx.fillStyle = "#15181c";
    roundRect(-60, -76, 26, 11, 5);
    ctx.fill();
    roundRect(34, -76, 26, 11, 5);
    ctx.fill();

    // jaket
    const jacket = ctx.createLinearGradient(-40, -196, 40, -104);
    jacket.addColorStop(0, "#34495e");
    jacket.addColorStop(1, "#1b2836");
    ctx.fillStyle = jacket;
    ctx.beginPath();
    ctx.moveTo(-38, -106);
    ctx.quadraticCurveTo(-44, -168, -24, -190);
    ctx.quadraticCurveTo(0, -202, 24, -190);
    ctx.quadraticCurveTo(44, -168, 38, -106);
    ctx.quadraticCurveTo(0, -96, -38, -106);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f2c14e";
    ctx.fillRect(-38, -132, 76, 7);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "bold 15px Arial";
    ctx.textAlign = "center";
    ctx.fillText("fatzz", 0, -148);

    // lengan ke setang
    ctx.strokeStyle = "#2c3e50";
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(-32, -176);
    ctx.quadraticCurveTo(-62, -150, -66, -118);
    ctx.moveTo(32, -176);
    ctx.quadraticCurveTo(62, -150, 66, -118);
    ctx.stroke();

    // setang + spion
    ctx.strokeStyle = "#20262c";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-70, -116);
    ctx.lineTo(70, -116);
    ctx.moveTo(-64, -116);
    ctx.lineTo(-76, -140);
    ctx.moveTo(64, -116);
    ctx.lineTo(76, -140);
    ctx.stroke();
    [-84, 62].forEach(function (mx) {
      ctx.fillStyle = "#20262c";
      roundRect(mx, -152, 24, 15, 5);
      ctx.fill();
      ctx.fillStyle = "#b9d6e4";
      roundRect(mx + 3, -149, 18, 9, 3);
      ctx.fill();
    });

    // helm
    const helmet = ctx.createRadialGradient(-12, -238, 6, 0, -218, 46);
    helmet.addColorStop(0, "#ffe08a");
    helmet.addColorStop(0.55, "#f2c14e");
    helmet.addColorStop(1, "#c99327");
    ctx.fillStyle = helmet;
    ctx.beginPath();
    ctx.arc(0, -216, 35, Math.PI, 0);
    ctx.quadraticCurveTo(35, -188, 24, -184);
    ctx.lineTo(-24, -184);
    ctx.quadraticCurveTo(-35, -188, -35, -216);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(-14, -232, 13, 7, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#12312d";
    ctx.fillRect(-35, -196, 70, 7);

    ctx.restore();

    // garis kecepatan
    if (speed > 78) {
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const lx = (i * 83 + ((performance.now() / 6) % 83)) % W;
        const ly = 120 + ((i * 47) % 330);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + 34 + speed * 0.25);
        ctx.stroke();
      }
    }
  }

  function drawHud() {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(6,14,12,0.55)";
    roundRect(14, 12, 196, 66, 12);
    ctx.fill();
    ctx.fillStyle = "#a9bab2";
    ctx.font = "12px Arial";
    ctx.fillText("SKOR", 28, 34);
    ctx.fillStyle = score < 2500 ? "#ff7b72" : "#fff";
    ctx.font = "bold 30px Arial";
    ctx.fillText(String(Math.max(0, Math.floor(score))), 28, 66);

    ctx.fillStyle = "rgba(6,14,12,0.55)";
    roundRect(W - 176, 12, 162, 66, 12);
    ctx.fill();
    ctx.fillStyle = "#a9bab2";
    ctx.font = "12px Arial";
    ctx.textAlign = "right";
    ctx.fillText("KECEPATAN", W - 28, 34);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 30px Arial";
    ctx.fillText(Math.round(speed) + " km/j", W - 28, 66);

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "bold 15px Arial";
    ctx.fillText((distance / 1000).toFixed(2) + " km", W / 2, 34);

    if (nearMissTimer > 0) {
      ctx.fillStyle = "#f2c14e";
      ctx.font = "bold 26px Arial";
      ctx.fillText(nearMissText, W / 2, 92);
    }
    if (flash > 0) {
      ctx.fillStyle = "rgba(220,40,30," + flash * 0.35 + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function draw() {
    ctx.save();
    if (shake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * shake * 14,
        (Math.random() - 0.5) * shake * 10,
      );
    }
    drawSky();
    drawRoad();
    const sortedSide = sideObjects.slice().sort(function (a, b) {
      return b.z - a.z;
    });
    sortedSide.forEach(drawSideObject);
    const sortedVehicles = vehicles.slice().sort(function (a, b) {
      return b.z - a.z;
    });
    sortedVehicles.forEach(drawVehicle);
    drawPlayer();
    ctx.restore();
    if (state !== "menu") drawHud();
  }

  function update(dt) {
    const accel = keys.ArrowUp || keys.KeyW ? 26 : 0;
    const brake = keys.ArrowDown || keys.KeyS ? 42 : 0;
    const target = 58 + Math.min(52, distance / 900);
    speed += (target - speed) * dt * 0.25 + (accel - brake) * dt;
    speed = Math.max(18, Math.min(128, speed));

    steer = 0;
    if (keys.ArrowLeft || keys.KeyA || keys.touchLeft) steer -= 1;
    if (keys.ArrowRight || keys.KeyD || keys.touchRight) steer += 1;
    playerX += steer * dt * (1.55 + speed / 90);
    playerX = Math.max(-1.92, Math.min(1.92, playerX));

    const move = (speed / 36) * dt * 3.1;
    distance += speed * dt * 0.28;
    roadOffset += move * 3.2;
    score -= dt * (26 + speed * 0.12);

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnVehicle();
      const gap = Math.max(0.55, 1.25 - distance / 9000);
      spawnTimer = gap * (0.75 + Math.random() * 0.6);
    }

    vehicles.forEach(function (v) {
      v.z -= move * (1 - v.ownSpeed) * 3.4;
      if (!v.counted && v.z < 1.4) {
        v.counted = true;
        const gap = Math.abs(v.x - playerX);
        if (gap > 0.62 && gap < 1.05 && invuln <= 0) {
          score += 120;
          nearMissText = "Nyelip tipis! +120";
          nearMissTimer = 1.1;
        }
      }
    });
    vehicles = vehicles.filter(function (v) {
      return v.z > -2;
    });

    sideObjects.forEach(function (obj) {
      obj.z -= move * 3.4;
      if (obj.z < 1) {
        obj.z += 88;
        obj.kind = Math.floor(Math.random() * 3);
        obj.seed = Math.random();
      }
    });

    // tabrakan
    if (invuln <= 0) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const width = v.kind === "bus" || v.kind === "truk" ? 0.78 : 0.66;
        if (v.z > 0.8 && v.z < 2.5 && Math.abs(v.x - playerX) < width) {
          score -= 650;
          speed = Math.max(22, speed * 0.45);
          invuln = 1.6;
          shake = 1;
          flash = 1;
          nearMissText = "Nabrak! -650";
          nearMissTimer = 1.2;
          v.z = -3;
          break;
        }
      }
    }

    invuln = Math.max(0, invuln - dt);
    shake = Math.max(0, shake - dt * 2.4);
    flash = Math.max(0, flash - dt * 2.2);
    nearMissTimer = Math.max(0, nearMissTimer - dt);

    if (score <= 0) {
      score = 0;
      finishGame();
    }
  }

  function finishGame() {
    state = "selesai";
    const shown = Math.max(Math.floor(distance), 0);
    if (shown > best) {
      best = shown;
      localStorage.setItem("nyelip-best", String(best));
    }
    overlay.querySelector(".game-title").textContent = "Skor habis!";
    overlay.querySelector(".game-desc").innerHTML =
      "Jarak tempuh: " +
      (distance / 1000).toFixed(2) +
      " km<br />Main lagi, nyelip lebih rapi.";
    startBtn.textContent = "Main lagi";
    showBest();
    overlay.classList.remove("hidden");
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    if (state === "main") update(dt);
    else {
      roadOffset += dt * 2;
      sideObjects.forEach(function (obj) {
        obj.z -= dt * 3;
        if (obj.z < 1) obj.z += 88;
      });
    }
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function startGame() {
    resetGame();
    state = "main";
    overlay.classList.add("hidden");
    canvas.focus();
  }

  startBtn.addEventListener("click", startGame);
  canvas.tabIndex = 0;

  document.addEventListener("keydown", function (e) {
    if (document.getElementById("panel-nyelip").classList.contains("open")) {
      if (e.code.indexOf("Arrow") === 0 || e.code === "Space")
        e.preventDefault();
      keys[e.code] = true;
      if ((e.code === "Space" || e.code === "Enter") && state !== "main")
        startGame();
    }
  });
  document.addEventListener("keyup", function (e) {
    keys[e.code] = false;
  });

  function bindTouch(id, key) {
    const btn = document.getElementById(id);
    if (!btn) return;
    const on = function (e) {
      e.preventDefault();
      keys[key] = true;
    };
    const off = function (e) {
      e.preventDefault();
      keys[key] = false;
    };
    btn.addEventListener("touchstart", on, { passive: false });
    btn.addEventListener("touchend", off, { passive: false });
    btn.addEventListener("touchcancel", off, { passive: false });
    btn.addEventListener("mousedown", on);
    btn.addEventListener("mouseup", off);
    btn.addEventListener("mouseleave", off);
  }
  bindTouch("nyelip-left", "touchLeft");
  bindTouch("nyelip-right", "touchRight");

  // geser jari di layar buat belok
  let touchStartX = null;
  canvas.addEventListener(
    "touchstart",
    function (e) {
      touchStartX = e.touches[0].clientX;
    },
    { passive: true },
  );
  canvas.addEventListener(
    "touchmove",
    function (e) {
      if (touchStartX === null || state !== "main") return;
      const dx = e.touches[0].clientX - touchStartX;
      playerX = Math.max(-1.92, Math.min(1.92, playerX + dx / 260));
      steer = dx > 4 ? 1 : dx < -4 ? -1 : 0;
      touchStartX = e.touches[0].clientX;
    },
    { passive: true },
  );

  resetGame();
  speed = 0;
  rafId = requestAnimationFrame(loop);
  void rafId;
})();
