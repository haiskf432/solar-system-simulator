/**
 * ============================================================================
 * 开场动画与 3D 接管总控制器 (js/opening-powers.js)
 * ============================================================================
 * 流程：
 * 1. 视频阶段：全屏 <video> 播放 assets/opening/intro.mp4（~12.83s），
 *    底部字幕严格按 video.currentTime 对齐，Web Audio 配乐引擎同步演化。
 * 2. 统一收口 finishOpening(reason)：
 *    - video ended / 尾段 0.4s 叠化 / 点击跳过 / Space / Esc / 加载失败全部收口到同一函数。
 *    - 触发后立即清除开场状态、移除键盘监听，并将跳过胶囊与开场字幕直接设置为
 *      display: none / pointer-events: none，绝不残留在主界面。
 * 3. 3D 接管阶段（5.5s）：
 *    - 计算日地单位向量 u = normalize(E)，第 0 帧将相机预置在地球夜侧偏晨昏线低轨
 *      （沿 +u 距地心 2.1–2.4 倍地球半径），确保太阳被地球本体完全遮挡或处于画外，
 *      同时强制重置曝光/toneMapping 防闪白。
 *    - 接管起始隐藏粒子带、轨道线、探测器实体与行星标签（opacity = 0）。
 *    - 0.0s–1.0s：承接视频动势平稳微退，稳住地球夜面蓝边弧线。
 *    - 1.0s–4.0s：平滑拉远并沿地球切线方向缓慢环绕，让 3D 太阳从地球弧形边缘缓缓升起。
 *    - 4.0s–5.5s：丝滑拉远至太阳系全景，仅在此阶段柔和淡入粒子带、轨道线、探测器、
 *      行星标签与主控 HUD，随后交还用户交互控制。
 */
