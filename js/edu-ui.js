/**
 * ============================================================================
 * 太阳系科普交互层 (js/edu-ui.js)
 * ============================================================================
 * 职责：
 * 1. 默认进入清爽「科普模式」，右侧 CONFIG 面板收起，由右上角按钮切换。
 * 2. 点击任意 3D 天体（太阳、八大行星、月球、ISS）或对应 3D 标签平滑聚焦，
 *    并在左侧弹出半透明百科科普卡片（读取 window.SOLAR_EDU_DATA）。
 * 3. 内置实时体重换算器（默认 60 kg）与点击即揭晓答案解析的趣味问答。
 * 4. 控制天体 3D HTML 名称标签显隐，并同步右侧调试面板按钮状态。
 *
 * 兼容 Three.js r128，不依赖任何构建工具或外部库。
 */
(function (global) {
    'use strict';

    const DEFAULT_WEIGHT_KG = 60;
    const CLICK_MOVE_THRESHOLD_PX = 6;
    const CLICK_MAX_DURATION_MS = 350;

    let activeBodyId = null;
    let currentWeightKg = DEFAULT_WEIGHT_KG;
    let eduCardEl = null;
    let eduToggleBtnEl = null;
    let moreShotsBtnEl = null;
    let moreShotsMenuEl = null;
    let eduBodyEl = null;
    let eduTitleEl = null;
    let eduSubtitleEl = null;
    let eduTypeBadgeEl = null;
    let labelBtnEl = null;
    let timeBarEl = null;
    let playPauseBtnEl = null;
    let speedSliderEl = null;
    let speedValEl = null;
    let scaleTeachBtnEl = null;
    let scaleRealBtnEl = null;
    let seasonsBarEl = null;
    let seasonsHelperBtnEl = null;
    let seasonsHelperGroup = null;
    let seasonsHelperVisible = false;
    let activeDemoId = null;
    let eclipseSavedVis = null;
    let eclipseSavedPaused = null;
    let fileNoticeChecked = false;
    let audioBtnEl = null;
    let audioPanelEl = null;
    let audioMasterBtnEl = null;
    let audioVolumeEl = null;
    let audioVolumeValEl = null;
    let audioModeBgmBtnEl = null;
    let audioModeAmbientBtnEl = null;
    let audioFileInputEl = null;
    let audioImportBtnEl = null;
    let audioTrackNameEl = null;
    let audioResetBtnEl = null;
    let boundApiRef = null;
    let eduInitialized = false;

    const NATURAL_MOON_GROUPS = [
        { parentId: 'earth',   parentLabel: '地球', moons: [{ id: 'moon', label: '月球' }] },
        { parentId: 'mars',    parentLabel: '火星', moons: [{ id: 'phobos', label: '火卫一' }, { id: 'deimos', label: '火卫二' }] },
        { parentId: 'jupiter', parentLabel: '木星', moons: [{ id: 'io', label: '木卫一' }, { id: 'europa', label: '木卫二' }, { id: 'ganymede', label: '木卫三' }, { id: 'callisto', label: '木卫四' }] },
        { parentId: 'saturn',  parentLabel: '土星', moons: [{ id: 'titan', label: '土卫六' }] }
    ];

    const MOON_OBJ_RESOLVERS = {
        moon:     { parent: 'earth',   ratio: 0.26,  icon: '🌕', toast: '月球 · 地球唯一的天然卫星',     getObj: b => b.moon },
        phobos:   { parent: 'mars',    ratio: 0.058, icon: '🌑', toast: '火卫一 · 距火星最近的天然卫星', getObj: b => b.phobos },
        deimos:   { parent: 'mars',    ratio: 0.036, icon: '🌑', toast: '火卫二 · 火星外轨小卫星',       getObj: b => b.deimos },
        io:       { parent: 'jupiter', ratio: 0.072, icon: '🌋', toast: '木卫一 · 火山活动最剧烈的卫星', getObj: b => b.galileanMoons && b.galileanMoons[0] && b.galileanMoons[0].mesh },
        europa:   { parent: 'jupiter', ratio: 0.062, icon: '🧊', toast: '木卫二 · 冰下咸水海洋世界',     getObj: b => b.galileanMoons && b.galileanMoons[1] && b.galileanMoons[1].mesh },
        ganymede: { parent: 'jupiter', ratio: 0.095, icon: '🪐', toast: '木卫三 · 太阳系最大卫星',       getObj: b => b.galileanMoons && b.galileanMoons[2] && b.galileanMoons[2].mesh },
        callisto: { parent: 'jupiter', ratio: 0.086, icon: '🌑', toast: '木卫四 · 古老多坑冰岩卫星',     getObj: b => b.galileanMoons && b.galileanMoons[3] && b.galileanMoons[3].mesh },
        titan:    { parent: 'saturn',  ratio: 0.145, icon: '🟠', toast: '土卫六 · 浓密氮气与甲烷湖泊',   getObj: b => b.titanGroup }
    };

    const LABEL_PRIORITY = {
        sun: 1,
        earth: 2,
        saturn: 3,
        jupiter: 4,
        venus: 5,
        mars: 6,
        mercury: 7,
        uranus: 8,
        neptune: 9,
        moon: 10,
        iss: 11,
        comet: 12
    };
    const labelAvoidState = {};

    function saveAndHideEclipseGuides(api) {
        if (!api) return;
        eclipseSavedVis = {
            orbitLines: api.orbitLinesGroup ? !!api.orbitLinesGroup.visible : null,
            cometOrbit: api.cometOrbitLine ? !!api.cometOrbitLine.visible : null,
            asteroidBelt: api.asteroidBelt ? !!api.asteroidBelt.visible : null,
            kuiperBelt: api.kuiperBelt ? !!api.kuiperBelt.visible : null
        };
        if (api.state) api.state.eclipseHideSceneGuides = true;
        if (api.orbitLinesGroup) api.orbitLinesGroup.visible = false;
        if (api.cometOrbitLine) api.cometOrbitLine.visible = false;
        if (api.asteroidBelt) api.asteroidBelt.visible = false;
        if (api.kuiperBelt) api.kuiperBelt.visible = false;
    }

    function restoreEclipseGuides(api) {
        const ref = api || boundApiRef;
        if (ref && ref.state) ref.state.eclipseHideSceneGuides = false;
        if (!eclipseSavedVis) return;
        const saved = eclipseSavedVis;
        eclipseSavedVis = null;
        if (!ref) return;
        if (ref.orbitLinesGroup && saved.orbitLines !== null) ref.orbitLinesGroup.visible = saved.orbitLines;
        if (ref.cometOrbitLine && saved.cometOrbit !== null) ref.cometOrbitLine.visible = saved.cometOrbit;
        if (ref.asteroidBelt && saved.asteroidBelt !== null) ref.asteroidBelt.visible = saved.asteroidBelt;
        if (ref.kuiperBelt && saved.kuiperBelt !== null) ref.kuiperBelt.visible = saved.kuiperBelt;
    }

    function resolveLabelCollisions(items, lockedId, dt) {
        if (!Array.isArray(items) || items.length === 0) {
            Object.keys(labelAvoidState).forEach(k => {
                labelAvoidState[k].offsetY = 0;
                labelAvoidState[k].lastDir = 0;
            });
            return;
        }
        const safeDt = Math.max(0.001, Math.min(0.05, Number.isFinite(dt) ? dt : 0.016));
        const smooth = 1 - Math.exp(-safeDt * 10);
        const viewH = global.innerHeight || 720;
        const PAD_X = 8;
        const PAD_Y = 6;
        const HYSTERESIS = 10;
        const MAX_SHIFT = 58;

        const seen = Object.create(null);
        const ordered = items.slice().sort((a, b) => {
            const pa = (lockedId && a.id === lockedId) ? 0 : (LABEL_PRIORITY[a.id] !== undefined ? LABEL_PRIORITY[a.id] : 20);
            const pb = (lockedId && b.id === lockedId) ? 0 : (LABEL_PRIORITY[b.id] !== undefined ? LABEL_PRIORITY[b.id] : 20);
            if (pa !== pb) return pa - pb;
            return (a.y - b.y) || (a.x - b.x);
        });

        const placed = [];
        for (let i = 0; i < ordered.length; i++) {
            const item = ordered[i];
            const id = item.id || ('lbl_' + i);
            seen[id] = true;
            let st = labelAvoidState[id];
            if (!st) {
                st = { offsetY: 0, lastDir: 0, w: 0, h: 0 };
                labelAvoidState[id] = st;
            }
            // 仅首次测量尺寸并缓存，避免每帧强制回流
            if (st.w <= 0 || st.h <= 0) {
                const mw = item.el.offsetWidth;
                const mh = item.el.offsetHeight;
                if (mw > 0 && mh > 0) {
                    st.w = mw;
                    st.h = mh;
                }
            }
            const w = st.w > 0 ? st.w : 56;
            const h = st.h > 0 ? st.h : 20;

            const left = item.x - w * 0.5;
            const right = item.x + w * 0.5;
            const baseTop = item.y - h * 1.4;
            const baseBottom = item.y - h * 0.4;

            let desiredOffsetY = 0;
            const isLocked = lockedId && id === lockedId;
            if (!isLocked) {
                for (let iter = 0; iter < 4; iter++) {
                    let moved = false;
                    const currTop = baseTop + desiredOffsetY;
                    const currBottom = baseBottom + desiredOffsetY;
                    for (let j = 0; j < placed.length; j++) {
                        const p = placed[j];
                        const overlapX = left < p.right + PAD_X && right > p.left - PAD_X;
                        const overlapY = currTop < p.bottom + PAD_Y && currBottom > p.top - PAD_Y;
                        if (overlapX && overlapY) {
                            const shiftUp = (p.top - PAD_Y) - currBottom;
                            const shiftDown = (p.bottom + PAD_Y) - currTop;
                            const upClipped = (currTop + shiftUp) < 8;
                            const downClipped = (currBottom + shiftDown) > viewH - 8;

                            let step;
                            if (upClipped && !downClipped) {
                                step = shiftDown;
                            } else if (downClipped && !upClipped) {
                                step = shiftUp;
                            } else if (st.lastDir < 0 && Math.abs(shiftDown) >= Math.abs(shiftUp) - HYSTERESIS) {
                                step = shiftUp;
                            } else if (st.lastDir > 0 && Math.abs(shiftUp) >= Math.abs(shiftDown) - HYSTERESIS) {
                                step = shiftDown;
                            } else {
                                step = (Math.abs(shiftUp) <= Math.abs(shiftDown)) ? shiftUp : shiftDown;
                            }
                            desiredOffsetY = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, desiredOffsetY + step));
                            moved = true;
                            break;
                        }
                    }
                    if (!moved) break;
                }
            }

            // 若经多次避让后仍与高优先级标签重叠，自动隐藏低优先级标签（消除中央叠挤）
            let stillOverlaps = false;
            if (!isLocked) {
                const finTop = baseTop + desiredOffsetY;
                const finBottom = baseBottom + desiredOffsetY;
                for (let j = 0; j < placed.length; j++) {
                    const p = placed[j];
                    if (left < p.right + PAD_X && right > p.left - PAD_X &&
                        finTop < p.bottom + PAD_Y && finBottom > p.top - PAD_Y) {
                        stillOverlaps = true;
                        break;
                    }
                }
            }
            if (stillOverlaps) {
                item.el.style.opacity = '0';
                item.el.style.pointerEvents = 'none';
                continue;
            }

            if (Math.abs(desiredOffsetY) > 0.5) {
                st.lastDir = desiredOffsetY < 0 ? -1 : 1;
            }
            st.offsetY += (desiredOffsetY - st.offsetY) * smooth;
            if (desiredOffsetY === 0 && Math.abs(st.offsetY) < 0.25) {
                st.offsetY = 0;
                st.lastDir = 0;
            }

            placed.push({
                left: left,
                right: right,
                top: baseTop + desiredOffsetY,
                bottom: baseBottom + desiredOffsetY
            });

            item.el.style.left = item.x.toFixed(1) + 'px';
            item.el.style.top = (item.y + st.offsetY).toFixed(1) + 'px';
        }

        Object.keys(labelAvoidState).forEach(k => {
            if (!seen[k]) {
                labelAvoidState[k].offsetY = 0;
                labelAvoidState[k].lastDir = 0;
            }
        });
    }

    function showFileProtocolNoticeIfNeeded() {
        if (fileNoticeChecked) return;
        fileNoticeChecked = true;
        if (!global.location || global.location.protocol !== 'file:') return;
        if (!document.body || document.getElementById('file-protocol-banner')) return;

        const banner = document.createElement('div');
        banner.id = 'file-protocol-banner';
        banner.setAttribute('role', 'alert');

        const text = document.createElement('span');
        text.className = 'fpb-text';
        text.textContent = '当前以本地文件模式打开，4K 贴图可能受浏览器限制，请使用本地服务或 EXE 启动';

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'fpb-close';
        closeBtn.setAttribute('aria-label', '关闭提示');
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (banner.parentNode) banner.parentNode.removeChild(banner);
        });

        ['mousedown', 'pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach(evt => {
            banner.addEventListener(evt, e => e.stopPropagation(), (evt.startsWith('touch') || evt === 'wheel') ? { passive: true } : false);
        });

        banner.appendChild(text);
        banner.appendChild(closeBtn);
        document.body.appendChild(banner);
    }

    function getEduData(id) {
        if (id == null) return null;
        const dict = global.SOLAR_EDU_DATA || (global.SOLAR_DATA && global.SOLAR_DATA.SOLAR_EDU_DATA);
        if (!dict) return null;
        const raw = String(id).trim();
        if (!raw) return null;
        if (dict[raw]) return dict[raw];
        const lower = raw.toLowerCase();
        if (dict[lower]) return dict[lower];
        const aliases = global.SOLAR_EDU_ALIASES || (global.SOLAR_DATA && global.SOLAR_DATA.SOLAR_EDU_ALIASES);
        if (aliases) {
            const resolved = aliases[raw] || aliases[lower];
            if (resolved && dict[resolved]) return dict[resolved];
        }
        if (typeof global.resolveSolarEduId === 'function') {
            const resolved = global.resolveSolarEduId(raw);
            if (resolved && dict[resolved]) return dict[resolved];
        }
        return null;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatConvertedWeight(weightKg, edu) {
        const g = (typeof edu.gravityG === 'number' && Number.isFinite(edu.gravityG)) ? edu.gravityG : 1;
        const val = Math.max(0, weightKg * g);
        if (val === 0) return '0.0';
        if (val >= 100) return val.toFixed(1);
        return val.toFixed(2).replace(/\.?0+$/, '');
    }

    function buildEduCardDom() {
        if (document.getElementById('edu-card')) {
            eduCardEl = document.getElementById('edu-card');
            eduBodyEl = document.getElementById('edu-card-body');
            eduTitleEl = document.getElementById('edu-card-title');
            eduSubtitleEl = document.getElementById('edu-card-en');
            eduTypeBadgeEl = document.getElementById('edu-card-type');
            return;
        }

        const card = document.createElement('aside');
        card.id = 'edu-card';
        card.className = 'ui-layer hud-panel edu-card-hidden';
        card.setAttribute('aria-label', '天体科普百科卡');
        card.innerHTML = [
            '<div class="edu-card-header">',
            '  <div class="edu-card-title-wrap">',
            '    <div class="edu-card-kicker font-mono-tech">SOLAR ENCYCLOPEDIA · 科普百科</div>',
            '    <div class="edu-card-title-row">',
            '      <h2 id="edu-card-title">地球</h2>',
            '      <span id="edu-card-en" class="font-mono-tech">Earth</span>',
            '    </div>',
            '    <span id="edu-card-type" class="edu-type-badge">类地岩质行星</span>',
            '  </div>',
            '  <button id="edu-card-close" class="hud-btn edu-close-btn" type="button" title="关闭百科卡 (Esc)">✕</button>',
            '</div>',
            '<div id="edu-card-body" class="edu-card-body"></div>'
        ].join('');

        document.body.appendChild(card);

        eduCardEl = card;
        eduBodyEl = card.querySelector('#edu-card-body');
        eduTitleEl = card.querySelector('#edu-card-title');
        eduSubtitleEl = card.querySelector('#edu-card-en');
        eduTypeBadgeEl = card.querySelector('#edu-card-type');

        card.querySelector('#edu-card-close').addEventListener('click', closeEduCard);
        // 阻止卡片内滚轮/拖拽穿透到 3D 场景
        card.addEventListener('mousedown', e => e.stopPropagation());
        card.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
        card.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
        card.addEventListener('touchmove', e => e.stopPropagation(), { passive: true });

        if (!document.getElementById('edu-card-toggle')) {
            const toggleBtn = document.createElement('button');
            toggleBtn.id = 'edu-card-toggle';
            toggleBtn.type = 'button';
            toggleBtn.className = 'ui-layer hud-btn';
            toggleBtn.setAttribute('aria-expanded', 'false');
            toggleBtn.setAttribute('aria-controls', 'edu-card');
            toggleBtn.title = '展开天体科普百科卡';
            toggleBtn.textContent = '📖 科普百科';
            toggleBtn.addEventListener('click', () => {
                const lockedId = boundApiRef && boundApiRef.state && boundApiRef.state.lockedId;
                const targetId = (lockedId && getEduData(lockedId)) ? lockedId : (activeBodyId || 'earth');
                openEduCard(targetId);
            });
            ['mousedown', 'pointerdown', 'touchstart'].forEach(evt => {
                toggleBtn.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
            });
            document.body.appendChild(toggleBtn);
            eduToggleBtnEl = toggleBtn;
        } else {
            eduToggleBtnEl = document.getElementById('edu-card-toggle');
        }
    }

    function updateWeightDisplay(edu) {
        if (!eduBodyEl || !edu) return;
        const outEl = eduBodyEl.querySelector('#edu-weight-result');
        const noteEl = eduBodyEl.querySelector('#edu-weight-formula');
        if (!outEl) return;

        const w = Number.isFinite(currentWeightKg) && currentWeightKg >= 0 ? currentWeightKg : 0;
        const converted = formatConvertedWeight(w, edu);
        outEl.textContent = converted + ' kg';

        if (noteEl) {
            if (edu.id === 'iss' || edu.isProbe) {
                noteEl.textContent = edu.gravityNote || '处于轨道微重力环境，体重计示数接近 0 kg';
            } else {
                noteEl.textContent = '地球 ' + w + ' kg × ' + edu.gravityG + ' g';
            }
        }
    }

    function ensureMoonNavStyle() {
        if (!document || !document.head) return;
        let styleEl = document.getElementById('edu-moon-nav-style');
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = 'edu-moon-nav-style';
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = [
            '#edu-card .edu-nav-bar { display: flex; flex-direction: column; gap: 7px; flex-shrink: 0; }',
            '#edu-card .edu-moon-nav { background: rgba(10, 22, 44, 0.90) !important; backdrop-filter: none; -webkit-backdrop-filter: none; border: 1px solid rgba(120, 175, 255, 0.28) !important; border-radius: 10px; padding: 5px 10px; flex-shrink: 0; }',
            '#edu-card .edu-moon-nav-summary { display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 12px; font-weight: 600; color: #e2efff !important; letter-spacing: 0.02em; user-select: none; list-style: none; padding: 2px 0; line-height: 1.4; }',
            '#edu-card .edu-moon-nav-summary::-webkit-details-marker { display: none; }',
            '#edu-card .edu-moon-nav-summary::marker { content: ""; }',
            '#edu-card .edu-moon-nav-title { color: #e2efff !important; white-space: nowrap; }',
            '#edu-card .edu-moon-nav-title::before { content: "▸ "; color: rgba(120, 210, 255, 0.9); }',
            '#edu-card .edu-moon-nav[open] .edu-moon-nav-title::before { content: "▾ "; }',
            '#edu-card .edu-moon-nav-current { color: rgba(165, 215, 255, 0.92) !important; font-size: 11.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
            '#edu-card .edu-moon-nav-groups { margin-top: 8px; padding-top: 7px; border-top: 1px solid rgba(120, 175, 255, 0.18); display: flex; flex-direction: column; gap: 7px; max-height: 22vh; overflow-y: auto; -webkit-overflow-scrolling: touch; }',
            '#edu-card .edu-moon-nav-group { display: flex; flex-direction: column; gap: 4px; }',
            '#edu-card .edu-moon-nav-parent { font-size: 11px !important; line-height: 1.2; color: rgba(165, 205, 255, 0.72) !important; font-weight: 500; letter-spacing: 0.04em; }',
            '#edu-card .edu-moon-nav-pills { display: flex; flex-wrap: wrap; gap: 6px; }',
            '#edu-card .edu-moon-pill { appearance: none; -webkit-appearance: none; margin: 0; font-family: inherit; background: rgba(16, 32, 60, 0.82) !important; color: #e2efff !important; border: 1px solid rgba(120, 175, 255, 0.35) !important; border-radius: 999px !important; padding: 4px 10px !important; font-size: 12px !important; line-height: 1.25 !important; font-weight: 500 !important; cursor: pointer; box-shadow: none; transition: background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, color 0.16s ease; }',
            '#edu-card .edu-moon-pill:hover { background: rgba(34, 68, 118, 0.92) !important; border-color: rgba(120, 210, 255, 0.75) !important; color: #ffffff !important; }',
            '#edu-card .edu-moon-pill.active { background: rgba(24, 96, 156, 0.92) !important; border-color: #60d5ff !important; color: #ffffff !important; font-weight: 600 !important; box-shadow: 0 0 8px rgba(96, 213, 255, 0.45) !important; }',
            '#edu-card .edu-focus-btn { appearance: none; -webkit-appearance: none; width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px !important; font-size: 12px !important; font-weight: 600 !important; color: #f0f9ff !important; background: linear-gradient(180deg, rgba(24, 58, 102, 0.84), rgba(14, 34, 66, 0.90)) !important; border: 1px solid rgba(103, 200, 255, 0.48) !important; border-radius: 9px !important; cursor: pointer; }',
            '#edu-card .edu-focus-btn:hover { background: linear-gradient(180deg, rgba(34, 78, 134, 0.94), rgba(18, 48, 90, 0.96)) !important; border-color: #60d5ff !important; box-shadow: 0 0 10px rgba(96, 213, 255, 0.32) !important; }',
            '@media (max-height: 540px) and (pointer: coarse) { #edu-card .edu-moon-nav-groups { max-height: 18vh; } }'
        ].join('\n');
    }

    function openEduCard(id) {
        ensureMoonNavStyle();
        const edu = getEduData(id);
        if (!edu || !eduCardEl || !eduBodyEl) return;

        activeBodyId = edu.id || id;
        eduTitleEl.textContent = edu.name;
        eduSubtitleEl.textContent = edu.en;
        eduTypeBadgeEl.textContent = edu.type;

        const stats = [];
        if (edu.parentPlanet) stats.push({ k: '所属母行星', v: edu.parentPlanet });
        stats.push({ k: '直径', v: edu.diameter });
        stats.push({ k: '质量', v: edu.mass });
        if (edu.orbitRadius) stats.push({ k: '轨道半径', v: edu.orbitRadius });
        stats.push({ k: '自转周期', v: edu.rotationPeriod });
        stats.push({ k: '公转周期', v: edu.orbitalPeriod });
        stats.push({ k: '表面温度', v: edu.surfaceTemp });
        stats.push({ k: '距日距离', v: edu.distanceFromSun });
        stats.push({ k: '表面重力', v: (edu.id === 'iss' || edu.isProbe) ? '微重力 (≈ 0 g)' : edu.gravityG + ' g' });
        if (edu.age) stats.push({ k: '年龄', v: edu.age });

        const statsHtml = stats.map(item => (
            '<div class="edu-stat-item">' +
            '  <div class="edu-stat-k">' + escapeHtml(item.k) + '</div>' +
            '  <div class="edu-stat-v">' + escapeHtml(item.v) + '</div>' +
            '</div>'
        )).join('');

        const quizHtml = (edu.quiz || []).map((q, qIdx) => {
            const optsHtml = q.options.map((opt, oIdx) => (
                '<button type="button" class="edu-quiz-opt" data-qidx="' + qIdx + '" data-oidx="' + oIdx + '">' +
                '  <span class="edu-opt-letter">' + String.fromCharCode(65 + oIdx) + '</span>' +
                '  <span class="edu-opt-text">' + escapeHtml(opt) + '</span>' +
                '</button>'
            )).join('');
            return (
                '<div class="edu-quiz-item" data-qidx="' + qIdx + '">' +
                '  <div class="edu-quiz-q">Q' + (qIdx + 1) + '. ' + escapeHtml(q.question) + '</div>' +
                '  <div class="edu-quiz-opts">' + optsHtml + '</div>' +
                '  <div class="edu-quiz-explain hidden"></div>' +
                '</div>'
            );
        }).join('');

        const heroImgHtml = edu.image ? (
            '<div class="edu-hero-media" style="margin:0 0 10px;border-radius:10px;overflow:hidden;border:1px solid rgba(130,175,235,0.28);background:#071120;aspect-ratio:16/9;">' +
            '  <img src="' + escapeHtml(edu.image) + '" alt="' + escapeHtml(edu.name) + '" loading="lazy" style="display:block;width:100%;height:100%;object-fit:cover;" onerror="this.style.display=\'none\'">' +
            '</div>'
        ) : '';

        const extraSectionsHtml = [
            edu.highlights ? ('<div class="edu-sec-title">核心亮点</div><p class="edu-intro">' + escapeHtml(edu.highlights) + '</p>') : '',
            edu.explorationHistory ? ('<div class="edu-sec-title">探索历史</div><p class="edu-intro">' + escapeHtml(edu.explorationHistory) + '</p>') : ''
        ].join('');

        const currentMoonEntry = MOON_OBJ_RESOLVERS[activeBodyId] ? edu : null;
        const currentMoonShort = currentMoonEntry ? (currentMoonEntry.name.split('·')[0].trim()) : '';
        const moonNavHtml = (
            '<details class="edu-moon-nav">' +
            '  <summary class="edu-moon-nav-summary">' +
            '    <span class="edu-moon-nav-title">太阳系主要卫星 (8)</span>' +
            (currentMoonShort ? '    <span class="edu-moon-nav-current">· 当前：' + escapeHtml(currentMoonShort) + '</span>' : '') +
            '  </summary>' +
            '  <div class="edu-moon-nav-groups">' +
            NATURAL_MOON_GROUPS.map(g => (
                '<div class="edu-moon-nav-group">' +
                '  <span class="edu-moon-nav-parent">' + escapeHtml(g.parentLabel) + '</span>' +
                '  <div class="edu-moon-nav-pills">' +
                g.moons.map(m => (
                    '<button type="button" class="edu-moon-pill' + (activeBodyId === m.id ? ' active' : '') + '" data-edu-id="' + escapeHtml(m.id) + '" aria-pressed="' + (activeBodyId === m.id ? 'true' : 'false') + '">' + escapeHtml(m.label + ' · ' + g.parentLabel) + '</button>'
                )).join('') +
                '  </div>' +
                '</div>'
            )).join('') +
            '  </div>' +
            '</details>'
        );

        const canFocusBody = !!(edu.id === 'iss' || edu.isProbe || MOON_OBJ_RESOLVERS[edu.id] || (boundApiRef && boundApiRef.bodies && boundApiRef.bodies[edu.id]));
        const focusBtnHtml = canFocusBody ? (
            '<button type="button" id="edu-focus-btn" class="hud-btn edu-focus-btn" data-edu-id="' + escapeHtml(edu.id) + '">🔭 <span>前往观测 / 聚焦镜头</span></button>'
        ) : '';

        eduBodyEl.innerHTML = [
            '<div class="edu-nav-bar">' + moonNavHtml + focusBtnHtml + '</div>',
            heroImgHtml,
            '<p class="edu-intro">' + escapeHtml(edu.intro) + '</p>',
            edu.textureNote ? '<p class="edu-texture-note" style="margin:6px 0 0;font-size:12px;line-height:1.5;opacity:0.78;">' + escapeHtml(edu.textureNote) + '</p>' : '',
            '<div class="edu-sec-title">基础天文参数</div>',
            '<div class="edu-stat-grid">' + statsHtml + '</div>',
            extraSectionsHtml,
            '<div class="edu-sec-title">趣味体重换算器</div>',
            '<div class="edu-weight-box">',
            '  <div class="edu-weight-input-row">',
            '    <label for="edu-weight-input">地球体重</label>',
            '    <div class="edu-weight-input-wrap">',
            '      <input id="edu-weight-input" type="number" min="0" max="9999" step="1" value="' + escapeHtml(currentWeightKg) + '">',
            '      <span class="font-mono-tech">kg</span>',
            '    </div>',
            '  </div>',
            '  <div class="edu-weight-output-row">',
            '    <span class="edu-weight-label">在' + escapeHtml(edu.name) + '上约重</span>',
            '    <strong id="edu-weight-result" class="font-mono-tech"></strong>',
            '  </div>',
            '  <div id="edu-weight-formula" class="edu-weight-note"></div>',
            '</div>',
            '<div class="edu-sec-title">趣味小问答（点击即揭晓）</div>',
            '<div class="edu-quiz-list">' + quizHtml + '</div>'
        ].join('');

        updateWeightDisplay(edu);

        eduBodyEl.querySelectorAll('.edu-moon-pill[data-edu-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.dataset.eduId;
                const navEl = eduBodyEl.querySelector('.edu-moon-nav');
                if (navEl) navEl.removeAttribute('open');
                if (targetId) openEduCard(targetId);
            });
        });

        const focusBtn = eduBodyEl.querySelector('#edu-focus-btn');
        if (focusBtn) {
            focusBtn.addEventListener('click', () => {
                const targetId = focusBtn.dataset.eduId;
                if (!targetId) return;
                if (edu.isProbe) {
                    focusProbe(targetId, boundApiRef);
                } else {
                    focusBody(targetId, boundApiRef);
                }
            });
        }

        const weightInput = eduBodyEl.querySelector('#edu-weight-input');
        if (weightInput) {
            weightInput.addEventListener('input', () => {
                const parsed = parseFloat(weightInput.value);
                currentWeightKg = (Number.isFinite(parsed) && parsed >= 0) ? parsed : 0;
                updateWeightDisplay(edu);
            });
            weightInput.addEventListener('keydown', e => e.stopPropagation());
        }

        const quizItems = eduBodyEl.querySelectorAll('.edu-quiz-item');
        quizItems.forEach(item => {
            const qIdx = parseInt(item.dataset.qidx, 10);
            const qData = edu.quiz[qIdx];
            if (!qData) return;
            const buttons = item.querySelectorAll('.edu-quiz-opt');
            const explainEl = item.querySelector('.edu-quiz-explain');

            buttons.forEach(btn => {
                btn.addEventListener('click', () => {
                    const picked = parseInt(btn.dataset.oidx, 10);
                    buttons.forEach(b => {
                        const idx = parseInt(b.dataset.oidx, 10);
                        b.classList.remove('is-correct', 'is-wrong', 'is-dim');
                        if (idx === qData.answerIndex) {
                            b.classList.add('is-correct');
                        } else if (idx === picked && picked !== qData.answerIndex) {
                            b.classList.add('is-wrong');
                        } else {
                            b.classList.add('is-dim');
                        }
                    });
                    const isRight = picked === qData.answerIndex;
                    const ansLetter = String.fromCharCode(65 + qData.answerIndex);
                    explainEl.textContent = (isRight ? '回答正确！' : '正确答案：' + ansLetter + '。') + qData.explanation;
                    explainEl.classList.remove('hidden', 'explain-right', 'explain-wrong');
                    explainEl.classList.add(isRight ? 'explain-right' : 'explain-wrong');
                });
            });
        });

        eduBodyEl.scrollTop = 0;
        eduCardEl.classList.remove('edu-card-hidden');
        document.body.classList.add('edu-card-open');
        if (eduToggleBtnEl) {
            eduToggleBtnEl.classList.add('hidden');
            eduToggleBtnEl.setAttribute('aria-expanded', 'true');
        }
    }

    function closeEduCard() {
        activeBodyId = null;
        if (eduCardEl) eduCardEl.classList.add('edu-card-hidden');
        document.body.classList.remove('edu-card-open');
        if (eduToggleBtnEl) {
            eduToggleBtnEl.classList.remove('hidden');
            eduToggleBtnEl.setAttribute('aria-expanded', 'false');
        }
    }

    function setMoreShotsOpen(open) {
        if (!moreShotsMenuEl || !moreShotsBtnEl) return;
        moreShotsMenuEl.classList.toggle('hidden', !open);
        moreShotsBtnEl.classList.toggle('active', open);
        moreShotsBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
        moreShotsBtnEl.textContent = open ? '收起镜头 ▼' : '更多镜头 ▲';
    }

    function syncLabelToggleBtn(api) {
        if (!labelBtnEl || !api || !api.CONFIG) return;
        const on = !!api.CONFIG.showLabels;
        labelBtnEl.classList.toggle('active', on);
        labelBtnEl.innerHTML = (on ? '🏷️' : '🚫') + ' <span class="hide-sm">' + (on ? '隐藏标签' : '显示标签') + '</span>';
        labelBtnEl.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    function syncRightPanelBtn(isCollapsed) {
        const btn = document.getElementById('btn-toggle-panel');
        if (!btn) return;
        btn.classList.toggle('active', !isCollapsed);
        btn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
    }

    function focusProbe(id, api) {
        const ref = api || boundApiRef;
        if (ref && typeof ref.focusProbe === 'function') {
            ref.focusProbe(id);
        } else if (ref && typeof ref.applyPreset === 'function') {
            ref.applyPreset('probe');
        }
        const edu = getEduData(id);
        if (ref && ref.showToast && edu) {
            ref.showToast('🛰️ ' + edu.name + ' · ' + edu.type);
        }
        openEduCard(id);
    }

    function focusBody(id, api) {
        if (!api || !api.bodies || !api.flyTo || typeof THREE === 'undefined') return;
        if (activeDemoId && !(activeDemoId === 'seasons' && id === 'earth')) {
            clearDemoState(api);
        }
        const bodies = api.bodies;

        if (id === 'iss') {
            if (typeof api.applyPreset === 'function') {
                api.applyPreset('iss');
            }
            openEduCard('iss');
            return;
        }

        const mDef = MOON_OBJ_RESOLVERS[id];
        if (mDef) {
            const parentBody = bodies[mDef.parent];
            const moonObj = parentBody && mDef.getObj(parentBody);
            if (!parentBody || !moonObj) return;
            if (parentBody.group) parentBody.group.updateMatrixWorld(true);
            const moonPos = new THREE.Vector3();
            moonObj.getWorldPosition(moonPos);
            const moonRad = (parentBody.radius || 1) * mDef.ratio;
            const sunPos = (bodies.sun && bodies.sun.group) ? bodies.sun.group.position : new THREE.Vector3(0, 0, 0);
            const sunDir = sunPos.clone().sub(moonPos).normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const side = new THREE.Vector3().crossVectors(up, sunDir);
            if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
            side.normalize();
            // 相对太阳水平旋转 56°（45°–60° 区间）的侧光亮面方向：稳定呈现约 70%–75% 受光面 + 清晰立体晨昏线
            const phaseRad = THREE.MathUtils.degToRad(56);
            const dir = new THREE.Vector3()
                .addScaledVector(sunDir, Math.cos(phaseRad))
                .addScaledVector(side, Math.sin(phaseRad))
                .addScaledVector(up, 0.16)
                .normalize();
            const distMul = (id === 'phobos' || id === 'deimos') ? 3.4 : 3.6;
            const offset = dir.multiplyScalar(moonRad * distMul);
            api.flyTo(moonPos.clone().add(offset), moonPos, id, 1.2);
            if (api.showToast) api.showToast(mDef.icon + ' ' + mDef.toast);
            openEduCard(id);
            return;
        }

        const b = bodies[id];
        if (!b || !b.group) return;
        const p = b.group.position.clone();
        const mul = id === 'sun' ? 2.4 : (id === 'saturn' ? 2.85 : 2.45);
        let offset;
        if (id === 'mars' || id === 'venus') {
            // 约 76° 侧光黄金相角（65°–80°），呈现清晰晨昏线与临边昏暗，告别正面平光
            const toSun = p.clone().negate().normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const side = new THREE.Vector3().crossVectors(up, toSun);
            if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
            side.normalize();
            const dir = new THREE.Vector3()
                .addScaledVector(side, 0.94)
                .addScaledVector(toSun, 0.24)
                .addScaledVector(up, 0.22)
                .normalize();
            offset = dir.multiplyScalar(b.radius * 3.15);
        } else {
            offset = new THREE.Vector3(b.radius * mul, b.radius * 0.85, b.radius * mul);
        }
        api.flyTo(p.clone().add(offset), p, id, 1.2);
        openEduCard(id);
    }

    function buildPickTargets(api) {
        const targets = [];
        const bodies = api.bodies || {};
        Object.keys(bodies).forEach(id => {
            const b = bodies[id];
            if (!b) return;
            if (b.mesh) targets.push({ id: id, obj: b.mesh });
        });
        Object.keys(MOON_OBJ_RESOLVERS).forEach(mid => {
            const def = MOON_OBJ_RESOLVERS[mid];
            const pb = bodies[def.parent];
            const obj = pb && def.getObj(pb);
            if (obj) targets.push({ id: mid, obj: obj });
        });
        if (bodies.earth && bodies.earth.orbiters && bodies.earth.orbiters.iss) {
            targets.push({ id: 'iss', obj: bodies.earth.orbiters.iss });
        }
        return targets;
    }

    function resolvePickedId(object, targets) {
        let cur = object;
        while (cur) {
            for (let i = 0; i < targets.length; i++) {
                if (cur === targets[i].obj) return targets[i].id;
            }
            cur = cur.parent;
        }
        return null;
    }

    function bindCanvasPicking(api) {
        if (!api || !api.renderer || !api.camera || typeof THREE === 'undefined') return;
        const dom = api.renderer.domElement;
        if (!dom) return;

        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        let downX = 0;
        let downY = 0;
        let downTime = 0;
        let isPrimaryDown = false;

        dom.addEventListener('pointerdown', e => {
            if (e.button !== 0) { isPrimaryDown = false; return; }
            isPrimaryDown = true;
            downX = e.clientX;
            downY = e.clientY;
            downTime = performance.now();
        });

        dom.addEventListener('pointerup', e => {
            if (!isPrimaryDown || e.button !== 0) return;
            isPrimaryDown = false;

            const moveDist = Math.hypot(e.clientX - downX, e.clientY - downY);
            const elapsed = performance.now() - downTime;
            if (moveDist > CLICK_MOVE_THRESHOLD_PX || elapsed > CLICK_MAX_DURATION_MS) return;

            const rect = dom.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

            const targets = buildPickTargets(api);
            if (!targets.length) return;

            raycaster.setFromCamera(ndc, api.camera);
            const pickObjects = targets.map(t => t.obj);
            const hits = raycaster.intersectObjects(pickObjects, true);
            if (!hits.length) return;

            // 优先匹配最近的 ISS / 月球 / 行星 / 太阳
            for (let i = 0; i < hits.length; i++) {
                const pickedId = resolvePickedId(hits[i].object, targets);
                if (pickedId && getEduData(pickedId)) {
                    focusBody(pickedId, api);
                    return;
                }
            }
        });
    }

    function bindTopBarControls(api) {
        labelBtnEl = document.getElementById('btn-toggle-labels');
        if (labelBtnEl) {
            labelBtnEl.addEventListener('click', () => {
                api.CONFIG.showLabels = !api.CONFIG.showLabels;
                if (typeof api.applyConfig === 'function') api.applyConfig(true);
                syncLabelToggleBtn(api);
                if (api.showToast) {
                    api.showToast(api.CONFIG.showLabels ? '🏷️ 已显示 3D 天体名称标签' : '🚫 已隐藏 3D 天体名称标签');
                }
            });
            syncLabelToggleBtn(api);
        }

        // 同步右侧调试面板内的标签开关按钮
        const panelLabelBtn = document.getElementById('toggle-labels');
        if (panelLabelBtn) {
            panelLabelBtn.addEventListener('click', () => {
                setTimeout(() => syncLabelToggleBtn(api), 0);
            });
        }

        // 监听右侧面板状态变化，保证右上角按钮高亮态一致
        const rightPanel = document.getElementById('right-panel');
        if (rightPanel) {
            const mo = new MutationObserver(() => {
                syncRightPanelBtn(rightPanel.classList.contains('right-collapsed'));
            });
            mo.observe(rightPanel, { attributes: true, attributeFilter: ['class'] });
            syncRightPanelBtn(rightPanel.classList.contains('right-collapsed'));
        }
    }

    function bindDockPresetSync(api) {
        const dock = document.getElementById('bottom-dock');
        moreShotsBtnEl = document.getElementById('btn-more-shots');
        moreShotsMenuEl = document.getElementById('more-shots-menu');

        if (moreShotsBtnEl && moreShotsMenuEl) {
            moreShotsBtnEl.addEventListener('click', e => {
                e.stopPropagation();
                setMoreShotsOpen(moreShotsMenuEl.classList.contains('hidden'));
            });
            ['mousedown', 'pointerdown', 'touchstart', 'touchmove'].forEach(evt => {
                moreShotsMenuEl.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
            });
            moreShotsMenuEl.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
            ['mousedown', 'pointerdown', 'touchstart'].forEach(evt => {
                moreShotsBtnEl.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
            });
            moreShotsMenuEl.querySelectorAll('#btn-director, #galactic-side-shot, #galactic-macro-shot').forEach(btn => {
                btn.addEventListener('click', () => setMoreShotsOpen(false));
            });
            document.addEventListener('pointerdown', e => {
                if (moreShotsMenuEl.classList.contains('hidden')) return;
                if (!moreShotsMenuEl.contains(e.target) && !moreShotsBtnEl.contains(e.target)) {
                    setMoreShotsOpen(false);
                }
            });
        }

        const presetScope = moreShotsMenuEl || document;
        presetScope.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                setMoreShotsOpen(false);
                const preset = btn.dataset.preset;
                if (preset === 'sun' || preset === 'earth' || preset === 'iss' || preset === 'jupiter' || preset === 'saturn' || preset === 'uranus' || preset === 'comet') {
                    openEduCard(preset);
                } else if (preset === 'imax' || preset === 'probe' || preset === 'eclipse') {
                    closeEduCard();
                }
            });
        });
        presetScope.querySelectorAll('.probe-btn[data-probe]').forEach(btn => {
            btn.addEventListener('click', () => {
                setMoreShotsOpen(false);
                const probeId = btn.dataset.probe;
                if (probeId) focusProbe(probeId, api);
            });
        });
        if (dock) {
            dock.querySelectorAll('.edu-demo-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    setMoreShotsOpen(false);
                    const demoId = btn.dataset.demo;
                    if (demoId) activateDemo(demoId, api);
                });
            });
        }
    }

    function createLabelSprite(text, options) {
        const opts = options || {};
        const fontSize = opts.fontSize || 34;
        const padX = opts.padX || 18;
        const padY = opts.padY || 10;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const fontStr = '700 ' + fontSize + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.font = fontStr;
        const measured = Math.ceil(ctx.measureText(text).width);
        canvas.width = Math.max(64, measured + padX * 2);
        canvas.height = Math.max(36, fontSize + padY * 2);

        const r = Math.min(canvas.height / 2, 16);
        const w = canvas.width;
        const h = canvas.height;
        ctx.beginPath();
        ctx.moveTo(r, 2);
        ctx.lineTo(w - r, 2);
        ctx.quadraticCurveTo(w - 2, 2, w - 2, r);
        ctx.lineTo(w - 2, h - r);
        ctx.quadraticCurveTo(w - 2, h - 2, w - r, h - 2);
        ctx.lineTo(r, h);
        ctx.quadraticCurveTo(2, h - 2, 2, h - r);
        ctx.lineTo(2, r);
        ctx.quadraticCurveTo(2, 2, r, 2);
        ctx.closePath();

        ctx.fillStyle = opts.bg || 'rgba(6, 12, 24, 0.84)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = opts.border || 'rgba(253, 230, 138, 0.82)';
        ctx.stroke();

        ctx.font = fontStr;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = opts.color || '#fef3c7';
        ctx.fillText(text, w / 2, h / 2 + 1);

        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        const mat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
            depthWrite: false
        });
        const sprite = new THREE.Sprite(mat);
        const scaleH = opts.scaleH || 0.28;
        sprite.scale.set(scaleH * (w / h), scaleH, 1);
        sprite.renderOrder = 25;
        return sprite;
    }

    function ensureSeasonsHelperGroup(api) {
        if (seasonsHelperGroup) return seasonsHelperGroup;
        if (!api || !api.bodies || !api.bodies.earth || !api.bodies.earth.group || typeof THREE === 'undefined') {
            return null;
        }
        const earth = api.bodies.earth;
        const tiltDeg = (earth.data && typeof earth.data.tiltDeg === 'number') ? earth.data.tiltDeg : 23.44;
        const tiltRad = THREE.MathUtils.degToRad(tiltDeg);

        const helper = new THREE.Group();
        helper.name = 'edu-seasons-helper';
        helper.visible = false;

        // 1. 黄道面半透明圆盘与辅助网格（地球 group 的 XZ 平面即黄道面，incDeg = 0）
        const gridR = 2.55;
        const diskGeo = new THREE.CircleGeometry(gridR, 72);
        diskGeo.rotateX(-Math.PI / 2);
        const diskMat = new THREE.MeshBasicMaterial({
            color: 0x0ea5e9,
            transparent: true,
            opacity: 0.14,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const diskMesh = new THREE.Mesh(diskGeo, diskMat);
        diskMesh.renderOrder = 6;
        helper.add(diskMesh);

        // 圆形裁剪的直角辅助网格线（增强空间透视感）
        const gridPositions = [];
        const step = 0.5;
        for (let x = -2.5; x <= 2.501; x += step) {
            if (Math.abs(x) < gridR) {
                const maxZ = Math.sqrt(Math.max(0, gridR * gridR - x * x));
                gridPositions.push(x, 0.002, -maxZ, x, 0.002, maxZ);
            }
        }
        for (let z = -2.5; z <= 2.501; z += step) {
            if (Math.abs(z) < gridR) {
                const maxX = Math.sqrt(Math.max(0, gridR * gridR - z * z));
                gridPositions.push(-maxX, 0.002, z, maxX, 0.002, z);
            }
        }
        const gridGeo = new THREE.BufferGeometry();
        gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
        const gridMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.32,
            depthWrite: false
        });
        helper.add(new THREE.LineSegments(gridGeo, gridMat));

        // 外圈黄道面边界环与基准同心环
        const ringRadii = [1.48, gridR];
        ringRadii.forEach((rr, idx) => {
            const pts = [];
            const segs = 96;
            for (let i = 0; i <= segs; i++) {
                const a = (i / segs) * Math.PI * 2;
                pts.push(Math.cos(a) * rr, 0.004, Math.sin(a) * rr);
            }
            const rGeo = new THREE.BufferGeometry();
            rGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
            const rMat = new THREE.LineBasicMaterial({
                color: idx === 1 ? 0x7dd3fc : 0x38bdf8,
                transparent: true,
                opacity: idx === 1 ? 0.78 : 0.42,
                depthWrite: false
            });
            helper.add(new THREE.Line(rGeo, rMat));
        });

        // 2. 黄道面法线（黄道北极/南极垂直参考线，沿 Y 轴）
        const normalPositions = [];
        const dashCount = 18;
        const yMin = -1.75;
        const yMax = 1.92;
        for (let i = 0; i < dashCount; i++) {
            const t0 = i / dashCount;
            const t1 = (i + 0.56) / dashCount;
            normalPositions.push(
                0, yMin + (yMax - yMin) * t0, 0,
                0, yMin + (yMax - yMin) * t1, 0
            );
        }
        const normalGeo = new THREE.BufferGeometry();
        normalGeo.setAttribute('position', new THREE.Float32BufferAttribute(normalPositions, 3));
        const normalMat = new THREE.LineBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.75,
            depthWrite: false
        });
        helper.add(new THREE.LineSegments(normalGeo, normalMat));

        // 3. 地球自转轴 3D 参考线（与 earth.tiltGroup 的 rotation.z = +23.44° 严格一致）
        const axisGroup = new THREE.Group();
        axisGroup.rotation.z = tiltRad;

        const axisRodGeo = new THREE.CylinderGeometry(0.014, 0.014, 3.74, 12);
        const axisRodMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.96
        });
        const axisRod = new THREE.Mesh(axisRodGeo, axisRodMat);
        axisRod.position.y = 0.04;
        axisRod.renderOrder = 12;
        axisGroup.add(axisRod);

        // 北极箭头锥体与南极球帽
        const northCone = new THREE.Mesh(
            new THREE.ConeGeometry(0.055, 0.16, 16),
            new THREE.MeshBasicMaterial({ color: 0xfde68a })
        );
        northCone.position.y = 1.95;
        northCone.renderOrder = 12;
        axisGroup.add(northCone);

        const southCap = new THREE.Mesh(
            new THREE.SphereGeometry(0.042, 12, 12),
            new THREE.MeshBasicMaterial({ color: 0xf59e0b })
        );
        southCap.position.y = -1.83;
        southCap.renderOrder = 12;
        axisGroup.add(southCap);

        // 赤道面参考细环（随地轴倾斜 23.44°，直观看赤道面与黄道面交角）
        const eqPts = [];
        for (let i = 0; i <= 96; i++) {
            const a = (i / 96) * Math.PI * 2;
            eqPts.push(Math.cos(a) * 1.48, 0, Math.sin(a) * 1.48);
        }
        const eqGeo = new THREE.BufferGeometry();
        eqGeo.setAttribute('position', new THREE.Float32BufferAttribute(eqPts, 3));
        const eqMat = new THREE.LineBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.65,
            depthWrite: false
        });
        axisGroup.add(new THREE.Line(eqGeo, eqMat));
        helper.add(axisGroup);

        // 4. 23.44° 黄赤交角弧线与半透明扇面（黄道法线 → 地轴北极方向）
        const arcR = 1.56;
        const arcSegs = 28;
        const arcPts = [];
        const fanVerts = [];
        for (let i = 0; i <= arcSegs; i++) {
            const a = (i / arcSegs) * tiltRad;
            const px = -Math.sin(a) * arcR;
            const py = Math.cos(a) * arcR;
            arcPts.push(px, py, 0.008);
            if (i < arcSegs) {
                const a2 = ((i + 1) / arcSegs) * tiltRad;
                fanVerts.push(
                    0, 0, 0.005,
                    px, py, 0.005,
                    -Math.sin(a2) * arcR, Math.cos(a2) * arcR, 0.005
                );
            }
        }
        const arcGeo = new THREE.BufferGeometry();
        arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcPts, 3));
        const arcMat = new THREE.LineBasicMaterial({
            color: 0xfde68a,
            transparent: true,
            opacity: 0.98,
            depthTest: false,
            depthWrite: false
        });
        const arcLine = new THREE.Line(arcGeo, arcMat);
        arcLine.renderOrder = 16;
        helper.add(arcLine);

        const fanGeo = new THREE.BufferGeometry();
        fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(fanVerts, 3));
        const fanMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const fanMesh = new THREE.Mesh(fanGeo, fanMat);
        fanMesh.renderOrder = 8;
        helper.add(fanMesh);

        // 同步标注赤道面与黄道面夹角弧线（右侧 +X 处，同样为 23.44°）
        const eqArcR = 1.48;
        const eqArcPts = [];
        const eqFanVerts = [];
        for (let i = 0; i <= arcSegs; i++) {
            const a = (i / arcSegs) * tiltRad;
            const px = Math.cos(a) * eqArcR;
            const py = Math.sin(a) * eqArcR;
            eqArcPts.push(px, py, 0.008);
            if (i < arcSegs) {
                const a2 = ((i + 1) / arcSegs) * tiltRad;
                eqFanVerts.push(
                    0, 0, 0.005,
                    px, py, 0.005,
                    Math.cos(a2) * eqArcR, Math.sin(a2) * eqArcR, 0.005
                );
            }
        }
        const eqArcGeo = new THREE.BufferGeometry();
        eqArcGeo.setAttribute('position', new THREE.Float32BufferAttribute(eqArcPts, 3));
        helper.add(new THREE.Line(eqArcGeo, arcMat));

        const eqFanGeo = new THREE.BufferGeometry();
        eqFanGeo.setAttribute('position', new THREE.Float32BufferAttribute(eqFanVerts, 3));
        const eqFanMesh = new THREE.Mesh(eqFanGeo, fanMat);
        eqFanMesh.renderOrder = 8;
        helper.add(eqFanMesh);

        // 5. 高清 3D 标签 Sprite
        const halfTilt = tiltRad * 0.5;
        const angleLabel = createLabelSprite(tiltDeg.toFixed(2) + '° 黄赤交角', {
            fontSize: 34,
            color: '#fef3c7',
            border: 'rgba(251, 191, 36, 0.92)',
            bg: 'rgba(15, 23, 42, 0.88)',
            scaleH: 0.30
        });
        angleLabel.position.set(-Math.sin(halfTilt) * 1.78 - 0.14, Math.cos(halfTilt) * 1.78 + 0.08, 0.08);
        helper.add(angleLabel);

        const eqAngleLabel = createLabelSprite('赤道面', {
            fontSize: 28,
            color: '#fde68a',
            border: 'rgba(251, 191, 36, 0.72)',
            scaleH: 0.22
        });
        eqAngleLabel.position.set(Math.cos(tiltRad) * 1.74, Math.sin(tiltRad) * 1.74 + 0.04, 0.06);
        helper.add(eqAngleLabel);

        const northLabel = createLabelSprite('N 地轴北极', {
            fontSize: 28,
            color: '#fef08a',
            border: 'rgba(250, 204, 21, 0.78)',
            scaleH: 0.22
        });
        northLabel.position.set(-Math.sin(tiltRad) * 2.18, Math.cos(tiltRad) * 2.18 + 0.08, 0.05);
        helper.add(northLabel);

        const southLabel = createLabelSprite('S 南极', {
            fontSize: 26,
            color: '#fde68a',
            border: 'rgba(245, 158, 11, 0.68)',
            scaleH: 0.20
        });
        southLabel.position.set(Math.sin(tiltRad) * 2.02, -Math.cos(tiltRad) * 2.02 - 0.08, 0.05);
        helper.add(southLabel);

        const eclipticNormalLabel = createLabelSprite('黄道面法线', {
            fontSize: 26,
            color: '#bae6fd',
            border: 'rgba(56, 189, 248, 0.72)',
            scaleH: 0.21
        });
        eclipticNormalLabel.position.set(0.38, 2.06, 0.04);
        helper.add(eclipticNormalLabel);

        const eclipticLabel = createLabelSprite('黄道面辅助网格', {
            fontSize: 28,
            color: '#7dd3fc',
            border: 'rgba(56, 189, 248, 0.78)',
            scaleH: 0.23
        });
        eclipticLabel.position.set(1.78, -0.14, 0.92);
        helper.add(eclipticLabel);

        earth.group.add(helper);
        seasonsHelperGroup = helper;
        return helper;
    }

    function setSeasonsHelperVisible(visible, api) {
        seasonsHelperVisible = !!visible;
        const helper = visible ? ensureSeasonsHelperGroup(api || boundApiRef) : seasonsHelperGroup;
        if (helper) helper.visible = seasonsHelperVisible;
        if (seasonsHelperBtnEl) {
            seasonsHelperBtnEl.classList.toggle('active', seasonsHelperVisible);
            seasonsHelperBtnEl.setAttribute('aria-pressed', seasonsHelperVisible ? 'true' : 'false');
            seasonsHelperBtnEl.textContent = seasonsHelperVisible ? '📐 隐藏地轴与黄道网格' : '📐 显示地轴与黄道网格';
        }
    }

    function buildSeasonsBarDom(api) {
        if (document.getElementById('edu-seasons-bar')) {
            seasonsBarEl = document.getElementById('edu-seasons-bar');
            seasonsHelperBtnEl = document.getElementById('edu-btn-seasons-helper');
            return;
        }
        const bar = document.createElement('div');
        bar.id = 'edu-seasons-bar';
        bar.className = 'ui-layer hud-panel hidden';
        bar.setAttribute('role', 'region');
        bar.setAttribute('aria-label', '四季与黄赤交角辅助控制');
        bar.innerHTML = [
            '<span class="edu-seasons-tag font-mono-tech">23.44° 黄赤交角</span>',
            '<span id="edu-seasons-term" class="edu-seasons-tag font-mono-tech"></span>',
            '<button id="edu-btn-seasons-helper" class="hud-btn edu-tb-btn active" type="button" aria-pressed="true">📐 隐藏地轴与黄道网格</button>',
            '<span class="edu-seasons-hint">切换出本演示时自动隐藏辅助线</span>'
        ].join('');
        document.body.appendChild(bar);

        seasonsBarEl = bar;
        seasonsHelperBtnEl = bar.querySelector('#edu-btn-seasons-helper');

        ['mousedown', 'pointerdown', 'touchstart', 'touchmove'].forEach(evt => {
            bar.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
        });
        bar.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

        seasonsHelperBtnEl.addEventListener('click', () => {
            const next = !seasonsHelperVisible;
            setSeasonsHelperVisible(next, api);
            if (api && api.showToast) {
                api.showToast(next ? '📐 已开启 3D 地轴线与黄道面网格' : '已临时隐藏 3D 地轴线与黄道面网格');
            }
        });
    }

    function syncDemoButtons(demoId) {
        document.querySelectorAll('.edu-demo-btn').forEach(btn => {
            const on = btn.dataset.demo === demoId;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (demoId) {
            document.querySelectorAll('.preset-btn').forEach(btn => btn.classList.remove('active'));
        }
    }

    function clearDemoState(api) {
        const ref = api || boundApiRef;
        activeDemoId = null;
        if (ref && ref.state) {
            ref.state.activeDemo = null;
            ref.state.eclipseAlign = false;
            ref.state.eclipsePhaseAuto = false;
            ref.state.eclipsePhaseTime = 0;
            ref.state._eclipsePhotoMode = 0;
            ref.state._eclipseBlend = 0;
            ref.state._totalityBlend = 0;
            ref.state._coronaEclipseBlend = 0;
            ref.state._diamondBlend = 0;
            ref.state._beadsBlend = 0;
            ref.state.issChaseAuto = false;
        }
        if (ref && ref.CONFIG && eclipseSavedPaused !== null) {
            ref.CONFIG.paused = eclipseSavedPaused;
            eclipseSavedPaused = null;
            if (typeof ref.applyConfig === 'function') ref.applyConfig(true);
        }
        if (ref && ref.bodies && ref.bodies.sun) {
            const s = ref.bodies.sun;
            if (s.mat && s.mat.uniforms && s.mat.uniforms.uEclipsePhotoMode) {
                s.mat.uniforms.uEclipsePhotoMode.value = 0.0;
            }
            if (s.glow && s.glow.material) {
                s.glow.material.opacity = 1.0;
                s.glow.material.color.setRGB(1.0, 1.0, 1.0);
                s.glow.scale.set(3.35, 3.35, 1);
            }
            if (s.coronaHalo && s.coronaHalo.material && s.coronaHalo.material.uniforms) {
                if (s.coronaHalo.material.uniforms.uFade) s.coronaHalo.material.uniforms.uFade.value = 1.0;
                if (s.coronaHalo.material.uniforms.uEclipseBlend) s.coronaHalo.material.uniforms.uEclipseBlend.value = 0.0;
            }
            if (s.chromosphere && s.chromosphere.material && s.chromosphere.material.uniforms) {
                if (s.chromosphere.material.uniforms.uFade) s.chromosphere.material.uniforms.uFade.value = 1.0;
                if (s.chromosphere.material.uniforms.uEclipseBlend) s.chromosphere.material.uniforms.uEclipseBlend.value = 0.0;
            }
        }
        if (ref && ref.bodies && ref.bodies.earth && ref.bodies.earth.moonMat && ref.bodies.earth.moonMat.uniforms && ref.bodies.earth.moonMat.uniforms.uEarthshineGain) {
            ref.bodies.earth.moonMat.uniforms.uEarthshineGain.value = 1.0;
        }
        restoreEclipseGuides(ref);
        setSeasonsHelperVisible(false, ref);
        const termEl = document.getElementById('edu-seasons-term');
        if (termEl) termEl.textContent = '';
        if (seasonsBarEl) seasonsBarEl.classList.add('hidden');
        document.body.classList.remove('seasons-demo-active');
        syncDemoButtons(null);
    }

    function computeIssChasePose(outPos, outTgt) {
        const api = boundApiRef;
        if (!api || !api.bodies || !api.bodies.earth || !api.bodies.earth.orbiters || typeof THREE === 'undefined') {
            return false;
        }
        const earth = api.bodies.earth;
        const iss = earth.orbiters.iss;
        if (!iss || !iss.parent) return false;

        iss.getWorldPosition(outTgt);
        const earthPos = earth.group.position;
        const earthRad = earth.radius;

        const outward = outTgt.clone().sub(earthPos).normalize();
        const orbitalNormal = new THREE.Vector3(0, 1, 0);
        const parentQuat = new THREE.Quaternion();
        iss.parent.getWorldQuaternion(parentQuat);
        orbitalNormal.applyQuaternion(parentQuat).normalize();

        const tangent = outward.clone().cross(orbitalNormal).normalize();
        if (api.CONFIG && api.CONFIG.orbitSpeed < 0) {
            tangent.negate();
        }
        // 优先置于向阳侧翼后上方黄金构图位：前景清晰锐利，背景铺满弧形地球云层与瑞利薄蓝大气边
        const toSun = earthPos.clone().negate().normalize();
        const sideSign = orbitalNormal.dot(toSun) >= 0 ? 1 : -1;
        outPos.copy(outTgt)
            .addScaledVector(outward, earthRad * 0.125)
            .addScaledVector(tangent, -earthRad * 0.155)
            .addScaledVector(orbitalNormal, earthRad * 0.068 * sideSign);
        return true;
    }

    function setTelemetryText(title, distText) {
        const nameEl = document.getElementById('tel-name');
        const distEl = document.getElementById('tel-dist');
        if (nameEl && title) nameEl.textContent = title;
        if (distEl && distText) distEl.textContent = distText;
    }

    function activateDemo(demoId, api, options) {
        if (!api || !api.bodies || !api.flyTo || typeof THREE === 'undefined') return;
        boundApiRef = api;

        const preserveRestoredOrbits = !!(options && options.fromReset && activeDemoId === 'eclipse');

        if (typeof api.stopDirectorMode === 'function' && api.state && api.state.directorMode) {
            api.stopDirectorMode(true);
        }
        if (typeof api.setGalacticMode === 'function') {
            api.setGalacticMode('standard');
        }
        if (api.camera) api.camera.up.set(0, 1, 0);

        // 先清理上一个演示（切换出「四季与黄赤交角」时自动隐藏辅助网格与地轴线）
        clearDemoState(api);
        closeEduCard();

        activeDemoId = demoId;
        api.state.activeDemo = demoId;
        api.CONFIG.camPreset = 'demo_' + demoId;
        syncDemoButtons(demoId);

        if (demoId === 'eclipse') {
            if (api.CONFIG.scaleMode === 'true' && typeof api.applyScaleMode === 'function') {
                api.applyScaleMode('compressed', true, true);
            }
            const earth = api.bodies.earth;
            const sun = api.bodies.sun;
            const earthData = (api.PLANET_DATA || []).find(p => p.id === 'earth');
            if (earthData && typeof api.getOrbitPos === 'function') {
                earth.group.position.copy(api.getOrbitPos(earthData, api.state.simDays, 0));
            }

            api.state.eclipseAlign = true;
            saveAndHideEclipseGuides(api);
            if (eclipseSavedPaused === null) eclipseSavedPaused = !!api.CONFIG.paused;
            api.CONFIG.paused = true;
            if (typeof api.applyConfig === 'function') api.applyConfig(true);

            const earthPos = earth.group.position.clone();
            const away = earthPos.clone().normalize();
            const toSun = away.clone().negate();
            // 日全食期间将月球置于日地连线 2.45 * earthRad 处，确保相机位于地球大气外且月/日视直径比约 1.035x
            const eclipseMoonDistMult = 2.45;
            earth.moon.position.set(toSun.x * eclipseMoonDistMult, toSun.y * eclipseMoonDistMult, toSun.z * eclipseMoonDistMult);
            earth.group.updateMatrixWorld(true);
            earth.moonMat.uniforms.uEarthPos.value.copy(earthPos);

            const moonWorld = new THREE.Vector3();
            earth.moon.getWorldPosition(moonWorld);
            const sunRad = sun.radius;
            const moonWorldRad = 0.26 * earth.radius;
            const sunToMoon = moonWorld.length();

            // 精准锁定月球视直径略大于太阳 1.035x（位于 1.02x–1.05x 黄金区间）
            const targetRatio = 1.035;
            const dCam = (moonWorldRad * sunToMoon) / Math.max(0.01, targetRatio * sunRad - moonWorldRad);
            const thetaS = Math.asin(Math.min(0.999, sunRad / (sunToMoon + dCam)));
            const side = new THREE.Vector3(-away.z, 0.14, away.x).normalize();

            // 自动演绎：初亏 → 食既(钻石环/贝利珠) → 食甚(全食日冕) → 生光(贝利珠/钻石环) → 复圆（拖拽立即接管）
            api.state.eclipseBaseAway = away.clone();
            api.state.eclipseBaseSide = side.clone();
            api.state.eclipseBaseCamDist = dCam;
            api.state.eclipsePhaseTime = 0;
            api.state.eclipsePhaseAuto = true;

            const startLin = Math.sin(-0.26);
            const startEased = startLin * (0.42 + 0.58 * startLin * startLin);
            const sideOffset = dCam * Math.tan(startEased * thetaS * 1.12);
            const camPos = moonWorld.clone()
                .addScaledVector(away, dCam)
                .addScaledVector(side, sideOffset);

            api.flyTo(camPos, moonWorld, 'moon', 1.35);
            setTelemetryText('日全食与贝利珠（三体共线）', '1.000 AU');
            if (api.showToast) {
                api.showToast('🌑 日全食与贝利珠：月/日视直径 1.035×，正自动演完初亏 → 食既 → 食甚 → 生光 → 复圆（拖拽可手动接管）');
            }
            return;
        }

        if (demoId === 'seasons') {
            const earth = api.bodies.earth;
            const earthPos = earth.group.position.clone();
            const earthRad = earth.radius;

            setSeasonsHelperVisible(true, api);
            if (seasonsBarEl) seasonsBarEl.classList.remove('hidden');
            document.body.classList.add('seasons-demo-active');

            // 黄金侧斜构图：同时呈现地轴 23.44° 倾斜、地球晨昏线明暗分割与太阳直射光线（避免死亮或死黑）
            const toSun = earthPos.clone().negate().normalize();
            const worldUp = new THREE.Vector3(0, 1, 0);
            const side = new THREE.Vector3().crossVectors(worldUp, toSun);
            if (side.lengthSq() < 1e-4) side.set(0, 0, 1);
            side.normalize();
            const viewDir = new THREE.Vector3()
                .addScaledVector(side, 0.86)
                .addScaledVector(toSun, 0.38)
                .addScaledVector(worldUp, 0.32)
                .normalize();
            api.flyTo(earthPos.clone().addScaledVector(viewDir, earthRad * 6.9), earthPos, 'earth', 1.25);
            setTelemetryText('四季与黄赤交角 (23.44°)', '1.000 AU');
            if (api.showToast) {
                api.showToast('🌍 四季与黄赤交角：已开启 3D 地轴线与黄道面辅助网格（可点击下方按钮开关）');
            }
            return;
        }

        if (demoId === 'iss') {
            if (api.CONFIG.paused) {
                api.CONFIG.paused = false;
                if (typeof api.applyConfig === 'function') api.applyConfig(true);
            }
            if (Math.abs(api.CONFIG.orbitSpeed) < 0.05) {
                api.CONFIG.orbitSpeed = 0.5;
                if (typeof api.updateLiveConfigValue === 'function') api.updateLiveConfigValue('orbitSpeed');
            }
            syncTimeBar(api);

            // 若当前 ISS 处于地球背光深暗面，仅偏移 ISS 自身轨道相位至向阳晨昏弧边（不动行星时间）
            const earth = api.bodies.earth;
            const iss = earth && earth.orbiters ? earth.orbiters.iss : null;
            if (earth && iss && iss.parent) {
                earth.group.updateMatrixWorld(true);
                const toSun = earth.group.position.clone().negate().normalize();
                const issWorld = iss.getWorldPosition(new THREE.Vector3());
                const curOut = issWorld.sub(earth.group.position).normalize();
                if (curOut.dot(toSun) < 0.22) {
                    const invQ = new THREE.Quaternion();
                    iss.parent.getWorldQuaternion(invQ).invert();
                    const sunLocal = toSun.clone().applyQuaternion(invQ);
                    const sunAng = Math.atan2(sunLocal.z, sunLocal.x);
                    const curAng = 0.85 + (api.state.simDays || 0) * 0.95 + (api.state.issAngleOffset || 0);
                    const c1 = sunAng - 0.78, c2 = sunAng + 0.78;
                    const normDiff = a => { let d = a - curAng; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return Math.abs(d); };
                    const bestAng = normDiff(c1) <= normDiff(c2) ? c1 : c2;
                    api.state.issAngleOffset = bestAng - (0.85 + (api.state.simDays || 0) * 0.95);
                    iss.position.set(Math.cos(bestAng) * 1.18, 0, Math.sin(bestAng) * 1.18);
                    const y = new THREE.Vector3(Math.cos(bestAng), 0, Math.sin(bestAng));
                    const z = new THREE.Vector3(-Math.sin(bestAng), 0, Math.cos(bestAng));
                    const x = new THREE.Vector3().crossVectors(y, z);
                    iss.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
                    earth.group.updateMatrixWorld(true);
                }
            }

            const targetPos = new THREE.Vector3();
            const targetLook = new THREE.Vector3();
            if (!computeIssChasePose(targetPos, targetLook)) return;

            api.state.issChaseAuto = true;
            api.flyTo(targetPos, targetLook, 'iss', 1.25);
            if (api.state.camTransition) {
                api.state.camTransition.dynamicTarget = computeIssChasePose;
            }
            setTelemetryText('空间站低轨巡航 (ISS · LEO)', '1.000 AU');
            if (api.showToast) {
                api.showToast('🛸 空间站低轨巡航：正在平滑贴近并跟随 ISS 绕地球飞行（拖动可 360° 环视）');
            }
            return;
        }

        if (demoId === 'overview') {
            if (!preserveRestoredOrbits) {
                if (!api.CONFIG.showOrbits) {
                    api.CONFIG.showOrbits = true;
                    if (typeof api.applyConfig === 'function') api.applyConfig(true);
                } else if (api.orbitLinesGroup) {
                    api.orbitLinesGroup.visible = true;
                }
            }

            const neptune = (api.PLANET_DATA || []).find(p => p.id === 'neptune');
            const cinDist = neptune ? neptune.cinDist : 86.0;
            const trueDist = neptune ? neptune.au * 110.0 : 3305.17;
            const blend = typeof api.state.scaleBlend === 'number'
                ? api.state.scaleBlend
                : (api.CONFIG.scaleMode === 'true' ? 1.0 : 0.0);
            const outerR = THREE.MathUtils.lerp(cinDist, trueDist, blend);

            const vFovRad = THREE.MathUtils.degToRad((api.camera && api.camera.fov) ? api.camera.fov : 38);
            const aspect = (api.camera && api.camera.aspect) ? api.camera.aspect : (window.innerWidth / Math.max(1, window.innerHeight));
            const halfTanV = Math.tan(vFovRad / 2);
            const halfTanH = halfTanV * Math.max(0.4, aspect);

            const elev = THREE.MathUtils.degToRad(42);
            const azim = THREE.MathUtils.degToRad(24);
            const distH = (outerR * 1.18) / halfTanH;
            const distV = outerR * 3.25;
            const dist = Math.max(distH, distV);

            const camPos = new THREE.Vector3(
                Math.cos(elev) * Math.sin(azim) * dist,
                Math.sin(elev) * dist,
                Math.cos(elev) * Math.cos(azim) * dist
            );
            const camTgt = new THREE.Vector3(0, -outerR * 0.06, 0);

            api.flyTo(camPos, camTgt, null, 0.8);
            if (typeof api.resetCameraLimits === 'function') {
                api.resetCameraLimits();
            }
            setTelemetryText('太阳系全景俯瞰', '0.39-30 AU');
            if (api.showToast) {
                api.showToast('🌌 太阳系全景俯瞰：正在平滑飞回全景并显示八大行星轨道');
            }
        }
    }

    function formatSpeedLabel(speed) {
        const v = Number.isFinite(speed) ? speed : 0;
        if (Math.abs(v) < 0.005) return '0.00×';
        return (v > 0 ? '' : '') + v.toFixed(2) + '×';
    }

    function syncTimeBar(api) {
        if (!api || !api.CONFIG) return;
        const paused = !!api.CONFIG.paused;
        const speed = typeof api.CONFIG.orbitSpeed === 'number' && Number.isFinite(api.CONFIG.orbitSpeed) ? api.CONFIG.orbitSpeed : 1;
        const isTrue = api.CONFIG.scaleMode === 'true';

        if (playPauseBtnEl) {
            playPauseBtnEl.classList.toggle('active', paused);
            playPauseBtnEl.textContent = paused ? '▶ 播放' : '⏸ 暂停';
            playPauseBtnEl.setAttribute('aria-pressed', paused ? 'true' : 'false');
            playPauseBtnEl.title = paused ? '继续运行 (Space)' : '暂停运行 (Space)';
        }
        if (speedSliderEl && document.activeElement !== speedSliderEl) {
            speedSliderEl.value = String(speed);
        }
        if (speedValEl) {
            speedValEl.textContent = formatSpeedLabel(speed);
            speedValEl.classList.toggle('is-reverse', speed < -0.005);
            speedValEl.classList.toggle('is-zero', Math.abs(speed) < 0.005 || paused);
        }
        if (scaleTeachBtnEl && scaleRealBtnEl) {
            scaleTeachBtnEl.classList.toggle('active', !isTrue);
            scaleRealBtnEl.classList.toggle('active', isTrue);
            scaleTeachBtnEl.setAttribute('aria-pressed', !isTrue ? 'true' : 'false');
            scaleRealBtnEl.setAttribute('aria-pressed', isTrue ? 'true' : 'false');
        }
    }

    function buildTimeBarDom(api) {
        if (document.getElementById('edu-time-bar')) {
            timeBarEl = document.getElementById('edu-time-bar');
            playPauseBtnEl = document.getElementById('edu-btn-play-pause');
            speedSliderEl = document.getElementById('edu-speed-slider');
            speedValEl = document.getElementById('edu-speed-val');
            scaleTeachBtnEl = document.getElementById('edu-btn-scale-teaching');
            scaleRealBtnEl = document.getElementById('edu-btn-scale-real');
            return;
        }

        const bar = document.createElement('div');
        bar.id = 'edu-time-bar';
        bar.className = 'ui-layer hud-panel';
        bar.setAttribute('role', 'region');
        bar.setAttribute('aria-label', '时间与比例尺控制栏');
        bar.innerHTML = [
            '<button id="edu-btn-play-pause" class="hud-btn edu-tb-btn" type="button" title="暂停/播放 (Space)">⏸ 暂停</button>',
            '<div class="edu-tb-speed">',
            '  <span class="edu-tb-lbl">倍率</span>',
            '  <input id="edu-speed-slider" type="range" min="-10" max="10" step="0.25" value="1" title="拖动调节时间倍率（支持倒放 / 0× / 加速，双击数值恢复 1×）">',
            '  <span id="edu-speed-val" class="font-mono-tech edu-tb-val" title="双击恢复 1.00×">1.00×</span>',
            '</div>',
            '<button id="edu-btn-reset-view" class="hud-btn edu-tb-btn" type="button" title="重置当前预设视角">↺ 重置视角</button>',
            '<span class="edu-tb-sep" aria-hidden="true"></span>',
            '<div id="edu-scale-toggle" class="edu-scale-switch" role="group" aria-label="比例尺切换">',
            '  <button id="edu-btn-scale-teaching" class="hud-btn edu-scale-btn active" type="button" title="教学示意比例（天体与轨道紧凑易观察）">教学示意</button>',
            '  <button id="edu-btn-scale-real" class="hud-btn edu-scale-btn" type="button" title="相对真实尺寸比例（平滑过渡）">相对真实</button>',
            '</div>'
        ].join('');

        document.body.appendChild(bar);

        timeBarEl = bar;
        playPauseBtnEl = bar.querySelector('#edu-btn-play-pause');
        speedSliderEl = bar.querySelector('#edu-speed-slider');
        speedValEl = bar.querySelector('#edu-speed-val');
        scaleTeachBtnEl = bar.querySelector('#edu-btn-scale-teaching');
        scaleRealBtnEl = bar.querySelector('#edu-btn-scale-real');
        const resetBtn = bar.querySelector('#edu-btn-reset-view');

        // 阻止鼠标/滚轮/触控穿透到 3D 画布
        ['mousedown', 'pointerdown', 'touchstart', 'touchmove'].forEach(evt => {
            bar.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
        });
        bar.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

        playPauseBtnEl.addEventListener('click', () => {
            api.CONFIG.paused = !api.CONFIG.paused;
            if (typeof api.applyConfig === 'function') api.applyConfig(true);
            syncTimeBar(api);
        });

        const applySpeed = (val) => {
            const clamped = Math.max(-10, Math.min(10, Number.isFinite(val) ? val : 0));
            api.CONFIG.orbitSpeed = clamped;
            if (typeof api.updateLiveConfigValue === 'function') {
                api.updateLiveConfigValue('orbitSpeed');
            }
            const cfgSlider = document.getElementById('cfg-orbitSpeed');
            const cfgVal = document.getElementById('val-orbitSpeed');
            if (cfgSlider && document.activeElement !== cfgSlider) cfgSlider.value = String(clamped);
            if (cfgVal) cfgVal.textContent = formatSpeedLabel(clamped);
            syncTimeBar(api);
        };

        speedSliderEl.addEventListener('input', () => {
            applySpeed(parseFloat(speedSliderEl.value));
        });
        speedSliderEl.addEventListener('dblclick', () => {
            speedSliderEl.value = '1';
            applySpeed(1);
        });
        speedValEl.addEventListener('dblclick', () => {
            speedSliderEl.value = '1';
            applySpeed(1);
        });

        resetBtn.addEventListener('click', () => {
            setMoreShotsOpen(false);
            activateDemo('overview', api, { fromReset: true });
        });

        scaleTeachBtnEl.addEventListener('click', () => {
            if (typeof api.applyScaleMode === 'function') api.applyScaleMode('compressed');
            syncTimeBar(api);
        });
        scaleRealBtnEl.addEventListener('click', () => {
            if (typeof api.applyScaleMode === 'function') api.applyScaleMode('true');
            syncTimeBar(api);
        });

        syncTimeBar(api);
    }

    function isCoarseTouchDevice() {
        try {
            return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
                (navigator.maxTouchPoints > 1) ||
                /Android|iPhone|iPad/i.test(navigator.userAgent || '');
        } catch (e) {
            return false;
        }
    }

    function initMobileAdaptiveUi(api) {
        const isCoarse = isCoarseTouchDevice();
        if (isCoarse && document.body) {
            document.body.classList.add('is-coarse');
        }

        const hintClose = document.getElementById('portrait-hint-close');
        const hintEl = document.getElementById('portrait-hint');
        if (hintClose && hintEl) {
            hintClose.addEventListener('click', () => {
                hintEl.classList.add('is-dismissed');
            });
        }

        // 仅触屏设备构建纯净模式悬浮胶囊，桌面端绝不注入/绝不显示
        if (!isCoarse || document.getElementById('mobilePureCapsule')) return;

        const capsule = document.createElement('div');
        capsule.id = 'mobilePureCapsule';
        capsule.setAttribute('role', 'group');
        capsule.setAttribute('aria-label', '纯净模式快捷控制');

        const switchBtn = document.createElement('button');
        switchBtn.id = 'mobile-pure-switch-view';
        switchBtn.type = 'button';
        switchBtn.textContent = '切换近景/全景';

        const exitBtn = document.createElement('button');
        exitBtn.id = 'mobile-pure-exit';
        exitBtn.type = 'button';
        exitBtn.textContent = '退出纯净';

        switchBtn.addEventListener('click', e => {
            e.stopPropagation();
            if (api && typeof api.togglePureView === 'function') {
                api.togglePureView();
            }
        });

        exitBtn.addEventListener('click', e => {
            e.stopPropagation();
            const desktopExit = document.getElementById('btn-exit-cinema');
            if (desktopExit) {
                desktopExit.click();
            } else {
                document.body.classList.remove('cinema-mode');
            }
        });

        ['mousedown', 'pointerdown', 'touchstart', 'touchmove'].forEach(evt => {
            capsule.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
        });

        capsule.appendChild(switchBtn);
        capsule.appendChild(exitBtn);
        document.body.appendChild(capsule);
    }

    function getAudioCtrl() {
        return global.SOLAR_OPENING_AUDIO || null;
    }

    function readAudioState() {
        const ctrl = getAudioCtrl();
        if (ctrl && typeof ctrl.getAudioState === 'function') {
            try {
                return ctrl.getAudioState();
            } catch (_) {}
        }
        return {
            enabled: !!(boundApiRef && boundApiRef.state && boundApiRef.state.audioOn),
            volume: 0.65,
            mode: 'bgm',
            trackName: 'intro-bgm.mp3',
            hasCustomTrack: false,
            fallback: false,
            isPlaying: false
        };
    }

    function injectAudioPanelStyles() {
        if (typeof document === 'undefined' || document.getElementById('solar-audio-panel-style')) return;
        const style = document.createElement('style');
        style.id = 'solar-audio-panel-style';
        style.textContent = [
            '#solar-audio-panel{position:fixed;top:54px;right:14px;width:248px;max-width:calc(100vw - 24px);padding:12px;border-radius:14px;background:rgba(10,16,30,0.74);border:1px solid rgba(148,163,184,0.28);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);box-shadow:0 14px 36px rgba(0,0,0,0.48),inset 0 1px 0 rgba(255,255,255,0.08);color:#e2e8f0;font-size:12px;line-height:1.4;z-index:68;user-select:none;transition:opacity 0.2s ease,transform 0.2s ease;transform-origin:top right;}',
            '#solar-audio-panel.hidden{display:none;}',
            '.sap-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:9px;font-weight:600;font-size:12px;color:#ffecd6;letter-spacing:0.3px;}',
            '.sap-close{width:22px;height:22px;border:none;border-radius:6px;background:rgba(255,255,255,0.06);color:#94a3b8;cursor:pointer;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center;padding:0;}',
            '.sap-close:hover{background:rgba(255,255,255,0.14);color:#fff;}',
            '.sap-master{width:100%;height:32px;border-radius:9px;border:1px solid rgba(148,163,184,0.28);background:rgba(255,255,255,0.06);color:#cbd5e1;font-size:12px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:10px;transition:all 0.18s ease;}',
            '.sap-master.active{background:rgba(56,189,248,0.22);border-color:rgba(125,211,252,0.58);color:#e0f2fe;box-shadow:0 0 14px rgba(56,189,248,0.18);}',
            '.sap-row{margin-bottom:9px;}',
            '.sap-label-row{display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#94a3b8;margin-bottom:4px;}',
            '.sap-val{color:#cbd5e1;font-variant-numeric:tabular-nums;}',
            '#solar-audio-volume{width:100%;height:4px;accent-color:#7dd3fc;cursor:pointer;display:block;}',
            '.sap-modes{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:9px;}',
            '.sap-pill{height:28px;border-radius:999px;border:1px solid rgba(148,163,184,0.24);background:rgba(255,255,255,0.05);color:#cbd5e1;font-size:11px;cursor:pointer;transition:all 0.16s ease;padding:0 8px;white-space:nowrap;}',
            '.sap-pill:hover{background:rgba(255,255,255,0.1);}',
            '.sap-pill.active{background:rgba(251,191,36,0.20);border-color:rgba(251,191,36,0.55);color:#fef3c7;font-weight:600;}',
            '.sap-import{width:100%;height:30px;border-radius:9px;border:1px dashed rgba(148,163,184,0.38);background:rgba(255,255,255,0.05);color:#e2e8f0;font-size:11px;cursor:pointer;margin-bottom:8px;transition:all 0.16s ease;}',
            '.sap-import:hover{background:rgba(125,211,252,0.12);border-color:rgba(125,211,252,0.55);}',
            '.sap-track-box{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(2,6,23,0.45);border:1px solid rgba(148,163,184,0.16);}',
            '.sap-track-meta{min-width:0;flex:1;}',
            '.sap-track-k{font-size:9px;color:#64748b;letter-spacing:0.3px;}',
            '.sap-track-name{font-size:11px;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.sap-reset{flex-shrink:0;height:24px;padding:0 8px;border-radius:7px;border:1px solid rgba(148,163,184,0.26);background:rgba(255,255,255,0.06);color:#cbd5e1;font-size:10px;cursor:pointer;white-space:nowrap;}',
            '.sap-reset:hover{background:rgba(255,255,255,0.14);color:#fff;}',
            '@media (max-height:480px){#solar-audio-panel{top:calc(44px + env(safe-area-inset-top,0px));right:calc(10px + env(safe-area-inset-right,0px));width:236px;max-height:calc(100vh - 134px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:8px 10px;}.sap-head{margin-bottom:5px;}.sap-master{height:26px;margin-bottom:6px;}.sap-row,.sap-modes{margin-bottom:5px;}.sap-import{height:26px;margin-bottom:5px;}.sap-track-box{padding:5px 7px;}}',
            '@media (max-width:480px){#solar-audio-panel{top:calc(48px + env(safe-area-inset-top,0px));right:calc(10px + env(safe-area-inset-right,0px));width:min(248px,calc(100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)));}}'
        ].join('');
        document.head.appendChild(style);
    }

    function syncAudioPanel() {
        const st = readAudioState();
        const enabled = !!st.enabled;
        const volPct = Math.round(Math.max(0, Math.min(1, Number(st.volume))) * 100);
        const mode = st.mode || 'bgm';
        const trackName = st.trackName || (mode === 'ambient' ? '深空环境音' : 'intro-bgm.mp3');

        if (audioBtnEl) {
            audioBtnEl.classList.toggle('active', enabled);
            audioBtnEl.innerHTML = enabled
                ? '🔊 <span class="hide-sm">深空音效</span>'
                : '🔇 <span class="hide-sm">深空音效</span>';
            audioBtnEl.setAttribute('aria-expanded', audioPanelEl && !audioPanelEl.classList.contains('hidden') ? 'true' : 'false');
        }
        if (audioMasterBtnEl) {
            audioMasterBtnEl.classList.toggle('active', enabled);
            audioMasterBtnEl.textContent = enabled ? '🔊 音乐已开启 · 点击关停' : '🔇 音乐已关停 · 点击开启';
        }
        if (audioVolumeEl && document.activeElement !== audioVolumeEl) {
            audioVolumeEl.value = String(volPct);
        }
        if (audioVolumeValEl) {
            audioVolumeValEl.textContent = volPct + '%';
        }
        if (audioModeBgmBtnEl) {
            audioModeBgmBtnEl.classList.toggle('active', mode === 'bgm');
        }
        if (audioModeAmbientBtnEl) {
            audioModeAmbientBtnEl.classList.toggle('active', mode === 'ambient');
        }
        if (audioTrackNameEl) {
            audioTrackNameEl.textContent = trackName;
            audioTrackNameEl.title = trackName;
        }
        if (audioResetBtnEl) {
            audioResetBtnEl.style.opacity = (mode === 'bgm' && !st.hasCustomTrack) ? '0.62' : '1';
        }
    }

    function setAudioPanelOpen(open) {
        if (!audioPanelEl) return;
        const show = !!open;
        audioPanelEl.classList.toggle('hidden', !show);
        if (audioBtnEl) {
            audioBtnEl.setAttribute('aria-expanded', show ? 'true' : 'false');
        }
        if (show) {
            syncAudioPanel();
        }
    }

    function toggleAudioPanel() {
        if (!audioPanelEl) return;
        setAudioPanelOpen(audioPanelEl.classList.contains('hidden'));
    }

    function syncAudioCrossfadeWithBackend(api, st) {
        if (!api || typeof api.setDeepSpaceCrossfade !== 'function') return;
        if (!st || !st.enabled) {
            api.setDeepSpaceCrossfade(0);
            return;
        }
        if (st.mode === 'custom' || (st.mode === 'bgm' && !st.fallback)) {
            api.setDeepSpaceCrossfade(0);
        } else {
            api.setDeepSpaceCrossfade(1);
        }
    }

    function buildAudioPanelDom(api) {
        audioBtnEl = document.getElementById('btn-audio');
        if (!audioBtnEl || typeof document === 'undefined') return;
        injectAudioPanelStyles();
        audioBtnEl.setAttribute('aria-haspopup', 'true');
        audioBtnEl.setAttribute('aria-expanded', 'false');
        audioBtnEl.title = '点击展开音乐控制面板 · 快捷键 M 快速开关';

        if (!document.getElementById('solar-audio-panel')) {
            const panel = document.createElement('div');
            panel.id = 'solar-audio-panel';
            panel.className = 'hidden';
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-label', '深空音效与原声控制');
            panel.innerHTML = [
                '<div class="sap-head">',
                '  <span>🎵 原声与深空音效</span>',
                '  <button type="button" class="sap-close" id="solar-audio-close" aria-label="收起面板">×</button>',
                '</div>',
                '<button type="button" class="sap-master" id="solar-audio-master-btn">🔇 音乐已关停 · 点击开启</button>',
                '<div class="sap-row">',
                '  <div class="sap-label-row"><span>主音量</span><span class="sap-val" id="solar-audio-volume-val">65%</span></div>',
                '  <input type="range" id="solar-audio-volume" min="0" max="100" step="1" value="65" aria-label="音量滑块">',
                '</div>',
                '<div class="sap-modes">',
                '  <button type="button" class="sap-pill active" id="solar-audio-mode-bgm" data-mode="bgm">电影原声</button>',
                '  <button type="button" class="sap-pill" id="solar-audio-mode-ambient" data-mode="ambient">深空环境音</button>',
                '</div>',
                '<button type="button" class="sap-import" id="solar-audio-import-btn">📁 更换本地音乐</button>',
                '<input type="file" id="solar-audio-file-input" accept="audio/*" style="display:none">',
                '<div class="sap-track-box">',
                '  <div class="sap-track-meta">',
                '    <div class="sap-track-k">当前曲目</div>',
                '    <div class="sap-track-name" id="solar-audio-track-name">intro-bgm.mp3</div>',
                '  </div>',
                '  <button type="button" class="sap-reset" id="solar-audio-reset-btn">恢复默认</button>',
                '</div>'
            ].join('');
            document.body.appendChild(panel);
            audioPanelEl = panel;
        } else {
            audioPanelEl = document.getElementById('solar-audio-panel');
        }

        audioMasterBtnEl = document.getElementById('solar-audio-master-btn');
        audioVolumeEl = document.getElementById('solar-audio-volume');
        audioVolumeValEl = document.getElementById('solar-audio-volume-val');
        audioModeBgmBtnEl = document.getElementById('solar-audio-mode-bgm');
        audioModeAmbientBtnEl = document.getElementById('solar-audio-mode-ambient');
        audioImportBtnEl = document.getElementById('solar-audio-import-btn');
        audioFileInputEl = document.getElementById('solar-audio-file-input');
        audioTrackNameEl = document.getElementById('solar-audio-track-name');
        audioResetBtnEl = document.getElementById('solar-audio-reset-btn');
        const closeBtn = document.getElementById('solar-audio-close');

        ['mousedown', 'pointerdown', 'touchstart', 'touchmove', 'click', 'wheel'].forEach(evt => {
            audioPanelEl.addEventListener(evt, e => e.stopPropagation(), (evt.startsWith('touch') || evt === 'wheel') ? { passive: true } : false);
        });
        ['mousedown', 'pointerdown', 'touchstart'].forEach(evt => {
            audioBtnEl.addEventListener(evt, e => e.stopPropagation(), evt.startsWith('touch') ? { passive: true } : false);
        });

        if (closeBtn) {
            closeBtn.addEventListener('click', () => setAudioPanelOpen(false));
        }

        // ① 开启 / 关停音乐主开关
        if (audioMasterBtnEl) {
            audioMasterBtnEl.addEventListener('click', () => {
                const st = readAudioState();
                const next = !st.enabled;
                if (api && typeof api.setAudioEnabled === 'function') {
                    api.setAudioEnabled(next);
                } else {
                    const ctrl = getAudioCtrl();
                    if (ctrl && typeof ctrl.setEnabled === 'function') ctrl.setEnabled(next);
                }
                syncAudioPanel();
            });
        }

        // ② 音量滑块（0%–100% 实时调节）
        if (audioVolumeEl) {
            audioVolumeEl.addEventListener('input', () => {
                const pct = Math.max(0, Math.min(100, Number(audioVolumeEl.value) || 0));
                if (audioVolumeValEl) audioVolumeValEl.textContent = Math.round(pct) + '%';
                const ctrl = getAudioCtrl();
                if (ctrl && typeof ctrl.setVolume === 'function') {
                    ctrl.setVolume(pct / 100);
                }
            });
        }

        // ③ 音源切换胶囊：「电影原声」 / 「深空环境音」
        const switchMode = mode => {
            const ctrl = getAudioCtrl();
            if (ctrl && typeof ctrl.setMode === 'function') {
                ctrl.setMode(mode);
            }
            const st = readAudioState();
            syncAudioCrossfadeWithBackend(api, st);
            syncAudioPanel();
            if (api && typeof api.showToast === 'function') {
                api.showToast(mode === 'ambient' ? '🌌 已切换至深空环境音' : '🎵 已切换至电影原声');
            }
        };
        if (audioModeBgmBtnEl) audioModeBgmBtnEl.addEventListener('click', () => switchMode('bgm'));
        if (audioModeAmbientBtnEl) audioModeAmbientBtnEl.addEventListener('click', () => switchMode('ambient'));

        // ④ 更换本地音乐
        if (audioImportBtnEl && audioFileInputEl) {
            audioImportBtnEl.addEventListener('click', () => {
                audioFileInputEl.click();
            });
            audioFileInputEl.addEventListener('change', () => {
                const file = audioFileInputEl.files && audioFileInputEl.files[0];
                if (!file) return;
                const ctrl = getAudioCtrl();
                let ok = false;
                if (ctrl && typeof ctrl.loadCustomFile === 'function') {
                    ok = ctrl.loadCustomFile(file);
                }
                if (ok) {
                    if (api && typeof api.setAudioEnabled === 'function') {
                        api.setAudioEnabled(true);
                    } else if (ctrl && typeof ctrl.setEnabled === 'function') {
                        ctrl.setEnabled(true);
                    }
                    syncAudioCrossfadeWithBackend(api, readAudioState());
                    if (api && typeof api.showToast === 'function') {
                        api.showToast('🎵 已载入本地音乐：' + (file.name || '本地音频'));
                    }
                } else if (api && typeof api.showToast === 'function') {
                    api.showToast('⚠️ 无法加载该音频文件');
                }
                audioFileInputEl.value = '';
                syncAudioPanel();
            });
        }

        // ⑤ 恢复默认（切回 intro-bgm.mp3）
        if (audioResetBtnEl) {
            audioResetBtnEl.addEventListener('click', () => {
                const ctrl = getAudioCtrl();
                if (ctrl && typeof ctrl.resetToDefault === 'function') {
                    ctrl.resetToDefault();
                }
                syncAudioCrossfadeWithBackend(api, readAudioState());
                syncAudioPanel();
                if (api && typeof api.showToast === 'function') {
                    api.showToast('↺ 已恢复默认电影原声 (intro-bgm.mp3)');
                }
            });
        }

        // 点击页面空白处自动收起面板
        document.addEventListener('pointerdown', e => {
            if (!audioPanelEl || audioPanelEl.classList.contains('hidden')) return;
            if (audioPanelEl.contains(e.target) || audioBtnEl.contains(e.target)) return;
            setAudioPanelOpen(false);
        });

        syncAudioPanel();
    }

    function init(api) {
        showFileProtocolNoticeIfNeeded();
        if (eduInitialized) return;
        eduInitialized = true;
        boundApiRef = api;

        initMobileAdaptiveUi(api);
        buildEduCardDom();
        buildTimeBarDom(api);
        buildSeasonsBarDom(api);
        buildAudioPanelDom(api);
        bindTopBarControls(api);
        bindCanvasPicking(api);
        bindDockPresetSync(api);

        // Esc 关闭「更多镜头」弹出菜单、音频面板或百科卡（开场播放或接管期间交由 finishOpening 统一处理）
        window.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                if (global.SOLAR_OPENING_POWERS && typeof global.SOLAR_OPENING_POWERS.isActive === 'function' && global.SOLAR_OPENING_POWERS.isActive()) {
                    if (typeof global.SOLAR_OPENING_POWERS.finishOpening === 'function') {
                        global.SOLAR_OPENING_POWERS.finishOpening(true);
                    }
                    return;
                }
                if (audioPanelEl && !audioPanelEl.classList.contains('hidden')) {
                    setAudioPanelOpen(false);
                } else if (moreShotsMenuEl && !moreShotsMenuEl.classList.contains('hidden')) {
                    setMoreShotsOpen(false);
                } else if (activeBodyId) {
                    closeEduCard();
                }
            }
        });
    }

    // 暴露轻量全局 API 供 js/main.js 回调
    global.SOLAR_EDU_UI = {
        init: init,
        openCard: openEduCard,
        closeCard: closeEduCard,
        focusBody: focusBody,
        focusProbe: focusProbe,
        activateDemo: function (demoId, options) { activateDemo(demoId, boundApiRef, options); },
        resetView: function () { activateDemo('overview', boundApiRef, { fromReset: true }); },
        clearDemo: function () { clearDemoState(boundApiRef); },
        resolveLabelCollisions: resolveLabelCollisions,
        computeIssChasePose: computeIssChasePose,
        setSeasonsHelperVisible: function (visible) { setSeasonsHelperVisible(visible, boundApiRef); },
        syncLabelButton: syncLabelToggleBtn,
        toggleAudioPanel: toggleAudioPanel,
        setAudioPanelOpen: setAudioPanelOpen,
        syncAudioPanel: syncAudioPanel,
        syncControls: function (api) {
            syncLabelToggleBtn(api);
            syncTimeBar(api);
            syncAudioPanel();
        },
        computeLabelOpacity: function (distance, ownerId, lockedId) {
            if (lockedId && ownerId === lockedId) return 1;
            let nearFadeStart = 2.0;
            let nearFadeEnd = 0.6;
            let farFadeStart = activeDemoId === 'overview' ? 380 : 120;
            let farFadeEnd = activeDemoId === 'overview' ? 760 : 260;

            if (ownerId === 'iss') {
                nearFadeStart = 0.35;
                nearFadeEnd = 0.08;
                farFadeStart = 2.2;
                farFadeEnd = 5.5;
            } else if (ownerId === 'moon') {
                nearFadeStart = 0.9;
                nearFadeEnd = 0.3;
                farFadeStart = 10;
                farFadeEnd = 28;
            } else if (ownerId === 'sun') {
                nearFadeStart = 8.0;
                nearFadeEnd = 3.5;
                farFadeStart = 220;
                farFadeEnd = 480;
            }

            let alpha = 1;
            if (distance < nearFadeStart) {
                alpha = (distance - nearFadeEnd) / Math.max(0.001, nearFadeStart - nearFadeEnd);
            } else if (distance > farFadeStart) {
                alpha = 1 - (distance - farFadeStart) / Math.max(0.001, farFadeEnd - farFadeStart);
            }
            return Math.max(0, Math.min(1, alpha));
        }
    };

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', showFileProtocolNoticeIfNeeded);
        } else {
            showFileProtocolNoticeIfNeeded();
        }
    }
})(window);
