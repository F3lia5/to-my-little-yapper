/* ════════════════════════════════════════════════════════════
   SENİN İÇİN — Romantik Lale Bahçesi
   Vanilla JS + Canvas 2D. Kütüphane yok.

   Akış:  gece gökyüzü ve toprak → sapların yükselişi →
          yaprakların açılışı → tomurcukların çiçeğe dönüşmesi →
          mesajın belirmesi.

   Performans notu: Çiçek başları her açılma evresi için bir kez
   küçük bir "sprite" olarak çizilir ve sonra sadece yerleştirilir.
   Arka sıradaki laleler bilerek daha düşük çözünürlüktedir
   (alan derinliği / yumuşak odak etkisi, bedavaya).
   ════════════════════════════════════════════════════════════ */
(() => {
'use strict';

/* ─────────── AYARLAR (kolayca değiştirilebilir) ─────────── */
const CONFIG = {
    tulips:     [11, 18, 28],   // telefon, tablet, masaüstü
    maxTulips:  52,             // dokunarak eklenebilecek en fazla lale
    groundTime: 2.2,            // toprak/atmosfer hazırlanma süresi (sn)
    stagger:    3.0,            // laleler arası başlama dağılımı (sn)
    pollen:     [16, 28, 42],
    fireflies:  [7, 12, 20],
    petals:     [3, 4, 6],
    grassBack:  [60, 100, 150],
    grassFront: [40, 70, 100],
    wind:       1.0
};

/* ─────────── Yardımcılar ─────────── */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const $ = id => document.getElementById(id);

const rgbaCache = new Map();
function rgba(hex, a) {
    let v = rgbaCache.get(hex);
    if (!v) {
        const n = parseInt(hex.slice(1), 16);
        v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        rgbaCache.set(hex, v);
    }
    return `rgba(${v[0]},${v[1]},${v[2]},${a})`;
}

/* ─────────── Lale renk paletleri ───────────
   base: taç yaprağın dibi (hafif yeşilimsi krem)
   mid / tip: gövde ve uç rengi — aralarında yumuşak geçiş
   shade: gölge tonu     flame: kenarlardaki pembe alev geçişi */
const PALETTES = [
    { w: 3, base: '#dfe6c4', mid: '#fbf6e6', tip: '#fffdf4', shade: '#cfc6b6', flame: null },       // fildişi
    { w: 3, base: '#e4e8cf', mid: '#f7f1ee', tip: '#fdf8f7', shade: '#cbbfc4', flame: null },       // kırık beyaz
    { w: 3, base: '#e6ebd2', mid: '#fff8f4', tip: '#fff4f6', shade: '#d6c3cb', flame: '#f0a6bb' },  // beyaz, pembe kenar
    { w: 3, base: '#efdcd0', mid: '#f3c7cd', tip: '#f9dfe3', shade: '#c9959f', flame: null },       // pudra pembesi
    { w: 3, base: '#f2e5d6', mid: '#f9d6df', tip: '#fdeaf0', shade: '#d5a3b3', flame: null },       // açık pastel pembe
    { w: 2, base: '#e9c4c4', mid: '#e993aa', tip: '#f5b8c9', shade: '#b8587a', flame: null },       // gül pembesi
    { w: 2, base: '#f5eee4', mid: '#fbe3ea', tip: '#ec8fab', shade: '#c77d96', flame: null },       // beyazdan gül ucuna
    { w: 2, base: '#ecefd8', mid: '#fff3f3', tip: '#fbe0e8', shade: '#d3b0bd', flame: '#e783a1' }   // beyaz, gül alevli
];
const PAL_TOTAL = PALETTES.reduce((s, p) => s + p.w, 0);
function pickPalette() {
    let r = Math.random() * PAL_TOTAL;
    for (const p of PALETTES) { if ((r -= p.w) <= 0) return p; }
    return PALETTES[0];
}

/* ─────────── Durum ─────────── */
const bgC = $('bg'), sceneC = $('scene');
const bgX = bgC.getContext('2d');
const ctx = sceneC.getContext('2d');
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const windScale = reduceMotion ? .35 : 1;

let W = 0, H = 0, dpr = 1, quality = 1, res = 1, unit = 1, devIdx = 2;
let groundTop = 0, soilBand = 0, gy0 = 0, ghh = 0;
let time = 0, introDone = false, doneAt = 0;
let tulips = [], grass = null, pollen = [], flies = [], petals = [], stars = [], hearts = [], mists = [];
let groundCanvas = null;

const terrainY = x => groundTop + Math.sin(x * .0045 + .6) * H * .011 + Math.sin(x * .013 + 2.1) * H * .005;

function windAt(x, t) {
    const gust = Math.pow(Math.max(0, Math.sin(t * .21 - x * .0028)), 3);
    return (Math.sin(t * .55 + x * .0035) * .5 +
            Math.sin(t * 1.13 + x * .009 + 1.3) * .25 +
            Math.sin(t * .27 + x * .002) * .35 +
            gust * .9) * CONFIG.wind * windScale;
}

/* ─────────── Işık sprite'ları ─────────── */
function makeGlow(rgb) {
    const s = 64, c = document.createElement('canvas');
    c.width = c.height = s;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(.25, `rgba(${rgb},.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, s, s);
    return c;
}
const GLOW_GOLD = makeGlow('255,226,160');
const GLOW_PINK = makeGlow('255,196,214');
const GLOW_SOFT = makeGlow('255,214,226');

/* ════════════ DÜZEN & STATİK KATMANLAR ════════════ */
function layout() {
    W = window.innerWidth; H = window.innerHeight;
    devIdx = W < 640 ? 0 : (W < 1024 ? 1 : 2);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    res = dpr * quality;
    sceneC.width = Math.round(W * res);
    sceneC.height = Math.round(H * res);
    const bs = Math.min(dpr, 1.5);
    bgC.width = Math.round(W * bs);
    bgC.height = Math.round(H * bs);
    unit = clamp(Math.min(W / 480, H / 720), .72, 1.3);
    groundTop = H * .80;
    soilBand = (H - groundTop) * .55;
}

/* Gökyüzü: gece mavisi → mor → gün batımı. Bir kez çizilir. */
function buildBg() {
    const c = bgX, s = bgC.width / W;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.clearRect(0, 0, W, H);

    let g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#060818');
    g.addColorStop(.30, '#150f3a');
    g.addColorStop(.55, '#3a1a55');
    g.addColorStop(.72, '#7a3466');
    g.addColorStop(.84, '#c4607a');
    g.addColorStop(1, '#2a1230');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // ufuktaki sıcak ışık
    g = c.createRadialGradient(W * .5, H * .8, 0, W * .5, H * .8, Math.max(W, H) * .65);
    g.addColorStop(0, 'rgba(255,196,150,.55)');
    g.addColorStop(.25, 'rgba(255,140,150,.28)');
    g.addColorStop(1, 'rgba(255,120,160,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    // yıldızlar
    const ns = Math.round(W * H / 5500);
    for (let i = 0; i < ns; i++) {
        const y = rnd(0, H * .55), a = rnd(.25, .9) * (1 - y / (H * .55));
        c.fillStyle = `rgba(255,244,235,${a.toFixed(3)})`;
        c.beginPath(); c.arc(rnd(0, W), y, rnd(.3, 1.1), 0, TAU); c.fill();
    }

    // uzak tepeler
    const hill = (base, amp, f1, color) => {
        const ph = rnd(0, 6);
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= W + 8; x += 8) {
            c.lineTo(x, base + Math.sin(x * f1 + ph) * amp + Math.sin(x * f1 * 2.7 + ph * 2) * amp * .45);
        }
        c.lineTo(W, H); c.closePath();
        c.fillStyle = color; c.fill();
    };
    hill(H * .745, H * .03, .004, 'rgba(46,22,72,.85)');
    hill(H * .775, H * .022, .006, 'rgba(30,14,50,.95)');

    // bokeh: alan derinliği hissi
    const tints = ['255,190,210', '255,225,180', '220,190,255'];
    const nb = devIdx === 0 ? 14 : 24;
    for (let i = 0; i < nb; i++) {
        const x = rnd(0, W), y = rnd(H * .25, H * .8), r = rnd(10, 44) * unit, a = rnd(.04, .1);
        const t = tints[i % 3];
        g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${t},${a * .5})`);
        g.addColorStop(.7, `rgba(${t},${a})`);
        g.addColorStop(1, `rgba(${t},0)`);
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
}

/* Toprak: gölgeli, dokulu, kenarında hafif ışık. Bir kez çizilir. */
function buildGround() {
    const s = Math.min(dpr, 1.5);
    gy0 = Math.floor(groundTop - H * .035);
    ghh = H - gy0 + 4;
    const gc = document.createElement('canvas');
    gc.width = Math.ceil(W * s); gc.height = Math.ceil(ghh * s);
    const c = gc.getContext('2d');
    c.setTransform(s, 0, 0, s, 0, -gy0 * s);

    const edge = () => {
        c.beginPath(); c.moveTo(-5, terrainY(-5));
        for (let x = 0; x <= W + 10; x += 6) c.lineTo(x, terrainY(x));
    };
    c.beginPath(); c.moveTo(-5, H + 4); c.lineTo(-5, terrainY(-5));
    for (let x = 0; x <= W + 10; x += 6) c.lineTo(x, terrainY(x));
    c.lineTo(W + 5, H + 4); c.closePath();
    const g = c.createLinearGradient(0, groundTop - 12, 0, H);
    g.addColorStop(0, '#46283a'); g.addColorStop(.12, '#2f1a2b');
    g.addColorStop(.5, '#180d19'); g.addColorStop(1, '#07040a');
    c.fillStyle = g; c.fill();

    const n = Math.round(W * H / 2200);
    for (let i = 0; i < n; i++) {
        const x = rnd(0, W), y = rnd(terrainY(x) + 2, H), r = rnd(.5, 2);
        c.fillStyle = Math.random() < .5 ? `rgba(0,0,0,${rnd(.1, .3).toFixed(2)})` : `rgba(255,190,205,${rnd(.03, .1).toFixed(2)})`;
        c.beginPath(); c.ellipse(x, y, r * 1.4, r, 0, 0, TAU); c.fill();
    }
    edge(); c.lineWidth = 7; c.strokeStyle = 'rgba(255,170,170,.05)'; c.stroke();
    edge(); c.lineWidth = 2; c.strokeStyle = 'rgba(255,180,170,.22)'; c.stroke();
    groundCanvas = gc;
}

/* Çimen: üç ton, ton başına tek path (hızlı). */
function buildGrass(instant) {
    const hi = devIdx === 0 ? 0 : (devIdx === 1 ? 1 : 2);
    const mk = (n, front) => {
        const lists = [[], [], []];
        for (let i = 0; i < n; i++) {
            const x = rnd(-10, W + 10);
            let h, y;
            if (front) {
                y = H + rnd(0, 4);
                h = rnd(26, 90) * unit * (1 + Math.abs(x / W - .5) * .9);
            } else {
                y = terrainY(x) + rnd(0, soilBand * .5);
                h = rnd(14, 40) * unit;
            }
            lists[i % 3].push({
                x, y, h, w: rnd(1.2, 2.6) * unit, bend: rnd(-6, 6),
                d: instant ? time - 100 : time + (front ? rnd(1.2, 3.4) : rnd(.6, 2.4))
            });
        }
        return lists;
    };
    grass = { back: mk(CONFIG.grassBack[hi], false), front: mk(CONFIG.grassFront[hi], true) };
}
const GRASS_BACK_COL = ['#2c3f4a', '#35504f', '#3d5a4c'];
const GRASS_FRONT_COL = ['#0f1d20', '#142a28', '#1a2f2a'];

function drawGrass(lists, cols, alpha) {
    ctx.globalAlpha = alpha;
    for (let k = 0; k < 3; k++) {
        const list = lists[k];
        ctx.beginPath();
        let any = false;
        for (let i = 0; i < list.length; i++) {
            const b = list[i];
            const gp = clamp((time - b.d) / 2.4);
            if (gp <= 0) continue;
            const gh = easeOut(gp) * b.h;
            const bend = b.bend * gp + windAt(b.x, time) * (4 + gh * .2);
            ctx.moveTo(b.x - b.w, b.y);
            ctx.quadraticCurveTo(b.x - b.w * .4 + bend * .35, b.y - gh * .6, b.x + bend, b.y - gh);
            ctx.quadraticCurveTo(b.x + b.w * .4 + bend * .35, b.y - gh * .6, b.x + b.w, b.y);
            any = true;
        }
        if (any) { ctx.fillStyle = cols[k]; ctx.fill(); }
    }
    ctx.globalAlpha = 1;
}

/* ════════════ LALE ════════════ */
const STAGES = 14;          // açılma evresi sayısı (sprite)
const HH = 66, HW = 21;     // çiçek başı yüksekliği / yarı genişliği (yerel birim)

/* Tek bir taç yaprak (tepal). Dar sivri uçlu, geniş gövdeli oval. */
function tepal(c, p, o, open) {
    const { rot, dx, h, w, shade, tip } = o;
    c.save();
    c.translate(dx, 0);
    c.rotate(rot);
    const tx = tip * w * .55 * open;

    c.beginPath();
    c.moveTo(0, .8);
    c.bezierCurveTo(-w * 1.08, -h * .05, -w * 1.22, -h * .55, tx - w * .24, -h * .955);
    c.quadraticCurveTo(tx, -h * 1.05, tx + w * .24, -h * .955);
    c.bezierCurveTo(w * 1.22, -h * .55, w * 1.08, -h * .05, 0, .8);
    c.closePath();

    // 1) dipten uca renk geçişi
    let g = c.createLinearGradient(0, 0, 0, -h);
    g.addColorStop(0, p.base); g.addColorStop(.3, p.mid);
    g.addColorStop(.85, p.tip); g.addColorStop(1, p.tip);
    c.fillStyle = g; c.fill();

    // 2) "alev" geçişi: kenarlarda ve uçta pembe
    if (p.flame) {
        g = c.createLinearGradient(-w * 1.1, 0, w * 1.1, 0);
        g.addColorStop(0, rgba(p.flame, .8)); g.addColorStop(.24, rgba(p.flame, .2));
        g.addColorStop(.5, rgba(p.flame, 0));
        g.addColorStop(.76, rgba(p.flame, .2)); g.addColorStop(1, rgba(p.flame, .8));
        c.fillStyle = g; c.fill();
        g = c.createLinearGradient(0, -h * .4, 0, -h);
        g.addColorStop(0, rgba(p.flame, 0)); g.addColorStop(1, rgba(p.flame, .55));
        c.fillStyle = g; c.fill();
    }

    // 3) yuvarlaklık: kenarlarda gölge, ortada ışık, sağda gün batımı sıcaklığı
    g = c.createLinearGradient(-w * 1.1, 0, w * 1.1, 0);
    g.addColorStop(0, rgba(p.shade, .42));
    g.addColorStop(.28, rgba(p.shade, 0));
    g.addColorStop(.62, 'rgba(255,255,255,.13)');
    g.addColorStop(.8, rgba(p.shade, 0));
    g.addColorStop(.93, 'rgba(255,205,170,.10)');
    g.addColorStop(1, rgba(p.shade, .34));
    c.fillStyle = g; c.fill();

    // 4) arkadaki yapraklar daha gölgeli
    if (shade > 0) { c.fillStyle = rgba(p.shade, shade * .55); c.fill(); }

    // 5) dipte yeşilimsi gölge
    g = c.createLinearGradient(0, 0, 0, -h * .4);
    g.addColorStop(0, 'rgba(50,60,30,.24)'); g.addColorStop(1, 'rgba(50,60,30,0)');
    c.fillStyle = g; c.fill();

    // 6) ince kenar ışığı ve damarlar
    c.lineWidth = .8; c.strokeStyle = 'rgba(255,246,248,.28)'; c.stroke();
    c.lineWidth = .6; c.strokeStyle = rgba(p.shade, .22);
    for (let k = -1; k <= 1; k++) {
        c.beginPath();
        c.moveTo(k * w * .18, -h * .04);
        c.quadraticCurveTo(k * w * .85, -h * .5, k * w * .25, -h * .9);
        c.stroke();
    }
    c.restore();
}

/* Çiçek başı: 3 dış + 3 iç taç yaprak, içte organlar.
   b: 0 (tomurcuk) → 1 (tam açık) */
function drawHeadShape(c, T, b) {
    const p = T.pal;
    const open = b * T.openness;
    const hh = HH * (.80 + .20 * b);
    const ww = HW * (.92 + .10 * open);
    const sb = .04 + open * .42;       // arka yaprakların açılması
    const sf = .02 + open * .24;       // ön yaprakların açılması
    const ox = T.yaw * ww * .22 * open;
    const L = T.asym;

    // arka sıra
    tepal(c, p, { rot: T.yaw * .05, dx: ox, h: hh * 1.03, w: ww * 1.04, shade: .5, tip: 0 }, open);
    tepal(c, p, { rot: -sb * (1 - L), dx: ox - ww * .08 * open, h: hh * .99, w: ww, shade: .32, tip: -1 }, open);
    tepal(c, p, { rot: sb * (1 + L), dx: ox + ww * .08 * open, h: hh, w: ww, shade: .32, tip: 1 }, open);

    // çiçeğin içi: koyu boşluk, erkek organlar, dişi organ
    if (open > .18) {
        const a = clamp((open - .18) / .4);
        c.save();
        const rg = c.createRadialGradient(ox, -hh * .2, 1, ox, -hh * .2, ww * .85);
        rg.addColorStop(0, rgba('#2a1a2a', .85 * a));
        rg.addColorStop(1, rgba('#2a1a2a', 0));
        c.fillStyle = rg;
        c.beginPath(); c.ellipse(ox, -hh * .2, ww * .85, hh * .28, 0, 0, TAU); c.fill();
        c.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            const x = ox + (i - 2.5) * ww * .13 * open;
            const yt = -hh * (.44 + .05 * Math.sin(i * 2.1));
            c.strokeStyle = rgba('#d9d3b0', a); c.lineWidth = .9;
            c.beginPath(); c.moveTo(ox + (x - ox) * .4, -hh * .1); c.lineTo(x, yt); c.stroke();
            c.fillStyle = rgba('#3b2a38', a);
            c.beginPath(); c.ellipse(x, yt, 1.7, 3.3, (i - 2.5) * .06, 0, TAU); c.fill();
        }
        c.fillStyle = rgba('#b8cf8c', a);
        c.beginPath(); c.ellipse(ox, -hh * .33, 2.4, 5.5, 0, 0, TAU); c.fill();
        c.restore();
    }

    // ön sıra
    tepal(c, p, { rot: -sf * (1 - L), dx: ox - ww * .17 * open, h: hh * .97, w: ww * .98, shade: .12, tip: -.6 }, open);
    tepal(c, p, { rot: sf * (1 + L), dx: ox + ww * .17 * open, h: hh * .98, w: ww * .98, shade: .14, tip: .6 }, open);
    tepal(c, p, { rot: T.yaw * .04, dx: ox * 1.4, h: hh * .99, w: ww * .93, shade: 0, tip: T.yaw * .5 }, open);
}

/* Çiçek başı sprite'ı (yalnızca evre değişince yeniden çizilir) */
const SP_HALF = Math.ceil(HH * 1.35), SP_UP = Math.ceil(HH * 1.28), SP_DOWN = 10;
function renderSprite(T, stage) {
    const r = res * T.sprRes;
    const w = Math.ceil(2 * SP_HALF * r), h = Math.ceil((SP_UP + SP_DOWN) * r);
    if (!T.spr) { T.spr = document.createElement('canvas'); T.sprCtx = T.spr.getContext('2d'); }
    if (T.spr.width !== w || T.spr.height !== h) { T.spr.width = w; T.spr.height = h; }
    const c = T.sprCtx;
    c.setTransform(r, 0, 0, r, SP_HALF * r, SP_UP * r);
    c.clearRect(-SP_HALF, -SP_UP, 2 * SP_HALF, SP_UP + SP_DOWN);
    drawHeadShape(c, T, stage / STAGES);
    T.stage = stage;
}

/* Yeni lale oluştur */
function makeTulip(o) {
    const d = o.depth;
    const sc = lerp(.55, .95, d) * unit * rnd(.92, 1.08);
    const x = o.x;
    const baseY = Math.max(groundTop + 10 + d * soilBand, terrainY(x) + 7 + d * soilBand) + rnd(-3, 3);
    let stem = o.stemLen !== undefined ? o.stemLen : lerp(.31, .43, d) * H * rnd(.86, 1.14) * (o.tall || 1);
    const headMinY = H * (devIdx === 0 ? .46 : .38);   // mesaj alanına taşmasın
    stem = clamp(stem, 90 * unit, Math.max(100 * unit, baseY - headMinY));

    const hue = rnd(100, 126), sat = rnd(26, 36), l0 = rnd(30, 38) * lerp(.78, 1, d);
    const T = {
        x, baseY, stemLen: stem, sc, d,
        pal: pickPalette(),
        hs: sc * rnd(.94, 1.1),
        lean: ((x - W / 2) / W) * .34 * stem + rnd(-.05, .05) * stem,
        bow: rnd(-.07, .07) * stem,
        neck: rnd(.04, .12) * stem * (Math.random() < .5 ? -1 : 1),
        ph: rnd(0, TAU), f2: rnd(.7, 1.5),
        swayAmp: rnd(5, 9) * unit * (stem / 260),
        flex: rnd(.75, 1.2),
        openness: rnd(.55, 1),
        yaw: rnd(-.6, .6),
        asym: rnd(-.15, .15),
        tilt: rnd(-.16, .16),
        alpha: lerp(.82, 1, smooth(d)),
        sprRes: lerp(.5, 1, smooth(clamp((d - .1) / .7))),    // arka sıra daha yumuşak
        growDur: o.fast ? rnd(2.2, 3) : rnd(3.6, 5),
        bloomDur: o.fast ? rnd(2.2, 3) : rnd(3.2, 4.6),
        birth: o.instant ? time - 200 : time + (o.delay || 0),
        stage: -1, spr: null, sprCtx: null,
        g: 0, b: 0, bRaw: 0, hx: 0, hy: 0,
        user: !!o.user,
        stemCol: `hsl(${hue} ${sat}% ${l0}%)`,
        stemHi: `hsla(${hue + 8} ${sat + 10}% ${l0 + 22}% / .38)`,
        leaves: []
    };

    const nl = Math.random() < .35 ? 3 : 2;
    const sideStart = Math.random() < .5 ? 1 : -1;
    for (let k = 0; k < nl; k++) {
        const side = (k % 2 === 0 ? 1 : -1) * sideStart;
        const lh = rnd(138, 156), ls = rnd(24, 34), ll = rnd(24, 30) * lerp(.78, 1, d);
        T.leaves.push({
            side, sx: side * rnd(1, 5) * sc,
            len: rnd(.3, .52), wid: rnd(7, 11) * sc,
            out: rnd(.35, .7), up: rnd(.7, .92),
            c1x: rnd(.02, .14), c1y: rnd(.8, 1),
            ph: rnd(0, TAU), start: rnd(.1, .3),
            col1: `hsl(${lh} ${ls}% ${ll}%)`,
            col2: `hsl(${lh} ${ls + 4}% ${ll + 8}%)`
        });
    }
    return T;
}

/* Sap eğrisi (u: 0..1, sapın yüzdesi) */
const stemX = (T, u, sw) => T.x + T.lean * Math.pow(u, 1.6) + T.bow * Math.sin(u * Math.PI) + T.neck * Math.pow(u, 5) + sw * u * u;
const stemY = (T, u) => T.baseY - T.stemLen * u + T.stemLen * .035 * Math.pow(u, 6);

const PX = new Float32Array(16), PY = new Float32Array(16);
function strokeStem(N, off) {
    ctx.beginPath();
    ctx.moveTo(PX[0] + off, PY[0]);
    for (let i = 1; i < N; i++) {
        ctx.quadraticCurveTo(PX[i] + off, PY[i], (PX[i] + PX[i + 1]) / 2 + off, (PY[i] + PY[i + 1]) / 2);
    }
    ctx.lineTo(PX[N] + off, PY[N]);
    ctx.stroke();
}

/* Lale yaprağı: uzun, mavimsi yeşil, ortadan kıvrımlı, dalgalı kenarlı */
const LX = new Float32Array(16), LY = new Float32Array(16), LLX = new Float32Array(16), LLY = new Float32Array(16), LRX = new Float32Array(16), LRY = new Float32Array(16);
function drawLeaf(T, L, lg, sway) {
    const N = 12;
    const len = T.stemLen * L.len * easeOut(lg);
    if (len < 4) return;
    const sx = T.x + L.sx, sy = T.baseY - 1;
    const wob = sway * .45 * (.6 + lg * .4);
    const ex = sx + L.side * len * L.out + wob, ey = sy - len * L.up;
    const cx = sx + L.side * len * L.c1x + wob * .2, cy = sy - len * L.c1y;
    const ww = L.wid * (.18 + .82 * easeOut(clamp((lg - .12) / .88)));

    for (let i = 0; i <= N; i++) {
        const t = i / N, mt = 1 - t;
        const x = mt * mt * sx + 2 * mt * t * cx + t * t * ex;
        const y = mt * mt * sy + 2 * mt * t * cy + t * t * ey;
        const dx = 2 * mt * (cx - sx) + 2 * t * (ex - cx);
        const dy = 2 * mt * (cy - sy) + 2 * t * (ey - cy);
        const inv = 1 / (Math.hypot(dx, dy) || 1);
        const nx = -dy * inv, ny = dx * inv;
        const wd = ww * Math.pow(Math.sin(Math.PI * Math.pow(t, .72)), .85) * (1 + .07 * Math.sin(t * 13 + L.ph));
        LX[i] = x; LY[i] = y;
        LLX[i] = x + nx * wd; LLY[i] = y + ny * wd;
        LRX[i] = x - nx * wd; LRY[i] = y - ny * wd;
    }
    // iki yarı farklı tonda (ortadan kıvrım hissi)
    ctx.beginPath(); ctx.moveTo(LX[0], LY[0]);
    for (let i = 1; i <= N; i++) ctx.lineTo(LX[i], LY[i]);
    for (let i = N; i >= 0; i--) ctx.lineTo(LLX[i], LLY[i]);
    ctx.fillStyle = L.col1; ctx.fill();
    ctx.beginPath(); ctx.moveTo(LX[0], LY[0]);
    for (let i = 1; i <= N; i++) ctx.lineTo(LX[i], LY[i]);
    for (let i = N; i >= 0; i--) ctx.lineTo(LRX[i], LRY[i]);
    ctx.fillStyle = L.col2; ctx.fill();
    // orta damar
    ctx.beginPath(); ctx.moveTo(LX[0], LY[0]);
    for (let i = 1; i <= N; i++) ctx.lineTo(LX[i], LY[i]);
    ctx.lineWidth = .8; ctx.strokeStyle = 'rgba(210,235,200,.22)'; ctx.stroke();
}

function renderTulip(T) {
    const t = time - T.birth;
    if (t <= 0) return;
    const g = easeOut(clamp(t / T.growDur));
    const bRaw = clamp((t - T.growDur * .8) / T.bloomDur);
    const b = easeInOut(bRaw);
    T.g = g; T.b = b; T.bRaw = bRaw;

    const sway = windAt(T.x, time) * T.swayAmp * T.flex + Math.sin(time * T.f2 + T.ph) * 1.1 * unit;

    // sap noktaları
    const N = Math.max(2, Math.ceil(10 * g));
    for (let i = 0; i <= N; i++) {
        const u = g * i / N;
        PX[i] = stemX(T, u, sway); PY[i] = stemY(T, u);
    }
    const tipX = PX[N], tipY = PY[N];
    const ang = Math.atan2(tipY - PY[N - 1], tipX - PX[N - 1]);
    T.hx = tipX; T.hy = tipY;

    // yapraklar (sapın arkasında)
    for (let k = 0; k < T.leaves.length; k++) {
        const L = T.leaves[k];
        const lg = clamp((g - L.start) / (1 - L.start));
        if (lg > .01) drawLeaf(T, L, lg, sway);
    }

    // sap
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = T.stemCol; ctx.lineWidth = 3.6 * T.sc;
    strokeStem(N, 0);
    ctx.strokeStyle = T.stemHi; ctx.lineWidth = 1.1 * T.sc;
    strokeStem(N, .9 * T.sc);

    // toprak höyüğü (kökleri örter)
    ctx.fillStyle = '#2b1a27';
    ctx.beginPath(); ctx.ellipse(T.x, T.baseY + 1, 10 * T.sc, 3.6 * T.sc, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,190,.10)';
    ctx.beginPath(); ctx.ellipse(T.x, T.baseY - .5, 6.5 * T.sc, 1.8 * T.sc, 0, 0, TAU); ctx.fill();

    // çiçek başı
    if (g > .16) {
        const emerge = smooth(clamp((g - .16) / .6));
        const hs = T.hs * emerge * (.6 + .4 * b);
        const stage = Math.round(b * STAGES);
        if (T.stage !== stage) renderSprite(T, stage);

        ctx.save();
        ctx.translate(tipX, tipY);
        ctx.rotate(ang + Math.PI / 2 + T.tilt + windAt(T.x, time) * .05);

        // yumuşak parıltı
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = .2 * emerge * (.4 + .6 * b) * (.6 + .4 * T.d);
        const R = 70 * hs;
        ctx.drawImage(GLOW_SOFT, -R, -R * 1.3, R * 2, R * 2);
        ctx.globalCompositeOperation = 'source-over';

        ctx.globalAlpha = T.alpha;
        ctx.drawImage(T.spr, -SP_HALF * hs, -SP_UP * hs, 2 * SP_HALF * hs, (SP_UP + SP_DOWN) * hs);
        ctx.restore();
    }
}

/* ════════════ BAHÇE KURULUMU ════════════ */
function shuffled(n) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

function buildGarden(instant) {
    tulips = [];
    const n = CONFIG.tulips[devIdx];
    const order = shuffled(n);
    for (let i = 0; i < n; i++) {
        const u0 = (i + rnd(.1, .9)) / n;
        tulips.push(makeTulip({
            x: W * (.5 + (u0 - .5) * .92),
            depth: (i * .6180339 + rnd(0, .08)) % 1,
            tall: 1.08 - Math.abs(u0 - .5) * .3,
            delay: CONFIG.groundTime + order[i] / n * CONFIG.stagger + rnd(0, .25),
            instant
        }));
    }
    tulips.sort((a, b) => a.baseY - b.baseY);
}

function buildParticles() {
    pollen = Array.from({ length: CONFIG.pollen[devIdx] }, () => ({ on: false, age: 0, life: 1, x: 0, y: 0, vx: 0, vy: 0, size: 1, fr: rnd(.5, 1.5), ph: rnd(0, TAU) }));
    flies = Array.from({ length: CONFIG.fireflies[devIdx] }, () => ({
        x: rnd(0, W), y: rnd(H * .3, H * .85), a: rnd(0, TAU), sp: rnd(8, 20), size: rnd(1, 2.2), ph: rnd(0, TAU), tw: rnd(.8, 1.8)
    }));
    petals = Array.from({ length: CONFIG.petals[devIdx] }, () => newPetal(true));
    stars = Array.from({ length: 16 }, () => ({ x: rnd(0, W), y: rnd(0, H * .4), r: rnd(.7, 1.5), ph: rnd(0, TAU), sp: rnd(.6, 1.8) }));
    mists = [0, 1, 2].map(i => ({ x: rnd(0, W), sp: (i % 2 ? -1 : 1) * rnd(4, 10), dy: i * .4, a: rnd(.06, .1) }));
}

function newPetal(initial) {
    return {
        x: rnd(0, W), y: initial ? rnd(-H * .2, H * .6) : rnd(-40, -10),
        vy: rnd(14, 26), rot: rnd(0, TAU), vr: rnd(-1, 1), size: rnd(3.5, 6) * unit, ph: rnd(0, TAU),
        col: ['rgba(255,200,215,.7)', 'rgba(255,235,240,.7)', 'rgba(247,170,195,.7)'][Math.floor(Math.random() * 3)]
    };
}

function respawnPollen(p) {
    for (let i = 0; i < 6; i++) {
        const T = tulips[Math.floor(Math.random() * tulips.length)];
        if (T && T.b > .5) {
            p.x = T.hx + rnd(-10, 10) * T.hs; p.y = T.hy - rnd(10, 40) * T.hs;
            p.vx = rnd(-4, 4); p.vy = -rnd(5, 18) * unit;
            p.age = 0; p.life = rnd(5, 11); p.size = rnd(.8, 2) * unit; p.on = true;
            return;
        }
    }
    p.on = false;
}

/* ════════════ ETKİLEŞİMLİ KALPLER ════════════ */
class FloatingHeart {
    constructor(x, y) {
        this.x = x + (Math.random() - .5) * 30;
        this.y = y + (Math.random() - .5) * 20;
        this.size = 7 + Math.random() * 9;
        this.vy = -(1.2 + Math.random() * 1.8) * 60;
        this.vx = (Math.random() - .5) * 1.4 * 60;
        this.alpha = 1;
        this.decay = (.012 + Math.random() * .008) * 60;
        this.rot = (Math.random() - .5) * .5;
        this.color = ['#ff4d6d', '#ff758f', '#ffb3c1', '#f72585'][Math.floor(Math.random() * 4)];
    }
    update(dt) { this.x += this.vx * dt; this.y += this.vy * dt; this.alpha -= this.decay * dt; }
    draw(c) {
        if (this.alpha <= 0) return;
        c.save();
        c.translate(this.x, this.y); c.rotate(this.rot);
        c.scale(this.size / 15, this.size / 15);
        c.globalAlpha = Math.max(0, this.alpha);
        c.fillStyle = this.color;
        c.beginPath();
        c.moveTo(0, 4);
        c.bezierCurveTo(-10, -6, -18, 4, 0, 16);
        c.bezierCurveTo(18, 4, 10, -6, 0, 4);
        c.fill();
        c.restore();
    }
}
function burstHearts(x, y, n, spread) {
    for (let i = 0; i < n; i++) hearts.push(new FloatingHeart(x + (Math.random() - .5) * spread, y));
}

/* ════════════ ÇİZİM DÖNGÜSÜ ════════════ */
function render(dt) {
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const fade = clamp((time - .3) / 2);

    // titreyen yıldızlar
    ctx.fillStyle = '#fff';
    for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        ctx.globalAlpha = (.25 + .55 * (.5 + .5 * Math.sin(time * s.sp + s.ph))) * fade;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // toprak yükselir
    const gr = smooth(clamp(time / 2));
    if (groundCanvas) {
        ctx.globalAlpha = gr;
        ctx.drawImage(groundCanvas, 0, gy0 + (1 - gr) * H * .06, W, ghh);
        ctx.globalAlpha = 1;
    }

    drawGrass(grass.back, GRASS_BACK_COL, .92);

    for (let i = 0; i < tulips.length; i++) renderTulip(tulips[i]);

    // ışık parçacıkları (polen + ateş böcekleri)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < pollen.length; i++) {
        const p = pollen[i];
        if (!p.on) { respawnPollen(p); if (!p.on) continue; }
        p.age += dt;
        if (p.age > p.life) { respawnPollen(p); continue; }
        p.x += (p.vx + Math.sin(time * p.fr + p.ph) * 6 + windAt(p.x, time) * 10) * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = Math.sin(Math.PI * p.age / p.life) * .8;
        const s = p.size * 4;
        ctx.drawImage(GLOW_GOLD, p.x - s, p.y - s, s * 2, s * 2);
    }
    for (let i = 0; i < flies.length; i++) {
        const f = flies[i];
        f.a += (Math.random() - .5) * dt * 3;
        f.x += Math.cos(f.a) * f.sp * dt; f.y += Math.sin(f.a) * f.sp * dt * .6 - 2 * dt;
        if (f.x < -20) f.x = W + 20; else if (f.x > W + 20) f.x = -20;
        if (f.y < H * .15) f.y = H * .85; else if (f.y > H * .92) f.y = H * .3;
        ctx.globalAlpha = (.25 + .6 * (.5 + .5 * Math.sin(time * f.tw + f.ph))) * fade;
        const s = f.size * 5;
        ctx.drawImage(GLOW_PINK, f.x - s, f.y - s, s * 2, s * 2);
    }
    // alçak sis
    for (let i = 0; i < mists.length; i++) {
        const m = mists[i];
        const mw = W * .9, mh = H * .2;
        const x = ((m.x + time * m.sp) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * .3;
        ctx.globalAlpha = m.a * gr * .8;
        ctx.drawImage(GLOW_PINK, x - mw / 2, groundTop - mh / 2 + m.dy * soilBand * .5, mw, mh);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    drawGrass(grass.front, GRASS_FRONT_COL, .96);

    // süzülen taç yapraklar (çiçekler açtıktan sonra)
    if (introDone) {
        for (let i = 0; i < petals.length; i++) {
            const p = petals[i];
            p.y += p.vy * dt; p.rot += p.vr * dt;
            p.x += (Math.sin(time * .8 + p.ph) * 12 + windAt(p.x, time) * 10) * dt;
            if (p.y > groundTop + soilBand) { petals[i] = newPetal(false); continue; }
            ctx.save();
            ctx.translate(p.x, p.y); ctx.rotate(p.rot);
            ctx.scale(1, .4 + .6 * Math.abs(Math.sin(time * 1.2 + p.ph)));
            ctx.fillStyle = p.col;
            ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * .55, 0, 0, TAU); ctx.fill();
            ctx.restore();
        }
    }

    for (let i = hearts.length - 1; i >= 0; i--) {
        hearts[i].update(dt); hearts[i].draw(ctx);
        if (hearts[i].alpha <= 0) hearts.splice(i, 1);
    }
    ctx.globalAlpha = 1;

    // tüm laleler açınca mesajı göster
    if (!introDone && tulips.length) {
        let all = true;
        for (let i = 0; i < tulips.length; i++) { if (!tulips[i].user && tulips[i].bRaw < .97) { all = false; break; } }
        if (all) {
            if (!doneAt) doneAt = time;
            if (time - doneAt > .5) { introDone = true; revealUI(); }
        }
    }
}

let last = 0, ema = 16.7, frames = 0;
function frame(now) {
    requestAnimationFrame(frame);
    if (!last) { last = now; return; }
    const dtm = now - last; last = now;
    const dt = Math.min(.05, dtm / 1000);
    time += dt;
    ema = ema * .95 + Math.min(dtm, 100) * .05;
    // zayıf cihazlarda çözünürlüğü otomatik düşür
    if (++frames % 120 === 0 && ema > 28 && quality > .62) {
        quality = Math.max(.6, quality - .14);
        res = dpr * quality;
        sceneC.width = Math.round(W * res); sceneC.height = Math.round(H * res);
        for (const T of tulips) T.stage = -1;
    }
    render(dt);
}

/* ════════════ ARAYÜZ ════════════ */
const msgEl = $('message'), tEl = $('msgTitle'), bEl = $('msgBody'), sEl = $('msgSign'), hintEl = $('hint');
const DEFAULT_MSG = { title: tEl.textContent.trim(), body: bEl.textContent.trim(), sign: sEl.textContent.trim() };
const STORE_KEY = 'laleBahcesiMesaj';

function applyMsg(m) { tEl.textContent = m.title; bEl.textContent = m.body; sEl.textContent = m.sign; }
try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) applyMsg({ ...DEFAULT_MSG, ...saved });
} catch (e) { /* kayıt yoksa HTML'deki metin kullanılır */ }

