"use strict";

/* Nyelip Macet - game selap-selip motor di jalanan macet.
   Semua digambar pakai canvas, nggak pakai gambar dari luar.
   Render jalan pakai proyeksi segmen pseudo-3D klasik:
   tiap titik (x menyamping, z jarak) diproyeksikan ke layar,
   makin jauh z-nya makin dekat ke horizon dan makin kecil. */

(function () {
  const canvas = document.getElementById("cv-nyelip");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const horizon = Math.round(H * 0.4);
  const overlay = document.getElementById("nyelip-overlay");
  const startBtn = document.getElementById("nyelip-start");
  const bestLabel = document.getElementById("nyelip-best");

  const laneX = [-1.5, -0.5, 0.5, 1.5];
  const roadHalf = 2.2; // setengah lebar jalan, dalam satuan lajur
  const camBack = 7; // jarak kamera di belakang pemain
  // kecepatan km/jam diubah ke satuan z per detik.
  // Lalu lintas jalan searah lebih pelan dari pemain, jadi
  // pemain yang menyalip mereka, bukan mereka yang mengejar.
  const zPerKmh = 0.38;
  const helmetColors = ["#f2c14e", "#e33b32", "#ecf0f1", "#2471a3", "#2e4053"];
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
    speed = 48;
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

  // Kendaraan lain jalan searah dengan kecepatan sendiri (km/jam),
  // selalu lebih pelan dari kecepatan jelajah pemain. Posisi x-nya
  // tetap di lajurnya, tidak pernah pindah mengejar pemain.
  function spawnVehicle(atZ) {
    const lane = Math.floor(Math.random() * 4);
    const roll = Math.random();
    let kind = "mobil";
    let ownSpeed = 24 + Math.random() * 14;
    if (roll < 0.32) {
      kind = "motor";
      ownSpeed = 30 + Math.random() * 15;
    } else if (roll < 0.44) {
      kind = "angkot";
      ownSpeed = 20 + Math.random() * 12;
    } else if (roll < 0.54) {
      kind = "truk";
      ownSpeed = 18 + Math.random() * 12;
    } else if (roll < 0.62) {
      kind = "bus";
      ownSpeed = 18 + Math.random() * 12;
    }
    // motor sering jalan di sela lajur, kendaraan besar tetap di tengah lajur
    const x =
      laneX[lane] +
      (kind === "motor"
        ? (Math.random() - 0.5) * 0.56
        : (Math.random() - 0.5) * 0.12);
    const z = atZ !== undefined ? atZ : 84 + Math.random() * 16;
    // jangan spawn menumpuk kendaraan lain yang masih jauh di depan
    const blocked = vehicles.some(function (v) {
      return Math.abs(v.z - z) < 11 && Math.abs(v.x - x) < 0.8;
    });
    if (blocked || vehicles.length >= 15) return false;
    vehicles.push({
      lane: lane,
      x: x,
      z: z,
      kind: kind,
      color: carColors[Math.floor(Math.random() * carColors.length)],
      helmet: helmetColors[Math.floor(Math.random() * helmetColors.length)],
      ownSpeed: ownSpeed,
      counted: false,
    });
    return true;
  }

  // Gerak relatif lalu lintas: z bertambah kalau kendaraan lain
  // lebih cepat dari pemain (menjauh), berkurang kalau pemain
  // menyalip. Hilang di belakang pemain atau kalau menjauh sekali.
  function moveTraffic(dt, refSpeed) {
    vehicles.forEach(function (v) {
      v.z += (v.ownSpeed - refSpeed) * zPerKmh * dt;
    });
    vehicles = vehicles.filter(function (v) {
      return v.z > -4 && v.z < 135;
    });
  }

  /* Proyeksi pseudo-3D.
     x: posisi menyamping dalam satuan lajur (0 = tengah jalan)
     z: jarak ke depan (0 = posisi pemain, makin besar makin jauh)
     u: lebar 1 lajur dalam piksel di jarak itu, buat skala sprite.
     Kendaraan lain tetap di lajur dunianya; kamera cuma ikut
     geser sedikit (15%) mengikuti pemain. Dulu kameranya ikut
     75% sedangkan sprite pemain cuma geser 58px per lajur, jadi
     jalan dan kendaraan berayun menyamping jauh lebih besar
     daripada motor pemain dan terasa ikut mengejar saat belok.
     Sekarang sprite pemain digeser pakai proyeksi yang sama,
     jadi pemain yang berpindah lajur, bukan kendaraannya. */
  const camFollow = 0.15;
  function project(x, z) {
    const dz = z + camBack;
    const u = 1500 / dz;
    return {
      x: W / 2 + (x - playerX * camFollow) * u,
      y: horizon + 2600 / dz,
      u: u,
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

  // poligon trapesium antara dua jarak, dari x kiri sampai x kanan
  function quad(x1, z1, x2, z2, fill) {
    const a = project(x1, z2);
    const b = project(x2, z2);
    const c = project(x2, z1);
    const d = project(x1, z1);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon + 10);
    sky.addColorStop(0, "#1d3557");
    sky.addColorStop(0.55, "#7b4b6d");
    sky.addColorStop(0.85, "#e8833a");
    sky.addColorStop(1, "#f6b352");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon + 10);

    // matahari terbenam
    const sun = ctx.createRadialGradient(
      W * 0.72,
      horizon - 22,
      4,
      W * 0.72,
      horizon - 22,
      90,
    );
    sun.addColorStop(0, "rgba(255,236,180,0.95)");
    sun.addColorStop(0.35, "rgba(255,190,90,0.55)");
    sun.addColorStop(1, "rgba(255,160,60,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(W * 0.72 - 95, horizon - 117, 190, 190);
    ctx.fillStyle = "#ffe9b0";
    ctx.beginPath();
    ctx.arc(W * 0.72, horizon - 22, 24, 0, Math.PI * 2);
    ctx.fill();

    // awan tipis
    ctx.fillStyle = "rgba(255,205,170,0.35)";
    const clouds = [
      [120, 46, 130],
      [330, 30, 90],
      [620, 58, 150],
      [840, 36, 105],
    ];
    clouds.forEach(function (c) {
      ctx.beginPath();
      ctx.ellipse(c[0], c[1], c[2] / 2, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(c[0] + 26, c[1] - 8, c[2] / 3, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // skyline gedung jauh, kecil di horizon
    ctx.fillStyle = "#2b2a4a";
    let bx = -10;
    let seed = 7;
    while (bx < W + 20) {
      seed = (seed * 37 + 11) % 97;
      const bw = 30 + (seed % 38);
      const bh = 30 + (seed % 52);
      ctx.fillRect(bx, horizon - bh, bw, bh);
      ctx.fillStyle = "rgba(255,214,120,0.8)";
      for (let wy = horizon - bh + 7; wy < horizon - 7; wy += 11) {
        for (let wx = bx + 5; wx < bx + bw - 5; wx += 10) {
          if ((wx * 3 + wy * 7) % 5 !== 0) ctx.fillRect(wx, wy, 3.5, 5);
        }
      }
      ctx.fillStyle = "#2b2a4a";
      bx += bw + 5;
    }
  }

  function drawRoad() {
    // tanah dasar di bawah horizon
    ctx.fillStyle = "#2e3d2a";
    ctx.fillRect(0, horizon, W, H - horizon);

    const segLen = 2.5;
    const segCount = 46;
    const frac = roadOffset % segLen;
    const baseIndex = Math.floor(roadOffset / segLen);

    // gambar dari segmen terjauh ke terdekat
    for (let i = segCount - 1; i >= 0; i--) {
      const zNear = i * segLen - frac;
      const zFar = zNear + segLen;
      const even = (baseIndex + i) % 2 === 0;
      const yFar = project(0, zFar).y;
      const yNear = project(0, zNear).y;

      // pita tanah bergantian biar kerasa bergerak
      ctx.fillStyle = even ? "#33452e" : "#2b3c27";
      ctx.fillRect(0, yFar, W, yNear - yFar + 1);

      // bahu jalan merah-putih
      quad(
        -roadHalf - 0.22,
        zNear,
        roadHalf + 0.22,
        zFar,
        even ? "#b8433a" : "#e8e3d5",
      );
      // aspal
      quad(-roadHalf, zNear, roadHalf, zFar, even ? "#3d3d45" : "#36363e");
      // garis tepi
      quad(-roadHalf, zNear, -roadHalf + 0.07, zFar, "#e8e3d5");
      quad(roadHalf - 0.07, zNear, roadHalf, zFar, "#e8e3d5");
      // garis lajur putus-putus, cuma di segmen genap
      if (even) {
        [-1, 0, 1].forEach(function (lx) {
          quad(lx - 0.035, zNear, lx + 0.035, zFar, "rgba(246,220,120,0.9)");
        });
      }
    }
  }

  function drawSideObject(obj) {
    // bangunan lebih jauh dari tepi jalan biar nggak nutupin pandangan
    const dist = obj.kind === 2 ? 4.1 : 3.05;
    const p = project(obj.side * dist, obj.z);
    const u = p.u;
    if (u < 7 || p.y < horizon) return;
    const baseY = p.y;

    if (obj.kind === 0) {
      // pohon
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.ellipse(p.x, baseY, 0.42 * u, 0.09 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5a4030";
      ctx.fillRect(p.x - 0.045 * u, baseY - 0.8 * u, 0.09 * u, 0.8 * u);
      const greens = ["#2f6b35", "#3a7d40", "#2a5d30"];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.arc(
          p.x + (i - 1) * 0.26 * u,
          baseY - (1.1 + (i % 2) * 0.22) * u,
          (0.42 - i * 0.05) * u,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else if (obj.kind === 1) {
      // lampu jalan
      ctx.strokeStyle = "#39424a";
      ctx.lineWidth = Math.max(1, 0.05 * u);
      ctx.beginPath();
      ctx.moveTo(p.x, baseY);
      ctx.lineTo(p.x, baseY - 1.45 * u);
      ctx.lineTo(p.x - obj.side * 0.38 * u, baseY - 1.54 * u);
      ctx.stroke();
      const glow = ctx.createRadialGradient(
        p.x - obj.side * 0.4 * u,
        baseY - 1.54 * u,
        1,
        p.x - obj.side * 0.4 * u,
        baseY - 1.54 * u,
        0.55 * u,
      );
      glow.addColorStop(0, "rgba(255,224,150,0.9)");
      glow.addColorStop(1, "rgba(255,210,110,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(
        p.x - obj.side * 0.4 * u - 0.58 * u,
        baseY - 2.12 * u,
        1.16 * u,
        1.16 * u,
      );
      ctx.fillStyle = "#ffe6a8";
      ctx.beginPath();
      ctx.arc(
        p.x - obj.side * 0.4 * u,
        baseY - 1.54 * u,
        0.07 * u,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    } else {
      // ruko / bangunan pinggir jalan
      const bw = 1.7 * u;
      const bh = (1.7 + obj.seed * 1.1) * u;
      const tones = ["#8a6a55", "#77655e", "#96755a", "#6e5a68"];
      ctx.fillStyle = tones[Math.floor(obj.seed * 4) % 4];
      ctx.fillRect(p.x - bw / 2, baseY - bh, bw, bh);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(p.x - bw / 2, baseY - bh, bw, 0.1 * u);
      ctx.fillStyle = "rgba(255,220,150,0.9)";
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          if ((r * 3 + c + Math.floor(obj.seed * 9)) % 3 === 0) continue;
          ctx.fillRect(
            p.x - bw / 2 + (0.18 + c * 0.52) * u,
            baseY - bh + (0.28 + r * 0.46) * u,
            0.3 * u,
            0.34 * u,
          );
        }
      }
      // awning warung
      ctx.fillStyle = obj.seed > 0.5 ? "#c0392b" : "#14957f";
      ctx.beginPath();
      ctx.moveTo(p.x - bw / 2 - 0.07 * u, baseY - 0.44 * u);
      ctx.lineTo(p.x + bw / 2 + 0.07 * u, baseY - 0.44 * u);
      ctx.lineTo(p.x + bw / 2, baseY - 0.26 * u);
      ctx.lineTo(p.x - bw / 2, baseY - 0.26 * u);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawMotor(v, p) {
    const u = p.u;
    const w = 0.42 * u;
    if (w < 3) return;
    const s = w / 44; // skala detail, patokan lebar motor 44
    const baseY = p.y;

    ctx.save();
    ctx.translate(p.x, baseY);
    ctx.scale(s, s);

    // bayangan
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 26, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // ban belakang
    ctx.fillStyle = "#101216";
    roundRect(-6, -26, 12, 27, 5);
    ctx.fill();

    // bodi motor
    const bike = ctx.createLinearGradient(-20, -46, 20, -12);
    bike.addColorStop(0, shade(v.color, 30));
    bike.addColorStop(0.55, v.color);
    bike.addColorStop(1, shade(v.color, -36));
    ctx.fillStyle = bike;
    ctx.beginPath();
    ctx.moveTo(-19, -16);
    ctx.quadraticCurveTo(-22, -38, -9, -44);
    ctx.lineTo(9, -44);
    ctx.quadraticCurveTo(22, -38, 19, -16);
    ctx.quadraticCurveTo(8, -10, 0, -11);
    ctx.quadraticCurveTo(-8, -10, -19, -16);
    ctx.closePath();
    ctx.fill();

    // lampu belakang
    const tail = ctx.createRadialGradient(0, -32, 1, 0, -32, 18);
    tail.addColorStop(0, "rgba(255,80,70,0.8)");
    tail.addColorStop(1, "rgba(255,60,50,0)");
    ctx.fillStyle = tail;
    ctx.fillRect(-19, -50, 38, 36);
    ctx.fillStyle = "#e33b32";
    roundRect(-7, -36, 14, 6, 3);
    ctx.fill();

    // jok
    ctx.fillStyle = "#1d2126";
    roundRect(-12, -50, 24, 8, 4);
    ctx.fill();

    // kaki pengendara
    ctx.strokeStyle = "#2c3e50";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-11, -56);
    ctx.lineTo(-21, -34);
    ctx.moveTo(11, -56);
    ctx.lineTo(21, -34);
    ctx.stroke();

    // jaket
    const jacket = ctx.createLinearGradient(-18, -92, 18, -50);
    jacket.addColorStop(0, shade(v.color, -18));
    jacket.addColorStop(1, shade(v.color, -58));
    ctx.fillStyle = jacket;
    ctx.beginPath();
    ctx.moveTo(-17, -50);
    ctx.quadraticCurveTo(-20, -80, -11, -90);
    ctx.quadraticCurveTo(0, -96, 11, -90);
    ctx.quadraticCurveTo(20, -80, 17, -50);
    ctx.quadraticCurveTo(0, -45, -17, -50);
    ctx.closePath();
    ctx.fill();

    // lengan ke setang + spion
    ctx.strokeStyle = shade(v.color, -42);
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-15, -84);
    ctx.quadraticCurveTo(-28, -72, -30, -56);
    ctx.moveTo(15, -84);
    ctx.quadraticCurveTo(28, -72, 30, -56);
    ctx.stroke();
    ctx.strokeStyle = "#20262c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-32, -55);
    ctx.lineTo(32, -55);
    ctx.moveTo(-29, -55);
    ctx.lineTo(-34, -66);
    ctx.moveTo(29, -55);
    ctx.lineTo(34, -66);
    ctx.stroke();
    [-40, 29].forEach(function (mx) {
      ctx.fillStyle = "#20262c";
      roundRect(mx, -72, 11, 7, 2);
      ctx.fill();
      ctx.fillStyle = "#b9d6e4";
      roundRect(mx + 1.5, -70.5, 8, 4, 1.5);
      ctx.fill();
    });

    // helm
    const helmet = ctx.createRadialGradient(-5, -112, 3, 0, -102, 22);
    helmet.addColorStop(0, shade(v.helmet, 42));
    helmet.addColorStop(0.55, v.helmet);
    helmet.addColorStop(1, shade(v.helmet, -42));
    ctx.fillStyle = helmet;
    ctx.beginPath();
    ctx.arc(0, -102, 16, Math.PI, 0);
    ctx.quadraticCurveTo(16, -88, 11, -86);
    ctx.lineTo(-11, -86);
    ctx.quadraticCurveTo(-16, -88, -16, -102);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(-6, -110, 6, 3.2, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#12312d";
    ctx.fillRect(-16, -93, 32, 3.4);

    ctx.restore();
  }

  function drawVehicle(v) {
    const p = project(v.x, v.z);
    if (v.kind === "motor") {
      drawMotor(v, p);
      return;
    }
    const u = p.u;
    let w = 0.88 * u;
    let h = 0.58 * u;
    if (v.kind === "bus" || v.kind === "truk") {
      w = 1.0 * u;
      h = 1.12 * u;
    } else if (v.kind === "angkot") {
      w = 0.86 * u;
      h = 0.8 * u;
    }
    if (w < 4) return;
    const s = w / 92; // skala detail gambar kendaraan
    const x = p.x - w / 2;
    const y = p.y - h;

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
    if (w > 56) {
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
    // posisi layar pemain dari proyeksi yang sama dengan kendaraan
    // lain (z kecil di depan kamera), biar sejajar lajurnya
    const cx = project(playerX, 1.4).x;
    const groundY =
      H - 14 + Math.sin(performance.now() / 90) * (speed > 5 ? 1.6 : 0);
    const lean = steer * 0.16;

    ctx.save();
    ctx.translate(cx, groundY);
    ctx.rotate(lean);
    ctx.scale(0.88, 0.88);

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
    // kendaraan dan objek pinggir digambar bareng urut jarak,
    // yang jauh duluan biar yang dekat menimpa dengan benar
    const sprites = [];
    sideObjects.forEach(function (obj) {
      sprites.push({ z: obj.z, draw: drawSideObject, item: obj });
    });
    vehicles.forEach(function (v) {
      sprites.push({ z: v.z, draw: drawVehicle, item: v });
    });
    sprites.sort(function (a, b) {
      return b.z - a.z;
    });
    sprites.forEach(function (sp) {
      sp.draw(sp.item);
    });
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

    const move = speed * zPerKmh * dt;
    distance += speed * dt * 0.28;
    roadOffset += move;
    score -= dt * (26 + speed * 0.12);

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      // spawn jauh di depan; kalau titik spawn lagi penuh, coba lagi sebentar
      const spawned = spawnVehicle();
      const gap = Math.max(0.9, 1.7 - distance / 9000);
      spawnTimer = spawned ? gap * (0.8 + Math.random() * 0.55) : 0.3;
    }

    moveTraffic(dt, speed);
    vehicles.forEach(function (v) {
      if (!v.counted && v.z < 1.4) {
        v.counted = true;
        const width =
          v.kind === "motor"
            ? 0.4
            : v.kind === "bus" || v.kind === "truk"
              ? 0.78
              : 0.66;
        const gap = Math.abs(v.x - playerX);
        if (gap > width && gap < width + 0.45 && invuln <= 0) {
          score += 120;
          nearMissText = "Nyelip tipis! +120";
          nearMissTimer = 1.1;
        }
      }
    });

    sideObjects.forEach(function (obj) {
      obj.z -= move;
      if (obj.z < 0.5) {
        obj.z += 88;
        obj.kind = Math.floor(Math.random() * 3);
        obj.seed = Math.random();
      }
    });

    // tabrakan
    if (invuln <= 0) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const width =
          v.kind === "motor"
            ? 0.4
            : v.kind === "bus" || v.kind === "truk"
              ? 0.78
              : 0.66;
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
      // tampilan menu: jalan pelan, lalu lintas tetap jalan searah
      const cruise = 32 * zPerKmh * dt;
      roadOffset += cruise;
      moveTraffic(dt, 32);
      sideObjects.forEach(function (obj) {
        obj.z -= cruise;
        if (obj.z < 0.5) obj.z += 88;
      });
    }
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function startGame() {
    resetGame();
    // lalu lintas awal tersebar jauh di depan, pemain menyusul dari belakang
    for (let i = 0; i < 8; i++) {
      spawnVehicle(20 + i * 10 + Math.random() * 5);
    }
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

  // tombol layar penuh, biar di HP lebih gampang mainnya
  const wrap = document.getElementById("nyelip-wrap");
  const fsBtn = document.getElementById("nyelip-fullscreen");
  const fsMsg = document.getElementById("nyelip-fs-msg");

  function isFullscreen() {
    return Boolean(
      document.fullscreenElement || document.webkitFullscreenElement,
    );
  }

  function updateFsBtn() {
    if (fsBtn)
      fsBtn.textContent = isFullscreen() ? "Keluar layar penuh" : "Layar penuh";
  }

  async function toggleFullscreen() {
    if (fsMsg) fsMsg.hidden = true;
    try {
      if (isFullscreen()) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else if (wrap && wrap.requestFullscreen) {
        await wrap.requestFullscreen();
        // kunci miring kalau browser mengizinkan, abaikan kalau tidak
        if (screen.orientation && screen.orientation.lock) {
          try {
            await screen.orientation.lock("landscape");
          } catch (err) {
            void err;
          }
        }
      } else if (wrap && wrap.webkitRequestFullscreen) {
        wrap.webkitRequestFullscreen();
      } else if (fsMsg) {
        // iOS Safari di iPhone belum mendukung fullscreen untuk elemen
        fsMsg.hidden = false;
      }
    } catch (err) {
      void err;
      if (fsMsg) fsMsg.hidden = false;
    }
    updateFsBtn();
    canvas.focus();
  }

  if (fsBtn) fsBtn.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", updateFsBtn);
  document.addEventListener("webkitfullscreenchange", updateFsBtn);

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
