/**
 * ============================================================================
 * 开场与全局统一音频控制器 (js/opening-audio.js)
 * ============================================================================
 * 核心职责：
 * 1. 默认原声全程无缝续播：优先加载 ./assets/opening/intro-bgm.mp3；加载成功后
 *    全程开启 loop = true 无缝续播进入主界面，并停用程序化深空底噪，避免叠音。
 *    若 intro-bgm.mp3 不存在或解码失败，自动静默回退到原有程序化音频，零报错。
 * 2. 支持 3 种音源模式与本地文件换歌：
 *    - 'bgm'：默认 intro-bgm.mp3（全程循环）
 *    - 'ambient'：原有深空环境音（开场 5 段式 / 主界面轻柔深空循环）
 *    - 'custom'：用户本地音乐文件（URL.createObjectURL + loop = true，自动 revokeObjectURL）
 * 3. 平滑防爆音与切后台处理：
 *    - 关停、切歌、切模式均使用 0.25s 平滑淡入淡出，杜绝爆音与双轨叠播。
 *    - 监听 document visibilitychange：切后台自动淡出暂停，切回前台且未关停时恢复播放。
 * 4. 保留原有 SOLAR_OPENING_AUDIO 全部兼容接口，确保现有主流程零报错。
 */
(function (global) {
  'use strict';

  var DEFAULT_DURATION = 18.3;
  var DEFAULT_BGM_URL = './assets/opening/intro-bgm.mp3';
  var DEFAULT_BGM_TRACK_NAME = 'intro-bgm.mp3';
  var AMBIENT_TRACK_NAME = '深空环境音';
  var MIN_FADE_SEC = 0.06;
  var SWITCH_FADE_SEC = 0.25;
  var DEFAULT_STOP_FADE_SEC = 0.25;
  var GAIN_FLOOR = 0.0001;

  // Web Audio 核心节点
  var ctx = null;
  var masterGain = null;
  var bgmGain = null;
  var customGain = null;
  var proceduralBus = null;

  // 外部 BGM 资源与状态
  var bgmUrl = DEFAULT_BGM_URL;
  var bgmBuffer = null;
  var bgmSource = null;
  var bgmLoadPromise = null;
  var bgmLoadState = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed'
  var fallbackToProcedural = false;

  // 自定义本地音频资源与状态（HTMLAudioElement + MediaElementAudioSourceNode）
  var customAudioEl = null;
  var customMediaSource = null;
  var customMediaConnected = false;
  var customObjectUrl = null;
  var customTrackName = '';
  var customStopTimer = 0;

  // 程序化配乐引擎节点跟踪
  var procSession = null;
  var procStopTimer = 0;
  var cachedNoiseBuffer = null;

  // 音源模式与播放状态
  var currentMode = 'bgm'; // 'bgm' | 'ambient' | 'custom'
  var isStarted = false;
  var isFadingOut = false;
  var isDisposed = false;
  var isEnabled = false;
  var isMuted = true;
  var userVolume = 0.65;
  var totalDuration = DEFAULT_DURATION;
  var currentOffsetSec = 0;
  var playStartedAtCtxTime = 0;
  var playGeneration = 0;
  var switchGeneration = 0;

  // 切后台状态
  var visibilityBound = false;
  var isHidden = false;
  var pausedByVisibility = false;
  var visibilityPauseTimer = 0;

  // 定时器与事件监听
  var fadeStopTimer = 0;
  var bgmStopTimer = 0;
  var unlockBound = false;

  function safeNow() {
    return ctx ? ctx.currentTime : 0;
  }

  function clamp(val, min, max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  function getTargetMasterGain() {
    if (!isEnabled || isMuted || userVolume <= 0.001) return GAIN_FLOOR;
    return clamp(userVolume, GAIN_FLOOR, 1.0);
  }

  function extractTrackNameFromUrl(url) {
    if (!url || typeof url !== 'string') return DEFAULT_BGM_TRACK_NAME;
    try {
      var clean = url.split('?')[0].split('#')[0];
      var parts = clean.split('/');
      var last = parts[parts.length - 1];
      return last ? decodeURIComponent(last) : DEFAULT_BGM_TRACK_NAME;
    } catch (e) {
      return DEFAULT_BGM_TRACK_NAME;
    }
  }

  function getCurrentTrackName() {
    if (currentMode === 'custom') {
      return customTrackName || '';
    }
    if (currentMode === 'ambient') {
      return AMBIENT_TRACK_NAME;
    }
    if (fallbackToProcedural || bgmLoadState === 'failed') {
      return AMBIENT_TRACK_NAME;
    }
    return extractTrackNameFromUrl(bgmUrl);
  }

  function shouldSeamlessLoop() {
    if (currentMode === 'custom' && customObjectUrl) {
      return true;
    }
    if (currentMode === 'bgm' && bgmBuffer && !fallbackToProcedural) {
      return true;
    }
    return false;
  }

  function clearFadeTimers() {
    if (fadeStopTimer) {
      clearTimeout(fadeStopTimer);
      fadeStopTimer = 0;
    }
    if (bgmStopTimer) {
      clearTimeout(bgmStopTimer);
      bgmStopTimer = 0;
    }
    if (procStopTimer) {
      clearTimeout(procStopTimer);
      procStopTimer = 0;
    }
    if (customStopTimer) {
      clearTimeout(customStopTimer);
      customStopTimer = 0;
    }
    if (visibilityPauseTimer) {
      clearTimeout(visibilityPauseTimer);
      visibilityPauseTimer = 0;
    }
  }

  function ensureContext() {
    if (isDisposed) return null;
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      return ctx;
    } catch (e) {
      ctx = null;
      return null;
    }
  }

  function ensureGraph() {
    var ac = ensureContext();
    if (!ac) return false;
    try {
      var now = ac.currentTime;
      if (!masterGain) {
        masterGain = ac.createGain();
        masterGain.gain.setValueAtTime(GAIN_FLOOR, now);
        masterGain.connect(ac.destination);
      }
      if (!bgmGain) {
        bgmGain = ac.createGain();
        bgmGain.gain.setValueAtTime(GAIN_FLOOR, now);
        bgmGain.connect(masterGain);
      }
      if (!customGain) {
        customGain = ac.createGain();
        customGain.gain.setValueAtTime(GAIN_FLOOR, now);
        customGain.connect(masterGain);
      }
      if (!proceduralBus) {
        proceduralBus = ac.createGain();
        proceduralBus.gain.setValueAtTime(GAIN_FLOOR, now);
        proceduralBus.connect(masterGain);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function rampGainParam(param, targetValue, durationSec, mode) {
    if (!ctx || !param) return;
    try {
      var now = safeNow();
      var dur = Math.max(MIN_FADE_SEC, typeof durationSec === 'number' && isFinite(durationSec) ? durationSec : MIN_FADE_SEC);
      var currentVal = isFinite(param.value) ? param.value : GAIN_FLOOR;
      var safeTarget = clamp(targetValue, mode === 'linear' ? 0 : GAIN_FLOOR, 1.0);
      param.cancelScheduledValues(now);
      if (mode === 'linear') {
        param.setValueAtTime(Math.max(0, currentVal), now);
        param.linearRampToValueAtTime(safeTarget, now + dur);
      } else {
        param.setValueAtTime(Math.max(GAIN_FLOOR, currentVal), now);
        param.exponentialRampToValueAtTime(Math.max(GAIN_FLOOR, safeTarget), now + dur);
      }
    } catch (e) { /* ignore */ }
  }

  function applyMasterGain(rampSec) {
    if (!ctx || !masterGain) return;
    var dur = typeof rampSec === 'number' && isFinite(rampSec) ? Math.max(MIN_FADE_SEC, rampSec) : SWITCH_FADE_SEC;
    rampGainParam(masterGain.gain, getTargetMasterGain(), dur, 'exponential');
  }

  function decodeBufferCompat(ac, arrayBuffer) {
    return new Promise(function (resolve, reject) {
      try {
        var ret = ac.decodeAudioData(
          arrayBuffer,
          function (decoded) { resolve(decoded); },
          function (err) { reject(err || new Error('decodeAudioData failed')); }
        );
        if (ret && typeof ret.then === 'function') {
          ret.then(resolve, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * 尝试加载并解码 ./assets/opening/intro-bgm.mp3。
   * 404、网络错误、CORS 或解码失败均静默处理，并标记 fallbackToProcedural = true。
   */
  function loadBgmBuffer(forceReload) {
    if (isDisposed) return Promise.resolve(null);
    if (bgmBuffer && !forceReload) {
      bgmLoadState = 'ready';
      fallbackToProcedural = false;
      return Promise.resolve(bgmBuffer);
    }
    if (bgmLoadPromise && !forceReload) {
      return bgmLoadPromise;
    }
    if (bgmLoadState === 'failed' && !forceReload) {
      fallbackToProcedural = true;
      return Promise.resolve(null);
    }

    var ac = ensureContext();
    if (!ac || typeof global.fetch !== 'function') {
      bgmLoadState = 'failed';
      fallbackToProcedural = true;
      return Promise.resolve(null);
    }

    bgmLoadState = 'loading';
    bgmLoadPromise = global.fetch(bgmUrl, { cache: 'default' })
      .then(function (res) {
        if (!res || !res.ok) {
          throw new Error('BGM HTTP ' + (res ? res.status : 'unknown'));
        }
        return res.arrayBuffer();
      })
      .then(function (arrayBuf) {
        if (isDisposed || !ctx) return null;
        return decodeBufferCompat(ctx, arrayBuf);
      })
      .then(function (decoded) {
        if (isDisposed) return null;
        if (!decoded) {
          bgmLoadState = 'failed';
          fallbackToProcedural = true;
          return null;
        }
        bgmBuffer = decoded;
        bgmLoadState = 'ready';
        fallbackToProcedural = false;
        return decoded;
      })
      .catch(function () {
        if (!isDisposed) {
          bgmBuffer = null;
          bgmLoadState = 'failed';
          fallbackToProcedural = true;
        }
        return null;
      })
      .then(function (result) {
        bgmLoadPromise = null;
        return result;
      });

    return bgmLoadPromise;
  }

  function disconnectAndStopBgmSourceImmediate(srcNode) {
    if (!srcNode) return;
    try {
      srcNode.onended = null;
      srcNode.stop(0);
    } catch (e) { /* ignore */ }
    try {
      srcNode.disconnect();
    } catch (e) { /* ignore */ }
  }

  function stopBgmSourceWithFade(fadeSec) {
    var srcToStop = bgmSource;
    if (!srcToStop) return;
    bgmSource = null;

    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : MIN_FADE_SEC);
    if (ctx && bgmGain) {
      rampGainParam(bgmGain.gain, GAIN_FLOOR, dur, 'exponential');
      if (bgmStopTimer) clearTimeout(bgmStopTimer);
      bgmStopTimer = setTimeout(function () {
        bgmStopTimer = 0;
        disconnectAndStopBgmSourceImmediate(srcToStop);
      }, Math.round(dur * 1000) + 25);
    } else {
      disconnectAndStopBgmSourceImmediate(srcToStop);
    }
  }

  function revokeCustomObjectUrl() {
    if (customObjectUrl) {
      try {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(customObjectUrl);
        }
      } catch (e) { /* ignore */ }
      customObjectUrl = null;
    }
  }

  function ensureCustomAudioElement() {
    if (isDisposed || typeof Audio !== 'function') return null;
    if (!customAudioEl) {
      try {
        customAudioEl = new Audio();
        customAudioEl.preload = 'auto';
        customAudioEl.loop = true;
        customAudioEl.crossOrigin = 'anonymous';
      } catch (e) {
        customAudioEl = null;
        return null;
      }
    }
    if (ctx && customGain && !customMediaConnected) {
      try {
        customMediaSource = ctx.createMediaElementSource(customAudioEl);
        customMediaSource.connect(customGain);
        customMediaConnected = true;
      } catch (e) {
        customMediaConnected = false;
      }
    }
    return customAudioEl;
  }

  function stopCustomWithFade(fadeSec) {
    if (customStopTimer) {
      clearTimeout(customStopTimer);
      customStopTimer = 0;
    }
    if (!customAudioEl) return;
    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : SWITCH_FADE_SEC);
    if (customMediaConnected && ctx && customGain) {
      rampGainParam(customGain.gain, GAIN_FLOOR, dur, 'exponential');
      customStopTimer = setTimeout(function () {
        customStopTimer = 0;
        if (customAudioEl && currentMode !== 'custom') {
          try { customAudioEl.pause(); } catch (e) { /* ignore */ }
        }
      }, Math.round(dur * 1000) + 25);
    } else {
      try { customAudioEl.pause(); } catch (e) { /* ignore */ }
    }
  }

  function startCustomPlayback(fadeSec) {
    if (isDisposed || !customObjectUrl) return false;
    ensureGraph();
    var el = ensureCustomAudioElement();
    if (!el) return false;
    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : SWITCH_FADE_SEC);
    try {
      el.loop = true;
      if (!customMediaConnected) {
        el.volume = (isEnabled && !isMuted) ? clamp(userVolume, 0, 1) : 0;
      } else if (ctx && customGain) {
        rampGainParam(customGain.gain, 1.0, dur, 'exponential');
      }
      if (customStopTimer) {
        clearTimeout(customStopTimer);
        customStopTimer = 0;
      }
      var p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { /* ignore autoplay block */ });
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function startBgmBufferFrom(offsetSec, fadeSec) {
    if (isDisposed || !ctx || !bgmGain || !bgmBuffer) return false;
    try {
      var duration = bgmBuffer.duration || 1;
      var safeOffset = ((Number(offsetSec) || 0) % duration + duration) % duration;
      if (bgmStopTimer) {
        clearTimeout(bgmStopTimer);
        bgmStopTimer = 0;
      }
      if (bgmSource) {
        disconnectAndStopBgmSourceImmediate(bgmSource);
        bgmSource = null;
      }

      var src = ctx.createBufferSource();
      src.buffer = bgmBuffer;
      // 全程无缝续播
      src.loop = true;
      src.connect(bgmGain);

      var now = safeNow();
      src.onended = function () {
        if (bgmSource === src) {
          bgmSource = null;
        }
        try { src.disconnect(); } catch (e) { /* ignore */ }
      };

      bgmSource = src;
      playStartedAtCtxTime = now - safeOffset;
      currentOffsetSec = safeOffset;

      var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : SWITCH_FADE_SEC);
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(GAIN_FLOOR, now);
      bgmGain.gain.exponentialRampToValueAtTime(1.0, now + dur);

      src.start(now, safeOffset);
      return true;
    } catch (e) {
      bgmSource = null;
      fallbackToProcedural = true;
      return false;
    }
  }

  function onFirstGestureUnlock() {
    unlock();
  }

  function bindUnlockListeners() {
    if (unlockBound || typeof document === 'undefined') return;
    unlockBound = true;
    var opts = { passive: true, once: true };
    document.addEventListener('pointerdown', onFirstGestureUnlock, opts);
    document.addEventListener('touchstart', onFirstGestureUnlock, opts);
    document.addEventListener('keydown', onFirstGestureUnlock, opts);
  }

  function unbindUnlockListeners() {
    if (!unlockBound || typeof document === 'undefined') return;
    unlockBound = false;
    document.removeEventListener('pointerdown', onFirstGestureUnlock);
    document.removeEventListener('touchstart', onFirstGestureUnlock);
    document.removeEventListener('keydown', onFirstGestureUnlock);
  }

  // ===== 5 段式程序化电影配乐引擎辅助工具 =====

  function getPinkNoiseBuffer(ac) {
    if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ac.sampleRate) {
      return cachedNoiseBuffer;
    }
    var len = Math.max(1024, Math.floor(ac.sampleRate * 4));
    var buf = ac.createBuffer(1, len, ac.sampleRate);
    var ch = buf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;
    }
    cachedNoiseBuffer = buf;
    return buf;
  }

  function interpolateAt(points, t) {
    if (!points || !points.length) return 0;
    if (t <= points[0].t) return points[0].v;
    var last = points[points.length - 1];
    if (t >= last.t) return last.v;
    for (var i = 0; i < points.length - 1; i++) {
      var a = points[i];
      var b = points[i + 1];
      if (t >= a.t && t <= b.t) {
        var span = b.t - a.t;
        if (span <= 0.00001) return b.v;
        var ratio = (t - a.t) / span;
        return a.v + (b.v - a.v) * ratio;
      }
    }
    return last.v;
  }

  function scheduleEnvelope(param, now, points, offsetSec, minVal, isGainFadeIn) {
    if (!points || !points.length) return;
    var floor = (typeof minVal === 'number') ? minVal : GAIN_FLOOR;
    var startVal = Math.max(floor, interpolateAt(points, offsetSec));
    param.cancelScheduledValues(now);
    if (isGainFadeIn) {
      param.setValueAtTime(floor, now);
      var entryTime = Math.min(0.05, Math.max(0.015, 0.04));
      param.linearRampToValueAtTime(startVal, now + entryTime);
    } else {
      param.setValueAtTime(startVal, now);
    }
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (p.t <= offsetSec + 0.055 && isGainFadeIn) continue;
      if (p.t <= offsetSec) continue;
      var target = Math.max(floor, p.v);
      var atTime = now + (p.t - offsetSec);
      param.linearRampToValueAtTime(target, atTime);
    }
  }

  function registerProcSource(session, node) {
    session.sources.push(node);
    session.nodes.push(node);
    node.onended = function () {
      try { node.disconnect(); } catch (e) { /* ignore */ }
    };
    return node;
  }

  function registerProcNode(session, node) {
    session.nodes.push(node);
    return node;
  }

  function destroyProcSession(session) {
    if (!session || session.destroyed) return;
    session.destroyed = true;
    for (var i = 0; i < session.sources.length; i++) {
      var src = session.sources[i];
      try {
        src.onended = null;
        src.stop(0);
      } catch (e) { /* ignore */ }
    }
    for (var j = 0; j < session.nodes.length; j++) {
      try { session.nodes[j].disconnect(); } catch (e) { /* ignore */ }
    }
    session.sources.length = 0;
    session.nodes.length = 0;
  }

  function stopProceduralWithFade(fadeSec) {
    var session = procSession;
    if (!session) return;
    procSession = null;

    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : MIN_FADE_SEC);
    if (ctx && proceduralBus) {
      rampGainParam(proceduralBus.gain, GAIN_FLOOR, dur, 'exponential');
      if (procStopTimer) clearTimeout(procStopTimer);
      procStopTimer = setTimeout(function () {
        procStopTimer = 0;
        destroyProcSession(session);
      }, Math.round(dur * 1000) + 30);
    } else {
      destroyProcSession(session);
    }
  }

  /**
   * 5 段式程序化电影配乐引擎（总长 18.3s，支持任意 offsetSec 起播）。
   * 风格：克制深空史诗和声（D 小调 → 温暖 D 大调），全部节点经过滤波与平滑包络。
   * - 0.0–2.6s：深沉 Sub-bass（~36.71Hz D1）+ 极轻暗调脉冲。
   * - 2.6–6.0s：渐入低频心跳脉冲与滤波 Pad 和弦（Dm），张力缓升。
   * - 6.0–8.7s：柔和带通风噪（穿云）+ 上行和声。
   * - 8.7–12.83s：8.7–10.8s 低通火箭轰鸣；11.0s 起骤收低通并淡出轰鸣，留出真空静谧高空泛音。
   * - 12.83–18.3s：13.8–16.5s 推出宏大温暖管风琴/铜管质感叠层和弦（D-A-D-F#）；17.0–18.3s 平滑渐弱收尾。
   */
  function startProceduralFrom(offsetSec) {
    if (isDisposed) return;
    var ac = ensureContext();
    if (!ac || !ensureGraph() || !proceduralBus) return;

    var safeOffset = clamp(Number(offsetSec) || 0, 0, totalDuration);
    if (safeOffset >= totalDuration - 0.02) {
      return;
    }

    // 清理旧的程序化会话，避免叠音或节点泄漏
    if (procStopTimer) {
      clearTimeout(procStopTimer);
      procStopTimer = 0;
    }
    if (procSession) {
      destroyProcSession(procSession);
      procSession = null;
    }

    try {
      var now = safeNow();
      var endTime = now + (totalDuration - safeOffset) + 0.08;

      var session = {
        sources: [],
        nodes: [],
        destroyed: false
      };
      procSession = session;

      var sessionGain = registerProcNode(session, ac.createGain());
      sessionGain.gain.setValueAtTime(GAIN_FLOOR, now);
      sessionGain.gain.linearRampToValueAtTime(1.0, now + 0.08);
      sessionGain.connect(proceduralBus);

      // 打开 proceduralBus 总线
      proceduralBus.gain.cancelScheduledValues(now);
      proceduralBus.gain.setValueAtTime(GAIN_FLOOR, now);
      proceduralBus.gain.linearRampToValueAtTime(1.0, now + 0.12);

      // ---------- 1. 深沉 Sub-bass 铺底（0.0–18.3s，核心 0.0–2.6s） ----------
      var subFilter = registerProcNode(session, ac.createBiquadFilter());
      subFilter.type = 'lowpass';
      subFilter.Q.setValueAtTime(0.9, now);
      scheduleEnvelope(subFilter.frequency, now, [
        { t: 0.0, v: 78 },
        { t: 2.6, v: 92 },
        { t: 6.0, v: 118 },
        { t: 8.7, v: 145 },
        { t: 10.8, v: 165 },
        { t: 11.2, v: 64 },
        { t: 13.8, v: 110 },
        { t: 16.5, v: 130 },
        { t: 18.3, v: 60 }
      ], safeOffset, 30, false);

      var subEnv = registerProcNode(session, ac.createGain());
      scheduleEnvelope(subEnv.gain, now, [
        { t: 0.0, v: 0.0001 },
        { t: 0.65, v: 0.42 },
        { t: 2.6, v: 0.48 },
        { t: 6.0, v: 0.50 },
        { t: 8.7, v: 0.54 },
        { t: 10.8, v: 0.52 },
        { t: 11.35, v: 0.16 },
        { t: 12.83, v: 0.22 },
        { t: 13.8, v: 0.36 },
        { t: 16.5, v: 0.40 },
        { t: 17.0, v: 0.34 },
        { t: 18.3, v: 0.0001 }
      ], safeOffset, GAIN_FLOOR, true);

      subFilter.connect(subEnv);
      subEnv.connect(sessionGain);

      var subSpecs = [
        { freq: 36.71, type: 'sine', gain: 0.72 },      // D1
        { freq: 37.04, type: 'triangle', gain: 0.14 },  // D1 极微失谐厚度
        { freq: 73.42, type: 'sine', gain: 0.26 }       // D2
      ];
      for (var i = 0; i < subSpecs.length; i++) {
        var sp = subSpecs[i];
        var sOsc = registerProcSource(session, ac.createOscillator());
        var sG = registerProcNode(session, ac.createGain());
        sOsc.type = sp.type;
        sOsc.frequency.setValueAtTime(sp.freq, now);
        sG.gain.setValueAtTime(sp.gain, now);
        sOsc.connect(sG);
        sG.connect(subFilter);
        sOsc.start(now);
        sOsc.stop(endTime);
      }

      // ---------- 2. 暗调与低频心跳脉冲（0.4–10.6s） ----------
      var pulseBus = registerProcNode(session, ac.createGain());
      var pulseFilter = registerProcNode(session, ac.createBiquadFilter());
      pulseFilter.type = 'lowpass';
      pulseFilter.frequency.setValueAtTime(160, now);
      pulseFilter.Q.setValueAtTime(0.8, now);
      pulseBus.gain.setValueAtTime(0.45, now);
      pulseBus.connect(pulseFilter);
      pulseFilter.connect(sessionGain);

      // 0.0–2.6s 极轻暗调脉冲；2.6–6.0s 渐强心跳脉冲；6.0–10.4s 推进
      var pulseEvents = [
        { t: 0.65, peak: 0.12, f0: 66, f1: 38, dur: 0.52 },
        { t: 1.90, peak: 0.14, f0: 68, f1: 38, dur: 0.52 },
        { t: 2.95, peak: 0.22, f0: 74, f1: 41, dur: 0.48 },
        { t: 3.30, peak: 0.13, f0: 62, f1: 38, dur: 0.34 },
        { t: 4.10, peak: 0.28, f0: 78, f1: 42, dur: 0.48 },
        { t: 4.45, peak: 0.16, f0: 64, f1: 38, dur: 0.34 },
        { t: 5.20, peak: 0.33, f0: 82, f1: 44, dur: 0.46 },
        { t: 5.55, peak: 0.19, f0: 66, f1: 40, dur: 0.34 },
        { t: 6.30, peak: 0.34, f0: 86, f1: 45, dur: 0.44 },
        { t: 7.25, peak: 0.36, f0: 90, f1: 46, dur: 0.44 },
        { t: 8.15, peak: 0.38, f0: 94, f1: 48, dur: 0.42 },
        { t: 9.00, peak: 0.30, f0: 92, f1: 46, dur: 0.42 },
        { t: 9.85, peak: 0.22, f0: 88, f1: 44, dur: 0.42 }
      ];
      for (var pIdx = 0; pIdx < pulseEvents.length; pIdx++) {
        var ev = pulseEvents[pIdx];
        if (ev.t + ev.dur <= safeOffset) continue;
        var evStart = now + Math.max(0, ev.t - safeOffset);
        var evEnd = now + (ev.t + ev.dur - safeOffset);
        if (evEnd <= evStart + 0.03) continue;

        var pOsc = registerProcSource(session, ac.createOscillator());
        var pG = registerProcNode(session, ac.createGain());
        pOsc.type = 'sine';
        pOsc.frequency.setValueAtTime(ev.f0, evStart);
        pOsc.frequency.exponentialRampToValueAtTime(Math.max(24, ev.f1), evEnd);

        pG.gain.setValueAtTime(GAIN_FLOOR, evStart);
        var atk = Math.min(0.035, (evEnd - evStart) * 0.25);
        pG.gain.linearRampToValueAtTime(ev.peak, evStart + atk);
        pG.gain.exponentialRampToValueAtTime(GAIN_FLOOR, evEnd);

        pOsc.connect(pG);
        pG.connect(pulseBus);
        pOsc.start(evStart);
        pOsc.stop(evEnd + 0.04);
      }

      // ---------- 3. 滤波 Pad 和弦（2.6–8.7s：D 小调缓升 → 穿云上行） ----------
      if (safeOffset < 12.2) {
        var padFilter = registerProcNode(session, ac.createBiquadFilter());
        padFilter.type = 'lowpass';
        padFilter.Q.setValueAtTime(0.85, now);
        scheduleEnvelope(padFilter.frequency, now, [
          { t: 2.4, v: 180 },
          { t: 4.5, v: 320 },
          { t: 6.0, v: 520 },
          { t: 7.8, v: 860 },
          { t: 8.7, v: 980 },
          { t: 10.8, v: 740 },
          { t: 11.2, v: 260 },
          { t: 12.2, v: 180 }
        ], safeOffset, 80, false);

        var padEnv = registerProcNode(session, ac.createGain());
        scheduleEnvelope(padEnv.gain, now, [
          { t: 2.4, v: 0.0001 },
          { t: 3.6, v: 0.14 },
          { t: 6.0, v: 0.22 },
          { t: 7.8, v: 0.26 },
          { t: 8.7, v: 0.24 },
          { t: 10.7, v: 0.18 },
          { t: 11.35, v: 0.03 },
          { t: 12.2, v: 0.0001 }
        ], safeOffset, GAIN_FLOOR, true);

        padFilter.connect(padEnv);
        padEnv.connect(sessionGain);

        var padNotes = [
          { freq: 146.83, glide: 146.83, type: 'triangle', gain: 0.30 }, // D3
          { freq: 174.61, glide: 220.00, type: 'sine',     gain: 0.24 }, // F3 → A3
          { freq: 220.00, glide: 293.66, type: 'triangle', gain: 0.20 }, // A3 → D4
          { freq: 261.63, glide: 329.63, type: 'sine',     gain: 0.16 }  // C4 → E4 (上行开阔感)
        ];
        var padEnd = now + Math.max(0.08, 12.2 - safeOffset) + 0.05;
        for (var j = 0; j < padNotes.length; j++) {
          var pn = padNotes[j];
          var po = registerProcSource(session, ac.createOscillator());
          var pg = registerProcNode(session, ac.createGain());
          po.type = pn.type;
          if (safeOffset >= 8.7) {
            po.frequency.setValueAtTime(pn.glide, now);
          } else if (safeOffset >= 6.0) {
            var frac = (safeOffset - 6.0) / 2.7;
            var curF = pn.freq + (pn.glide - pn.freq) * frac;
            po.frequency.setValueAtTime(curF, now);
            po.frequency.linearRampToValueAtTime(pn.glide, now + (8.7 - safeOffset));
          } else {
            po.frequency.setValueAtTime(pn.freq, now);
            po.frequency.setValueAtTime(pn.freq, now + (6.0 - safeOffset));
            po.frequency.linearRampToValueAtTime(pn.glide, now + (8.7 - safeOffset));
          }
          pg.gain.setValueAtTime(pn.gain, now);
          po.connect(pg);
          pg.connect(padFilter);
          po.start(now);
          po.stop(padEnd);
        }
      }

      // ---------- 4. 穿云柔和带通风噪（6.0–9.0s） ----------
      var noiseBuf = getPinkNoiseBuffer(ac);
      if (safeOffset < 9.2) {
        var windSrc = registerProcSource(session, ac.createBufferSource());
        windSrc.buffer = noiseBuf;
        windSrc.loop = true;

        var windFilter = registerProcNode(session, ac.createBiquadFilter());
        windFilter.type = 'bandpass';
        windFilter.Q.setValueAtTime(1.6, now);
        scheduleEnvelope(windFilter.frequency, now, [
          { t: 5.8, v: 260 },
          { t: 7.2, v: 640 },
          { t: 8.6, v: 980 },
          { t: 9.2, v: 420 }
        ], safeOffset, 120, false);

        var windGain = registerProcNode(session, ac.createGain());
        scheduleEnvelope(windGain.gain, now, [
          { t: 5.8, v: 0.0001 },
          { t: 6.5, v: 0.24 },
          { t: 7.8, v: 0.32 },
          { t: 8.7, v: 0.16 },
          { t: 9.2, v: 0.0001 }
        ], safeOffset, GAIN_FLOOR, true);

        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(sessionGain);
        windSrc.start(now);
        windSrc.stop(now + Math.max(0.08, 9.2 - safeOffset) + 0.05);
      }

      // ---------- 5. 火箭推力低通轰鸣（8.7–10.8s 推进，11.0s 起骤收低通并淡出） ----------
      if (safeOffset < 12.1) {
        var rocketSrc = registerProcSource(session, ac.createBufferSource());
        rocketSrc.buffer = noiseBuf;
        rocketSrc.loop = true;

        var rocketFilter = registerProcNode(session, ac.createBiquadFilter());
        rocketFilter.type = 'lowpass';
        rocketFilter.Q.setValueAtTime(1.0, now);
        scheduleEnvelope(rocketFilter.frequency, now, [
          { t: 8.6, v: 120 },
          { t: 9.2, v: 240 },
          { t: 10.6, v: 290 },
          { t: 10.95, v: 250 },
          { t: 11.22, v: 58 },   // 11.0s 起骤收低通模拟冲入真空
          { t: 12.0, v: 36 }
        ], safeOffset, 30, false);

        var rocketGain = registerProcNode(session, ac.createGain());
        scheduleEnvelope(rocketGain.gain, now, [
          { t: 8.6, v: 0.0001 },
          { t: 9.0, v: 0.56 },
          { t: 10.75, v: 0.62 },
          { t: 11.0, v: 0.36 },
          { t: 11.45, v: 0.025 },
          { t: 12.0, v: 0.0001 }
        ], safeOffset, GAIN_FLOOR, true);

        // 辅以极低频三角波增强推力厚重感
        var rumbleOsc = registerProcSource(session, ac.createOscillator());
        rumbleOsc.type = 'triangle';
        rumbleOsc.frequency.setValueAtTime(46, now);
        var rumbleG = registerProcNode(session, ac.createGain());
        rumbleG.gain.setValueAtTime(0.18, now);

        rocketSrc.connect(rocketFilter);
        rumbleOsc.connect(rumbleG);
        rumbleG.connect(rocketFilter);
        rocketFilter.connect(rocketGain);
        rocketGain.connect(sessionGain);

        var rocketEnd = now + Math.max(0.08, 12.1 - safeOffset) + 0.05;
        rocketSrc.start(now);
        rocketSrc.stop(rocketEnd);
        rumbleOsc.start(now);
        rumbleOsc.stop(rocketEnd);
      }

      // ---------- 6. 真空静谧高空空灵泛音（11.0–17.2s） ----------
      if (safeOffset < 17.5) {
        var shimmerFilter = registerProcNode(session, ac.createBiquadFilter());
        shimmerFilter.type = 'lowpass';
        shimmerFilter.frequency.setValueAtTime(1600, now);
        shimmerFilter.Q.setValueAtTime(0.6, now);

        var shimmerGain = registerProcNode(session, ac.createGain());
        scheduleEnvelope(shimmerGain.gain, now, [
          { t: 10.9, v: 0.0001 },
          { t: 11.55, v: 0.09 },
          { t: 12.83, v: 0.11 },
          { t: 14.5, v: 0.095 },
          { t: 16.5, v: 0.06 },
          { t: 17.4, v: 0.0001 }
        ], safeOffset, GAIN_FLOOR, true);

        shimmerFilter.connect(shimmerGain);
        shimmerGain.connect(sessionGain);

        var shimmerFreqs = [587.33, 880.00, 1174.66]; // D5, A5, D6
        var shimmerEnd = now + Math.max(0.08, 17.5 - safeOffset) + 0.05;
        for (var k = 0; k < shimmerFreqs.length; k++) {
          var ho = registerProcSource(session, ac.createOscillator());
          var hg = registerProcNode(session, ac.createGain());
          ho.type = 'sine';
          ho.frequency.setValueAtTime(shimmerFreqs[k] + (k - 1) * 0.4, now);
          hg.gain.setValueAtTime(0.32 / (1 + k * 0.55), now);
          ho.connect(hg);
          hg.connect(shimmerFilter);
          ho.start(now);
          ho.stop(shimmerEnd);
        }
      }

      // ---------- 7. 宏大温暖 D 大调管风琴/铜管质感叠层和弦（12.83–18.3s） ----------
      // 核心推出：13.8–16.5s，排列：D-A-D-F#；17.0–18.3s 平滑渐弱收尾
      var climaxFilter = registerProcNode(session, ac.createBiquadFilter());
      climaxFilter.type = 'lowpass';
      climaxFilter.Q.setValueAtTime(0.75, now);
      scheduleEnvelope(climaxFilter.frequency, now, [
        { t: 12.8, v: 180 },
        { t: 13.8, v: 360 },
        { t: 15.2, v: 1180 },
        { t: 16.5, v: 1020 },
        { t: 17.2, v: 580 },
        { t: 18.3, v: 180 }
      ], safeOffset, 80, false);

      var climaxEnv = registerProcNode(session, ac.createGain());
      scheduleEnvelope(climaxEnv.gain, now, [
        { t: 12.8, v: 0.0001 },
        { t: 13.6, v: 0.14 },
        { t: 14.35, v: 0.40 },
        { t: 15.6, v: 0.46 },
        { t: 16.5, v: 0.42 },
        { t: 17.0, v: 0.34 },
        { t: 18.3, v: 0.0001 }
      ], safeOffset, GAIN_FLOOR, true);

      climaxFilter.connect(climaxEnv);
      climaxEnv.connect(sessionGain);

      // 仅使用 sine / triangle / 深度低通滤波的 sawtooth 叠加温暖管风琴与铜管质感，杜绝方波刺耳感
      var chordSpecs = [
        { freq: 73.42,  type: 'triangle', gain: 0.24 }, // D2
        { freq: 110.00, type: 'sawtooth', gain: 0.10 }, // A2
        { freq: 146.83, type: 'sawtooth', gain: 0.14 }, // D3
        { freq: 147.25, type: 'triangle', gain: 0.16 }, // D3 微失谐
        { freq: 185.00, type: 'sawtooth', gain: 0.12 }, // F#3
        { freq: 220.00, type: 'triangle', gain: 0.15 }, // A3
        { freq: 293.66, type: 'sine',     gain: 0.20 }, // D4
        { freq: 369.99, type: 'sine',     gain: 0.14 }  // F#4
      ];
      for (var cIdx = 0; cIdx < chordSpecs.length; cIdx++) {
        var cs = chordSpecs[cIdx];
        var co = registerProcSource(session, ac.createOscillator());
        var cg = registerProcNode(session, ac.createGain());
        co.type = cs.type;
        co.frequency.setValueAtTime(cs.freq, now);
        cg.gain.setValueAtTime(cs.gain, now);
        co.connect(cg);
        cg.connect(climaxFilter);
        co.start(now);
        co.stop(endTime);
      }
    } catch (e) {
      if (procSession) {
        destroyProcSession(procSession);
        procSession = null;
      }
    }
  }

  // ===== 切后台暂停与回前台恢复 =====

  function handleVisibilityChange() {
    if (isDisposed || typeof document === 'undefined') return;
    var hidden = !!document.hidden;
    if (hidden === isHidden) return;
    isHidden = hidden;

    if (visibilityPauseTimer) {
      clearTimeout(visibilityPauseTimer);
      visibilityPauseTimer = 0;
    }

    if (isHidden) {
      // 页面切后台：仅在当前开启且未静音时记录并在 0.25s 淡出后暂停
      if (isEnabled && !isMuted && isStarted && !isFadingOut) {
        pausedByVisibility = true;
        if (ctx && masterGain) {
          rampGainParam(masterGain.gain, GAIN_FLOOR, SWITCH_FADE_SEC, 'exponential');
        }
        if (customAudioEl && !customMediaConnected) {
          try { customAudioEl.pause(); } catch (e) { /* ignore */ }
        }
        visibilityPauseTimer = setTimeout(function () {
          visibilityPauseTimer = 0;
          if (!isHidden || isDisposed) return;
          if (customAudioEl) {
            try { customAudioEl.pause(); } catch (e) { /* ignore */ }
          }
          if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
            try {
              var sp = ctx.suspend();
              if (sp && typeof sp.catch === 'function') sp.catch(function () {});
            } catch (e) { /* ignore */ }
          }
        }, Math.round(SWITCH_FADE_SEC * 1000) + 25);
      }
      return;
    }

    // 页面切回前台：仅在此前由切后台暂停且用户未关停时恢复播放
    if (pausedByVisibility && isEnabled && !isMuted) {
      pausedByVisibility = false;
      ensureGraph();
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          var rp = ctx.resume();
          if (rp && typeof rp.catch === 'function') rp.catch(function () {});
        } catch (e) { /* ignore */ }
      }
      if (currentMode === 'custom' && customObjectUrl) {
        startCustomPlayback(SWITCH_FADE_SEC);
      }
      applyMasterGain(SWITCH_FADE_SEC);
    } else if (!isEnabled || isMuted) {
      pausedByVisibility = false;
    }
  }

  function bindVisibilityListener() {
    if (visibilityBound || typeof document === 'undefined') return;
    visibilityBound = true;
    isHidden = !!document.hidden;
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  function unbindVisibilityListener() {
    if (!visibilityBound || typeof document === 'undefined') return;
    visibilityBound = false;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  }

  // ===== 模式切换内部核心（严格 0.25s 平滑淡入淡出，禁止双轨叠播） =====

  function stopInactiveTracks(activeTrack, fadeSec) {
    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : SWITCH_FADE_SEC);
    if (activeTrack !== 'bgm' && bgmSource) {
      stopBgmSourceWithFade(dur);
    }
    if (activeTrack !== 'ambient' && procSession) {
      stopProceduralWithFade(dur);
    }
    if (activeTrack !== 'custom' && customAudioEl) {
      stopCustomWithFade(dur);
    }
  }

  function activateCurrentMode(offsetSec, fadeSec) {
    if (isDisposed) return false;
    var dur = Math.max(MIN_FADE_SEC, typeof fadeSec === 'number' && isFinite(fadeSec) ? fadeSec : SWITCH_FADE_SEC);
    var safeOffset = Math.max(0, Number(offsetSec) || 0);
    var sGen = ++switchGeneration;
    var pGen = playGeneration;

    ensureGraph();
    applyMasterGain(dur);

    if (currentMode === 'custom') {
      if (!customObjectUrl) {
        // 没有自定义音频时自动回退到默认 bgm
        currentMode = 'bgm';
      } else {
        stopInactiveTracks('custom', dur);
        isStarted = true;
        isFadingOut = false;
        return startCustomPlayback(dur);
      }
    }

    if (currentMode === 'ambient') {
      stopInactiveTracks('ambient', dur);
      isStarted = true;
      isFadingOut = false;
      var procOffset = safeOffset >= totalDuration - 0.02 ? 0 : safeOffset;
      startProceduralFrom(procOffset);
      return true;
    }

    // 默认 currentMode === 'bgm'
    if (bgmBuffer) {
      stopInactiveTracks('bgm', dur);
      fallbackToProcedural = false;
      isStarted = true;
      isFadingOut = false;
      if (startBgmBufferFrom(safeOffset, dur)) {
        return true;
      }
      fallbackToProcedural = true;
      startProceduralFrom(safeOffset >= totalDuration - 0.02 ? 0 : safeOffset);
      return true;
    }

    if (bgmLoadState === 'failed' || fallbackToProcedural) {
      stopInactiveTracks('ambient', dur);
      fallbackToProcedural = true;
      isStarted = true;
      isFadingOut = false;
      startProceduralFrom(safeOffset >= totalDuration - 0.02 ? 0 : safeOffset);
      return true;
    }

    // 异步等待 intro-bgm.mp3 加载完成，期间不阻塞、不报错
    loadBgmBuffer(false).then(function (decoded) {
      if (
        isDisposed ||
        !isStarted ||
        isFadingOut ||
        sGen !== switchGeneration ||
        pGen !== playGeneration ||
        currentMode !== 'bgm'
      ) {
        return;
      }
      var elapsed = Math.max(0, safeNow() - playStartedAtCtxTime);
      if (decoded) {
        stopInactiveTracks('bgm', dur);
        fallbackToProcedural = false;
        if (!startBgmBufferFrom(elapsed, dur)) {
          fallbackToProcedural = true;
          stopInactiveTracks('ambient', dur);
          startProceduralFrom(elapsed >= totalDuration - 0.02 ? 0 : elapsed);
        }
      } else {
        fallbackToProcedural = true;
        stopInactiveTracks('ambient', dur);
        startProceduralFrom(elapsed >= totalDuration - 0.02 ? 0 : elapsed);
      }
    });

    return true;
  }

  /**
   * 初始化 AudioContext、主 GainNode，并静默预加载外部 BGM。
   */
  function init(options) {
    if (isDisposed) {
      isDisposed = false;
    }
    if (options && typeof options === 'object') {
      if (typeof options.bgmUrl === 'string' && options.bgmUrl) {
        bgmUrl = options.bgmUrl;
      }
      if (typeof options.durationSec === 'number' && options.durationSec > 0) {
        totalDuration = options.durationSec;
      }
      if (typeof options.volume === 'number' && isFinite(options.volume)) {
        userVolume = clamp(options.volume, 0, 1);
      }
      if (typeof options.muted === 'boolean') {
        isMuted = options.muted;
        isEnabled = !options.muted;
      }
      if (typeof options.enabled === 'boolean') {
        isEnabled = options.enabled;
        isMuted = !options.enabled;
      }
      if (options.mode === 'bgm' || options.mode === 'ambient' || options.mode === 'custom') {
        currentMode = options.mode;
      }
    }

    bindUnlockListeners();
    bindVisibilityListener();
    var ok = ensureGraph();
    if (!ok) {
      fallbackToProcedural = true;
      return false;
    }

    applyMasterGain(MIN_FADE_SEC);
    // 后台静默探测/加载外部 BGM，不阻塞主流程
    loadBgmBuffer(false);
    return true;
  }

  /**
   * 安全解锁 AudioContext（适合在首次用户手势回调中调用）。
   */
  function unlock() {
    if (isDisposed) return false;
    try {
      if (!ensureGraph()) return false;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(function () { /* ignore */ });
        }
      }
      if (currentMode === 'custom' && customObjectUrl && isEnabled && !isMuted && !isHidden) {
        startCustomPlayback(SWITCH_FADE_SEC);
      }
      if (isStarted && !isFadingOut) {
        applyMasterGain(SWITCH_FADE_SEC);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * 从指定秒数 offsetSec 起播。
   * 优先播放当前模式音源；默认 'bgm' 模式下 intro-bgm.mp3 不可用时静默回退到程序化音频。
   */
  function playFrom(offsetSec) {
    if (isDisposed) return false;
    var safeOffset = Math.max(0, Number(offsetSec) || 0);

    clearFadeTimers();
    playGeneration += 1;

    isStarted = true;
    isFadingOut = false;
    pausedByVisibility = false;
    currentOffsetSec = safeOffset;

    bindUnlockListeners();
    bindVisibilityListener();

    if (!ensureGraph()) {
      fallbackToProcedural = true;
      startProceduralFrom(safeOffset);
      return false;
    }

    playStartedAtCtxTime = safeNow() - safeOffset;
    applyMasterGain(SWITCH_FADE_SEC);

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      var p = ctx.resume();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { /* ignore */ });
      }
    }

    return activateCurrentMode(safeOffset, SWITCH_FADE_SEC);
  }

  /**
   * 查询音频是否被浏览器自动播放策略拦截（suspended）。
   */
  function isBlocked() {
    if (!ctx) return true;
    return ctx.state === 'suspended';
  }

  /**
   * 开关控制（一键关停/开启音乐，0.25s 平滑淡入淡出防爆音）。
   */
  function setEnabled(enabled) {
    var next = !!enabled;
    isEnabled = next;
    isMuted = !next;
    pausedByVisibility = false;

    if (visibilityPauseTimer) {
      clearTimeout(visibilityPauseTimer);
      visibilityPauseTimer = 0;
    }

    if (isDisposed) return false;

    if (next) {
      ensureGraph();
      unlock();
      if (fadeStopTimer) {
        clearTimeout(fadeStopTimer);
        fadeStopTimer = 0;
      }
      isFadingOut = false;
      if (!isStarted) {
        return playFrom(currentOffsetSec || 0);
      }
      if (currentMode === 'custom' && customObjectUrl) {
        startCustomPlayback(SWITCH_FADE_SEC);
      } else if (currentMode === 'bgm' && bgmBuffer && !bgmSource) {
        startBgmBufferFrom(currentOffsetSec || 0, SWITCH_FADE_SEC);
      } else if ((currentMode === 'ambient' || fallbackToProcedural) && !procSession) {
        startProceduralFrom(currentOffsetSec >= totalDuration - 0.02 ? 0 : (currentOffsetSec || 0));
      }
      applyMasterGain(SWITCH_FADE_SEC);
      return true;
    }

    // 关闭时做 0.25s 平滑淡出并暂停自定义音频，杜绝爆音
    if (ctx && masterGain) {
      rampGainParam(masterGain.gain, GAIN_FLOOR, SWITCH_FADE_SEC, 'exponential');
    }
    if (customAudioEl) {
      if (customMediaConnected && ctx && customGain) {
        rampGainParam(customGain.gain, GAIN_FLOOR, SWITCH_FADE_SEC, 'exponential');
      }
      if (customStopTimer) clearTimeout(customStopTimer);
      customStopTimer = setTimeout(function () {
        customStopTimer = 0;
        if (!isEnabled || isMuted) {
          if (customAudioEl) {
            try { customAudioEl.pause(); } catch (e) { /* ignore */ }
          }
        }
      }, Math.round(SWITCH_FADE_SEC * 1000) + 25);
    }
    return true;
  }

  /**
   * 静音开关（兼容旧接口，与 setEnabled 保持一致）。
   */
  function setMuted(muted) {
    setEnabled(!muted);
  }

  /**
   * 音量设置（0.0 ~ 1.0）。
   */
  function setVolume(vol) {
    var v = Number(vol);
    if (!isFinite(v)) return;
    userVolume = clamp(v, 0, 1);
    if (customAudioEl && !customMediaConnected) {
      customAudioEl.volume = (isEnabled && !isMuted) ? userVolume : 0;
    }
    applyMasterGain(0.18);
  }

  /**
   * 切换音源模式：'bgm' | 'ambient' | 'custom'（0.25s 平滑淡入淡出，杜绝双轨叠播）。
   */
  function setMode(mode) {
    if (isDisposed) return false;
    if (mode !== 'bgm' && mode !== 'ambient' && mode !== 'custom') {
      return false;
    }
    if (mode === 'custom' && !customObjectUrl) {
      return false;
    }

    currentMode = mode;
    pausedByVisibility = false;

    if (!isEnabled || isMuted) {
      // 仅更新模式，待开启后生效，同时停止旧的非激活轨防止之后叠播
      stopInactiveTracks(mode, SWITCH_FADE_SEC);
      return true;
    }

    ensureGraph();
    unlock();
    var offset = (mode === 'ambient') ? 0 : (currentOffsetSec || 0);
    playStartedAtCtxTime = safeNow() - offset;
    return activateCurrentMode(offset, SWITCH_FADE_SEC);
  }

  /**
   * 加载用户选中的本地音频文件并平滑切播到 'custom' 模式（loop = true）。
   * 再次更换文件或销毁时自动调用 URL.revokeObjectURL 释放旧内存。
   */
  function loadCustomFile(file) {
    if (isDisposed || !file) return false;
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }

    var newUrl = '';
    try {
      newUrl = URL.createObjectURL(file);
    } catch (e) {
      return false;
    }

    var oldUrl = customObjectUrl;
    customObjectUrl = newUrl;
    customTrackName = (typeof file.name === 'string' && file.name.trim()) ? file.name.trim() : '本地音频';

    ensureGraph();
    var el = ensureCustomAudioElement();
    if (!el) {
      revokeCustomObjectUrl();
      customTrackName = '';
      return false;
    }

    // 停掉其它音轨，杜绝双轨叠播
    switchGeneration += 1;
    stopInactiveTracks('custom', SWITCH_FADE_SEC);

    try {
      el.loop = true;
      el.src = newUrl;
      el.currentTime = 0;
      if (typeof el.load === 'function') {
        el.load();
      }
    } catch (e) { /* ignore */ }

    // 释放旧的 ObjectURL 内存
    if (oldUrl && oldUrl !== newUrl) {
      try {
        if (typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(oldUrl);
        }
      } catch (e) { /* ignore */ }
    }

    currentMode = 'custom';
    isStarted = true;
    isFadingOut = false;
    pausedByVisibility = false;

    if (isEnabled && !isMuted) {
      unlock();
      startCustomPlayback(SWITCH_FADE_SEC);
      applyMasterGain(SWITCH_FADE_SEC);
    } else if (customGain && ctx) {
      rampGainParam(customGain.gain, GAIN_FLOOR, MIN_FADE_SEC, 'exponential');
    }

    return true;
  }

  /**
   * 重置为默认原声（intro-bgm.mp3），并释放自定义本地文件 URL。
   */
  function resetToDefault() {
    if (isDisposed) return false;
    if (customAudioEl) {
      stopCustomWithFade(SWITCH_FADE_SEC);
      setTimeout(function () {
        if (customAudioEl && currentMode !== 'custom') {
          try {
            customAudioEl.pause();
            customAudioEl.removeAttribute('src');
            if (typeof customAudioEl.load === 'function') customAudioEl.load();
          } catch (e) { /* ignore */ }
        }
      }, Math.round(SWITCH_FADE_SEC * 1000) + 40);
    }
    revokeCustomObjectUrl();
    customTrackName = '';
    return setMode('bgm');
  }

  /**
   * 返回当前音频控制状态。
   */
  function getAudioState() {
    return {
      enabled: isEnabled && !isMuted,
      volume: userVolume,
      mode: currentMode,
      trackName: getCurrentTrackName(),
      hasCustomTrack: !!customObjectUrl,
      fallback: fallbackToProcedural,
      bgmLoadState: bgmLoadState,
      isPlaying: isStarted && !isFadingOut && !pausedByVisibility && isEnabled && !isMuted
    };
  }

  /**
   * 带平滑淡出的停止（强制至少 60ms 淡出防爆音）。
   * 若当前为默认原声或自定义本地音频且未显式 forceStop，则保持 loop = true 无缝续播进入主界面，
   * 并停用程序化深空底噪，避免两层声音叠加。
   */
  function stopAndFade(durationSec, forceStop) {
    if (isDisposed) return;
    var dur = Math.max(
      MIN_FADE_SEC,
      typeof durationSec === 'number' && isFinite(durationSec) ? durationSec : DEFAULT_STOP_FADE_SEC
    );

    if (!forceStop && shouldSeamlessLoop()) {
      // 确保无缝续播且停用程序化底噪，杜绝双层叠音
      if (procSession) {
        stopProceduralWithFade(dur);
      }
      if (currentMode === 'bgm' && bgmSource) {
        bgmSource.loop = true;
      }
      if (currentMode === 'custom' && customAudioEl) {
        customAudioEl.loop = true;
      }
      isFadingOut = false;
      return;
    }

    if (fadeStopTimer) {
      clearTimeout(fadeStopTimer);
      fadeStopTimer = 0;
    }

    isFadingOut = true;
    playGeneration += 1;
    switchGeneration += 1;

    if (ctx && masterGain) {
      rampGainParam(masterGain.gain, GAIN_FLOOR, dur, 'exponential');
    }
    if (ctx && bgmGain) {
      rampGainParam(bgmGain.gain, GAIN_FLOOR, dur, 'exponential');
    }
    if (ctx && customGain) {
      rampGainParam(customGain.gain, GAIN_FLOOR, dur, 'exponential');
    }
    if (ctx && proceduralBus) {
      rampGainParam(proceduralBus.gain, GAIN_FLOOR, dur, 'exponential');
    }

    if (bgmSource) {
      stopBgmSourceWithFade(dur);
    }
    if (procSession) {
      stopProceduralWithFade(dur);
    }
    if (customAudioEl) {
      stopCustomWithFade(dur);
    }

    fadeStopTimer = setTimeout(function () {
      fadeStopTimer = 0;
      isStarted = false;
      isFadingOut = false;
    }, Math.round(dur * 1000) + 40);
  }

  /**
   * 彻底释放音频资源与事件监听；若仍在播放，先做 60ms 淡出再关闭 AudioContext。
   */
  function dispose() {
    if (isDisposed) return;
    isDisposed = true;
    isStarted = false;
    isFadingOut = false;
    pausedByVisibility = false;
    playGeneration += 1;
    switchGeneration += 1;

    unbindUnlockListeners();
    unbindVisibilityListener();
    clearFadeTimers();

    var localCtx = ctx;
    var localMaster = masterGain;
    var localBgmGain = bgmGain;
    var localCustomGain = customGain;
    var localProcBus = proceduralBus;
    var localSrc = bgmSource;
    var localProcSession = procSession;
    var localCustomEl = customAudioEl;
    var localCustomMediaSrc = customMediaSource;

    ctx = null;
    masterGain = null;
    bgmGain = null;
    customGain = null;
    proceduralBus = null;
    bgmSource = null;
    procSession = null;
    customAudioEl = null;
    customMediaSource = null;
    customMediaConnected = false;
    customTrackName = '';
    cachedNoiseBuffer = null;
    bgmBuffer = null;
    bgmLoadPromise = null;
    bgmLoadState = 'idle';

    // 释放本地自定义音频 ObjectURL
    revokeCustomObjectUrl();

    var cleanupNodes = function () {
      disconnectAndStopBgmSourceImmediate(localSrc);
      destroyProcSession(localProcSession);
      if (localCustomEl) {
        try {
          localCustomEl.pause();
          localCustomEl.removeAttribute('src');
          if (typeof localCustomEl.load === 'function') localCustomEl.load();
        } catch (e) { /* ignore */ }
      }
      try { if (localCustomMediaSrc) localCustomMediaSrc.disconnect(); } catch (e) { /* ignore */ }
      try { if (localBgmGain) localBgmGain.disconnect(); } catch (e) { /* ignore */ }
      try { if (localCustomGain) localCustomGain.disconnect(); } catch (e) { /* ignore */ }
      try { if (localProcBus) localProcBus.disconnect(); } catch (e) { /* ignore */ }
      try { if (localMaster) localMaster.disconnect(); } catch (e) { /* ignore */ }
      if (localCtx && typeof localCtx.close === 'function') {
        try {
          var cp = localCtx.close();
          if (cp && typeof cp.catch === 'function') cp.catch(function () {});
        } catch (e) { /* ignore */ }
      }
    };

    if (localCtx && localMaster && localCtx.state === 'running') {
      try {
        var now = localCtx.currentTime;
        var curVal = Math.max(GAIN_FLOOR, isFinite(localMaster.gain.value) ? localMaster.gain.value : GAIN_FLOOR);
        localMaster.gain.cancelScheduledValues(now);
        localMaster.gain.setValueAtTime(curVal, now);
        localMaster.gain.exponentialRampToValueAtTime(GAIN_FLOOR, now + MIN_FADE_SEC);
      } catch (e) { /* ignore */ }
      setTimeout(cleanupNodes, Math.round(MIN_FADE_SEC * 1000) + 20);
    } else {
      cleanupNodes();
    }
  }

  // ===== 兼容原有 opening-powers.js / main.js 调用 =====
  function start(durationSec) {
    if (typeof durationSec === 'number' && durationSec > 0) {
      totalDuration = durationSec;
    }
    playFrom(0);
  }

  function syncTime(elapsedSec, durationSec) {
    if (typeof durationSec === 'number' && durationSec > 0) {
      totalDuration = durationSec;
    }
    currentOffsetSec = Math.max(0, Number(elapsedSec) || 0);
  }

  function crossfadeTo3D(fadeSec) {
    var dur = (typeof fadeSec === 'number' && isFinite(fadeSec)) ? Math.max(MIN_FADE_SEC, fadeSec) : 1.7;
    if (shouldSeamlessLoop()) {
      // 无缝续播进入主界面，停用程序化底噪避免叠音
      if (procSession) {
        stopProceduralWithFade(dur);
      }
      if (currentMode === 'bgm' && bgmSource) bgmSource.loop = true;
      if (currentMode === 'custom' && customAudioEl) customAudioEl.loop = true;
      return;
    }
    stopAndFade(dur, true);
  }

  function stop() {
    if (shouldSeamlessLoop()) {
      if (procSession) {
        stopProceduralWithFade(SWITCH_FADE_SEC);
      }
      return;
    }
    stopAndFade(SWITCH_FADE_SEC, true);
  }

  global.SOLAR_OPENING_AUDIO = {
    // 核心基础框架接口
    init: init,
    unlock: unlock,
    playFrom: playFrom,
    startProceduralFrom: startProceduralFrom,
    isBlocked: isBlocked,
    setEnabled: setEnabled,
    setMuted: setMuted,
    setVolume: setVolume,
    setMode: setMode,
    loadCustomFile: loadCustomFile,
    resetToDefault: resetToDefault,
    getAudioState: getAudioState,
    stopAndFade: stopAndFade,
    dispose: dispose,

    // 状态查询
    isMuted: function () { return isMuted; },
    isPlaying: function () { return isStarted && !isFadingOut && !pausedByVisibility && isEnabled && !isMuted; },
    isFallbackToProcedural: function () { return fallbackToProcedural; },
    getFallbackFlag: function () { return fallbackToProcedural; },
    getBgmLoadState: function () { return bgmLoadState; },
    getCurrentTime: function () { return currentOffsetSec; },
    getDuration: function () { return totalDuration; },

    // 兼容现有主流程接口
    start: start,
    syncTime: syncTime,
    crossfadeTo3D: crossfadeTo3D,
    stop: stop
  };
})(window);