(function (global) {
  'use strict';

  var VIDEO_DURATION_FALLBACK = 12.83;
  var FADE_OUT_SEC = 0.45;
  var CROSSFADE_LEAD_SEC = 0.45;
  var TAKEOVER_DURATION_SEC = 5.5;
  var PHASE1_END_SEC = 1.0;
  var PHASE2_END_SEC = 3.8;
  var AUDIO_CROSSFADE_START_SEC = 4.17; // 12.83 + 4.17 = 17.0s（与主界面深空音效在 17.0s–18.3s 交叉淡化）
  var CLICK_GUARD_MS = 280;
  var HIDDEN_SKIP_MS = 1500;
  var STORAGE_KEY = 'solar_intro_played';
  var PHI_MIN = 0.10;
  var PHI_MAX = Math.PI - 0.10;

  var active = false;
  var phase = 'idle'; // 'idle' | 'video' | 'takeover'
  var currentBridge = null;
  var player = null;
  var fadingPlayer = null;
  var dom = null;
  var audioHintEl = null;
  var phaseCAudioStarted = false;
  var audioUnlocked = false;
  var audioUnlockBound = false;
  var audioCheckTimer = 0;

  var rafId = 0;
  var startTs = 0;
  var takeoverStartTs = 0;
  var lastFrameTs = 0;
  var hiddenAt = 0;
  var lastStageIdx = -1;
  var spaceSwallowed = false;
  var hudSwapTimer = 0;
  var hudFadeInRaf = 0;
  var keyListenersBound = false;
  var auxListenersBound = false;
  var isTouch = false;

  var lowPose = null;
  var overviewPose = null;

  function detectTouch() {
    var nav = typeof navigator !== 'undefined' ? navigator : {};
    return ('ontouchstart' in global) || (nav.maxTouchPoints > 1) ||
      (global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
  }

  function hasSkipQuery() {
    try {
      return /(?:^\?|&)skipIntro=1(?:&|$)/.test(global.location.search || '');
    } catch (e) {
      return false;
    }
  }

  function readPlayed() {
    try {
      return global.sessionStorage.getItem(STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function markPlayed() {
    try {
      global.sessionStorage.setItem(STORAGE_KEY, '1');
    } catch (e) { /* ignore storage errors */ }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeInOutCubic(t) {
    var x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    var x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function smoothstep(t) {
    var x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function callBridge(bridge, name, a, b, c, d) {
    if (bridge && typeof bridge[name] === 'function') {
      return bridge[name](a, b, c, d);
    }
    return undefined;
  }

  function getOpeningAudio() {
    return global.SOLAR_OPENING_AUDIO || null;
  }

  function getCurrentOpeningAudioOffset() {
    if (phase === 'takeover') {
      return 12.83 + Math.max(0, (performance.now() - takeoverStartTs) / 1000);
    }
    if (phase === 'video') {
      if (player && typeof player.getCurrentTime === 'function') {
        var t = Number(player.getCurrentTime());
        if (isFinite(t) && t >= 0) return t;
      }
      return Math.max(0, (performance.now() - startTs) / 1000);
    }
    return 0;
  }

  function ensureAudioHint() {
    if (audioHintEl && audioHintEl.parentNode) return audioHintEl;
    var el = document.createElement('button');
    el.id = 'solar-opening-audio-hint';
    el.type = 'button';
    el.className = 'solar-opening-audio-hint';
    el.setAttribute('aria-label', '点击任意处开启电影原声');
    el.textContent = '点击任意处开启电影原声';
    // fixed 定位挂载于 body，确保 3D 接管期 video 淡出隐藏后胶囊仍可显示
    el.style.position = 'fixed';
    el.style.zIndex = '10002';
    el.style.display = 'none';
    el.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      unlockAndResumeOpeningAudio(ev);
    });
    document.body.appendChild(el);
    audioHintEl = el;
    return el;
  }

  function showAudioHint() {
    if (!active || audioUnlocked) return;
    var el = ensureAudioHint();
    el.style.display = 'inline-flex';
    el.style.visibility = 'visible';
    el.style.pointerEvents = 'auto';
    // 强制重排以触发平滑淡入
    void el.offsetHeight;
    el.classList.add('is-visible');
  }

  function hideAudioHintImmediate() {
    if (audioCheckTimer) {
      clearTimeout(audioCheckTimer);
      audioCheckTimer = 0;
    }
    if (!audioHintEl) return;
    audioHintEl.classList.remove('is-visible');
    audioHintEl.style.pointerEvents = 'none';
    audioHintEl.style.visibility = 'hidden';
    audioHintEl.style.display = 'none';
  }

  function isOpeningAudioBlocked() {
    var audio = getOpeningAudio();
    if (!audio) return false;
    if (typeof audio.isBlocked === 'function') {
      try {
        return !!audio.isBlocked();
      } catch (e) {
        return true;
      }
    }
    return false;
  }

  function unlockAndResumeOpeningAudio(ev) {
    if (!active || audioUnlocked) return;
    if (ev && ev.target && ev.target.closest && ev.target.closest('#solar-opening-skip')) {
      return;
    }
    if (ev && ev.type === 'keydown') {
      var code = ev.code || ev.key;
      if (code === 'Space' || code === ' ' || code === 'Escape' || code === 'Esc') {
        return;
      }
    }

    audioUnlocked = true;
    unbindAudioUnlockListeners();
    hideAudioHintImmediate();

    var audio = getOpeningAudio();
    if (!audio) return;
    try {
      if (typeof audio.unlock === 'function') audio.unlock();
      if (typeof audio.setMuted === 'function') audio.setMuted(false);
      callBridge(currentBridge, 'syncAudioToggleUi', true);
      var offsetSec = getCurrentOpeningAudioOffset();
      if (typeof audio.playFrom === 'function') {
        var res = audio.playFrom(offsetSec);
        if (res && typeof res.catch === 'function') {
          res.catch(function () { /* 静默捕获 */ });
        }
      } else if (typeof audio.start === 'function') {
        audio.start(VIDEO_DURATION_FALLBACK);
      }
    } catch (e) { /* 静默捕获 */ }
  }

  function onAudioUnlockPointerDown(ev) {
    unlockAndResumeOpeningAudio(ev);
  }

  function onAudioUnlockKeyDown(ev) {
    unlockAndResumeOpeningAudio(ev);
  }

  function bindAudioUnlockListeners() {
    if (audioUnlockBound) return;
    audioUnlockBound = true;
    global.addEventListener('pointerdown', onAudioUnlockPointerDown, true);
    global.addEventListener('keydown', onAudioUnlockKeyDown, true);
  }

  function unbindAudioUnlockListeners() {
    if (!audioUnlockBound) return;
    audioUnlockBound = false;
    global.removeEventListener('pointerdown', onAudioUnlockPointerDown, true);
    global.removeEventListener('keydown', onAudioUnlockKeyDown, true);
  }

  function scheduleAudioBlockedCheck() {
    if (audioCheckTimer) {
      clearTimeout(audioCheckTimer);
      audioCheckTimer = 0;
    }
    if (isOpeningAudioBlocked()) {
      showAudioHint();
    }
    audioCheckTimer = setTimeout(function () {
      audioCheckTimer = 0;
      if (!active || audioUnlocked) return;
      if (isOpeningAudioBlocked()) {
        showAudioHint();
      } else {
        hideAudioHintImmediate();
      }
    }, 120);
  }

  function getScenes() {
    return global.SOLAR_OPENING_SCENES || null;
  }

  function ensureDom() {
    if (dom && dom.root && dom.root.parentNode) return dom;

    isTouch = detectTouch();
    var root = document.createElement('div');
    root.id = 'solar-opening-overlay';
    root.className = 'solar-opening-overlay';

    var videoHost = document.createElement('div');
    videoHost.id = 'solar-opening-video-host';
    videoHost.className = 'solar-opening-video-host';

    var hudBackdrop = document.createElement('div');
    hudBackdrop.id = 'solar-opening-sub-backdrop';
    hudBackdrop.className = 'solar-opening-sub-backdrop';

    var subWrap = document.createElement('div');
    subWrap.id = 'solar-opening-sub-wrap';
    subWrap.className = 'solar-opening-sub-wrap';
    subWrap.setAttribute('aria-live', 'polite');

    var subZh = document.createElement('div');
    subZh.id = 'solar-opening-sub-zh';
    subZh.className = 'solar-opening-sub-zh';

    var subEn = document.createElement('div');
    subEn.id = 'solar-opening-sub-en';
    subEn.className = 'solar-opening-sub-en';

    subWrap.appendChild(subZh);
    subWrap.appendChild(subEn);

    var playHint = document.createElement('div');
    playHint.id = 'solar-opening-play-hint';
    playHint.className = 'solar-opening-play-hint hidden';
    playHint.textContent = '轻触屏幕开始播放';

    var skipBtn = document.createElement('button');
    skipBtn.id = 'solar-opening-skip';
    skipBtn.type = 'button';
    skipBtn.className = 'solar-opening-skip';
    skipBtn.textContent = isTouch ? '跳过开场' : '跳过开场 · Space / Esc';
    skipBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      finishOpening('skip');
    });

    root.appendChild(videoHost);
    root.appendChild(hudBackdrop);
    root.appendChild(subWrap);
    root.appendChild(playHint);
    root.appendChild(skipBtn);
    document.body.appendChild(root);

    dom = {
      root: root,
      videoHost: videoHost,
      hudBackdrop: hudBackdrop,
      subWrap: subWrap,
      subZh: subZh,
      subEn: subEn,
      playHint: playHint,
      skipBtn: skipBtn
    };
    return dom;
  }

  function clearHudTimers() {
    if (hudSwapTimer) {
      clearTimeout(hudSwapTimer);
      hudSwapTimer = 0;
    }
    if (hudFadeInRaf) {
      global.cancelAnimationFrame(hudFadeInRaf);
      hudFadeInRaf = 0;
    }
  }

  /**
   * 立即强制隐藏跳过胶囊、开场字幕、遮罩与备用 overlay，绝不残留
   */
  function hideOpeningChromeImmediate() {
    clearHudTimers();
    if (dom) {
      dom.skipBtn.style.transition = 'none';
      dom.skipBtn.style.opacity = '0';
      dom.skipBtn.style.pointerEvents = 'none';
      dom.skipBtn.style.visibility = 'hidden';
      dom.skipBtn.style.display = 'none';

      dom.subWrap.style.transition = 'none';
      dom.subWrap.style.opacity = '0';
      dom.subWrap.style.pointerEvents = 'none';
      dom.subWrap.style.visibility = 'hidden';
      dom.subWrap.style.display = 'none';
      dom.subZh.textContent = '';
      dom.subEn.textContent = '';

      dom.hudBackdrop.style.transition = 'none';
      dom.hudBackdrop.style.opacity = '0';
      dom.hudBackdrop.style.pointerEvents = 'none';
      dom.hudBackdrop.style.visibility = 'hidden';
      dom.hudBackdrop.style.display = 'none';

      if (dom.playHint) {
        dom.playHint.classList.add('hidden');
        dom.playHint.style.pointerEvents = 'none';
        dom.playHint.style.visibility = 'hidden';
        dom.playHint.style.display = 'none';
      }
    }
    var scenes = getScenes();
    if (scenes && typeof scenes.clearOpeningOverlayDom === 'function') {
      scenes.clearOpeningOverlayDom();
    } else {
      var legacyOv = document.getElementById('opening-overlay');
      if (legacyOv) {
        legacyOv.style.opacity = '0';
        legacyOv.style.pointerEvents = 'none';
        legacyOv.style.display = 'none';
        legacyOv.classList.remove('is-visible');
      }
    }
  }

  function showSubtitleStage(stage) {
    if (!dom || !stage) return;
    var isFirst = lastStageIdx === -1;
    lastStageIdx = stage.index;
    var zh = stage.text || stage.title || '';
    var en = stage.subtitle || '';

    clearHudTimers();
    dom.hudBackdrop.style.display = 'block';
    dom.hudBackdrop.style.pointerEvents = 'none';
    dom.hudBackdrop.style.transition = 'opacity 420ms ease';
    dom.hudBackdrop.style.opacity = '1';

    dom.subWrap.style.display = 'flex';
    dom.subWrap.style.pointerEvents = 'none';

    function fadeIn() {
      dom.subWrap.style.transition = 'none';
      dom.subWrap.style.opacity = '0';
      dom.subWrap.style.transform = 'translate3d(0, 8px, 0)';
      dom.subZh.textContent = zh;
      dom.subEn.textContent = en;
      void dom.subWrap.offsetHeight;
      hudFadeInRaf = global.requestAnimationFrame(function () {
        hudFadeInRaf = 0;
        if (!active || phase !== 'video' || !dom) return;
        dom.subWrap.style.transition = 'opacity 420ms cubic-bezier(0.22,1,0.36,1), transform 420ms cubic-bezier(0.22,1,0.36,1)';
        dom.subWrap.style.opacity = '1';
        dom.subWrap.style.transform = 'translate3d(0, 0, 0)';
      });
    }

    if (isFirst) {
      fadeIn();
    } else {
      dom.subWrap.style.transition = 'opacity 220ms ease, transform 220ms ease';
      dom.subWrap.style.opacity = '0';
      dom.subWrap.style.transform = 'translate3d(0, -5px, 0)';
      hudSwapTimer = setTimeout(function () {
        hudSwapTimer = 0;
        if (!active || phase !== 'video' || !dom) return;
        fadeIn();
      }, 220);
    }
  }

  function updateSubtitleByTime(elapsedSec) {
    if (!active || phase !== 'video') return;
    var scenes = getScenes();
    if (!scenes || typeof scenes.findStage !== 'function') return;
    var stage = scenes.findStage(elapsedSec);
    if (stage && stage.index !== lastStageIdx) {
      showSubtitleStage(stage);
    }
  }

  // ---- Vector helpers (Three.js r128 compatible, no allocations needed outside plain objects) ----
  function toVec(v) {
    if (!v) return { x: 0, y: 0, z: 0 };
    if (Array.isArray(v)) return { x: Number(v[0]) || 0, y: Number(v[1]) || 0, z: Number(v[2]) || 0 };
    return { x: Number(v.x) || 0, y: Number(v.y) || 0, z: Number(v.z) || 0 };
  }

  function vecAdd(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
  }

  function vecSub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  }

  function vecScale(v, s) {
    return { x: v.x * s, y: v.y * s, z: v.z * s };
  }

  function vecDot(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  }

  function vecCross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  }

  function vecLen(v) {
    return Math.hypot(v.x, v.y, v.z);
  }

  function vecNorm(v, fallback) {
    var len = vecLen(v);
    if (len < 1e-6) return fallback || { x: 1, y: 0, z: 0 };
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  }

  function vecLerp(a, b, t) {
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t)
    };
  }

  function vecToSpherical(offset) {
    var r = Math.max(1e-4, vecLen(offset));
    var phi = clamp(Math.acos(clamp(offset.y / r, -1, 1)), PHI_MIN, PHI_MAX);
    var theta = Math.atan2(offset.z, offset.x);
    return { r: r, theta: theta, phi: phi };
  }

  function extractEarthTarget(earth) {
    if (!earth) return { x: 0, y: 0, z: 0 };
    if (typeof earth.x === 'number' && typeof earth.y === 'number' && typeof earth.z === 'number') {
      return { x: earth.x, y: earth.y, z: earth.z };
    }
    return toVec(earth.pos || earth.position || earth.target || earth.center);
  }

  /**
   * 严格几何遮挡校验：确认第 0 帧太阳本体（含视角半径）被地球本体完全遮挡，
   * 或太阳中心处于相机后方/视锥外，绝不在接管瞬间露出。
   */
  function isSunOccludedByEarth(camPos, sunPos, earthPos, earthRadius, sunRadius) {
    var ce = vecSub(earthPos, camPos);
    var cs = vecSub(sunPos, camPos);
    var dE = vecLen(ce);
    var dS = vecLen(cs);
    if (dE < 1e-6 || dS < 1e-6) return false;
    var csLenSq = vecDot(cs, cs);
    var proj = vecDot(ce, cs) / csLenSq;
    if (proj <= 0 || proj >= 1) return false;
    var closest = vecAdd(camPos, vecScale(cs, proj));
    var distToCenter = vecLen(vecSub(earthPos, closest));
    if (distToCenter >= earthRadius * 0.94) return false;
    // 同时检查整个太阳圆盘张角是否落在地球圆盘张角内
    var rS = (typeof sunRadius === 'number' && sunRadius > 0) ? sunRadius : 0;
    if (rS > 0 && dE > earthRadius && dS > rS) {
      var cosAng = clamp(vecDot(ce, cs) / (dE * dS), -1, 1);
      var angES = Math.acos(cosAng);
      var thetaE = Math.asin(clamp(earthRadius / dE, 0, 1));
      var thetaS = Math.asin(clamp(rS / dS, 0, 1));
      return (angES + thetaS) < (thetaE * 0.96);
    }
    return true;
  }

  function computeTakeoverPoses(bridge) {
    var earth = callBridge(bridge, 'getEarthPose');
    var overview = callBridge(bridge, 'getOverviewPose');
    var LOW_FOV = 44;

    if (earth) {
      var E = extractEarthTarget(earth);
      var sunPos = earth.sunPos ? toVec(earth.sunPos) : { x: 0, y: 0, z: 0 };
      var rVisual = Number(earth.rVisual) || 1;
      var rAtmo = Number(earth.rAtmo) || rVisual * 1.06;
      var rSun = (typeof earth.sunRadius === 'number' && earth.sunRadius > 0) ? earth.sunRadius : 4.5;
      var minSafeR = Math.max(rAtmo * 1.42, rVisual * 1.55);

      // 精确日地单位向量 u = normalize(E - sunPos)（太阳原点 -> 地球）
      var u = vecNorm(vecSub(E, sunPos), { x: 1, y: 0, z: 0 });
      var up = { x: 0, y: 1, z: 0 };
      // 垂直于黄道面的 up 与 u 叉乘得到水平切向向量 t = up × u
      var t = vecCross(up, u);
      if (vecLen(t) < 1e-4) t = { x: 1, y: 0, z: 0 };
      t = vecNorm(t);
      var localUp = vecNorm(vecCross(u, t), up);
      if (localUp.y < 0) {
        t = vecScale(t, -1);
        localUp = vecScale(localUp, -1);
      }

      // 沿 +u 方向距地心约 2.15–2.45 倍地球半径（取 2.28R）
      var dStart = clamp(rVisual * 2.28, rVisual * 2.15, rVisual * 2.45);
      if (dStart < minSafeR) dStart = minSafeR;

      // 地球夜侧偏晨昏线低轨：微偏切线与微抬仰角，严格校验整个太阳圆盘被地球遮挡
      var sideBias = 0.08;
      var upBias = 0.10;
      var dir0 = vecNorm(vecAdd(vecAdd(u, vecScale(t, sideBias)), vecScale(localUp, upBias)), u);
      var pos = vecAdd(E, vecScale(dir0, dStart));

      var attempts = 0;
      while (!isSunOccludedByEarth(pos, sunPos, E, rVisual, rSun) && attempts < 6) {
        attempts++;
        sideBias *= 0.55;
        upBias *= 0.65;
        dir0 = vecNorm(vecAdd(vecAdd(u, vecScale(t, sideBias)), vecScale(localUp, upBias)), u);
        pos = vecAdd(E, vecScale(dir0, dStart));
      }
      if (!isSunOccludedByEarth(pos, sunPos, E, rVisual, rSun)) {
        sideBias = 0.0;
        upBias = 0.0;
        dir0 = u;
        pos = vecAdd(E, vecScale(u, dStart));
      }

      // 初始 lookAt 微上偏，使地球弧形夜面与浅蓝大气边缘稳稳落在画面中下方（匹配 intro.mp4 尾帧构图）
      var lookTarget = vecAdd(
        E,
        vecAdd(vecScale(localUp, rVisual * 0.48), vecScale(t, rVisual * 0.03))
      );

      lowPose = {
        pos: pos,
        target: E,
        lookTarget: lookTarget,
        sunPos: sunPos,
        sunRadius: rSun,
        u: u,
        t: t,
        localUp: localUp,
        dir0: dir0,
        sideBias0: sideBias,
        upBias0: upBias,
        dStart: dStart,
        minSafeR: minSafeR,
        rVisual: rVisual,
        fov: LOW_FOV
      };
    }

    if (overview) {
      var ovPos = toVec(overview.pos);
      var ovTarget = toVec(overview.target);
      var ovSph = vecToSpherical(vecSub(ovPos, ovTarget));
      overviewPose = {
        pos: ovPos,
        target: ovTarget,
        fov: typeof overview.fov === 'number' ? overview.fov : LOW_FOV,
        dEnd: Math.max(1e-4, ovSph.r),
        theta: ovSph.theta,
        phi: ovSph.phi
      };
    }
  }

  /**
   * 计算围绕地球切线旋转角度 yawRad、略抬仰角 elevRad 的单位方向向量
   */
  function earthOrbitDir(lp, yawRad, elevRad) {
    var cosY = Math.cos(yawRad);
    var sinY = Math.sin(yawRad);
    var horiz = vecAdd(vecScale(lp.u, cosY), vecScale(lp.t, sinY));
    var cosE = Math.cos(elevRad);
    var sinE = Math.sin(elevRad);
    return vecNorm(vecAdd(vecScale(horiz, cosE), vecScale(lp.localUp, sinE)), lp.u);
  }

  function updateTakeoverCamera(elapsedTakeover, dt) {
    if (!lowPose) return;

    var latestEarth = callBridge(currentBridge, 'getEarthPose');
    var E = latestEarth ? extractEarthTarget(latestEarth) : lowPose.target;

    var ov = overviewPose;
    if (!ov) {
      var rawOv = callBridge(currentBridge, 'getOverviewPose');
      if (rawOv) {
        var ovPos0 = toVec(rawOv.pos);
        var ovTgt0 = toVec(rawOv.target);
        var ovSph0 = vecToSpherical(vecSub(ovPos0, ovTgt0));
        ov = overviewPose = {
          pos: ovPos0,
          target: ovTgt0,
          fov: typeof rawOv.fov === 'number' ? rawOv.fov : lowPose.fov,
          dEnd: Math.max(1e-4, ovSph0.r),
          theta: ovSph0.theta,
          phi: ovSph0.phi
        };
      }
    }
    if (!ov) return;

    var tSec = clamp(elapsedTakeover, 0, TAKEOVER_DURATION_SEC);
    var rV = lowPose.rVisual || 1;
    var r0 = lowPose.dStart;
    var r1 = Math.max(r0 * 1.18, rV * 2.75); // 1.0s 时平稳微退
    var r2 = Math.min(ov.dEnd * 0.42, Math.max(r1 * 2.8, rV * 13.5)); // 4.0s 时太阳从地球背后完全升起

    var yaw0 = Math.atan2(lowPose.sideBias0, 1.0);
    var elev0 = Math.atan2(lowPose.upBias0, Math.hypot(1.0, lowPose.sideBias0));
    var yaw1 = yaw0 + 0.08;   // 0–1s 仅微漂约 4.6°，稳住地球夜面蓝边弧线
    var elev1 = elev0 + 0.01;
    var yaw2 = yaw0 + 1.62;   // 1–4s 沿切线缓慢环绕 ~93°，让 3D 太阳从地球边缘缓缓升起
    var elev2 = elev0 + 0.14;

    var pos;
    var lookTarget;
    var fov;
    var elementsFade = 0.0;
    var hudAlpha = 0.0;

    // 预计算阶段 2 终点姿态，确保阶段 3 无缝衔接
    var dir2 = earthOrbitDir(lowPose, yaw2, elev2);
    var pos2 = vecAdd(E, vecScale(dir2, r2));
    var look2 = vecLerp(E, lowPose.sunPos, 0.36);

    if (tSec <= PHASE1_END_SEC) {
      // 0.0s – 1.0s：承接视频动势平稳微退，稳住地球夜面蓝边弧线
      var u1 = smoothstep(tSec / PHASE1_END_SEC);
      var rad1 = lerp(r0, r1, u1);
      var dir1 = earthOrbitDir(lowPose, lerp(yaw0, yaw1, u1), lerp(elev0, elev1, u1));
      pos = vecAdd(E, vecScale(dir1, rad1));
      lookTarget = vecLerp(lowPose.lookTarget, vecAdd(E, vecScale(lowPose.localUp, rV * 0.36)), u1);
      fov = lowPose.fov;
      elementsFade = 0.0;
      hudAlpha = 0.0;
    } else if (tSec <= PHASE2_END_SEC) {
      // 阶段 B（1.0s – 3.8s）：沿地球切线 t 平滑环绕并持续拉远，让 3D 太阳带着柔和日冕从地球弧形边缘缓缓升起
      var u2 = easeInOutCubic((tSec - PHASE1_END_SEC) / (PHASE2_END_SEC - PHASE1_END_SEC));
      var rad2 = r1 * Math.pow(Math.max(1.001, r2 / r1), u2);
      var dirCur = earthOrbitDir(lowPose, lerp(yaw1, yaw2, u2), lerp(elev1, elev2, u2));
      pos = vecAdd(E, vecScale(dirCur, rad2));
      var look1 = vecAdd(E, vecScale(lowPose.localUp, rV * 0.36));
      lookTarget = vecLerp(look1, look2, u2);
      fov = lerp(lowPose.fov, lerp(lowPose.fov, ov.fov, 0.45), u2);
      elementsFade = 0.0;
      hudAlpha = 0.0;
    } else {
      // 阶段 C（3.8s – 5.5s）：平滑缓动拉远至完整太阳系全景，并仅在此阶段将粒子带、轨道线、行星标签与主控 HUD 淡入
      var rawU3 = clamp((tSec - PHASE2_END_SEC) / (TAKEOVER_DURATION_SEC - PHASE2_END_SEC), 0, 1);
      var u3 = easeInOutCubic(rawU3);
      var fadeU = smoothstep(rawU3);
      pos = vecLerp(pos2, ov.pos, u3);
      lookTarget = vecLerp(look2, ov.target, easeOutCubic(rawU3));
      fov = lerp(lerp(lowPose.fov, ov.fov, 0.45), ov.fov, u3);
      elementsFade = fadeU;
      hudAlpha = fadeU;
    }

    // 音频交叉淡化：严格对齐 17.0s–18.3s（接管 4.17s–5.5s），避免断层或双层叠播
    if (tSec >= AUDIO_CROSSFADE_START_SEC) {
      var audioRawU = clamp((tSec - AUDIO_CROSSFADE_START_SEC) / (TAKEOVER_DURATION_SEC - AUDIO_CROSSFADE_START_SEC), 0, 1);
      var audioFadeU = smoothstep(audioRawU);
      if (!phaseCAudioStarted) {
        phaseCAudioStarted = true;
        var audioC = getOpeningAudio();
        var fadeDur = TAKEOVER_DURATION_SEC - AUDIO_CROSSFADE_START_SEC;
        if (audioC && typeof audioC.stopAndFade === 'function') {
          audioC.stopAndFade(fadeDur);
        } else if (audioC && typeof audioC.crossfadeTo3D === 'function') {
          audioC.crossfadeTo3D(fadeDur);
        }
      }
      callBridge(currentBridge, 'setMainAmbientCrossfade', audioFadeU);
    } else {
      callBridge(currentBridge, 'setMainAmbientCrossfade', 0);
    }

    // 防穿模硬保护：任何时刻与地球中心距离不得小于 minSafeR
    var offE = vecSub(pos, E);
    var distE = vecLen(offE);
    if (distE < lowPose.minSafeR) {
      pos = vecAdd(E, vecScale(offE, lowPose.minSafeR / Math.max(1e-4, distE)));
    }

    if (currentBridge && typeof currentBridge.applyCameraPoseDamped === 'function') {
      currentBridge.applyCameraPoseDamped(pos, lookTarget, fov, dt);
    } else {
      callBridge(currentBridge, 'applyCameraPose', pos, lookTarget, fov);
    }

    callBridge(currentBridge, 'setTakeoverElementsFade', elementsFade);
    callBridge(currentBridge, 'setHudOpacity', hudAlpha);
  }

  function beginTakeover(instantFallback) {
    if (!active || phase === 'takeover') return;
    phase = 'takeover';
    phaseCAudioStarted = false;
    takeoverStartTs = performance.now();
    lastFrameTs = takeoverStartTs;

    // 立即清除跳过胶囊与开场字幕，但保留键盘监听以便用户在 3D 接管运镜途中按 Space/Esc 随时跳过
    hideOpeningChromeImmediate();

    if (dom && dom.root) {
      dom.root.style.pointerEvents = 'none';
    }

    if (instantFallback) {
      var audioFb = getOpeningAudio();
      if (audioFb && typeof audioFb.crossfadeTo3D === 'function') {
        audioFb.crossfadeTo3D(0.5);
      }
    }

    // 重置曝光/toneMapping，清场（粒子带、轨道线、探测器、ISS、标签 opacity = 0），并精确对齐 +u 低轨第 0 帧
    callBridge(currentBridge, 'resetExposureForTakeover');
    computeTakeoverPoses(currentBridge);
    callBridge(currentBridge, 'setTakeoverElementsFade', 0);
    callBridge(currentBridge, 'setHudOpacity', 0);
    callBridge(currentBridge, 'setCameraTakeover', true);
    if (lowPose) {
      callBridge(currentBridge, 'applyCameraPose', lowPose.pos, lowPose.lookTarget || lowPose.target, lowPose.fov);
    }
    callBridge(currentBridge, 'set3DVisible', true);

    var fadeDur = instantFallback ? 0.0 : FADE_OUT_SEC;
    if (player) {
      var pRef = player;
      player = null;
      fadingPlayer = pRef;
      pRef.fadeOut(fadeDur, function () {
        if (fadingPlayer === pRef) fadingPlayer = null;
        pRef.destroy();
        if (dom && dom.root && phase === 'takeover') {
          dom.root.style.display = 'none';
          dom.root.style.pointerEvents = 'none';
        }
      });
    } else if (dom && dom.root) {
      dom.root.style.display = 'none';
      dom.root.style.pointerEvents = 'none';
    }
  }

  /**
   * 统一幂等收口函数：
   * - 支持布尔值 finishOpening(isSkipped)：true = 跳过并直达默认全景，false = 自然完成
   * - 支持字符串原因：'crossfade' | 'ended' | 'error' | 'skip' | 'complete'
   * 触发后立即清除跳过胶囊与开场字幕，并在退出时立刻解绑所有开场监听。
   */
  function finishOpening(isSkipped) {
    var mode;
    if (typeof isSkipped === 'boolean') {
      mode = isSkipped ? 'skip' : 'complete';
    } else {
      mode = isSkipped || 'skip';
    }
    var isSkipMode = (mode === 'skip');

    // 无论何种原因，首先立即隐藏跳过胶囊与开场字幕（不依赖慢 CSS 淡出）
    hideOpeningChromeImmediate();

    if (!active) {
      unbindKeyListeners();
      unbindAudioUnlockListeners();
      hideAudioHintImmediate();
      if (dom && dom.root) {
        dom.root.style.display = 'none';
        dom.root.style.pointerEvents = 'none';
      }
      return;
    }

    // 视频自然结束 / 尾段 0.45s 叠化 / 加载失败 -> 平滑切入 5.5s 3D 接管运镜（保留键盘监听用于中途跳过）
    if (mode === 'crossfade' || mode === 'ended' || mode === 'error') {
      if (phase === 'video') {
        beginTakeover(mode === 'error');
      }
      return;
    }

    // 用户点击跳过 / 按下 Space/Esc / 5.5s 运镜完成 -> 立刻解绑键盘监听并交还交互控制权
    unbindAllListeners();
    hideAudioHintImmediate();
    active = false;
    phase = 'idle';

    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearHudTimers();

    if (player) {
      var pRef = player;
      player = null;
      pRef.destroy();
    }
    if (fadingPlayer) {
      var fpRef = fadingPlayer;
      fadingPlayer = null;
      fpRef.destroy();
    }

    var audio = getOpeningAudio();
    if (audio) {
      if (isSkipMode) {
        if (typeof audio.stopAndFade === 'function') {
          audio.stopAndFade(0.35);
        } else if (typeof audio.crossfadeTo3D === 'function') {
          audio.crossfadeTo3D(0.35);
        }
      } else if (!phaseCAudioStarted) {
        if (typeof audio.stopAndFade === 'function') {
          audio.stopAndFade(0.6);
        } else if (typeof audio.crossfadeTo3D === 'function') {
          audio.crossfadeTo3D(0.6);
        }
      }
    }

    var bridge = currentBridge;
    currentBridge = null;
    callBridge(bridge, 'setTakeoverElementsFade', 1);
    callBridge(bridge, 'set3DVisible', true);
    var ov = callBridge(bridge, 'getOverviewPose');
    if (ov) {
      if (isSkipMode) {
        callBridge(bridge, 'applyCameraPose', ov.pos, ov.target, ov.fov);
        callBridge(bridge, 'finishSyncOrbit', ov, false);
      } else {
        // 5.5s 自然结束时保留当前已平稳收敛的机位，直接同步 OrbitControls target/position，杜绝回弹抖动
        callBridge(bridge, 'finishSyncOrbit', ov, true);
      }
    }
    callBridge(bridge, 'setMainAmbientCrossfade', 1);
    callBridge(bridge, 'restoreTime');
    callBridge(bridge, 'restoreDefaultHud');

    lowPose = null;
    overviewPose = null;
    phaseCAudioStarted = false;

    if (dom && dom.root) {
      dom.root.style.pointerEvents = 'none';
      dom.root.style.display = 'none';
    }
  }

  function stop() {
    active = false;
    phase = 'idle';
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearHudTimers();
    unbindAllListeners();
    if (player) {
      var pRef = player;
      player = null;
      pRef.destroy();
    }
    if (fadingPlayer) {
      var fpRef = fadingPlayer;
      fadingPlayer = null;
      fpRef.destroy();
    }
    var audio = getOpeningAudio();
    if (audio && typeof audio.stop === 'function') {
      audio.stop();
    }
    hiddenAt = 0;
    lastStageIdx = -1;
    phaseCAudioStarted = false;
    lowPose = null;
    overviewPose = null;
    hideOpeningChromeImmediate();
    hideAudioHintImmediate();
    if (dom && dom.root) {
      dom.root.style.pointerEvents = 'none';
      dom.root.style.display = 'none';
    }
  }

  function onKeyDown(ev) {
    if (!active) return;
    var code = ev.code || ev.key;
    if (code === 'Space' || code === ' ' || code === 'Escape' || code === 'Esc') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (code === 'Space' || code === ' ') spaceSwallowed = true;
      finishOpening('skip');
    } else if (code === 'Tab') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  }

  function onKeyUp(ev) {
    var code = ev.code || ev.key;
    if (spaceSwallowed && (code === 'Space' || code === ' ')) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      spaceSwallowed = false;
    }
  }

  function onWheel() {
    if (!active) return;
    if (performance.now() - startTs < CLICK_GUARD_MS) return;
    if (phase === 'takeover') finishOpening('skip');
  }

  function onVisibilityChange() {
    if (!active) return;
    if (document.hidden) {
      hiddenAt = performance.now();
    } else if (hiddenAt > 0) {
      var away = performance.now() - hiddenAt;
      hiddenAt = 0;
      if (away > HIDDEN_SKIP_MS) finishOpening('skip');
    }
  }

  function bindKeyListeners() {
    if (keyListenersBound) return;
    keyListenersBound = true;
    global.addEventListener('keydown', onKeyDown, true);
    global.addEventListener('keyup', onKeyUp, true);
  }

  function unbindKeyListeners() {
    if (!keyListenersBound) return;
    keyListenersBound = false;
    global.removeEventListener('keydown', onKeyDown, true);
    global.removeEventListener('keyup', onKeyUp, true);
  }

  function bindAuxListeners() {
    if (auxListenersBound) return;
    auxListenersBound = true;
    global.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function unbindAllListeners() {
    unbindKeyListeners();
    unbindAudioUnlockListeners();
    if (!auxListenersBound) return;
    auxListenersBound = false;
    global.removeEventListener('wheel', onWheel);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  function tick() {
    if (!active) return;
    var now = performance.now();
    var dt = clamp((now - lastFrameTs) / 1000, 0.001, 0.05);
    lastFrameTs = now;

    if (phase === 'video') {
      if (player) {
        var t = player.getCurrentTime();
        var dur = player.getDuration() || VIDEO_DURATION_FALLBACK;
        updateSubtitleByTime(t);
        var audio = getOpeningAudio();
        if (audio && typeof audio.syncTime === 'function') {
          audio.syncTime(t, dur);
        }
        // 在 intro.mp4 结尾最后 0.4s 开始叠化切入 3D 接管第 0 帧
        if (dur > 1 && (dur - t) <= CROSSFADE_LEAD_SEC) {
          finishOpening('crossfade');
        }
      }
    } else if (phase === 'takeover') {
      var elapsedTakeover = (now - takeoverStartTs) / 1000;
      updateTakeoverCamera(elapsedTakeover, dt);
      if (elapsedTakeover >= TAKEOVER_DURATION_SEC) {
        finishOpening('complete');
        return;
      }
    }

    rafId = global.requestAnimationFrame(tick);
  }

  function start(bridge, options) {
    stop();
    var manual = !!(options && options.manual);
    if (!manual) {
      if (!bridge || hasSkipQuery() || readPlayed()) return;
      markPlayed();
    }

    ensureDom();
    currentBridge = bridge || null;
    active = true;
    phase = 'video';
    startTs = performance.now();
    lastFrameTs = startTs;
    hiddenAt = 0;
    lastStageIdx = -1;
    spaceSwallowed = false;

    dom.root.style.display = 'block';
    dom.root.style.visibility = 'visible';
    dom.root.style.pointerEvents = 'auto';
    dom.hudBackdrop.style.display = 'block';
    dom.hudBackdrop.style.visibility = 'visible';
    dom.hudBackdrop.style.transition = 'none';
    dom.hudBackdrop.style.opacity = '0';
    dom.hudBackdrop.style.pointerEvents = 'none';
    dom.subWrap.style.display = 'flex';
    dom.subWrap.style.visibility = 'visible';
    dom.subWrap.style.transition = 'none';
    dom.subWrap.style.opacity = '0';
    dom.subWrap.style.pointerEvents = 'none';
    dom.subZh.textContent = '';
    dom.subEn.textContent = '';
    if (dom.playHint) {
      dom.playHint.classList.add('hidden');
      dom.playHint.style.display = '';
      dom.playHint.style.visibility = 'visible';
      dom.playHint.style.pointerEvents = 'none';
    }
    dom.skipBtn.style.display = 'inline-flex';
    dom.skipBtn.style.visibility = 'visible';
    dom.skipBtn.style.opacity = '0.82';
    dom.skipBtn.style.pointerEvents = 'auto';
    dom.skipBtn.textContent = isTouch ? '跳过开场' : '跳过开场 · Space / Esc';

    callBridge(currentBridge, 'prepareCleanScene');
    callBridge(currentBridge, 'lockTime');
    callBridge(currentBridge, 'setTakeoverElementsFade', 0);
    callBridge(currentBridge, 'setCameraTakeover', false);
    callBridge(currentBridge, 'set3DVisible', false);

    bindKeyListeners();
    bindAuxListeners();
    audioUnlocked = false;
    hideAudioHintImmediate();
    bindAudioUnlockListeners();

    var audio = getOpeningAudio();
    if (audio) {
      try {
        if (typeof audio.init === 'function') {
          audio.init();
        }
        if (typeof audio.playFrom === 'function') {
          var playRes = audio.playFrom(0);
          if (playRes && typeof playRes.catch === 'function') {
            playRes.catch(function () {
              showAudioHint();
            });
          }
        } else if (typeof audio.start === 'function') {
          audio.start(VIDEO_DURATION_FALLBACK);
        }
      } catch (e) {
        showAudioHint();
      }
      scheduleAudioBlockedCheck();
    }

    var scenes = getScenes();
    if (!scenes || typeof scenes.createPlayer !== 'function') {
      finishOpening('error');
      if (active) rafId = global.requestAnimationFrame(tick);
      return;
    }

    player = scenes.createPlayer(dom.videoHost, {
      onPlayStarted: function () {
        if (dom && dom.playHint) dom.playHint.classList.add('hidden');
        updateSubtitleByTime(0);
      },
      onAutoplayBlocked: function () {
        if (!active || phase !== 'video') return;
        if (dom && dom.playHint) {
          dom.playHint.classList.remove('hidden');
          dom.playHint.style.display = '';
        }
        if (!audioUnlocked && isOpeningAudioBlocked()) {
          showAudioHint();
        }
        updateSubtitleByTime(0);
      },
      onTimeUpdate: function (curTime, dur) {
        if (!active || phase !== 'video') return;
        updateSubtitleByTime(curTime);
        var a = getOpeningAudio();
        if (a && typeof a.syncTime === 'function') a.syncTime(curTime, dur);
      },
      onCrossfadeStart: function () {
        if (!active || phase !== 'video') return;
        finishOpening('crossfade');
      },
      onEnded: function () {
        if (!active || phase !== 'video') return;
        finishOpening('ended');
      },
      onError: function () {
        if (!active || phase !== 'video') return;
        finishOpening('error');
      }
    });

    player.start();
    rafId = global.requestAnimationFrame(tick);
  }

  function skip() {
    finishOpening('skip');
  }

  global.finishOpening = finishOpening;
  global.SOLAR_OPENING_POWERS = {
    start: start,
    stop: stop,
    skip: skip,
    finishOpening: finishOpening,
    isActive: function () { return active; },
    getPhase: function () { return phase; }
  };
})(window);
