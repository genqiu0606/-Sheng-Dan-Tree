// heart.js — Gemini 3D 粒子爱心 + 照片墙（比 2 手势触发，覆在圣诞树上方）
// 来源：Gemini 按参考视频做的单文件 Three.js 爱心（Taubin 隐式心形体积采样 12000 粒子、
// GPU 双峰心跳、冰蓝白辉光、两排拍立得照片墙），改成：
//  - 透明覆层（不用 EffectComposer/Bloom，辉光靠粒子着色器自身的 core+halo，树一直在后面可见）
//  - 爱心主体跟随手位移动（带平滑跟随），出现/收起都有缩放+淡入淡出过渡
//  - 照片墙用站内 IndexedDB 的真实照片，不足 8 张时用程序生成的冬日占位图补齐
//  - 照片墙前移、爱心后移，照片清楚地浮在爱心前面
// Three.js 来自本地 vendor/three.module.js（离线可用，不走 CDN）。
import * as THREE from 'three';

var PARTICLE_COUNT = 12000;
var PHOTO_COUNT = 8;
var BG_STARS = 1400;
var HEART_Z = -1.0;   // 爱心整体后移
var WALL_Z = 3.2;     // 照片墙前移，盖住爱心前沿的辉光，照片才看得清

var canvas = null, renderer = null, scene = null, camera = null;
var wrapper = null, heartGroup = null, wallGroup = null, bgStars = null;
var heartMaterial = null, cards = [];
var raf = 0, clock = null;
var showT = 0, goal = 0;            // 0 = 藏，1 = 全现；每帧向 goal 靠拢，过渡自然
var target = { x: 0, y: 0 };        // 手位换算成的世界坐标
var ready = false, photosStarted = false;
var readyPromise = null, readyResolve = null;