function revealUI() {
    msgEl.classList.add('show');
    document.body.classList.add('ready');
    setTimeout(() => hintEl.classList.add('gone'), 14000);
}

/* Dokununca yeni lale dik (orijinal özellik) */
sceneC.addEventListener('pointerdown', e => {
    burstHearts(e.clientX, e.clientY, 5, 24);
    hintEl.classList.add('gone');
    if (tulips.length >= CONFIG.maxTulips) return;
    const depth = rnd(.35, 1);
    const baseGuess = groundTop + 10 + depth * soilBand;
    const T = makeTulip({
        x: e.clientX, depth, user: true, fast: true, delay: 0,
        stemLen: baseGuess - clamp(e.clientY, H * (devIdx === 0 ? .46 : .38), baseGuess - 90 * unit)
    });
    tulips.push(T);
    tulips.sort((a, b) => a.baseY - b.baseY);
});

$('heartsBtn').addEventListener('click', () => {
    for (let i = 0; i < 20; i++) {
        setTimeout(() => burstHearts(W * .25 + Math.random() * W * .5, H * (.42 + Math.random() * .25), 1, 0), i * 50);
    }
});

/* Yeniden büyüt */
function replay() {
    introDone = false; doneAt = 0; time = 0;
    msgEl.classList.remove('show');
    hintEl.classList.remove('gone');
    buildGrass(false);
    buildGarden(false);
}
$('replayBtn').addEventListener('click', replay);

