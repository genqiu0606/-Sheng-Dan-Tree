/* 互动玩法扩展：抓星星小游戏 / 放烟花 / 许愿星
   独立脚本，不改动原有打包代码；等 React 应用挂载出 .dock 后再注入。 */
(function () {
  if (window.__playInit) return;
  window.__playInit = true;

  var GAME_SECONDS = 30;
  var BEST_KEY = "ct_star_best";
  var WISH_KEY = "ct_wishes";
  var COLORS = ["#ffd98a", "#ff9d9d", "#bfe0ee", "#f2c14e", "#e8b4ff", "#9ff0c8"];

  function $(s, r) { return (r || document).querySelector(s); }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }

  /* ---------- 分享链接（站内 /api/gift 本来要后端，GitHub Pages 是纯静态，没有后端） ----------
     在这里把 /api/gift 接到本地，点“生成分享链接”就能用了：
     生成时把祝福（连同照片）存到 localStorage，链接里的 id 还带上祝福（base64），
     朋友点开：同一台设备能看到祝福 + 8 张照片；换台设备也能看到祝福和圣诞树
     （照片只存在发链接这台设备上，想让朋友也看到照片，得把照片当文件放到站里）。 */
  (function () {
    if (window.__ctGiftHooked) return;
    window.__ctGiftHooked = true;
    var origFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : function () { return Promise.reject(new Error("network")); };
    function b64urlEncode(str) {
      return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    function b64urlDecode(s) {
      s = s.replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      return decodeURIComponent(escape(atob(s)));
    }
    function randId() {
      var c = "abcdefghjkmnpqrstuvwxyz23456789", s = "";
      for (var i = 0; i < 8; i++) s += c[Math.floor(Math.random() * c.length)];
      return s;
    }
    window.fetch = function (url, opts) {
      var u = typeof url === "string" ? url : (url && url.url ? String(url.url) : "");
      if (u.indexOf("/api/gift") === -1) return origFetch(url, opts);
      opts = opts || {};
      var method = (opts.method || "GET").toUpperCase();
      // 生成分享：POST /api/gift
      if (method === "POST") {
        var bodyText = typeof opts.body === "string" ? opts.body : "";
        var gift = {};
        try { gift = JSON.parse(bodyText); } catch (e) { gift = {}; }
        var bless = b64urlEncode(JSON.stringify({ name: gift.name || "", message: gift.message || "" }));
        var id = randId() + "." + bless;
        try { localStorage.setItem("ct_gift_" + id, bodyText); } catch (e) {}
        return Promise.resolve(new Response(JSON.stringify({ id: id }), { status: 200, headers: { "content-type": "application/json" } }));
      }
      // 上传音乐：PUT /api/gift?id=...（没传自定义音乐时不会调到；先回成功，不存音频）
      if (method === "PUT") {
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
      }
      // 读分享：GET /api/gift?id=...(&audio=1)
      var m = u.match(/[?&]id=([^&]+)/);
      var id = m ? decodeURIComponent(m[1]) : "";
      if (u.indexOf("audio=1") !== -1) {
        return Promise.resolve(new Response(null, { status: 404 }));
      }
      var stored = null;
      try { stored = localStorage.getItem("ct_gift_" + id); } catch (e) {}
      if (stored) {
        return Promise.resolve(new Response(stored, { status: 200, headers: { "content-type": "application/json" } }));
      }
      // 不在同一台设备：从 id 里解出祝福，照片为空（对方看到祝福和圣诞树）
      var parts = id.split(".");
      if (parts.length >= 2) {
        try {
          var b = JSON.parse(b64urlDecode(parts.slice(1).join(".")));
          var mini = { name: b.name || "", message: b.message || "", removed: [], photos: [], audioName: "", hasAudio: false };
          return Promise.resolve(new Response(JSON.stringify(mini), { status: 200, headers: { "content-type": "application/json" } }));
        } catch (e) {}
      }
      return Promise.resolve(new Response(JSON.stringify({ error: "not-found" }), { status: 404, headers: { "content-type": "application/json" } }));
    };
  })();

  /* ---------- 公开站默认照片 + 祝福对象（第一次打开时种，缺了就补） ----------
     照片存在站里的 photos/ 文件夹：打开时把缺的照片存进浏览器相册
     （IndexedDB），把自带的 8 张默认图藏起来，祝福对象默认写“张妍”，然后刷新一次
     让应用读到。相册里已经有照片（比如你自己 Mac 上那 8 张）就不重复种，名字
     已经填过也不改。每次打开都会补缺的照片，所以哪怕第一次没种上（比如那会儿
     照片还没传到仓库、网络断了一下），下次打开也会自己补好。 */
  (function () {
    if (window.__ctSeeded) return;
    window.__ctSeeded = true;
    var PHOTO_FILES = ["photos/photo-1.jpg", "photos/photo-2.jpg", "photos/photo-3.jpg", "photos/photo-4.jpg", "photos/photo-5.jpg", "photos/photo-6.jpg", "photos/photo-7.jpg", "photos/photo-8.jpg"];
    var SEED_IDS = ["seed-1", "seed-2", "seed-3", "seed-4", "seed-5", "seed-6", "seed-7", "seed-8"];
    var DEFAULT_IDS = ["default-1", "default-2", "default-3", "default-4", "default-5", "default-6", "default-7", "default-8"];
    function lsGet(k) { try { var v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function idbOpen() {
      return new Promise(function (res, rej) {
        var r = indexedDB.open("christmas-tree", 1);
        r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains("gallery")) r.result.createObjectStore("gallery", { keyPath: "id" }); };
        r.onerror = function () { rej(r.error); };
        r.onsuccess = function () { res(r.result); };
      });
    }
    function idbGetAll(db) {
      return new Promise(function (res, rej) {
        var q = db.transaction("gallery", "readonly").objectStore("gallery").getAll();
        q.onsuccess = function () { res(q.result || []); };
        q.onerror = function () { rej(q.error); };
      });
    }
    function idbPut(db, rec) {
      return new Promise(function (res, rej) {
        var q = db.transaction("gallery", "readwrite").objectStore("gallery").put(rec);
        q.onsuccess = function () { res(); };
        q.onerror = function () { rej(q.error); };
      });
    }
    async function seed() {
      var changed = false;
      // 祝福对象默认写张妍（只在没填过名字时写一次）
      var name = lsGet("aurora-noel:name");
      if (!name) { lsSet("aurora-noel:name", "张妍"); changed = true; }
      // 藏起自带的 8 张默认图（只补还没藏的）
      var removed = lsGet("ct_removed_defaults");
      if (!Array.isArray(removed)) removed = [];
      var missing = DEFAULT_IDS.filter(function (id) { return removed.indexOf(id) === -1; });
      if (missing.length) { lsSet("ct_removed_defaults", removed.concat(missing)); changed = true; }
      // 补缺的照片：只种还没存进去的那几张（相册里已有自己的照片时，一张也不种）
      try {
        var db = await idbOpen();
        var all = await idbGetAll(db);
        var have = {};
        all.forEach(function (r) { have[r.id] = true; });
        var hasOwn = all.some(function (r) { return SEED_IDS.indexOf(r.id) === -1; });
        if (!hasOwn) {
          for (var i = 0; i < PHOTO_FILES.length; i++) {
            if (have[SEED_IDS[i]]) continue;
            try {
              var resp = await fetch(PHOTO_FILES[i]);
              if (!resp.ok) continue;
              var blob = await resp.blob();
              await idbPut(db, { id: SEED_IDS[i], name: "photo-" + (i + 1) + ".jpg", blob: blob });
              changed = true;
            } catch (e) { /* 某张读不到就跳过，下次打开再补 */ }
          }
        }
        db.close();
      } catch (e) { /* 浏览器不支持 IndexedDB 就跳过 */ }
      // 改过东西就刷新一次，让应用读到新相册和新名字。
      // 只在确实改了东西时才刷，刷完东西就齐了，下次打开不会再刷，不会死循环。
      if (changed) {
        try { location.reload(); } catch (e) {}
      }
    }
    setTimeout(seed, 600);
  })();

  /* ---------- 小音效（WebAudio，无需音频文件） ---------- */
  var actx = null;
  function beep(freq, dur) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = "triangle"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + dur);
    } catch (e) {}
  }

  /* ---------- 找到 3D 画布，在指定位置模拟一次“按住绽放” ---------- */
  function canvasEl() {
    return $(".world canvas") || $(".world") || document.body;
  }
  function makePointer(type, x, y) {
    var init = { bubbles: true, cancelable: true, clientX: x, clientY: y,
      pointerId: 1, isPrimary: true, button: 0, buttons: (type === "pointerdown" || type === "pointermove") ? 1 : 0, pointerType: "mouse" };
    try { return new PointerEvent(type, init); }
    catch (e) { return new MouseEvent(type, init); }
  }
  function pressAt(x, y, holdMs) {
    var el = canvasEl();
    el.dispatchEvent(makePointer("pointerdown", x, y));
    setTimeout(function () {
      el.dispatchEvent(makePointer("pointerup", x, y));
      window.dispatchEvent(makePointer("pointerup", x, y));
    }, holdMs || 500);
  }

  /* ---------- 烟花 ---------- */
  var fireBusy = false;
  function fireworks(btn) {
    if (fireBusy) return;
    fireBusy = true;
    if (btn) { btn.disabled = true; setTimeout(function () { btn.disabled = false; fireBusy = false; }, 2600); }
    snowBurst();
    var layer = $("#play-layer");
    for (var i = 0; i < 6; i++) {
      (function (n) {
        setTimeout(function () {
          var x = window.innerWidth * (0.15 + Math.random() * 0.7);
          var y = window.innerHeight * (0.2 + Math.random() * 0.4);
          pressAt(x, y, 550);
          for (var j = 0; j < 14; j++) {
            var d = document.createElement("span");
            d.className = "play-fire-dot";
            d.style.left = x + "px"; d.style.top = y + "px";
            d.style.background = COLORS[(Math.random() * COLORS.length) | 0];
            var a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 90;
            d.style.setProperty("--dx", Math.cos(a) * r + "px");
            d.style.setProperty("--dy", Math.sin(a) * r + "px");
            layer.appendChild(d);
            setTimeout(function (el) { el.remove(); }, 950, d);
          }
          beep(520 + Math.random() * 320, 0.25);
        }, n * 220);
      })(i);
    }
  }

  /* ---------- 抓星星小游戏 ---------- */
  var game = null;
  function layer() {
    var l = $("#play-layer");
    if (!l) {
      l = document.createElement("div");
      l.id = "play-layer"; l.className = "play-layer";
      document.body.appendChild(l);
    }
    return l;
  }
  function hud() {
    var h = $("#play-hud");
    if (!h) {
      h = document.createElement("div");
      h.id = "play-hud"; h.className = "play-hud";
      h.innerHTML = '<span>⭐ 得分 <b id="play-score">0</b></span>' +
        '<span>⏱ <b id="play-time">' + GAME_SECONDS + '</b>s</span>' +
        '<span class="combo" id="play-combo"></span>' +
        '<button type="button" id="play-quit">结束</button>';
      document.body.appendChild(h);
      $("#play-quit").addEventListener("click", endGame);
    }
    return h;
  }
  function spawnStar() {
    if (!game) return;
    var alive = document.querySelectorAll(".play-star").length;
    if (alive >= 6) return;
    var s = document.createElement("button");
    var gold = Math.random() < 0.16;
    var silver = !gold && Math.random() < 0.25;
    s.type = "button";
    s.className = "play-star" + (gold ? " gold" : silver ? " silver" : "");
    s.textContent = gold ? "🌟" : "⭐";
    var size = 26 + Math.random() * 20;
    s.style.fontSize = size + "px";
    s.style.left = (6 + Math.random() * 86) + "vw";
    s.style.top = (120 + Math.random() * Math.max(80, window.innerHeight - 300)) + "px";
    s.dataset.points = gold ? 30 : silver ? 20 : 10;
    s.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (!game) return;
      var now = Date.now();
      game.combo = now - game.lastTap < 1500 ? game.combo + 1 : 1;
      game.lastTap = now;
      var pts = parseInt(s.dataset.points, 10) * (game.combo >= 3 ? 2 : 1);
      game.score += pts;
      $("#play-score").textContent = game.score;
      $("#play-combo").textContent = game.combo >= 3 ? "连击 x" + game.combo + " 双倍！" : "";
      beep(gold ? 880 : 620 + game.combo * 30, 0.12);
      var f = document.createElement("span");
      f.className = "play-float-score";
      f.textContent = "+" + pts;
      f.style.left = s.style.left; f.style.top = s.style.top;
      layer().appendChild(f);
      setTimeout(function () { f.remove(); }, 850);
      s.classList.add("pop");
      setTimeout(function () { s.remove(); }, 280);
    });
    layer().appendChild(s);
    setTimeout(function () { if (s.parentNode && !s.classList.contains("pop")) s.remove(); }, 2400);
  }
  function startGame() {
    if (game) return;
    game = { score: 0, combo: 0, lastTap: 0, left: GAME_SECONDS, timers: [] };
    $("#play-score").textContent = "0";
    $("#play-time").textContent = GAME_SECONDS;
    $("#play-combo").textContent = "";
    hud().classList.add("on");
    beep(660, 0.15);
    game.timers.push(setInterval(spawnStar, 650));
    game.timers.push(setInterval(function () {
      if (!game) return;
      game.left -= 1;
      $("#play-time").textContent = Math.max(0, game.left);
      if (game.left <= 0) endGame();
    }, 1000));
    spawnStar(); spawnStar();
  }
  function endGame() {
    if (!game) return;
    game.timers.forEach(clearInterval);
    var score = game.score;
    game = null;
    document.querySelectorAll(".play-star").forEach(function (s) { s.remove(); });
    hud().classList.remove("on");
    var best = parseInt(read(BEST_KEY, "0"), 10) || 0;
    if (score > best) { best = score; store(BEST_KEY, String(best)); }
    beep(780, 0.2); setTimeout(function () { beep(1040, 0.3); }, 160);
    showOverlay(
      '<h2>⭐ 时间到！</h2>' +
      '<div class="big">' + score + ' 分</div>' +
      '<p>' + (score >= best && score > 0 ? "新纪录！你就是今晚的摘星冠军。" : "最高纪录：" + best + " 分，再来一把破纪录吧。") + '</p>',
      [{ label: "再来一局", cls: "primary", fn: function () { hideOverlay(); startGame(); } },
       { label: "关闭", cls: "ghost", fn: hideOverlay }]
    );
  }

  /* ---------- 许愿星 ---------- */
  function wishOverlay() {
    showOverlay(
      '<h2>✦ 许个愿</h2><p>写下你的圣诞愿望，放飞一颗星星。它会升上夜空，愿望也会留在这里。</p>' +
      '<input id="play-wish-input" maxlength="24" placeholder="比如：希望马刺今年夺冠" autocomplete="off" />' +
      '<p id="play-wish-count"></p>',
      [{ label: "放飞这个愿望", cls: "primary", fn: flyWish },
       { label: "关闭", cls: "ghost", fn: hideOverlay }]
    );
    var wishes = JSON.parse(read(WISH_KEY, "[]"));
    $("#play-wish-count").textContent = wishes.length ? "这里已经收集了 " + wishes.length + " 个愿望。" : "";
    var input = $("#play-wish-input");
    input.focus();
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") flyWish(); });
  }
  function flyWish() {
    var input = $("#play-wish-input");
    if (!input) return;
    var text = input.value.trim();
    if (!text) { input.focus(); input.placeholder = "先写下愿望，再放飞哦"; return; }
    var wishes = JSON.parse(read(WISH_KEY, "[]"));
    wishes.push({ t: text, at: Date.now() });
    store(WISH_KEY, JSON.stringify(wishes.slice(-20)));
    hideOverlay();
    var w = document.createElement("div");
    w.className = "play-wish-fly";
    w.style.left = (20 + Math.random() * 55) + "vw";
    w.style.top = "62vh";
    w.innerHTML = '<span class="wstar">✦</span>' + text.replace(/</g, "&lt;");
    document.body.appendChild(w);
    setTimeout(function () { w.remove(); }, 6100);
    beep(880, 0.2); setTimeout(function () { beep(1174, 0.35); }, 180);
  }

  /* ---------- 通用弹窗 ---------- */
  function overlayEl() {
    var o = $("#play-overlay");
    if (!o) {
      o = document.createElement("div");
      o.id = "play-overlay"; o.className = "play-overlay";
      o.innerHTML = '<div class="play-card" id="play-card"></div>';
      o.addEventListener("click", function (e) { if (e.target === o) hideOverlay(); });
      document.body.appendChild(o);
    }
    return o;
  }
  function showOverlay(html, buttons) {
    var card = $("#play-card", overlayEl());
    card.innerHTML = html + '<div class="row" id="play-card-btns"></div>';
    var row = $("#play-card-btns");
    buttons.forEach(function (b) {
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = b.cls; btn.textContent = b.label;
      btn.addEventListener("click", b.fn);
      row.appendChild(btn);
    });
    overlayEl().classList.add("on");
  }
  function hideOverlay() { overlayEl().classList.remove("on"); }

  /* ---------- 手势扩展：挥手加速旋转 / 捏合播放照片 ----------
     读应用自己的手势光标（.hand-cursor）：位置由手的位置驱动，
     data-pinch 由应用的手势识别给出。不另开摄像头，不改打包代码。 */
  var cursorEl = null, cursorHooked = false;
  var samples = [];          // {t, x} 最近 1.5 秒的光标横坐标（百分比）
  var lastWaveAt = 0, lastPinchClickAt = 0;
  var pinchTimer = null, pinchFired = false;
  var samplerOn = false;

  function cursorPos() {
    var c = $(".hand-cursor");
    if (!c) return null;
    /* 注意：不要用 getComputedStyle 判断显隐。打包 CSS 里有
       `.hand-cursor{display:none!important}`（只为隐藏跟随手的金环），
       计算样式永远是 none，会让挥手/捏合永远读不到位置。
       应用本身用行内 style.display="block"/"none" 表示手是否出现，
       所以只看行内样式；行内未设置时（""）也不拦截，靠下面的 left/top 判空。 */
    if (c.style.display === "none") return null;
    var x = parseFloat(c.style.left), y = parseFloat(c.style.top);
    if (isNaN(x) || isNaN(y)) return null;
    return { x: x, y: y, pinch: c.dataset.pinch === "true" };
  }
  function cursorClient(p) {
    return { x: p.x / 100 * window.innerWidth, y: p.y / 100 * window.innerHeight };
  }
  function safeDispatch(el, ev) { try { el.dispatchEvent(ev); } catch (e) {} }
  function dragOnCanvas(x0, y0, x1, y1) {
    var el = canvasEl();
    safeDispatch(el, makePointer("pointerdown", x0, y0));
    var steps = 8, i = 0;
    var iv = setInterval(function () {
      i += 1;
      var t = i / steps;
      safeDispatch(el, makePointer("pointermove", x0 + (x1 - x0) * t, y0 + (y1 - y0) * t));
      if (i >= steps) {
        clearInterval(iv);
        safeDispatch(el, makePointer("pointerup", x1, y1));
        safeDispatch(window, makePointer("pointerup", x1, y1));
      }
    }, 24);
  }
  function clickAt(x, y) {
    var el = canvasEl();
    safeDispatch(el, makePointer("pointerdown", x, y));
    setTimeout(function () {
      safeDispatch(el, makePointer("pointerup", x, y));
      safeDispatch(window, makePointer("pointerup", x, y));
    }, 120);
  }
  function toast(msg) {
    var t = $("#play-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "play-toast"; t.className = "play-toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("on"); }, 1600);
  }
  function onWave(dir) {
    var now = Date.now();
    if (now - lastWaveAt < 900) return;
    lastWaveAt = now;
    var p = cursorPos();
    if (!p) return;
    var c = cursorClient(p);
    dragOnCanvas(c.x, c.y, c.x + dir * 300, c.y);
    beep(520, 0.12);
    toast("✦ 挥手加速旋转");
  }
  function checkWave() {
    var now = Date.now();
    samples = samples.filter(function (s) { return now - s.t < 1500; });
    if (samples.length < 4) return;
    var legs = [], lastExtreme = samples[0].x, dir = 0;
    for (var i = 1; i < samples.length; i++) {
      var d = samples[i].x - samples[i - 1].x;
      if (d === 0) continue;
      var nd = d > 0 ? 1 : -1;
      if (dir === 0) dir = nd;
      if (nd !== dir && Math.abs(samples[i - 1].x - lastExtreme) >= 6) {
        legs.push(dir); lastExtreme = samples[i - 1].x; dir = nd;
      }
    }
    if (Math.abs(samples[samples.length - 1].x - lastExtreme) >= 6) legs.push(dir);
    if (legs.length >= 2) { onWave(legs[legs.length - 1]); samples = []; return; }
    var a = samples[0], b = samples[samples.length - 1];
    if (Math.abs(b.x - a.x) >= 30 && b.t - a.t <= 800) { onWave(b.x > a.x ? 1 : -1); samples = []; }
  }
  function sampleCursor() {
    var p = cursorPos();
    if (!p) return;
    samples.push({ t: Date.now(), x: p.x });
    checkWave();
  }
  function onPinchChange(pinch) {
    // 捏合不再点按放大照片了——放大照片现在是 OK 手势分区做的。
    // 捏合时树自己会绽开（应用自己的 spread），不需要再发合成点击，
    // 免得点到场景里的照片、跟 OK 的放大打架。
    clearTimeout(pinchTimer);
    pinchFired = false;
  }
  function ensureGestureHooks() {
    var c = $(".hand-cursor");
    if (!c) return;
    if (cursorEl === c && cursorHooked) return;
    cursorEl = c; cursorHooked = true;
    var ob = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        if (m.attributeName === "data-pinch") onPinchChange(c.dataset.pinch === "true");
      });
    });
    ob.observe(c, { attributes: true, attributeFilter: ["data-pinch"] });
    onPinchChange(c.dataset.pinch === "true");
  }
  function startSampler() {
    if (samplerOn) return; samplerOn = true;
    setInterval(sampleCursor, 50);
    if (!mpTimerOn) { mpTimerOn = true; setInterval(mpTick, 200); }
  }

  /* ---------- 比 3：星光漂浮（只呈现效果，不切模式） ----------
     不碰应用的展示模式——点面板切模式会闪屏、还切不回来。
     星光漂浮的样子直接用代码植入：一层全屏画布，金色+白色的星星粒子
     从树身向外漂浮、闪烁，像整棵树散成了星光。比 3 按住就出现，
     松手/换手势就淡出，树一直是圣诞树。 */
  var starfloatOn = false, starfloatRaf = 0, starfloatPts = null;
  function starfloatEl() {
    var c = $("#play-starfloat");
    if (c) return c;
    c = document.createElement("canvas");
    c.id = "play-starfloat"; c.className = "play-starfloat";
    document.body.appendChild(c);
    return c;
  }
  function starfloatPoints(w, h) {
    if (starfloatPts) return starfloatPts;
    starfloatPts = [];
    var cy = h * .55;
    var i;
    // A 组：从树身出发，向外飘散（树散成星光）
    for (i = 0; i < 260; i++) {
      var r = Math.pow(Math.random(), .6);
      var y0 = cy - h * .32 + r * h * .55;
      var half = (y0 - (cy - h * .32)) / (h * .55) * w * .22 + 8;
      var sx = w * .5 + (Math.random() * 2 - 1) * half;
      starfloatPts.push({
        x: sx, y: y0,
        vx: (sx - w * .5) / w * 1.1 + (Math.random() - .5) * .2,
        vy: -(.5 + Math.random() * 1.1),
        r: .9 + Math.random() * 1.4,
        p: Math.random() * Math.PI * 2,
        c: Math.random() < .62 ? "#ffd98a" : (Math.random() < .5 ? "#fff6dd" : "#ffffff"),
        g: 0
      });
    }
    // B 组：满屏漂浮的细小星光，氛围一出来就有
    for (i = 0; i < 220; i++) {
      starfloatPts.push({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - .5) * .15,
        vy: -(.05 + Math.random() * .25),
        r: .7 + Math.random() * 1.2,
        p: Math.random() * Math.PI * 2,
        c: Math.random() < .55 ? "#ffd98a" : "#ffffff",
        g: 1
      });
    }
    return starfloatPts;
  }
  function drawStarfloat(now) {
    var cv = $("#play-starfloat");
    if (!starfloatOn || !cv) { starfloatRaf = 0; return; }
    var ctx = cv.getContext("2d");
    if (!ctx) { starfloatRaf = 0; return; }
    var W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    var pts = starfloatPoints(W, H);
    for (var i = 0; i < pts.length; i++) {
      var pt = pts[i];
      pt.x += pt.vx; pt.y += pt.vy;
      if (pt.y < -10 || pt.x < -10 || pt.x > W + 10) {
        if (pt.g === 0) {
          // A 组飘出去了：回到树身附近重新出发
          var r2 = Math.pow(Math.random(), .6);
          var y0 = H * .23 + r2 * H * .55;
          var half = (y0 - H * .23) / (H * .55) * W * .22 + 8;
          var sx = W * .5 + (Math.random() * 2 - 1) * half;
          pt.x = sx; pt.y = y0;
          pt.vx = (sx - W * .5) / W * 1.1 + (Math.random() - .5) * .2;
        } else {
          // B 组：随机回到屏幕里
          pt.x = Math.random() * W; pt.y = H + 6;
        }
      }
      var tw = .45 + .55 * Math.abs(Math.sin(now / 420 + pt.p));
      var g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r * 3.5);
      g.addColorStop(0, pt.c);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = tw * .95;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = Math.min(1, tw);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * .7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    starfloatRaf = requestAnimationFrame(drawStarfloat);
  }
  function showStarfloat(on) {
    starfloatOn = on;
    var cv = starfloatEl();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (cv.width !== Math.floor(window.innerWidth * dpr) || cv.height !== Math.floor(window.innerHeight * dpr)) {
      cv.width = Math.floor(window.innerWidth * dpr);
      cv.height = Math.floor(window.innerHeight * dpr);
      starfloatPts = null;
    }
    cv.classList.toggle("on", on);
    if (on && !starfloatRaf) starfloatRaf = requestAnimationFrame(drawStarfloat);
    if (!on && starfloatRaf) { cancelAnimationFrame(starfloatRaf); starfloatRaf = 0; }
  }
  // 压暗层：比 2 / 比 3 时把树压暗一点，星光和爱心才看得清（不切模式，松手就恢复）
  function showDim(on) {
    var d = $("#play-dim");
    if (on) {
      if (!d) {
        d = document.createElement("div");
        d.id = "play-dim"; d.className = "play-dim";
        document.body.appendChild(d);
      }
      d.classList.add("on");
    } else if (d) {
      d.classList.remove("on");
    }
  }

  /* ---------- 展示模式切换：比 2 / 比 3 用应用自己的“星光漂浮” ----------
     用户确认：手势 3 就是截图里那个画面——应用自己的星光漂浮模式
     （树散成星光、极光、漂浮的照片圆牌），不是我画的星星覆层。
     所以比 2 / 比 3 时直接切应用的模式，松手切回圣诞树。
     面板要打开才能点模式按钮，但面板会闪屏——打开后立刻把 dialog 藏起来
     （透明 + 背板透明），点完再关，用户看不到面板。切完读顶栏 .status 验一下。 */
  function readAppMode() {
    var st = document.querySelector(".status");
    if (!st) return null;
    var t = st.textContent || "";
    if (t.indexOf("星光漂浮") !== -1) return "float";
    if (t.indexOf("圣诞树") !== -1) return "tree";
    return null;
  }
  var appModeSwitching = null;
  function setAppMode(mode) {
    // 测试钩子：jsdom 里没有面板，测试用 window.__ctModeSwitch 桩代替
    if (typeof window.__ctModeSwitch === "function") return window.__ctModeSwitch(mode);
    if (readAppMode() === mode) return Promise.resolve(true);
    if (appModeSwitching) {
      return appModeSwitching.then(function () { return setAppMode(mode); });
    }
    appModeSwitching = doSetAppMode(mode).then(function (ok) { appModeSwitching = null; return ok; }, function () { appModeSwitching = null; return false; });
    return appModeSwitching;
  }
  function doSetAppMode(mode) {
    return new Promise(function (resolve) {
      var done = false;
      var styleEl = null;
      var finish = function (ok) { if (!done) { done = true; resolve(ok); } };
      var cleanup = function () {
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
        styleEl = null;
      };
      var closePanel = function () {
        var dlg = document.querySelector("dialog.panel");
        if (dlg) {
          var cb = dlg.querySelector('button[aria-label="关闭面板"]');
          try { if (cb) cb.click(); } catch (e) {}
        }
        cleanup();
      };
      // 藏面板：透明 + 背板透明
      var hidePanel = function () {
        if (!styleEl) {
          styleEl = document.createElement("style");
          styleEl.textContent = "dialog.panel{opacity:0!important;pointer-events:none!important}dialog.panel::backdrop{background:transparent!important}";
          document.head.appendChild(styleEl);
        }
      };
      // 找“圣诞布置”按钮打开设置面板
      var openBtn = null;
      var btns = document.querySelectorAll(".dock button");
      for (var i = 0; i < btns.length; i++) {
        if ((btns[i].textContent || "").indexOf("圣诞布置") !== -1) { openBtn = btns[i]; break; }
      }
      if (!openBtn) { finish(false); return; }
      try { openBtn.click(); } catch (e) { finish(false); return; }
      var waited = 0;
      var iv = setInterval(function () {
        waited += 40;
        var dlg = document.querySelector("dialog.panel");
        if (dlg) {
          clearInterval(iv);
          hidePanel();
          var seg = dlg.querySelector('div.segmented[aria-label="展示模式"]');
          var target = null;
          if (seg) {
            var bs = seg.querySelectorAll("button");
            for (var k = 0; k < bs.length; k++) {
              var t = bs[k].textContent || "";
              if (mode === "float" && t.indexOf("星光漂浮") !== -1) target = bs[k];
              if (mode === "tree" && t.indexOf("圣诞树") !== -1) target = bs[k];
            }
          }
          if (!target) { closePanel(); finish(false); return; }
          try { target.click(); } catch (e) { closePanel(); finish(false); return; }
          closePanel();
          var vwait = 0;
          var viv = setInterval(function () {
            vwait += 50;
            if (readAppMode() === mode) { clearInterval(viv); finish(true); }
            else if (vwait > 1200) { clearInterval(viv); finish(false); }
          }, 50);
          return;
        }
        if (waited > 1500) { clearInterval(iv); finish(false); }
      }, 40);
    });
  }

  /* ---------- 比 2：Gemini 3D 粒子爱心 + 照片墙（heart.js 覆层） ----------
     爱心本体在 heart.js 里（Three.js 覆层，6800 粒子 Taubin 立体心 + 心跳 + 两排拍立得，
     照片用站内 IndexedDB 的真实照片）。这里只负责触发和跟手：
     出现时从手的位置长出来，捏着的时候爱心跟手移动，松开缩回手的位置收起。 */
  var geminiHeartOn = false, heartFollowRaf = 0;
  function heartHandPos() {
    var p = cursorPos();
    return p ? { x: p.x, y: p.y } : null;
  }
  function heartFollowTick() {
    if (!geminiHeartOn) { heartFollowRaf = 0; return; }
    var h = window.__ctHeart;
    if (h && h.moveTo) {
      var p = heartHandPos();
      if (p) h.moveTo(p.x, p.y);
    }
    heartFollowRaf = requestAnimationFrame(heartFollowTick);
  }
  function showGeminiHeart(on) {
    geminiHeartOn = on;
    var h = window.__ctHeart;
    if (on) {
      if (!h || !h.ready) {
        // 爱心模块还在加载（第一次打开页面时）：等它就绪再出现
        toast("✦ 爱心加载中，稍等一下再比 2");
        if (h && h.readyPromise) {
          h.readyPromise.then(function () {
            if (geminiHeartOn) {
              var p = heartHandPos();
              window.__ctHeart.show(p ? p.x : 50, p ? p.y : 42);
              if (!heartFollowRaf) heartFollowRaf = requestAnimationFrame(heartFollowTick);
            }
          });
        }
        return;
      }
      var p = heartHandPos();
      h.show(p ? p.x : 50, p ? p.y : 42);
      if (!heartFollowRaf) heartFollowRaf = requestAnimationFrame(heartFollowTick);
    } else {
      if (heartFollowRaf) { cancelAnimationFrame(heartFollowRaf); heartFollowRaf = 0; }
      if (h && h.hide) h.hide();
    }
  }
  /* ---------- 手势数手指：1 指放烟花+落雪 / 2 指 3D 爱心+照片墙 / 3 指星光漂浮 ----------
     应用自己的识别只分 fist/pinch/open/hover，分不出伸了几根手指。
     这里复用站内已有的 mediapipe/hands/hands.js，再开一个轻量 Hands 实例
     （modelComplexity 0），直接读应用摄像头画面的 video 元素来数手指，
     不再另开一路摄像头。 */
  var mpHands = null, mpLoading = false, mpReady = false, mpTimerOn = false;
  var fingerState = "none";       // one | two | three | none
  var fingerCandidate = "none", fingerStable = 0;

  function fingerCount(lm) {
    // lm: 21 个点 {x,y}；手指伸直 = 指尖离手腕比指根关节更远（与手朝向无关）
    function ext(tip, pip) {
      var d1 = Math.hypot(lm[tip].x - lm[0].x, lm[tip].y - lm[0].y);
      var d2 = Math.hypot(lm[pip].x - lm[0].x, lm[pip].y - lm[0].y);
      return d1 > d2 * 1.15;
    }
    // 手掌尺寸（照应用的算法）：拇指尖到食指尖的距离除以它就是捏合度
    var D = Math.max(.018, Math.hypot(lm[0].x - lm[9].x, lm[0].y - lm[9].y),
      Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y) * .96);
    var pinchC = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / D;
    var idx = ext(8, 6), mid = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
    // OK 👌：拇指食指相触成圈，其余三指伸直（先于 1/2/3 判，避免和张开手掌混淆）
    if (pinchC < .45 && mid && ring && pinky) return "ok";
    // 1/2/3 都要求拇指离食指尖够远，否则普通捏合会被误认成“只伸食指”
    if (pinchC < .45) return "none";
    if (idx && mid && ring && !pinky) return "three";
    if (idx && mid && !ring && !pinky) return "two";
    if (idx && !mid && !ring && !pinky) return "one";
    return "none";
  }
  function onHandResults(res) {
    var lm = res && res.multiHandLandmarks && res.multiHandLandmarks[0];
    var c = lm ? fingerCount(lm) : "none";
    if (c !== fingerCandidate) { fingerCandidate = c; fingerStable = 0; return; }
    fingerStable += 1;
    if (fingerStable < 2 || c === fingerState) return;
    var prev = fingerState;
    fingerState = c;
    if (prev === "ok") hideOkPhoto();
    if (prev === "one") stopSnowfall();
    if (prev === "two") showGeminiHeart(false);
    if (c === "ok") {
      showFlower(false);
      showOkPhoto();
      toast("👌 OK：对准一个区域，那张照片会放大");
    } else if (c === "three") {
      toast("✦ 三指：星光漂浮");
    } else if (c === "two") {
      showFlower(false);
      showGeminiHeart(true);
      toast("✦ 两指：3D 爱心 + 照片墙");
    } else if (c === "one") {
      showFlower(false); fireworks(); startSnowfall(); toast("✦ 一指：烟花+落雪");
    }
    // 展示模式：比 2 和比 3 都是应用自己的“星光漂浮”（截图那个画面），
    // 其余手势回到圣诞树。切模式时面板是藏起来的，不闪屏；松手就切回来。
    setAppMode(c === "two" || c === "three" ? "float" : "tree");
  }
  // OK 👌 按住放大照片：不是点一下就松开，而是把按压一直按住——
  // 场景里照片放大需要“捏合持续按在相框上”，松开就缩回去。
  // 按住期间不发 pointermove，不然视角会被拖着转；照片锁定在按下那一刻光标下的那一张。
  var okHeld = false;
  function okHoldDown() {
    var p = cursorPos();
    if (!p) return;
    var c = cursorClient(p);
    okHeld = true;
    safeDispatch(canvasEl(), makePointer("pointerdown", c.x, c.y));
  }
  function okHoldUp() {
    if (!okHeld) return;
    okHeld = false;
    var p = cursorPos();
    var c = p ? cursorClient(p) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    safeDispatch(canvasEl(), makePointer("pointerup", c.x, c.y));
    safeDispatch(window, makePointer("pointerup", c.x, c.y));
  }
  /* ---------- OK 👌 分区放大照片：以树为中心建立坐标，分照片进区域 ----------
     树在屏幕中央，以它为原点，绕一圈按照片数等分成区域（8 张就 8 个区，
     每区 45°，0 区朝上、顺时针排）。每张上传的照片按图库顺序占一个区。
     比 OK 的时候就看手在哪个区，那个区的照片就放大到前面来；
     按住挪动手还能换照片（手进了新区域就换那区的照片），松手就回去。
     判定用八个区域的方案，但放大的动画还是场景自己的——
     场景是靠光标瞄准（射线打到圆牌）才知道放大哪一张的，
     所以 OK 按住时，先在那个区的扇形里找圆牌（悬停 pointermove，
     不按住，不会拖动视角），找到后马上发一个 pointerdown 按住，
     场景自己就把它抓起来放大：圆牌飞到镜头前 + 金色爆开，
     松手发 pointerup、场景自己放回去。捏合不管放大，只让树自己绽开。 */
  var galleryCache = null, galleryLoading = null;
  function loadGalleryPhotos() {
    if (galleryCache) return Promise.resolve(galleryCache);
    if (galleryLoading) return galleryLoading;
    // 测试钩子：jsdom 没有 IndexedDB，测试用 window.__ctGallery 注入假图库
    if (window.__ctGallery) { galleryCache = window.__ctGallery; return Promise.resolve(galleryCache); }
    galleryLoading = new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open("christmas-tree", 1); } catch (e) { resolve([]); return; }
      req.onsuccess = function () {
        var db = req.result;
        try {
          var tx = db.transaction("gallery", "readonly");
          var st = tx.objectStore("gallery");
          var g = st.getAll();
          g.onsuccess = function () {
            var list = (g.result || []).filter(function (r) { return r && r.blob; }).map(function (r) {
              return { id: r.id, url: URL.createObjectURL(r.blob) };
            });
            galleryCache = list;
            resolve(list);
          };
          g.onerror = function () { resolve([]); };
        } catch (e) { resolve([]); }
      };
      req.onerror = function () { resolve([]); };
    });
    return galleryLoading;
  }
  var okSector = -1;
  // 树底在屏幕上的位置：横向居中，纵向约在 78% 高处（树根那儿）。
  // 八个区以树底为原点画，0 区朝上、顺时针排，一区 45°。
  function treeBase() {
    return { x: window.innerWidth / 2, y: window.innerHeight * 0.78 };
  }
  function sectorForCursor() {
    var p = cursorPos();
    if (!p) return -1;
    var c = cursorClient(p);
    var o = treeBase();
    var dx = c.x - o.x, dy = c.y - o.y;
    if (Math.hypot(dx, dy) < 30) return okSector >= 0 ? okSector : 0;
    // 0° 朝上，顺时针增大
    var ang = Math.atan2(dx, -dy) * 180 / Math.PI;
    if (ang < 0) ang += 360;
    var n = galleryCache ? galleryCache.length : 8;
    if (n <= 0) n = 8;
    return Math.floor(ang / (360 / n)) % n;
  }
  // 把场景的指针带到手附近的照片圆牌上，让场景自己抓起来放大。
  // 做法：先用悬停 pointermove（不按住，不会拖动视角）螺旋找圆牌，
  // 场景的悬停候选 T 会记住打到的圆牌；马上再发一个 pointerdown 按住，
  // 场景就用 T 把那张照片抓起来放大——就是视频里那个效果，
  // 圆牌飞到镜头前 + 金色爆开，松手发 pointerup、场景自己放回去。
  // 只发悬停移动 + 一次按下，不发带按住的移动，所以视角不会被拖着转。
  // 在指定区域的扇形里找照片圆牌，让场景自己抓起来放大。
  // 扇形以树心为原点，0° 朝上、顺时针；区 k 的中心角是 (k+0.5)×45°。
  // 搜 3 个方向（中心、±15°）× 3 个半径（150、200、250px），
  // 悬停 pointermove（不按住，不会拖动视角），找到后马上按住抓牌。
  var okHeld = false, okWatchTimer = 0;
  function okHoverMove(x, y) {
    var el = canvasEl();
    if (!el) return;
    var init = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, buttons: 0, pointerType: "mouse" };
    var ev;
    try { ev = new PointerEvent("pointermove", init); } catch (e) { ev = new MouseEvent("pointermove", init); }
    safeDispatch(el, ev);
  }
  function okWedgePoints(sector) {
    var n = galleryCache ? galleryCache.length : 8;
    if (n <= 0) n = 8;
    var centerDeg = (sector + 0.5) * (360 / n);
    var o = treeBase();
    var pts = [];
    // 以树底为原点，扇形覆盖整个区再往两边各扩一个区（±45°），
    // 半径 120–320px。照片只有八张、位置不动，只改判定；
    // 搜得宽一点，免得树一转、圆牌跑出区就找不着。
    // 点要少、要快，搜完马上按住抓牌，别让悬停候选过期，也别在按住后还发移动。
    [-45, -30, -15, 0, 15, 30, 45].forEach(function (dAng) {
      [120, 220, 320].forEach(function (r) {
        var a = (centerDeg + dAng) * Math.PI / 180;
        pts.push([o.x + r * Math.sin(a), o.y - r * Math.cos(a)]);
      });
    });
    return pts;
  }
  function okGrabSector(sector) {
    // 先在扇形里悬停找圆牌，搜完再按住抓牌；按住期间不再动指针，视角不会乱转
    var pts = okWedgePoints(sector);
    pts.forEach(function (pt, i) {
      setTimeout(function () { if (fingerState === "ok") okHoverMove(pt[0], pt[1]); }, i * 7);
    });
    setTimeout(function () {
      if (fingerState !== "ok" || okHeld) return;
      var p = cursorPos();
      if (!p) return;
      var c = cursorClient(p);
      okHeld = true;
      safeDispatch(canvasEl(), makePointer("pointerdown", c.x, c.y));
    }, pts.length * 7 + 20);
  }
  function showOkPhoto() {
    okSector = sectorForCursor();
    if (okSector < 0) okSector = 0;
    okGrabSector(okSector);
    // 按住挪动手进了新区域，就换那区的照片
    if (okWatchTimer) clearInterval(okWatchTimer);
    okWatchTimer = setInterval(function () {
      if (fingerState !== "ok") return;
      var s = sectorForCursor();
      if (s < 0 || s === okSector) return;
      okSector = s;
      if (okHeld) {
        okHeld = false;
        var p = cursorPos();
        var c = p ? cursorClient(p) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        safeDispatch(canvasEl(), makePointer("pointerup", c.x, c.y));
      }
      okGrabSector(s);
    }, 250);
  }
  function updateOkPhoto() { /* 按住换区由 okWatchTimer 处理 */ }
  function hideOkPhoto() {
    if (okWatchTimer) { clearInterval(okWatchTimer); okWatchTimer = 0; }
    okSector = -1;
    if (okHeld) {
      okHeld = false;
      var p = cursorPos();
      var c = p ? cursorClient(p) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      safeDispatch(canvasEl(), makePointer("pointerup", c.x, c.y));
      safeDispatch(window, makePointer("pointerup", c.x, c.y));
    }
  }
  function createMp() {
    if (mpHands || !window.Hands) return;
    mpLoading = true;
    try {
      mpHands = new window.Hands({ locateFile: function (n) { return "./mediapipe/hands/" + n; } });
      mpHands.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: .54, minTrackingConfidence: .5 });
      mpHands.onResults(onHandResults);
      mpHands.initialize().then(function () { mpReady = true; mpLoading = false; }).catch(function () { mpLoading = false; });
    } catch (e) { mpLoading = false; }
  }
  function ensureMp() {
    if (mpHands || mpLoading) return;
    if (!window.Hands) {
      mpLoading = true;
      var s = document.createElement("script");
      s.src = "./mediapipe/hands/hands.js";
      s.onload = function () { mpLoading = false; createMp(); };
      s.onerror = function () { mpLoading = false; };
      document.head.appendChild(s);
      return;
    }
    createMp();
  }
  function mpTick() {
    // 只在手势摄像头开着时跑，约每 200ms 送一帧，省性能
    var v = document.querySelector(".camera-feed video");
    if (!v || v.readyState < 2 || v.paused) return;
    if (!mpReady) { ensureMp(); return; }
    try { mpHands.send({ image: v }); } catch (e) {}
  }
  var flowerOn = false;
  function dismissFlower() { showFlower(false); }
  function showFlower(on) {
    flowerOn = on;
    var f = $("#play-flower");
    if (on) {
      if (f) {
        // 刚关上又立刻比 3：取消待删除，重新绽开
        if (f._closeTimer) { clearTimeout(f._closeTimer); f._closeTimer = 0; }
        f.classList.remove("bloom");
        f.style.left = "0px"; f.style.top = "0px";
        f.style.width = "100vw"; f.style.height = "100vh";
        return;
      }
      // 丝滑过渡：不直接跳转，先从手的位置绽开一枚小圆，1 秒内长满全屏
      var p = cursorPos();
      var c = p ? cursorClient(p) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      f = document.createElement("div");
      f.id = "play-flower"; f.className = "play-flower bloom";
      f.style.left = (c.x - 90) + "px"; f.style.top = (c.y - 90) + "px";
      f.style.width = "180px"; f.style.height = "180px";
      f.innerHTML = '<iframe src="./flower.html" title="粒子花"></iframe><button type="button" class="play-flower-close">✕ 关闭花</button>';
      f.querySelector(".play-flower-close").addEventListener("click", function () { dismissFlower(); });
      document.body.appendChild(f);
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          f.classList.remove("bloom");
          f.style.left = "0px"; f.style.top = "0px";
          f.style.width = "100vw"; f.style.height = "100vh";
        });
      });
    } else if (f) {
      // 收起也丝滑：先缩回手的位置再移除
      var p2 = cursorPos();
      var c2 = p2 ? cursorClient(p2) : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      f.classList.add("bloom");
      f.style.left = (c2.x - 90) + "px"; f.style.top = (c2.y - 90) + "px";
      f.style.width = "180px"; f.style.height = "180px";
      (function (closing) {
        closing._closeTimer = setTimeout(function () { if (closing.parentNode) closing.remove(); }, 700);
      })(f);
    }
  }
  var snowTimer = 0;
  function snowFlakes(n) {
    var L = layer();
    for (var i = 0; i < n; i++) {
      var s = document.createElement("i");
      s.className = "play-snow";
      var big = Math.random() < .25;
      s.style.width = big ? "11px" : (5 + Math.random() * 3) + "px";
      s.style.height = s.style.width;
      s.style.left = (Math.random() * 100) + "%";
      s.style.top = (-20 - Math.random() * 40) + "px";
      s.style.animationDuration = (2.6 + Math.random() * 2.6) + "s";
      s.style.animationDelay = (Math.random() * 1.1) + "s";
      s.style.setProperty("--drift", (Math.random() * 90 - 45) + "px");
      L.appendChild(s);
      (function (el) { setTimeout(function () { el.remove(); }, 7000); })(s);
    }
  }
  function snowBurst() { snowFlakes(90); }
  function startSnowfall() {
    if (snowTimer) return;
    snowTimer = setInterval(function () { snowFlakes(14); }, 700);
  }
  function stopSnowfall() {
    if (snowTimer) { clearInterval(snowTimer); snowTimer = 0; }
  }

  /* ---------- 氛围全套：整晚的雪、极光、流星、树周金色微粒、暖雾与电影感 ----------
     全部画在 play.js 自己的一层画布 + 几层 DOM 渐变上，不动原站的 3D 场景。
     默认开启，点 dock 里的“氛围”可以开关。 */
  var ambOn = true, ambCanvas = null, ambCtx = null, ambRaf = 0, ambW = 0, ambH = 0;
  var ambSnow = [], ambSpark = [], ambBokeh = [], ambMeteors = [], ambNextMeteor = 0;
  var ambRibbons = [
    { rgb: "110,231,183", base: .10, amp: 26, alpha: .16 },
    { rgb: "167,139,250", base: .16, amp: 20, alpha: .12 },
    { rgb: "244,114,182", base: .22, amp: 16, alpha: .10 }
  ];
  var ambSprites = {};
  function ambSprite(color) {
    if (ambSprites[color]) return ambSprites[color];
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var x = c.getContext("2d");
    if (!x) return null;
    var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    ambSprites[color] = c;
    return c;
  }
  function ambSeed() {
    var i;
    ambSnow = [];
    for (i = 0; i < 45; i++) ambSnow.push({ x: Math.random(), y: Math.random(), r: .8 + Math.random() * 2, s: .12 + Math.random() * .25, ph: Math.random() * 6.28, a: .35 + Math.random() * .5 });
    ambSpark = [];
    for (i = 0; i < 60; i++) ambSpark.push({ a: Math.random() * 6.28, r: .12 + Math.random() * .5, y: .18 + Math.random() * .55, s: .8 + Math.random() * 2, ph: Math.random() * 6.28, sp: .001 + Math.random() * .003, up: (Math.random() - .5) * .0004 });
    ambBokeh = [];
    var cols = ["#ffd98a", "#ff8fa3", "#ffffff"];
    for (i = 0; i < 8; i++) ambBokeh.push({ x: Math.random(), y: .55 + Math.random() * .45, r: 26 + Math.random() * 55, c: cols[i % 3], a: .04 + Math.random() * .07, ph: Math.random() * 6.28, dx: (Math.random() - .5) * .0002 });
    ambMeteors = [];
    ambNextMeteor = Date.now() + 4000 + Math.random() * 5000;
  }
  function ambResize() {
    if (!ambCanvas) return;
    var dpr = Math.min(1.5, window.devicePixelRatio || 1);
    ambW = window.innerWidth; ambH = window.innerHeight;
    ambCanvas.width = Math.round(ambW * dpr);
    ambCanvas.height = Math.round(ambH * dpr);
    var x = ambCanvas.getContext("2d");
    if (x) x.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function ambDrawRibbon(ctx, t, rb) {
    var baseY = ambH * rb.base, x, y;
    ctx.beginPath();
    for (x = 0; x <= ambW; x += 16) {
      y = baseY + Math.sin(x * .004 + t) * rb.amp + Math.sin(x * .0016 - t * .6) * rb.amp * .6;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (x = ambW; x >= 0; x -= 16) {
      y = baseY + 46 + Math.sin(x * .004 + t + 1.2) * rb.amp + Math.sin(x * .0016 - t * .6) * rb.amp * .6;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    var g = ctx.createLinearGradient(0, baseY - rb.amp, 0, baseY + 60);
    g.addColorStop(0, "rgba(" + rb.rgb + ",0)");
    g.addColorStop(.5, "rgba(" + rb.rgb + "," + rb.alpha + ")");
    g.addColorStop(1, "rgba(" + rb.rgb + ",0)");
    ctx.fillStyle = g;
    ctx.fill();
  }
  function ambSpawnMeteor() {
    ambMeteors.push({ x: ambW * (.2 + Math.random() * .7), y: ambH * (.05 + Math.random() * .18), vx: -(3 + Math.random() * 2.5), vy: 1.6 + Math.random() * 1.2, life: 1 });
  }
  function ambDraw(now) {
    if (!ambOn || !ambCtx) { ambRaf = 0; return; }
    var ctx = ambCtx, i;
    ctx.clearRect(0, 0, ambW, ambH);
    var t = now / 1000;
    ctx.globalCompositeOperation = "lighter";
    for (i = 0; i < ambRibbons.length; i++) ambDrawRibbon(ctx, t * .25 + i * 1.7, ambRibbons[i]);
    ctx.globalCompositeOperation = "source-over";
    if (Date.now() > ambNextMeteor) { ambSpawnMeteor(); ambNextMeteor = Date.now() + 6000 + Math.random() * 8000; }
    for (i = ambMeteors.length - 1; i >= 0; i--) {
      var m = ambMeteors[i];
      m.x += m.vx; m.y += m.vy; m.life -= .012;
      if (m.life <= 0) { ambMeteors.splice(i, 1); continue; }
      var tx = m.x - m.vx * 14, ty = m.y - m.vy * 14;
      var g = ctx.createLinearGradient(m.x, m.y, tx, ty);
      g.addColorStop(0, "rgba(255,255,255," + (.9 * m.life) + ")");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
    }
    // 树周金色微粒：绕着树慢慢转，像萤火虫
    var cx = ambW / 2;
    ctx.globalCompositeOperation = "lighter";
    for (i = 0; i < ambSpark.length; i++) {
      var s = ambSpark[i];
      s.a += s.sp; s.y += s.up;
      if (s.y < .12) s.y = .72; if (s.y > .74) s.y = .14;
      var x = cx + Math.cos(s.a) * ambW * .30 * s.r;
      var y = ambH * s.y + Math.sin(s.a * 2) * 8;
      var tw = .35 + .65 * Math.abs(Math.sin(now / 420 + s.ph));
      ctx.globalAlpha = tw;
      ctx.fillStyle = i % 4 === 0 ? "#fff2c4" : "#ffd98a";
      ctx.beginPath(); ctx.arc(x, y, s.s, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = tw * .35;
      ctx.beginPath(); ctx.arc(x, y, s.s * 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    // 整晚的雪
    for (i = 0; i < ambSnow.length; i++) {
      var f = ambSnow[i];
      f.y += f.s / 60; f.x += Math.sin(now / 900 + f.ph) * .0004;
      if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      ctx.globalAlpha = f.a;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(f.x * ambW, f.y * ambH, f.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 前景虚化光斑
    for (i = 0; i < ambBokeh.length; i++) {
      var b = ambBokeh[i];
      b.x += b.dx;
      if (b.x < -.1) b.x = 1.1; if (b.x > 1.1) b.x = -.1;
      var sp = ambSprite(b.c);
      if (!sp) continue;
      ctx.globalAlpha = b.a * (.7 + .3 * Math.sin(now / 1200 + b.ph));
      ctx.drawImage(sp, b.x * ambW - b.r, b.y * ambH - b.r, b.r * 2, b.r * 2);
    }
    ctx.globalAlpha = 1;
    ambRaf = requestAnimationFrame(ambDraw);
  }
  function ambLayers() {
    if ($("#play-amb-warm")) return;
    var warm = document.createElement("div");
    warm.id = "play-amb-warm"; warm.className = "play-amb-warm";
    document.body.appendChild(warm);
    var vig = document.createElement("div");
    vig.id = "play-amb-vig"; vig.className = "play-amb-vig";
    document.body.appendChild(vig);
    var fog = document.createElement("div");
    fog.id = "play-amb-fog"; fog.className = "play-amb-fog";
    document.body.appendChild(fog);
    var top = document.createElement("div");
    top.id = "play-amb-top"; top.className = "play-amb-top";
    document.body.appendChild(top);
  }
  function ambCanvasEl() {
    var c = $("#play-ambience");
    if (c) return c;
    c = document.createElement("canvas");
    c.id = "play-ambience"; c.className = "play-ambience";
    document.body.appendChild(c);
    return c;
  }
  function startAmbience() {
    ambLayers();
    ambCanvas = ambCanvasEl();
    ambCtx = ambCanvas.getContext("2d");
    if (!ambCtx) return;
    ambSeed();
    ambResize();
    window.addEventListener("resize", ambResize);
    if (!ambRaf) ambRaf = requestAnimationFrame(ambDraw);
  }
  function setAmbience(on) {
    ambOn = on;
    ["#play-ambience", "#play-amb-warm", "#play-amb-vig", "#play-amb-fog", "#play-amb-top"].forEach(function (sel) {
      var el = $(sel);
      if (el) el.style.display = on ? "" : "none";
    });
    if (on && !ambRaf && ambCtx) ambRaf = requestAnimationFrame(ambDraw);
    if (!on && ambRaf) { cancelAnimationFrame(ambRaf); ambRaf = 0; }
    var b = $('[data-play-btn="amb"]');
    if (b) b.classList.toggle("off", !on);
  }
  function ensureAmbience() {
    if (!ambCanvas) startAmbience();
  }

  /* ---------- 注入入口按钮（React 重渲染会清掉 DOM，靠观察者补回） ---------- */
  function ensureDockButtons() {
    var dock = $(".dock");
    if (!dock) return;
    layer(); hud();
    ensureGestureHooks();
    startSampler();
    ensureAmbience();
    if (!$('[data-play-btn="amb"]', dock)) {
      var b0 = document.createElement("button");
      b0.type = "button"; b0.setAttribute("data-play-btn", "amb");
      b0.innerHTML = '<span style="font-size:20px;line-height:1">✨</span><span>氛围</span>';
      b0.addEventListener("click", function () { setAmbience(!ambOn); toast(ambOn ? "✦ 氛围已开" : "✦ 氛围已关"); });
      dock.appendChild(b0);
    }
    if (!$('[data-play-btn="stars"]', dock)) {
      var b1 = document.createElement("button");
      b1.type = "button"; b1.setAttribute("data-play-btn", "stars");
      b1.innerHTML = '<span style="font-size:20px;line-height:1">⭐</span><span>抓星星</span>';
      b1.addEventListener("click", startGame);
      dock.appendChild(b1);
    }
    if (!$('[data-play-btn="fire"]', dock)) {
      var b2 = document.createElement("button");
      b2.type = "button"; b2.setAttribute("data-play-btn", "fire");
      b2.innerHTML = '<span style="font-size:20px;line-height:1">🎆</span><span>放烟花</span>';
      b2.addEventListener("click", function () { fireworks(b2); });
      dock.appendChild(b2);
    }
    if (!$("#play-wish-btn")) {
      var w = document.createElement("button");
      w.type = "button"; w.id = "play-wish-btn"; w.className = "play-wish-btn";
      w.textContent = "✦ 许个愿";
      w.addEventListener("click", wishOverlay);
      document.body.appendChild(w);
    }
  }
  function watch() {
    var ticking = false;
    var ob = new MutationObserver(function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; ensureDockButtons(); });
    });
    ob.observe(document.body, { childList: true, subtree: true });
  }
  function boot() {
    var tries = 0;
    var t = setInterval(function () {
      tries += 1;
      if ($(".dock")) {
        clearInterval(t);
        ensureDockButtons();
        watch();
      } else if (tries > 100) {
        clearInterval(t);
      }
    }, 300);
  }
  // 调试/测试用：数手指、粒子爱心、放烟花、OK 按住放大、氛围开关、星光漂浮、花、照片墙
  window.__ctPlay = { fingerCount: fingerCount, onHandResults: onHandResults, showHeart: showGeminiHeart, fireworks: fireworks, okHoldDown: okHoldDown, okHoldUp: okHoldUp, isOkHeld: function () { return okHeld; }, setAmbience: setAmbience, isAmbienceOn: function () { return ambOn; }, showStarfloat: showStarfloat, showDim: showDim, setAppMode: setAppMode, readAppMode: readAppMode, showFlower: showFlower, showOkPhoto: showOkPhoto, hideOkPhoto: hideOkPhoto, sectorForCursor: sectorForCursor, loadGalleryPhotos: loadGalleryPhotos, heartParticleCount: function () { return window.__ctHeart ? window.__ctHeart.particleCount : 12000; } };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
