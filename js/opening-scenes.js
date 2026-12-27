/**
 * ============================================================================
 * 原生 <video> 开场播放器与字幕时间轴 (js/opening-scenes.js)
 * ============================================================================
 * - 全屏铺满（object-fit: cover，无黑边）加载 assets/opening/intro.mp4
 * - 强制 muted / playsInline / autoplay / preload="auto"
 * - 浏览器自动播放拦截兜底：静默等待首次点击/触摸或跳过，绝不抛未捕获异常
 * - 加载失败自动降级回调，直接进入 3D 地球接管
 * - 字幕时间轴严格对齐 intro.mp4（约 12.83s）
 */
(function (global) {
  'use strict';

  var VIDEO_SRC = './assets/opening/intro.mp4';
  var DURATION_SEC = 12.83;
  var FADE_OUT_SEC = 0.45;
  var CROSSFADE_LEAD_SEC = 0.45;
  var LOAD_TIMEOUT_MS = 8000;

  var STAGES = [
    { index: 0, start: 0.0, end: 2.6, text: '地下暗影与生命微光', title: '地下暗影与生命微光', subtitle: 'THE SHADOWS BELOW' },
    { index: 1, start: 2.6, end: 6.0, text: '街面脉动与城市灯火', title: '街面脉动与城市灯火', subtitle: 'PULSE OF THE CITY' },
    { index: 2, start: 6.0, end: 8.7, text: '穿云而上，掠过苍穹', title: '穿云而上，掠过苍穹', subtitle: 'ABOVE THE CLOUDS' },
    { index: 3, start: 8.7, end: 12.83, text: '冲破大气，奔向深空', title: '冲破大气，奔向深空', subtitle: 'INTO DEEP SPACE' }
  ];

  function findStage(elapsedSec) {
    var t = Number(elapsedSec);
    if (!isFinite(t) || t < 0) t = 0;
    for (var i = 0; i < STAGES.length; i++) {
      if (t < STAGES[i].end) return STAGES[i];
    }
    return STAGES[STAGES.length - 1];
  }

  function createPlayer(container, callbacks) {
    var cb = callbacks || {};
    var video = document.createElement('video');
    video.id = 'solar-opening-video';
    video.className = 'solar-opening-video';
    video.src = VIDEO_SRC;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';
    video.controls = false;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('autoplay', '');
    video.setAttribute('preload', 'auto');
    video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;background:#020409;opacity:1;transition:opacity ' + FADE_OUT_SEC + 's cubic-bezier(0.22,1,0.36,1);pointer-events:none;z-index:1;';

    var destroyed = false;
    var endedFired = false;
    var crossfadeFired = false;
    var errorFired = false;
    var fadeTimer = 0;
    var loadTimeout = 0;
    var waitingForGesture = false;
    var gestureBound = false;

    function clearLoadTimeout() {
      if (loadTimeout) {
        clearTimeout(loadTimeout);
        loadTimeout = 0;
      }
    }

    function removeGestureListeners() {
      if (!gestureBound) return;
      gestureBound = false;
      document.removeEventListener('pointerdown', onUserGestureRetry, true);
      document.removeEventListener('touchstart', onUserGestureRetry, true);
      document.removeEventListener('click', onUserGestureRetry, true);
    }

    function bindGestureListeners() {
      if (gestureBound || destroyed) return;
      gestureBound = true;
      document.addEventListener('pointerdown', onUserGestureRetry, true);
      document.addEventListener('touchstart', onUserGestureRetry, true);
      document.addEventListener('click', onUserGestureRetry, true);
    }

    function fireError(reason) {
      if (destroyed || errorFired || endedFired) return;
      errorFired = true;
      clearLoadTimeout();
      removeGestureListeners();
      if (typeof cb.onError === 'function') cb.onError(reason);
    }

    function fireEnded() {
      if (destroyed || endedFired || errorFired) return;
      endedFired = true;
      clearLoadTimeout();
      removeGestureListeners();
      if (typeof cb.onEnded === 'function') cb.onEnded();
    }

    function attemptPlay() {
      if (destroyed || errorFired || endedFired) return;
      try {
        video.muted = true;
        var res = video.play();
        if (res && typeof res.then === 'function') {
          res.then(function () {
            if (destroyed) return;
            waitingForGesture = false;
            removeGestureListeners();
            clearLoadTimeout();
            if (typeof cb.onPlayStarted === 'function') cb.onPlayStarted();
          }).catch(function () {
            if (destroyed) return;
            waitingForGesture = true;
            bindGestureListeners();
            if (typeof cb.onAutoplayBlocked === 'function') cb.onAutoplayBlocked();
          });
        } else {
          waitingForGesture = false;
          clearLoadTimeout();
          if (typeof cb.onPlayStarted === 'function') cb.onPlayStarted();
        }
      } catch (e) {
        waitingForGesture = true;
        bindGestureListeners();
        if (typeof cb.onAutoplayBlocked === 'function') cb.onAutoplayBlocked();
      }
    }

    function onUserGestureRetry(ev) {
      if (destroyed || errorFired || endedFired) return;
      if (ev && ev.target && ev.target.closest && ev.target.closest('#solar-opening-skip')) {
        return;
      }
      if (!waitingForGesture) return;
      attemptPlay();
    }

    function onCanPlay() {
      clearLoadTimeout();
      if (typeof cb.onReady === 'function') cb.onReady();
    }

    function onTimeUpdate() {
      if (destroyed || errorFired || endedFired) return;
      var cur = video.currentTime || 0;
      var dur = getDuration();
      if (typeof cb.onTimeUpdate === 'function') {
        cb.onTimeUpdate(cur, dur);
      }
      if (!crossfadeFired && dur > 1 && (dur - cur) <= CROSSFADE_LEAD_SEC) {
        crossfadeFired = true;
        if (typeof cb.onCrossfadeStart === 'function') {
          cb.onCrossfadeStart(cur, dur);
        }
      }
    }

    function onError() {
      fireError(video.error || new Error('intro.mp4 load error'));
    }

    function onEnded() {
      fireEnded();
    }

    function getDuration() {
      var d = video.duration;
      return (typeof d === 'number' && isFinite(d) && d > 1) ? d : DURATION_SEC;
    }

    function getCurrentTime() {
      var t = video.currentTime;
      return (typeof t === 'number' && isFinite(t) && t >= 0) ? t : 0;
    }

    function fadeOut(durationSec, onDone) {
      var sec = (typeof durationSec === 'number' && durationSec >= 0) ? durationSec : FADE_OUT_SEC;
      clearTimeout(fadeTimer);
      fadeTimer = 0;
      video.style.transition = 'opacity ' + sec.toFixed(2) + 's cubic-bezier(0.22,1,0.36,1)';
      video.style.opacity = '0';
      if (sec <= 0.01) {
        try { video.pause(); } catch (e) { /* ignore */ }
        if (typeof onDone === 'function') onDone();
        return;
      }
      fadeTimer = setTimeout(function () {
        fadeTimer = 0;
        try { video.pause(); } catch (e) { /* ignore */ }
        if (typeof onDone === 'function') onDone();
      }, Math.round(sec * 1000) + 20);
    }

    function start() {
      if (destroyed) return;
      endedFired = false;
      crossfadeFired = false;
      errorFired = false;
      waitingForGesture = false;
      video.style.opacity = '1';
      try {
        video.currentTime = 0;
      } catch (e) { /* ignore before metadata */ }

      clearLoadTimeout();
      loadTimeout = setTimeout(function () {
        loadTimeout = 0;
        if (!destroyed && !endedFired && !errorFired && video.readyState === 0) {
          fireError(new Error('intro.mp4 load timeout'));
        }
      }, LOAD_TIMEOUT_MS);

      attemptPlay();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearLoadTimeout();
      clearTimeout(fadeTimer);
      fadeTimer = 0;
      removeGestureListeners();
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('loadeddata', onCanPlay);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch (e) { /* ignore */ }
      if (video.parentNode) video.parentNode.removeChild(video);
    }

    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('loadeddata', onCanPlay);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);

    if (container && container.appendChild) {
      container.appendChild(video);
    }

    return {
      element: video,
      start: start,
      fadeOut: fadeOut,
      destroy: destroy,
      getCurrentTime: getCurrentTime,
      getDuration: getDuration,
      isWaitingForGesture: function () { return waitingForGesture; }
    };
  }

  function clearOpeningOverlayDom() {
    var ids = [
      'solar-opening-skip',
      'solar-opening-sub-wrap',
      'solar-opening-sub-backdrop',
      'solar-opening-play-hint',
      'opening-overlay'
    ];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el) continue;
      el.style.transition = 'none';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      el.style.visibility = 'hidden';
      el.style.display = 'none';
      el.classList.remove('is-visible');
    }
    var zh = document.getElementById('solar-opening-sub-zh');
    var en = document.getElementById('solar-opening-sub-en');
    if (zh) zh.textContent = '';
    if (en) en.textContent = '';
  }

  global.SOLAR_OPENING_SCENES = {
    VIDEO_SRC: VIDEO_SRC,
    DURATION_SEC: DURATION_SEC,
    FADE_OUT_SEC: FADE_OUT_SEC,
    CROSSFADE_LEAD_SEC: CROSSFADE_LEAD_SEC,
    STAGES: STAGES,
    findStage: findStage,
    createPlayer: createPlayer,
    clearOpeningOverlayDom: clearOpeningOverlayDom,
    preloadAssets: function () { return Promise.resolve(); },
    renderFrame: function () {}
  };
})(window);