function easeOutBack(t) {
  var c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// 手位（百分比 0-100）换算成爱心在世界里的目标位置：跟手走，但不跑出画面
function handToWorld(px, py) {
  if (!camera) return { x: 0, y: 0 };
  var halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  var halfW = halfH * camera.aspect;
  var x = (px / 100 - 0.5) * 2 * halfW * 0.55;
  var y = (0.5 - py / 100) * 2 * halfH * 0.45;
  return { x: clamp(x, -halfW * 0.3, halfW * 0.3), y: clamp(y, -halfH * 0.25, halfH * 0.25) };
}

// ---------- 3D 隐式心形采样（Gemini 方案 B：Taubin 公式体积采样） ----------
var colorWhite = new THREE.Color('#ffffff');
var colorIceLight = new THREE.Color('#bae6fd');
var colorIceBlue = new THREE.Color('#38bdf8');
var colorDeepIce = new THREE.Color('#0284c7');

function heartImplicit(x, y, z) {
  var tz = z * 1.15;
  var a = x * x + (9.0 / 4.0) * tz * tz + y * y - 1.0;
  return a * a * a - x * x * y * y * y - (9.0 / 80.0) * tz * tz * y * y * y;
}

function buildHeart() {
  var heartPositions = new Float32Array(PARTICLE_COUNT * 3);
  var colors = new Float32Array(PARTICLE_COUNT * 3);
  var sizes = new Float32Array(PARTICLE_COUNT);
  var seeds = new Float32Array(PARTICLE_COUNT);
  var sampled = 0, guard = 0;
  while (sampled < PARTICLE_COUNT && guard < PARTICLE_COUNT * 40) {
    guard++;
    var rx = (Math.random() * 2 - 1) * 1.35;
    var ry = (Math.random() * 2 - 1) * 1.35;
    var rz = (Math.random() * 2 - 1) * 1.0;
    var val = heartImplicit(rx, ry, rz);
    if (val > 0) continue;
    // 75% 在外壳层（轮廓、顶部心沟清晰），25% 填内部（旋转不空心）
    var isShell = val > -0.14;
    if (!isShell && Math.random() > 0.28) continue;
    var scale = 3.9;
    heartPositions[sampled * 3] = rx * scale;
    heartPositions[sampled * 3 + 1] = (ry - 0.08) * scale;
    heartPositions[sampled * 3 + 2] = rz * scale + HEART_Z;
    var c = new THREE.Color();
    var roll = Math.random();
    if (isShell && roll > 0.52) c.copy(colorWhite).lerp(colorIceLight, Math.random() * 0.35);
    else if (roll > 0.22) c.copy(colorIceLight).lerp(colorIceBlue, Math.random() * 0.7);
    else c.copy(colorIceBlue).lerp(colorDeepIce, Math.random() * 0.6);
    colors[sampled * 3] = c.r; colors[sampled * 3 + 1] = c.g; colors[sampled * 3 + 2] = c.b;
    sizes[sampled] = (Math.random() > 0.9 ? 2.2 : 1.0 + Math.random() * 0.8);
    seeds[sampled] = Math.random() * Math.PI * 2;
    sampled++;
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(heartPositions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  heartMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uGlobal: { value: 0 }
    },
    vertexShader: [
      'attribute vec3 aColor;',
      'attribute float aSize;',
      'attribute float aSeed;',
      'uniform float uTime;',
      'uniform float uPixelRatio;',
      'uniform float uGlobal;',
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'void main() {',
      '  vec3 pos = position;',
      // 真实双峰心跳律动（lub-dub）
      '  float beatPhase = mod(uTime * 1.15, 1.0);',
      '  float lub = exp(-pow((beatPhase - 0.16) * 15.0, 2.0));',
      '  float dub = 0.68 * exp(-pow((beatPhase - 0.34) * 16.0, 2.0));',
      '  float heartbeat = lub + dub;',
      '  float pulseScale = 1.0 + heartbeat * 0.075;',
      '  pos *= pulseScale;',
      '  pos.x += sin(uTime * 1.4 + aSeed) * 0.035;',
      '  pos.y += cos(uTime * 1.2 + aSeed * 1.3) * 0.035;',
      '  pos.z += sin(uTime * 1.1 + aSeed * 0.7) * 0.035;',
      '  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  float twinkle = 0.85 + 0.15 * sin(uTime * 3.2 + aSeed * 4.0);',
      '  gl_PointSize = aSize * (34.0 / -mvPosition.z) * uPixelRatio * (1.0 + heartbeat * 0.18);',
      '  vColor = mix(aColor, vec3(1.0), heartbeat * 0.28);',
      '  vAlpha = twinkle * (0.95 + heartbeat * 0.15) * uGlobal;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vColor;',
      'varying float vAlpha;',
      'void main() {',
      '  vec2 uv = gl_PointCoord - vec2(0.5);',
      '  float dist = length(uv);',
      '  if (dist > 0.5) discard;',
      // 白核收得更紧、更亮，光晕收小——粒子看着是实的亮点，不是一团雾
      '  float core = exp(-dist * dist * 48.0);',
      '  float halo = smoothstep(0.5, 0.05, dist) * 0.32;',
      '  float strength = core + halo;',
      '  vec3 finalColor = mix(vColor, vec3(1.0), core * 0.65);',
      '  gl_FragColor = vec4(finalColor, strength * vAlpha);',
      '}'
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  var pts = new THREE.Points(geo, heartMaterial);
  heartGroup = new THREE.Group();
  heartGroup.add(pts);
  wrapper.add(heartGroup);
}

function buildBackgroundStars() {
  var geo = new THREE.BufferGeometry();
  var pos = new Float32Array(BG_STARS * 3);
  for (var i = 0; i < BG_STARS; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 55;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 40;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 45 - 8;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  var mat = new THREE.PointsMaterial({
    color: 0xbae6fd, size: 0.08, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  bgStars = new THREE.Points(geo, mat);
  scene.add(bgStars);
}

// ---------- 照片墙：两排拍立得（程序生成的占位图先顶上，真实照片到了就换） ----------
function createPlaceholderTexture(index) {
  var cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512;
  var ctx = cv.getContext('2d');
  var themes = [
    { top: '#0c4a6e', bot: '#38bdf8', accent: '#ffffff' },
    { top: '#1e1b4b', bot: '#60a5fa', accent: '#fde047' },
    { top: '#134e4a', bot: '#2dd4bf', accent: '#ccfbf1' },
    { top: '#31102f', bot: '#f472b6', accent: '#ffe4e6' },
    { top: '#172554', bot: '#93c5fd', accent: '#ffffff' },
    { top: '#0f172a', bot: '#0284c7', accent: '#bae6fd' },
    { top: '#3b0764', bot: '#c084fc', accent: '#f3e8ff' },
    { top: '#064e3b', bot: '#34d399', accent: '#fef08a' }
  ];
  var th = themes[index % themes.length];
  var grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, th.top); grad.addColorStop(1, th.bot);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 512);
  for (var i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.12 + Math.random() * 0.45) + ')';
    ctx.arc(Math.random() * 512, Math.random() * 420, 2 + Math.random() * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(7,15,30,0.45)';
  ctx.beginPath();
  ctx.moveTo(0, 512); ctx.lineTo(0, 380);
  ctx.quadraticCurveTo(140, 310, 270, 390);
  ctx.quadraticCurveTo(400, 320, 512, 370);
  ctx.lineTo(512, 512); ctx.fill();
  ctx.save();
  ctx.translate(256, 235);
  ctx.fillStyle = th.accent; ctx.shadowColor = th.accent; ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.moveTo(0, 25);
  ctx.bezierCurveTo(-45, -15, -80, 25, 0, 75);
  ctx.bezierCurveTo(80, 25, 45, -15, 0, 25);
  ctx.fill();
  ctx.restore();
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFrameTexture(index) {
  var cv = document.createElement('canvas');
  cv.width = 350; cv.height = 424;
  var ctx = cv.getContext('2d');
  ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, 350, 424);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 346, 420);
  ctx.fillStyle = '#475569';
  ctx.font = 'italic 600 18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('No.0' + (index + 1) + ' · Winter Love', 175, 392);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWall() {
  wallGroup = new THREE.Group();
  for (var i = 0; i < PHOTO_COUNT; i++) {
    var card = new THREE.Group();
    var frameGeo = new THREE.BoxGeometry(1.75, 2.12, 0.04);
    var frameMat = new THREE.MeshBasicMaterial({ map: createFrameTexture(i), transparent: true, opacity: 0 });
    var frame = new THREE.Mesh(frameGeo, frameMat);
    card.add(frame);
    var photoGeo = new THREE.PlaneGeometry(1.52, 1.52);
    var photoMat = new THREE.MeshBasicMaterial({ map: createPlaceholderTexture(i), transparent: true, opacity: 0 });
    var photo = new THREE.Mesh(photoGeo, photoMat);
    photo.position.set(0, 0.17, 0.023);
    card.add(photo);
    var row = Math.floor(i / 4), col = i % 4;
    var baseX = (col - 1.5) * 2.02;
    var baseY = (0.5 - row) * 2.38 + 0.05;
    var arcZ = Math.abs(col - 1.5) * 0.24 + WALL_Z;
    var rotY = -(col - 1.5) * 0.14;
    var rotZ = ((i % 2 === 0 ? 1 : -1) * (0.03 + (i % 3) * 0.015));
    card.position.set(baseX, baseY, arcZ);
    card.rotation.set(row === 0 ? 0.04 : -0.04, rotY, rotZ);
    card.userData = { basePos: card.position.clone(), baseRot: card.rotation.clone(), phase: i * 0.85, index: i, frameMat: frameMat, photoMat: photoMat };
    card.scale.setScalar(0.001);
    cards.push(card);
    wallGroup.add(card);
  }
  wrapper.add(wallGroup);
}

// 站内真实照片：读 IndexedDB（库 christmas-tree，表 gallery，blob 字段）
function loadRealPhotos() {
  if (photosStarted) return;
  photosStarted = true;
  if (!window.indexedDB) return;
  try {
    var req = window.indexedDB.open('christmas-tree', 1);
    req.onerror = function () {};
    req.onsuccess = function () {
      var db = req.result;
      try {
        var tx = db.transaction('gallery', 'readonly');
        var g = tx.objectStore('gallery').getAll();
        g.onsuccess = function () {
          var recs = g.result || [];
          recs.slice(0, PHOTO_COUNT).forEach(function (rec, idx) {
            if (!rec || !rec.blob) return;
            var url = URL.createObjectURL(rec.blob);
            var img = new Image();
            img.onload = function () {
              var sq = document.createElement('canvas');
              sq.width = 512; sq.height = 512;
              var sctx = sq.getContext('2d');
              var min = Math.min(img.width, img.height);
              var sx = (img.width - min) / 2, sy = (img.height - min) / 2;
              sctx.drawImage(img, sx, sy, min, min, 0, 0, 512, 512);
              var tex = new THREE.CanvasTexture(sq);
              tex.colorSpace = THREE.SRGBColorSpace;
              var card = cards[idx];
              if (card) {
                var old = card.userData.photoMat.map;
                card.userData.photoMat.map = tex;
                card.userData.photoMat.needsUpdate = true;
                if (old) old.dispose();
              }
              URL.revokeObjectURL(url);
            };
            img.onerror = function () { URL.revokeObjectURL(url); };
            img.src = url;
          });
          try { db.close(); } catch (e) {}
        };
        g.onerror = function () { try { db.close(); } catch (e) {} };
      } catch (e) { try { db.close(); } catch (e2) {} }
    };
  } catch (e) {}
}

// ---------- 覆层初始化 ----------
function init() {
  if (ready) return;
  try {
    canvas = document.createElement('canvas');
    canvas.id = 'play-heart3d';
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:40;pointer-events:none;display:none;';
    document.body.appendChild(canvas);
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
    camera.position.set(0, 0.6, 16.5);
    wrapper = new THREE.Group();
    scene.add(wrapper);
    buildHeart();
    buildWall();
    buildBackgroundStars();
    clock = new THREE.Clock();
    window.addEventListener('resize', function () {
      if (!camera || !renderer) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      if (heartMaterial) heartMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    });
    ready = true;
    if (readyResolve) readyResolve();
  } catch (e) {
    ready = false;
    if (readyResolve) readyResolve(); // 让等它的人不再干等（show 会返回 false，不崩）
  }
}

function animate() {
  raf = requestAnimationFrame(animate);
  var dt = Math.min(clock.getDelta(), 0.05);
  var elapsed = clock.getElapsedTime();
  // 向目标靠近：出现/收起都平滑
  showT += (goal - showT) * 0.09;
  if (Math.abs(goal - showT) < 0.005) showT = goal;
  var e = showT < 0.5 ? 2 * showT * showT : 1 - Math.pow(-2 * showT + 2, 2) / 2;
  // 跟随手位（带一点滞后，和谐不抖）
  wrapper.position.x += (target.x - wrapper.position.x) * 0.08;
  wrapper.position.y += (target.y - wrapper.position.y) * 0.08;
  wrapper.scale.setScalar(Math.max(0.001, 0.15 + 0.85 * e));
  // 爱心缓慢自转 + 轻摆，看得出是立体的
  if (heartGroup) {
    heartGroup.rotation.y += dt * 0.32;
    heartGroup.rotation.x = Math.sin(elapsed * 0.3) * 0.08;
  }
  if (bgStars) {
    bgStars.rotation.y = elapsed * 0.015;
    bgStars.material.opacity = 0.45 * showT;
  }
  if (heartMaterial) heartMaterial.uniforms.uTime.value = elapsed;
  if (heartMaterial) heartMaterial.uniforms.uGlobal.value = showT;
  // 照片墙：逐张错峰弹出 + 呼吸浮动
  for (var i = 0; i < cards.length; i++) {
    var card = cards[i];
    var u = card.userData;
    var pop = clamp((e - 0.15 - i * 0.06) / 0.45, 0, 1);
    var s = pop <= 0 ? 0.001 : easeOutBack(pop);
    card.scale.setScalar(Math.max(0.001, s));
    u.frameMat.opacity = showT;
    u.photoMat.opacity = showT;
    var floatY = Math.sin(elapsed * 1.5 + u.phase) * 0.06;
    card.position.set(u.basePos.x, u.basePos.y + floatY, u.basePos.z);
  }
  renderer.render(scene, camera);
  if (goal === 0 && showT <= 0.001) {
    cancelAnimationFrame(raf); raf = 0;
    if (canvas) canvas.style.display = 'none';
  }
}

function ensureLoop() {
  if (!raf) {
    if (canvas) canvas.style.display = 'block';
    raf = requestAnimationFrame(animate);
  }
}

readyPromise = new Promise(function (res) { readyResolve = res; });
init();

window.__ctHeart = {
  ready: ready,
  readyPromise: readyPromise,
  particleCount: PARTICLE_COUNT,
  isShowing: function () { return goal === 1 || showT > 0.02; },
  show: function (px, py) {
    if (!ready) return false;
    if (typeof px === 'number' && typeof py === 'number') target = handToWorld(px, py);
    if (wrapper) { wrapper.position.x = target.x; wrapper.position.y = target.y; }
    goal = 1;
    loadRealPhotos();
    ensureLoop();
    return true;
  },
  hide: function () {
    if (!ready) return false;
    goal = 0;
    ensureLoop();
    return true;
  },
  moveTo: function (px, py) {
    if (!ready) return;
    if (typeof px !== 'number' || typeof py !== 'number') return;
    target = handToWorld(px, py);
  }
};