/* Mesajı düzenle */
const editModal = $('editModal');
const inR = $('inRecipient'), inM = $('inMessage'), inS = $('inSender');
function openEdit() {
    inR.value = tEl.textContent.trim(); inM.value = bEl.textContent.trim(); inS.value = sEl.textContent.trim();
    editModal.classList.add('open'); editModal.setAttribute('aria-hidden', 'false');
}
function closeEdit() { editModal.classList.remove('open'); editModal.setAttribute('aria-hidden', 'true'); }
$('editBtn').addEventListener('click', openEdit);
$('closeEditBtn').addEventListener('click', closeEdit);
editModal.addEventListener('pointerdown', e => { if (e.target === editModal) closeEdit(); });
$('saveBtn').addEventListener('click', () => {
    const m = {
        title: inR.value.trim() || DEFAULT_MSG.title,
        body: inM.value.trim() || DEFAULT_MSG.body,
        sign: inS.value.trim() || DEFAULT_MSG.sign
    };
    applyMsg(m);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(m)); } catch (e) {}
    closeEdit();
    msgEl.classList.add('show');
});
$('resetMsgBtn').addEventListener('click', () => {
    applyMsg(DEFAULT_MSG);
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
    inR.value = DEFAULT_MSG.title; inM.value = DEFAULT_MSG.body; inS.value = DEFAULT_MSG.sign;
});
addEventListener('keydown', e => { if (e.key === 'Escape') closeEdit(); });

/* Yeniden boyutlandırma: küçük oynamalarda bahçeyi bozma */
let rt;
addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
        const big = Math.abs(innerWidth - W) > 40 || Math.abs(innerHeight - H) > 150;
        layout(); buildBg(); buildGround();
        if (big) {
            buildGrass(introDone); buildParticles();
            if (introDone) buildGarden(true); else { time = 0; buildGarden(false); }
        } else {
            for (const T of tulips) T.stage = -1;
        }
    }, 200);
});

/* ════════════ PWA ════════════ */
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredPrompt = e; $('installBtn').hidden = false;
});
$('installBtn').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (e) {}
    deferredPrompt = null; $('installBtn').hidden = true;
});
addEventListener('appinstalled', () => { $('installBtn').hidden = true; });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ════════════ BAŞLAT ════════════ */
function start() {
    layout();
    buildBg();
    buildGround();
    buildGrass(false);
    buildParticles();
    buildGarden(false);
    requestAnimationFrame(() => document.body.classList.add('on'));
    requestAnimationFrame(frame);
}
start();

})();
