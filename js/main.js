window.__START_SOLAR_APP__ = function () {
        if (window.__SOLAR_APP_STARTED__) return;
        window.__SOLAR_APP_STARTED__ = true;

        // Three.js r128 logarithmic-depth compatibility for every custom ShaderMaterial.
        // Keep post-process quads valid while adding the standard depth chunks to scene shaders.
        const __NativeShaderMaterial = THREE.ShaderMaterial;
        function createLogDepthShaderMaterial(params) {
            const p = Object.assign({}, params);
            // Insert chunks at the end of main, outside conditional branches.
            function appendToMain(shader, chunk) {
                const masked = shader.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
                    comment => comment.replace(/[^\n]/g, ' '));
                const main = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)\s*\{/.exec(masked);
                if (!main) throw new Error('Shader main() not found');
                let depth = 1;
                for (let i = main.index + main[0].length; i < masked.length; i++) {
                    if (masked[i] === '{') depth++;
                    if (masked[i] === '}' && --depth === 0) {
                        return shader.slice(0, i) + '\n' + chunk + '\n' + shader.slice(i);
                    }
                }
                throw new Error('Shader main() has unbalanced braces');
            }
            if (!(p.depthTest === false && p.depthWrite === false)) {
                let vs = p.vertexShader || '';
                let fs = p.fragmentShader || '';
                // logdepthbuf_vertex uses isPerspectiveMatrix from Three's common chunk.
                if (!vs.includes('#include <common>')) vs = '#include <common>\n' + vs;
                if (!vs.includes('#include <logdepthbuf_pars_vertex>')) {
                    vs = '#include <logdepthbuf_pars_vertex>\n' + vs;
                    vs = appendToMain(vs, '#include <logdepthbuf_vertex>');
                }
                if (!fs.includes('#include <logdepthbuf_pars_fragment>')) {
                    fs = '#include <logdepthbuf_pars_fragment>\n' + fs;
                    fs = appendToMain(fs, '#include <logdepthbuf_fragment>');
                }
                p.vertexShader = vs;
                p.fragmentShader = fs;
            }
            return new __NativeShaderMaterial(p);
        }

        // ====================================================================
        // 1. 集中化 CONFIG 与 URL 参数解析
        // ====================================================================
        const DEFAULT_CONFIG = {
            scaleMode: 'compressed',
            viewMode: 'standard',
            galacticDriftSpeed: 0.85,
            galacticTiltDeg: 60.0,
            trailLength: 0.8,
            trailWidth: 0.045,
            trailGlow: 1.0,
            showInterstellarDust: true,
            showBowShock: false,
            showGalacticBand: true,
            fov: 38,
            exposure: 1.02,
            autoExposure: true,
            bloomThreshold: 1.18,
            bloomStrength: 0.24,
            bloomRadius: 0.78,
            flareStrength: 0.42,
            acesContrast: 1.14,
            chromaticAberration: 0.24,
            filmGrain: 0.18,
            vignette: 0.34,
            dither: true,
            sunBrightness: 4.20,
            coronaIntensity: 0.95,
            coronaScale: 3.3,
            coronaFlowSpeed: 0.18,
            godRaysIntensity: 0.22,
            anamorphicIntensity: 0.25,
            ghostingIntensity: 0.20,
            planetAlbedo: 1.00,
            ringTranslucency: 1.25,
            orbitSpeed: 1.00,
            paused: false,
            showOrbits: false,
            showLabels: true,
            showDust: true,
            gentleDrift: true,
            camPreset: 'imax'
        };

        const VISUAL_PRESETS = {
            imax: { ...DEFAULT_CONFIG },
            cassini: {
                exposure: 0.96, autoExposure: true, bloomThreshold: 1.08, bloomStrength: 0.26, bloomRadius: 0.68,
                flareStrength: 0.18, acesContrast: 1.20, chromaticAberration: 0.12, filmGrain: 0.15, vignette: 0.28,
                sunBrightness: 3.80, coronaIntensity: 0.65, coronaScale: 3.0,
                godRaysIntensity: 0.12, anamorphicIntensity: 0.12, ghostingIntensity: 0.10,
                planetAlbedo: 1.08, ringTranslucency: 1.55
            },
            corona: {
                exposure: 1.04, autoExposure: true, bloomThreshold: 0.98, bloomStrength: 0.38, bloomRadius: 0.92,
                flareStrength: 0.55, acesContrast: 1.14, chromaticAberration: 0.30, filmGrain: 0.20, vignette: 0.38,
                sunBrightness: 4.50, coronaIntensity: 1.35, coronaScale: 3.5,
                godRaysIntensity: 0.32, anamorphicIntensity: 0.24, ghostingIntensity: 0.20,
                planetAlbedo: 0.96, ringTranslucency: 1.35
            },
            deepspace: {
                exposure: 1.32, autoExposure: true, bloomThreshold: 1.00, bloomStrength: 0.34, bloomRadius: 0.85,
                flareStrength: 0.36, acesContrast: 1.08, chromaticAberration: 0.20, filmGrain: 0.24, vignette: 0.30,
                sunBrightness: 4.10, coronaIntensity: 1.05, coronaScale: 3.3,
                godRaysIntensity: 0.22, anamorphicIntensity: 0.18, ghostingIntensity: 0.16,
                planetAlbedo: 1.12, ringTranslucency: 1.40
            }
        };

        const CONFIG = { ...DEFAULT_CONFIG };
        const TEXTURE_URLS = { moon: '' };
        const { loadPlanetTexture, makePlanetMaterial } = window.SOLAR_TEXTURES;
        const getSurfaceTexture = (kind, linear = false) => window.SOLAR_TEXTURES.getSurfaceTexture(kind, linear, renderer, createGoldFoilTexture);
        const urlMeta = { hasOverrides: false, camPos: null, camTarget: null, simTime: null, hideUI: false };

        function parseURLOverrides() {
            const params = new URLSearchParams(window.location.search);
            const keyMap = {};
            Object.keys(DEFAULT_CONFIG).forEach(k => { keyMap[k.toLowerCase()] = k; });
            const parseVec3 = (s) => {
                const p = s.split(',').map(Number);
                return (p.length === 3 && p.every(Number.isFinite)) ? { x: p[0], y: p[1], z: p[2] } : null;
            };
            params.forEach((rawVal, rawKey) => {
                const lk = rawKey.toLowerCase();
                if (lk === 'preset') {
                    if (VISUAL_PRESETS[rawVal]) { Object.assign(CONFIG, VISUAL_PRESETS[rawVal]); urlMeta.hasOverrides = true; }
                    else { CONFIG.camPreset = rawVal; urlMeta.hasOverrides = true; }
                    return;
                }
                if (lk === 'campos') { urlMeta.camPos = parseVec3(rawVal); urlMeta.hasOverrides = true; return; }
                if (lk === 'camtarget') { urlMeta.camTarget = parseVec3(rawVal); urlMeta.hasOverrides = true; return; }
                if (lk === 'simtime') { const n = parseFloat(rawVal); if (Number.isFinite(n)) { urlMeta.simTime = n; urlMeta.hasOverrides = true; } return; }
                if (lk === 'hideui') { urlMeta.hideUI = (rawVal === '1' || rawVal.toLowerCase() === 'true'); urlMeta.hasOverrides = true; return; }
                const ck = keyMap[lk];
                if (!ck) return;
                const dv = DEFAULT_CONFIG[ck];
                if (typeof dv === 'boolean') { CONFIG[ck] = (rawVal === '1' || rawVal.toLowerCase() === 'true'); urlMeta.hasOverrides = true; }
                else if (typeof dv === 'number') { const n = parseFloat(rawVal); if (Number.isFinite(n)) { CONFIG[ck] = n; urlMeta.hasOverrides = true; } }
                else if (typeof dv === 'string') { CONFIG[ck] = ck === 'scaleMode' ? (rawVal === 'true' ? 'true' : 'compressed') : rawVal; urlMeta.hasOverrides = true; }
            });
        }
        parseURLOverrides();

        // 天体数据表（含精确自转倾角 tiltDeg）
        const PLANET_DATA = [
            { id: 'sun',     name: '太阳',   en: 'Sun',     au: 0,      periodDays: 1,       rotHours: 609.1,   ecc: 0,      incDeg: 0,    tiltDeg: 7.25,  cinDist: 0,    cinRad: 4.5,  trueRad: 3.2 },
            { id: 'mercury', name: '水星',   en: 'Mercury', au: 0.387,  periodDays: 87.97,   rotHours: 1407.6,  ecc: 0.2056, incDeg: 7.00, tiltDeg: 0.03,  cinDist: 10.5, cinRad: 0.38, trueRad: 0.06 },
            { id: 'venus',   name: '金星',   en: 'Venus',   au: 0.723,  periodDays: 224.70,  rotHours: -5832.5, ecc: 0.0067, incDeg: 3.39, tiltDeg: 177.4, cinDist: 14.8, cinRad: 0.68, trueRad: 0.14 },
            { id: 'earth',   name: '地球',   en: 'Earth',   au: 1.000,  periodDays: 365.25,  rotHours: 23.93,   ecc: 0.0167, incDeg: 0.00, tiltDeg: 23.44, cinDist: 20.5, cinRad: 0.80, trueRad: 0.15 },
            { id: 'mars',    name: '火星',   en: 'Mars',    au: 1.524,  periodDays: 686.98,  rotHours: 24.62,   ecc: 0.0934, incDeg: 1.85, tiltDeg: 25.19, cinDist: 26.8, cinRad: 0.52, trueRad: 0.09 },
            { id: 'jupiter', name: '木星',   en: 'Jupiter', au: 5.204,  periodDays: 4332.59, rotHours: 9.93,    ecc: 0.0489, incDeg: 1.30, tiltDeg: 3.13,  cinDist: 39.5, cinRad: 2.38, trueRad: 0.85 },
            { id: 'saturn',  name: '土星',   en: 'Saturn',  au: 9.582,  periodDays: 10759.2, rotHours: 10.70,   ecc: 0.0565, incDeg: 2.49, tiltDeg: 26.73, cinDist: 56.0, cinRad: 2.00, trueRad: 0.72 },
            { id: 'uranus',  name: '天王星', en: 'Uranus',  au: 19.201, periodDays: 30688.5, rotHours: -17.24,  ecc: 0.0457, incDeg: 0.77, tiltDeg: 97.77, cinDist: 72.0, cinRad: 1.18, trueRad: 0.34 },
            { id: 'neptune', name: '海王星', en: 'Neptune', au: 30.047, periodDays: 60182.0, rotHours: 16.11,   ecc: 0.0113, incDeg: 1.77, tiltDeg: 28.32, cinDist: 86.0, cinRad: 1.14, trueRad: 0.33 }
        ];

        const initialPhases = {
            mercury: 1.15, venus: 2.48, earth: 1.92, mars: 0.82,
            jupiter: 2.26, saturn: 0.54, uranus: 2.95, neptune: 0.28
        };

        const state = {
            simDays: urlMeta.simTime !== null ? urlMeta.simTime : 0,
            showAnchor: true, letterbox: false, cinemaMode: urlMeta.hideUI,
            pureView: 'macro',
            _pureOrbitSaved: false,
            _savedOrbitVis: false,
            _savedCometOrbitVis: false,
            _pureMacroBlend: 0,
            _pureScaleCache: null,
            lockedId: null, camTransition: null,
            activeDemo: null, eclipseAlign: false, issChaseAuto: false,
            openingTakeoverActive: false, openingElementsFade: 1.0,
            usePostProcessing: true,
            currentAutoExp: 0.66,
            directorMode: false,
            directorShotIdx: 0,
            directorShotTime: 0,
            directorBlendFrom: null,
            audioOn: false,
            lastUserInteract: -10
        };

        // ====================================================================
        // 2. 渲染器与 4 级金字塔 HDR 后处理管线
        // ====================================================================
        const container = document.getElementById('canvas-container');
        let renderer, scene, backgroundScene, camera, orthoCam, quadGeo, clock, orbit;
        let rtHDR, rtB1A, rtB1B, rtB2A, rtB2B, rtB3A, rtB3B, rtB4A, rtB4B;
        let blurScene, compositeScene, compositeMat;
        const bodies = {};
        let anchorGroup, probeRig, probeNavLights = [], orbitLinesGroup, cometOrbitLine, asteroidBelt, kuiperBelt, cosmicDust, cosmicDustMat, cometObj, galaxyObjects = [];
        let probeSystem = null;
        let skyRoot = null, starFieldPointsRef = null, asteroidDustMat = null;
        const SKY_SPHERE_RADIUS = 11500;
        const deepSpaceProbes = {};
        const PROBE_IDS = ['parker', 'jwst', 'queqiao2', 'tianwen1', 'juno'];
        const PROBE_META = {
            parker: { label: '帕克太阳探测器', en: 'Parker Solar Probe', dist: '0.046 AU', radius: 0.14, parent: 'sun', color: '#f59e0b' },
            jwst: { label: '韦布望远镜', en: 'JWST · Sun-Earth L2', dist: '1.010 AU', radius: 0.16, parent: 'earth', color: '#eab308' },
            queqiao2: { label: '鹊桥二号', en: 'Queqiao-2 · Moon', dist: '1.000 AU', radius: 0.06, parent: 'moon', color: '#38bdf8' },
            tianwen1: { label: '天问一号', en: 'Tianwen-1 · Mars', dist: '1.524 AU', radius: 0.09, parent: 'mars', color: '#f97316' },
            juno: { label: '朱诺号', en: 'Juno · Jupiter', dist: '5.204 AU', radius: 0.16, parent: 'jupiter', color: '#a78bfa' }
        };

        const DEFAULT_MIN_DISTANCE = 0.4;
        const DEFAULT_CAMERA_NEAR = 0.01;
        const DEFAULT_CAMERA_FAR = 25000;
        const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
            || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
        function applySafeAnisotropy(tex) {
            if (!tex || !renderer || !renderer.capabilities) return tex;
            tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), isMobile ? 4 : 8);
            tex.generateMipmaps = true;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            return tex;
        }

        const MOON_PARENT_DEF = {
            moon:     { parent: 'earth',   ratio: 0.26,  getObj: b => b.moon },
            phobos:   { parent: 'mars',    ratio: 0.058, getObj: b => b.phobos },
            deimos:   { parent: 'mars',    ratio: 0.036, getObj: b => b.deimos },
            io:       { parent: 'jupiter', ratio: 0.072, getObj: b => b.galileanMoons && b.galileanMoons[0] && b.galileanMoons[0].mesh },
            europa:   { parent: 'jupiter', ratio: 0.062, getObj: b => b.galileanMoons && b.galileanMoons[1] && b.galileanMoons[1].mesh },
            ganymede: { parent: 'jupiter', ratio: 0.095, getObj: b => b.galileanMoons && b.galileanMoons[2] && b.galileanMoons[2].mesh },
            callisto: { parent: 'jupiter', ratio: 0.086, getObj: b => b.galileanMoons && b.galileanMoons[3] && b.galileanMoons[3].mesh },
            titan:    { parent: 'saturn',  ratio: 0.145, getObj: b => b.titanGroup }
        };

        function getBodyDisplayRadius(lockId) {
            if (!lockId) return null;
            if (PROBE_META[lockId]) return PROBE_META[lockId].radius;
            const mDef = MOON_PARENT_DEF[lockId];
            if (mDef) {
                const pb = bodies[mDef.parent];
                return pb ? pb.radius * mDef.ratio : mDef.ratio;
            }
            if (lockId === 'iss') return bodies.earth ? bodies.earth.radius * 0.06 : 0.05;
            if (lockId === 'comet') {
                if (!cometObj) return 0.725;
                const scale = cometObj.comaMesh.getWorldScale(new THREE.Vector3());
                return 0.725 * Math.max(scale.x, scale.y);
            }
            if (lockId === 'probe') return 0.46;
            if (bodies[lockId] && typeof bodies[lockId].radius === 'number') return bodies[lockId].radius;
            return null;
        }

        function resetCameraLimits() {
            if (!orbit || !camera) return;
            orbit.minDistance = DEFAULT_MIN_DISTANCE;
            let projDirty = false;
            if (Math.abs(camera.near - DEFAULT_CAMERA_NEAR) > 1e-6) {
                camera.near = DEFAULT_CAMERA_NEAR;
                projDirty = true;
            }
            if (Math.abs(camera.far - DEFAULT_CAMERA_FAR) > 1e-3) {
                camera.far = DEFAULT_CAMERA_FAR;
                projDirty = true;
            }
            if (projDirty) camera.updateProjectionMatrix();
        }

        function computeTightCameraFar(targetNear) {
            // 天球已锁定跟随相机位置（恒距 ≤ SKY_SPHERE_RADIUS 或等比缩入远裁剪面），不再叠加 camDistOrigin
            const skySafeFar = 14500;
            return Math.min(DEFAULT_CAMERA_FAR, Math.max(skySafeFar, targetNear * 50000));
        }

        function updateCameraLimitsForTarget(lockId) {
            if (!orbit || !camera) return;
            const isProbePreset = !lockId && CONFIG.camPreset === 'probe';
            const r = getBodyDisplayRadius(isProbePreset ? 'probe' : lockId);
            if (r !== null && Number.isFinite(r) && r > 0) {
                const isMajorPlanet = ['mercury', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(lockId);
                orbit.minDistance = lockId === 'comet'
                    ? 2.2 * r
                    : (lockId === 'venus'
                        ? 2.3 * r
                        : (lockId === 'earth'
                            ? Math.max(r * 2.2, 0.05)
                            : (isMajorPlanet ? Math.max(r * 1.85, 0.05) : Math.max(r * 1.45, 0.05))));
                const targetNear = lockId === 'comet' ? Math.max(0.001, Math.min(r * 11 * 0.02, r * 0.1)) : Math.max(0.005, Math.min(0.1, r * 0.15));
                const targetFar = computeTightCameraFar(targetNear);
                let projDirty = false;
                if (Math.abs(camera.near - targetNear) > 1e-6) {
                    camera.near = targetNear;
                    projDirty = true;
                }
                if (Math.abs(camera.far - targetFar) > 1e-3) {
                    camera.far = targetFar;
                    projDirty = true;
                }
                if (projDirty) camera.updateProjectionMatrix();
            } else {
                resetCameraLimits();
            }
        }

        function isFiniteCameraVector(v) {
            return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
        }

        function getBodyVisualRadius(id) {
            const r = getBodyDisplayRadius(id);
            return Number.isFinite(r) ? r : 0.05;
        }

        function setCameraInstant(pos, tgt) {
            if (!isFiniteCameraVector(pos) || !isFiniteCameraVector(tgt)) {
                state.camTransition = null;
                return;
            }
            orbit.target.copy(tgt);
            orbit.targetPan.copy(tgt);
            const off = pos.clone().sub(tgt);
            orbit.spherical.setFromVector3(off);
            orbit.targetSpherical.copy(orbit.spherical);
            camera.position.copy(pos);
            camera.lookAt(tgt);
        }

        // 通用 GLSL 噪声、环形山轮廓与 Oren-Nayar 物理漫反射库（WebGL1/2 全兼容）
        const GLSL_NOISE = window.SOLAR_SHADERS_GLSL_NOISE;
        const SOLAR_SHADERS = window.SOLAR_SHADERS;
        // Solar HDR optics. All targets are linear; the final pass encodes once.
        let solarOptics = null;

        function createPostProcessing() {
            const gl = renderer.getContext();
            const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
            const hdr = webgl2 && !!gl.getExtension('EXT_color_buffer_float');
            renderer.outputEncoding = THREE.LinearEncoding;
            state.usePostProcessing = !!hdr;
            if (!hdr) console.warn('Solar HDR optics require WebGL2 and floating-point color buffers. Using direct rendering.');
            const material = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
                vertexShader: SOLAR_SHADERS.quad, fragmentShader, uniforms,
                depthTest: false, depthWrite: false
            });
            const filter = material(SOLAR_SHADERS.filter, {
                uSource: {value:null}, uExtra: {value:null}, uDirection: {value:new THREE.Vector2()},
                uThreshold: {value:CONFIG.bloomThreshold}, uMode: {value:0}
            });
            const rays = material(SOLAR_SHADERS.rays, {
                uMask:{value:null}, uCorona:{value:null}, uDepth:{value:null},
                uSunScreenPos:{value:new THREE.Vector2()}, uVisibility:{value:0},
                uSunViewDepth:{value:0}, uSunRadius:{value:1}, uNear:{value:camera.near},
                uFar:{value:camera.far}, uLogDepth:{value:1}
            });
            const uniforms = {};
            ['uScene','uCorona','uRays','uB1','uB2','uB3','uB4','uBright','uStreak'].forEach(k => uniforms[k]={value:null});
            Object.assign(uniforms, {
                uExposure:{value:CONFIG.exposure}, uAutoExp:{value:1},
                uAcesContrast:{value:CONFIG.acesContrast}, uBloomStr:{value:CONFIG.bloomStrength},
                uFlareStr:{value:CONFIG.flareStrength}, uGodRays:{value:CONFIG.godRaysIntensity},
                uAnamorphic:{value:CONFIG.anamorphicIntensity}, uGhosting:{value:CONFIG.ghostingIntensity},
                uAspect:{value:window.innerWidth/window.innerHeight}, uChroma:{value:CONFIG.chromaticAberration},
                uVignette:{value:CONFIG.vignette}, uGrain:{value:CONFIG.filmGrain},
                uCoronaTexel:{value:new THREE.Vector2(1,1)},
                uEclipseTotality:{value:0}, uEclipseDiamond:{value:0}, uEclipseBeads:{value:0},
                uMoonScreenPos:{value:new THREE.Vector2(0.5,0.5)}, uMoonScreenR:{value:0.1},
                uContactDir:{value:new THREE.Vector2(1,0)},
                uDither:{value:CONFIG.dither?1:0}, uTime:{value:0}
            });
            compositeMat=material(SOLAR_SHADERS.composite, uniforms);
            compositeScene=new THREE.Scene();
            compositeScene.add(new THREE.Mesh(quadGeo,compositeMat));
            blurScene=new THREE.Scene();
            const quad=new THREE.Mesh(quadGeo,filter);
            blurScene.add(quad);
            solarOptics={
                filter, rays, quad, coronaScene:new THREE.Scene(), corona:null,
                black:new THREE.MeshBasicMaterial({color:0x000000,side:THREE.DoubleSide}),
                hidden:new THREE.MeshBasicMaterial({visible:false}),
                sunMask:new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(4,3.5,2.8)}),
                targets:[], sunView:new THREE.Vector3(), forward:new THREE.Vector3(),
                center:new THREE.Vector3(), axis:new THREE.Vector3(), scale:new THREE.Vector3(),
                sunScreen:new THREE.Vector3(), saved:[]
            };
            function target(w,h,depth=false) {
                const rt=new THREE.WebGLRenderTarget(Math.max(2,w),Math.max(2,h),{
                    type:THREE.HalfFloatType, format:THREE.RGBAFormat,
                    minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
                    depthBuffer:depth, stencilBuffer:false
                });
                if(depth) {
                    rt.depthTexture=new THREE.DepthTexture(rt.width,rt.height,THREE.UnsignedIntType);
                    rt.depthTexture.minFilter=rt.depthTexture.magFilter=THREE.NearestFilter;
                }
                solarOptics.targets.push(rt);
                return rt;
            }
            function getEffectiveDPR() {
                const isCoarse = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
                    (navigator.maxTouchPoints > 1) ||
                    /Android|iPhone|iPad/i.test(navigator.userAgent || '');
                const raw = window.devicePixelRatio || 1;
                return isCoarse ? Math.min(raw, 1.5) : Math.min(raw, 1.5);
            }
            window.__SOLAR_GET_EFFECTIVE_DPR__ = getEffectiveDPR;
            function resizeSolarTargets() {
                const dpr = getEffectiveDPR();
                const w=Math.max(4,Math.floor(window.innerWidth*dpr));
                const h=Math.max(4,Math.floor(window.innerHeight*dpr));
                renderer.setPixelRatio(dpr);
                renderer.setSize(window.innerWidth,window.innerHeight);
                camera.aspect=window.innerWidth/window.innerHeight;
                camera.updateProjectionMatrix();
                compositeMat.uniforms.uAspect.value=window.innerWidth/window.innerHeight;
                if (solarOptics.lastW === w && solarOptics.lastH === h && solarOptics.targets.length > 0) {
                    return;
                }
                solarOptics.lastW = w;
                solarOptics.lastH = h;
                solarOptics.targets.forEach(rt => {
                    if(rt.depthTexture) rt.depthTexture.dispose();
                    rt.dispose();
                });
                solarOptics.targets=[];
                if(state.usePostProcessing) {
                    // Bloom 后处理初始化时固定为半分辨率，缩放过程中绝不重建或修改 RenderTarget 尺寸
                    const bloomW = Math.max(2, Math.floor(w * 0.5));
                    const bloomH = Math.max(2, Math.floor(h * 0.5));
                    rtHDR=target(w,h,true);
                    solarOptics.coronaRT=target(bloomW,bloomH);
                    compositeMat.uniforms.uCoronaTexel.value.set(1/solarOptics.coronaRT.width,1/solarOptics.coronaRT.height);
                    solarOptics.maskRT=target(bloomW>>1,bloomH>>1,true);
                    solarOptics.raysRT=target(bloomW,bloomH);
                    solarOptics.brightRT=target(bloomW,bloomH);
                    solarOptics.streakRT=target(bloomW,bloomH);
                    rtB1A=target(bloomW,bloomH); rtB1B=target(bloomW,bloomH);
                    rtB2A=target(bloomW>>1,bloomH>>1); rtB2B=target(bloomW>>1,bloomH>>1);
                    rtB3A=target(bloomW>>2,bloomH>>2); rtB3B=target(bloomW>>2,bloomH>>2);
                    rtB4A=target(bloomW>>3,bloomH>>3); rtB4B=target(bloomW>>3,bloomH>>3);
                    // Verify the actual depth + half-float framebuffer.
                    renderer.setRenderTarget(rtHDR);
                    const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
                    renderer.setRenderTarget(null);
                    if(!complete) {
                        state.usePostProcessing=false;
                        console.warn('HDR depth framebuffer unavailable; using direct rendering.');
                    }
                }
            }
            let _resizeTimer = null;
            let _resizeRaf = null;
            function scheduleResizeSolarTargets() {
                if (_resizeTimer !== null) clearTimeout(_resizeTimer);
                if (_resizeRaf !== null) cancelAnimationFrame(_resizeRaf);
                _resizeTimer = setTimeout(() => {
                    _resizeTimer = null;
                    _resizeRaf = requestAnimationFrame(() => {
                        _resizeRaf = null;
                        resizeSolarTargets();
                    });
                }, 140);
            }
            resizeSolarTargets();
            window.addEventListener('resize', scheduleResizeSolarTargets);
            window.addEventListener('orientationchange', scheduleResizeSolarTargets);
        }

        function createSolarCorona() {
            const mat=createLogDepthShaderMaterial({
                side:THREE.BackSide, transparent:true, depthWrite:false, depthTest:true,
                blending:THREE.AdditiveBlending,
                vertexShader:SOLAR_SHADERS.volumeVertex, fragmentShader:SOLAR_SHADERS.volume,
                uniforms:{
                    uCenter:{value:new THREE.Vector3()}, uAxis:{value:new THREE.Vector3(0,1,0)},
                    uTargetSize:{value:new THREE.Vector2(1,1)}, uCameraForward:{value:new THREE.Vector3()},
                    uRadius:{value:1}, uScale:{value:CONFIG.coronaScale}, uIntensity:{value:CONFIG.coronaIntensity},
                    uTime:{value:0}, uFlowSpeed:{value:CONFIG.coronaFlowSpeed},
                    uNear:{value:camera.near}, uFar:{value:camera.far},
                    uLogDepth:{value:1}, uUseDepth:{value:0}, uDepth:{value:null}
                }
            });
            // The volume is rendered after the scene, while its depth is sampled.
            const volume=new THREE.Mesh(new THREE.SphereGeometry(1,48,32),mat);
            solarOptics.coronaScene.add(volume);
            solarOptics.corona=volume;
            return volume;
        }

        function updateSolarVolume(time, useDepth) {
            const o=solarOptics, volume=o.corona, u=volume.material.uniforms;
            if (typeof o._lastVolTime !== 'number') o._lastVolTime = time;
            const vdt = Math.min(0.1, Math.max(0.0, time - o._lastVolTime));
            o._lastVolTime = time;
            const targetEclipseBlend = state.eclipseAlign ? 1.0 : 0.0;
            if (typeof state._coronaEclipseBlend !== 'number') state._coronaEclipseBlend = targetEclipseBlend;
            state._coronaEclipseBlend += (targetEclipseBlend - state._coronaEclipseBlend) * (1.0 - Math.exp(-vdt * 4.2));
            const eclipseBlocked = !!state._planetBlockedEclipse;
            const totBlend = (state.eclipseAlign && !eclipseBlocked && typeof state._totalityBlend === 'number') ? state._totalityBlend : 0.0;

            bodies.sun.group.getWorldPosition(o.center);
            bodies.sun.group.getWorldScale(o.scale);
            bodies.sun.tiltGroup.updateWorldMatrix(true,false);
            o.axis.set(0,1,0).transformDirection(bodies.sun.tiltGroup.matrixWorld);
            camera.getWorldDirection(o.forward);
            const effScale = Math.min(CONFIG.coronaScale, 3.35);
            // 双态隔离白光日冕：常规全景/近景压至极低 (0.02)，日全食仅作克制 3D 体积底光，由合成管线绘制高精不对称冕流与极羽
            const coronaVisGain = eclipseBlocked ? 0.0 : THREE.MathUtils.lerp(0.02, 0.42, totBlend);
            volume.visible = !eclipseBlocked;
            volume.position.copy(o.center);
            volume.scale.setScalar(o.scale.x*effScale);
            u.uCenter.value.copy(o.center); u.uAxis.value.copy(o.axis);
            u.uCameraForward.value.copy(o.forward);
            u.uRadius.value=o.scale.x; u.uScale.value=effScale;
            u.uIntensity.value=CONFIG.coronaIntensity*coronaVisGain; u.uFlowSpeed.value=CONFIG.coronaFlowSpeed;
            u.uTime.value=time; u.uNear.value=camera.near; u.uFar.value=camera.far;
            u.uLogDepth.value=renderer.capabilities.logarithmicDepthBuffer?1:0;
            u.uUseDepth.value=useDepth?1:0;
            u.uDepth.value=useDepth?rtHDR.depthTexture:null;
            if(useDepth) u.uTargetSize.value.set(o.coronaRT.width,o.coronaRT.height);
            volume.material.depthTest=true;
        }

        function renderSolarMask() {
            const o=solarOptics, saved=o.saved;
            const roots=new Set(PLANET_DATA.filter(d=>d.id!=='sun').map(d=>bodies[d.id].group));
            roots.add(anchorGroup);
            if(cometObj) roots.add(cometObj.group);
            const rings=new Set([bodies.saturn.ringMat,bodies.uranus.uRingMat]);
            const oldBackground=scene.background;
            const oldClear=renderer.getClearColor(new THREE.Color());
            const oldAlpha=renderer.getClearAlpha();
            saved.length=0;
            try {
                scene.background=null;
                scene.traverse(obj => {
                    if(!(obj.isMesh||obj.isPoints||obj.isLine)) return;
                    const original=obj.material;
                    if(!original) return;
                    let parent=obj, isBody=false;
                    while(parent && parent!==scene) {
                        if(roots.has(parent)) { isBody=true; break; }
                        parent=parent.parent;
                    }
                    let replacement=o.hidden;
                    if(obj===bodies.sun.mesh) replacement=o.sunMask;
                    else if(obj.isMesh && isBody && !Array.isArray(original) &&
                            (!original.transparent || rings.has(original))) replacement=o.black;
                    saved.push([obj,original]);
                    obj.material=replacement;
                });
                renderer.setClearColor(0x000000,1);
                renderer.setRenderTarget(o.maskRT);
                renderer.clear();
                renderer.render(scene,camera);
            } finally {
                for(const [obj,mat] of saved) obj.material=mat;
                saved.length=0;
                scene.background=oldBackground;
                renderer.setClearColor(oldClear,oldAlpha);
            }
        }

        function solarFilter(src,dst,mode,dx,dy) {
            const o=solarOptics, u=o.filter.uniforms;
            u.uSource.value=src.texture; u.uExtra.value=o.coronaRT.texture;
            u.uMode.value=mode; u.uThreshold.value=CONFIG.bloomThreshold;
            u.uDirection.value.set(dx,dy);
            renderer.setRenderTarget(dst);
            renderer.clear();
            renderer.render(blurScene,orthoCam);
        }

        function syncSkyRootToCamera() {
            if (!skyRoot || !camera) return;
            // 无穷远相机锁定模式：仅同步平移位置，不跟随相机旋转
            skyRoot.position.copy(camera.position);
            // 将星空球安全保持在当前 camera.near ~ camera.far 区间内，避免远裁剪面截断
            const maxSafeR = Math.max(camera.near * 100, camera.far * 0.80);
            const scale = maxSafeR < SKY_SPHERE_RADIUS ? Math.max(0.05, maxSafeR / SKY_SPHERE_RADIUS) : 1.0;
            if (Math.abs(skyRoot.scale.x - scale) > 1e-4) {
                skyRoot.scale.setScalar(scale);
            }
            skyRoot.updateMatrixWorld();
        }

        function renderSolarOptics(sunUV,sunInFront,time) {
            const o=solarOptics;
            syncSkyRootToCamera();
            updateSolarVolume(time,state.usePostProcessing && !!rtHDR);
            if(!state.usePostProcessing || !rtHDR) {
                renderer.setRenderTarget(null); renderer.clear();
                if (backgroundScene) {
                    renderer.render(backgroundScene,camera);
                    renderer.clearDepth();
                }
                renderer.render(scene,camera);
                renderer.render(o.coronaScene,camera);
                return;
            }
            renderer.setRenderTarget(rtHDR); renderer.clear();
            if (backgroundScene) {
                renderer.render(backgroundScene,camera);
                renderer.clearDepth();
            }
            renderer.render(scene,camera);
            renderer.setRenderTarget(o.coronaRT); renderer.clear();
            renderer.render(o.coronaScene,camera);

            camera.getWorldDirection(o.forward);
            o.sunView.copy(o.center).sub(camera.position);
            const distance=o.sunView.length();
            const facing=Math.max(0,o.forward.dot(o.sunView)/Math.max(distance,0.0001));
            const edgeX=1-THREE.MathUtils.smoothstep(Math.abs(sunUV.x-0.5),0.42,0.68);
            const edgeY=1-THREE.MathUtils.smoothstep(Math.abs(sunUV.y-0.5),0.42,0.68);
            const totRayBlend = (state.eclipseAlign && !state._planetBlockedEclipse && typeof state._totalityBlend === 'number') ? state._totalityBlend : 0.0;
            const raysGate = THREE.MathUtils.lerp(0.0, 0.45, totRayBlend);
            const visibility = (!state._planetBlockedEclipse && sunInFront) ? THREE.MathUtils.smoothstep(facing,0.05,0.35)*edgeX*edgeY*raysGate : 0;
            if(visibility>0.0001) Galactic.maskSafe(renderSolarMask);
            const ru=o.rays.uniforms;
            ru.uMask.value=o.maskRT.texture; ru.uCorona.value=o.coronaRT.texture;
            ru.uDepth.value=rtHDR.depthTexture; ru.uSunScreenPos.value.copy(sunUV);
            ru.uVisibility.value=visibility; ru.uSunRadius.value=o.scale.x;
            ru.uSunViewDepth.value=o.sunView.dot(o.forward);
            ru.uNear.value=camera.near; ru.uFar.value=camera.far;
            ru.uLogDepth.value=renderer.capabilities.logarithmicDepthBuffer?1:0;
            o.quad.material=o.rays;
            renderer.setRenderTarget(o.raysRT); renderer.clear(); renderer.render(blurScene,orthoCam);
            o.quad.material=o.filter;
            solarFilter(rtHDR,o.brightRT,0,0,0);
            solarFilter(o.brightRT,o.streakRT,2,1.0/o.brightRT.width,0);
            const r=Math.min(Math.max(CONFIG.bloomRadius,0.25),1.0);
            solarFilter(o.brightRT,rtB1A,1,1.0*r/rtB1A.width,0);
            solarFilter(rtB1A,rtB1B,1,0,1.0*r/rtB1A.height);
            solarFilter(rtB1B,rtB2A,1,1.0*r/rtB2A.width,0);
            solarFilter(rtB2A,rtB2B,1,0,1.0*r/rtB2A.height);
            solarFilter(rtB2B,rtB3A,1,1.0*r/rtB3A.width,0);
            solarFilter(rtB3A,rtB3B,1,0,1.0*r/rtB3A.height);
            solarFilter(rtB3B,rtB4A,1,1.0*r/rtB4A.width,0);
            solarFilter(rtB4A,rtB4B,1,0,1.0*r/rtB4A.height);
            const u=compositeMat.uniforms;
            u.uScene.value=rtHDR.texture; u.uCorona.value=o.coronaRT.texture; u.uRays.value=o.raysRT.texture;
            u.uB1.value=rtB1B.texture; u.uB2.value=rtB2B.texture; u.uB3.value=rtB3B.texture; u.uB4.value=rtB4B.texture;
            u.uBright.value=o.brightRT.texture; u.uStreak.value=o.streakRT.texture;
            u.uTime.value=time;
            renderer.setRenderTarget(null); renderer.clear(); renderer.render(compositeScene,orthoCam);
        }

        function initRenderer() {
            clock = new THREE.Clock();
            orbit = {
                target: new THREE.Vector3(-1.5, 0.5, 0),
                spherical: new THREE.Spherical(61.5, 1.54, 0.03),
                targetSpherical: new THREE.Spherical(61.5, 1.54, 0.03),
                targetPan: new THREE.Vector3(-1.5, 0.5, 0),
                minDistance: DEFAULT_MIN_DISTANCE,
                isDrag: false, isRight: false, px: 0, py: 0, pinch: 0
            };
            renderer = new THREE.WebGLRenderer({
                antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true
            });
            renderer.setPixelRatio(
                typeof window.__SOLAR_GET_EFFECTIVE_DPR__ === 'function'
                    ? window.__SOLAR_GET_EFFECTIVE_DPR__()
                    : Math.min(window.devicePixelRatio || 1, 1.5)
            );
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.autoClear = false;
            container.appendChild(renderer.domElement);

            scene = new THREE.Scene();
            backgroundScene = new THREE.Scene();
            // Procedural deep-space environment -> PMREM for metallic spacecraft/ISS materials.
            try {
                const envScene = new THREE.Scene();
                const envMat = new THREE.ShaderMaterial({
                    side: THREE.BackSide,
                    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
                    fragmentShader: 'precision highp float; varying vec3 vD; void main(){ float n=0.5+0.5*sin(vD.x*17.0+sin(vD.y*23.0)*2.0)*sin(vD.z*13.0); vec3 c=mix(vec3(0.001,0.002,0.006),vec3(0.018,0.028,0.055),pow(n,5.0)); float neb=pow(max(0.0,1.0-abs(vD.y+0.18)*3.0),5.0); c+=vec3(0.012,0.018,0.035)*neb; gl_FragColor=vec4(c,1.0); }'
                });
                envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), envMat));
                const pmrem = new THREE.PMREMGenerator(renderer);
                pmrem.compileEquirectangularShader();
                const envRT = pmrem.fromScene(envScene, 0.04);
                scene.environment = envRT.texture;
                envMat.dispose(); pmrem.dispose();
            } catch (envError) { console.warn('PMREM environment unavailable:', envError); }
            camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth / window.innerHeight, 0.01, 25000);
            orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            quadGeo = new THREE.PlaneGeometry(2, 2);

            createPostProcessing();
        }

        // ====================================================================
        // 3. 真实星等星空、倾斜银河暗尘带、黄道光与空间微粒
        // ====================================================================
        function createStarfield() {
            // 无穷远背景星空容器：每帧同步 camera.position（仅平移不旋转），最先渲染且不写深度
            if (!backgroundScene) backgroundScene = new THREE.Scene();
            skyRoot = new THREE.Group();
            skyRoot.name = 'infinite-sky-root';
            skyRoot.renderOrder = -1000;
            backgroundScene.add(skyRoot);

            // 1. 电影级高精度银河天球：5层旋转 Domain-Warped FBM 星尘、有机 Great Rift 暗尘埃带、克制暗银灰/暖褐低饱和色调
            const skyMat = createLogDepthShaderMaterial({
                side: THREE.BackSide, depthWrite: false, depthTest: false,
                vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
                fragmentShader: `
                    precision highp float; varying vec3 vDir;
                    ${GLSL_NOISE}

                    // 正交旋转矩阵：每层倍频旋转采样坐标，彻底打破单纯形晶格与规则波点伪影
                    const mat3 SKY_ROT = mat3(
                         0.00,  0.80,  0.60,
                        -0.80,  0.36, -0.48,
                        -0.60, -0.48,  0.64
                    );

                    // 5层旋转分形布朗运动 (FBM)
                    float skyFbm5(vec3 p) {
                        float v = 0.0;
                        float a = 0.5;
                        for (int i = 0; i < 5; i++) {
                            v += a * snoise(p);
                            p = SKY_ROT * (p * 2.02) + vec3(1.7, 9.2, 4.3);
                            a *= 0.5;
                        }
                        return v * 0.5 + 0.5;
                    }

                    // 5层旋转脊状分形 (用于丝状暗尘埃带，无规则网格)
                    float skyRidged5(vec3 p) {
                        float v = 0.0;
                        float a = 0.5;
                        float norm = 0.0;
                        for (int i = 0; i < 5; i++) {
                            float n = 1.0 - abs(snoise(p));
                            v += a * n * n;
                            norm += a;
                            p = SKY_ROT * (p * 2.05) + vec3(3.1, 5.7, 2.3);
                            a *= 0.5;
                        }
                        return v / max(norm, 0.001);
                    }

                    void main(){
                        vec3 d = normalize(vDir);
                        // 极暗中性深空底色（避免偏荧光蓝）
                        vec3 col = vec3(0.000012, 0.000014, 0.000020);

                        // 黄道光 (Zodiacal Light) 极微弱暖灰尘埃光
                        float zod = exp(-abs(d.y) * 7.8);
                        float zodN = 0.72 + 0.28 * skyFbm5(d * 3.8 + vec3(0.6, 1.4, -0.9));
                        col += vec3(0.00026, 0.00022, 0.00017) * zod * zodN;

                        // 构建银河坐标系（倾斜 ~60°）
                        vec3 mwNormal = normalize(vec3(0.45, 0.50, -0.74));
                        vec3 gcDir    = normalize(vec3(-0.62, -0.25, -0.74));
                        gcDir = normalize(gcDir - mwNormal * dot(gcDir, mwNormal));

                        float mwLat = dot(d, mwNormal);

                        // 多层银道面宽度：致密银盘 + 广域星晕 + 银心核球
                        float mwCoreBand = exp(-abs(mwLat) * 9.0);
                        float mwMidBand  = exp(-abs(mwLat) * 4.4);
                        float mwHalo     = exp(-abs(mwLat) * 1.9);
                        float gcDot      = max(0.0, dot(d, gcDir));
                        float bulge      = pow(gcDot, 4.2) * exp(-abs(mwLat) * 4.0) * 1.55;
                        float innerBulge = pow(gcDot, 14.0) * exp(-abs(mwLat) * 8.5) * 1.05;

                        // 双级 Domain Warping + 5层旋转 FBM：自然不规则银河星尘
                        vec3 q = vec3(
                            skyFbm5(d * 3.1 + vec3(1.3, 4.7, 2.9)),
                            skyFbm5(d * 3.1 + vec3(5.7, 2.1, 8.3)),
                            skyFbm5(d * 3.1 + vec3(9.1, 6.4, 1.5))
                        ) - 0.5;
                        vec3 r = vec3(
                            skyFbm5(d * 4.4 + q * 1.35 + vec3(2.4, 7.8, 3.1)),
                            skyFbm5(d * 4.4 + q * 1.35 + vec3(6.2, 1.9, 5.4)),
                            skyFbm5(d * 4.4 + q * 1.35 + vec3(0.8, 4.3, 7.7))
                        ) - 0.5;

                        vec3 pWarped = d + q * 0.24 + r * 0.14;
                        float cloudMacro = skyFbm5(pWarped * 3.6 + vec3(1.4, 2.7, 0.9));
                        float cloudMid   = skyFbm5(SKY_ROT * (pWarped * 7.2) - vec3(3.1, 0.8, 2.2));
                        float cloudFine  = skyFbm5(SKY_ROT * (d * 14.5 + r * 0.45) + vec3(6.2, 1.9, 4.1));
                        float starClouds = mix(0.32, 1.0, cloudMacro) * mix(0.42, 1.0, cloudMid) * mix(0.76, 1.0, cloudFine);

                        // 有机丝状暗尘埃带 (Great Rift & Cygnus Rift)
                        float riftWarp = (skyFbm5(pWarped * 4.8 + vec3(2.3, 4.1, 1.7)) - 0.5) * 0.15;
                        float riftMain = exp(-abs(mwLat + riftWarp) * 18.0);
                        float riftFil  = skyRidged5(SKY_ROT * (pWarped * 6.8) + vec3(7.4, 2.1, 3.8));
                        float darkDust = riftMain * smoothstep(0.28, 0.82, riftFil * 0.62 + cloudMid * 0.38);
                        float obscuration = 1.0 - darkDust * 0.82;

                        // 真实天文摄影极低饱和色调：暗银灰 + 极淡暖褐尘埃 + 隐约深蓝灰晕染
                        vec3 outerArmCol = vec3(0.0028, 0.0030, 0.0036); // 暗银灰
                        vec3 coolHaloCol = vec3(0.0018, 0.0023, 0.0034); // 隐约深蓝灰晕染
                        vec3 warmCoreCol = vec3(0.0050, 0.0041, 0.0032); // 极淡暖褐尘埃
                        vec3 hotCoreCol  = vec3(0.0074, 0.0060, 0.0045); // 克制银金核球

                        vec3 mwCol = mix(coolHaloCol, outerArmCol, smoothstep(0.15, 0.78, cloudMacro));
                        mwCol = mix(mwCol, warmCoreCol, clamp(bulge * 0.55 + cloudMid * 0.28, 0.0, 1.0));
                        mwCol = mix(mwCol, hotCoreCol, clamp(innerBulge * 0.62, 0.0, 1.0));

                        float mwDensity = (mwCoreBand * 1.25 + mwMidBand * 0.56 + mwHalo * 0.20 + bulge + innerBulge);
                        col += mwCol * mwDensity * starClouds * obscuration * 0.19;

                        // 极微弱的暗褐尘埃与深蓝灰弥散雾团（不再使用刺眼纯蓝/亮红斑）
                        float dustWisp = smoothstep(0.62, 0.90, skyFbm5(pWarped * 8.2 + vec3(8.1, 2.3, 5.4))) * mwCoreBand * obscuration;
                        float hazeWisp = smoothstep(0.64, 0.92, skyFbm5(SKY_ROT * (pWarped * 9.5) - vec3(4.2, 7.1, 1.9))) * mwMidBand * obscuration;
                        col += vec3(0.0018, 0.0013, 0.0010) * dustWisp * 0.24;
                        col += vec3(0.0011, 0.0014, 0.0020) * hazeWisp * 0.18;

                        // 大麦哲伦星云 (LMC) 与 小麦哲伦星云 (SMC) — 克制暗银灰远景伴星系
                        vec3 lmcDir = normalize(vec3(0.52, -0.68, 0.51));
                        float lmcDist = length(d - lmcDir);
                        if(lmcDist < 0.22){
                            float lmcShape = exp(-pow(lmcDist / 0.062, 2.0));
                            float lmcTex = 0.50 + 0.55 * skyFbm5(pWarped * 16.0 + vec3(2.1, 5.3, 1.4));
                            col += vec3(0.0085, 0.0088, 0.0102) * lmcShape * lmcTex;
                            col += vec3(0.0042, 0.0030, 0.0028) * exp(-pow(length(d - normalize(lmcDir + vec3(0.015, 0.012, 0.0))) / 0.014, 2.0));
                        }
                        vec3 smcDir = normalize(vec3(0.32, -0.78, 0.54));
                        float smcDist = length(d - smcDir);
                        if(smcDist < 0.12){
                            col += vec3(0.0055, 0.0057, 0.0066) * exp(-pow(smcDist / 0.032, 2.0)) * (0.55 + 0.45 * skyFbm5(pWarped * 19.0));
                        }

                        gl_FragColor = vec4(col, 1.0);
                    }
                `
            });
            const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_SPHERE_RADIUS, 48, 32), skyMat);
            skyMesh.renderOrder = -1000;
            skyMesh.frustumCulled = false;
            skyRoot.add(skyMesh);

            // 2. 3D 远景仙女座大星系 (M31) 与 涡状星系 (M51) — 哈勃实拍级自然柔和尘埃旋臂（告别贴纸感）
            function addDistantSpiralGalaxy(dirVec, size, tiltEuler, coreCol, armCol, dustCol) {
                const gMat = createLogDepthShaderMaterial({
                    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
                    uniforms: {
                        uCoreCol: { value: new THREE.Color(coreCol) },
                        uArmCol:  { value: new THREE.Color(armCol) },
                        uDustCol: { value: new THREE.Color(dustCol) }
                    },
                    vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
                    fragmentShader: `
                        precision highp float; varying vec2 vUv;
                        uniform vec3 uCoreCol; uniform vec3 uArmCol; uniform vec3 uDustCol;
                        ${GLSL_NOISE}
                        void main(){
                            float r = length(vUv);
                            if(r > 1.0) discard;
                            // 轻微自然椭圆畸变与域扭曲，彻底消除生硬数学螺旋线
                            vec2 wp = vUv + (vec2(fbm(vec3(vUv * 4.5, 1.2)), fbm(vec3(vUv * 4.5, 5.7))) - 0.5) * 0.16;
                            float wr = length(wp);
                            float ang = atan(wp.y, wp.x);
                            float logR = log(max(wr, 0.025));

                            // 宽柔交织的多臂结构 + 星云团块 + 丝状暗分子尘埃吸收带
                            float spMain = sin(ang * 2.0 - logR * 4.2) * 0.5 + 0.5;
                            float spSub  = sin(ang * 3.0 - logR * 5.8 + 1.4) * 0.5 + 0.5;
                            float armMix = smoothstep(0.18, 0.90, spMain * 0.72 + spSub * 0.28);

                            float starClumps = fbm6(vec3(wp * 8.5, logR * 1.1));
                            float dustFil    = ridgedFbm(vec3(wp * 10.5, logR * 1.8));
                            float dustLane   = smoothstep(0.45, 0.92, sin(ang * 2.0 - logR * 4.2 - 0.55) * 0.5 + 0.5)
                                             * smoothstep(0.06, 0.30, r) * smoothstep(0.85, 0.25, r) * dustFil;

                            // 真实 de Vaucouleurs 暖金星系核球 + 指数渐隐星盘
                            float edgeFade = smoothstep(1.0, 0.28, r);
                            float bulge    = exp(-pow(r * 6.5, 0.85)) * 1.15 + exp(-r * 22.0) * 0.85;
                            float disk     = exp(-r * 3.8) * (0.24 + 0.76 * armMix) * (0.48 + 0.75 * starClumps) * edgeFade;
                            float h2Knots  = smoothstep(0.70, 0.92, starClumps) * armMix * exp(-r * 3.2) * edgeFade;

                            vec3 armRgb = mix(uArmCol, uDustCol, smoothstep(0.2, 0.8, dustLane) * 0.55);
                            vec3 col = uCoreCol * bulge
                                     + armRgb * disk * (1.0 - dustLane * 0.65)
                                     + vec3(0.42, 0.16, 0.24) * h2Knots * 0.35;

                            // 克制真实的远景表面亮度，自然融入深空背景
                            gl_FragColor = vec4(col * 0.34 * edgeFade, 1.0);
                        }
                    `
                });
                const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), gMat);
                const pos = dirVec.clone().normalize().multiplyScalar(10200);
                mesh.position.copy(pos);
                mesh.lookAt(0, 0, 0);
                mesh.rotateX(tiltEuler[0]);
                mesh.rotateY(tiltEuler[1]);
                mesh.rotateZ(tiltEuler[2]);
                mesh.renderOrder = -999;
                mesh.frustumCulled = false;
                skyRoot.add(mesh);
                galaxyObjects.push(mesh);
            }
            addDistantSpiralGalaxy(new THREE.Vector3(-0.72, 0.42, 0.55), 1180, [1.14, 0.22, -0.45], 0xd9cbb8, 0x7a818c, 0x6b5c4f);
            addDistantSpiralGalaxy(new THREE.Vector3(0.68, 0.52, -0.52), 540, [0.46, -0.35, 0.7], 0xd4c6b4, 0x7e8590, 0x635549);

            // Star profiles are evaluated analytically in the fragment shader.
            // 4. 14,000 颗天文级恒星（60% 沿银河盘面高精度聚集 + 40% 全天球分布 + 真实 B-V 黑体色温 + 30 颗光学十字衍射星芒亮星）
            const mwNormal = new THREE.Vector3(0.45, 0.50, -0.74).normalize();
            const mwU = new THREE.Vector3(-0.62, -0.25, -0.74).normalize();
            mwU.addScaledVector(mwNormal, -mwU.dot(mwNormal)).normalize();
            const mwV = new THREE.Vector3().crossVectors(mwNormal, mwU).normalize();

            const starCount = 14000;
            const positions = new Float32Array(starCount * 3);
            const colors    = new Float32Array(starCount * 3);
            const sizes     = new Float32Array(starCount);
            const spikes    = new Float32Array(starCount);
            const phases    = new Float32Array(starCount);

            const bvPalette = [
                [0.58, 0.76, 1.00], // O/B 蓝白
                [0.86, 0.93, 1.00], // A 冰白
                [1.00, 0.97, 0.90], // F 象牙白
                [1.00, 0.90, 0.72], // G 太阳暖黄
                [1.00, 0.72, 0.44], // K 暖橙
                [1.00, 0.52, 0.32]  // M 红橙
            ];
            const tmpDir = new THREE.Vector3();
            let brightCount = 0;

            for (let i = 0; i < starCount; i++) {
                const inGalacticPlane = i < Math.floor(starCount * 0.62);
                const r = 9300.0;
                if (inGalacticPlane) {
                    // 高斯分布在银道面上下（靠近银心方向密度略高）
                    const g1 = (Math.random() + Math.random() + Math.random() - 1.5) * 0.24;
                    const lat = Math.max(-1.4, Math.min(1.4, g1));
                    let lon = Math.random() * Math.PI * 2.0;
                    // 轻微向银心方向聚集
                    if (Math.random() < 0.35) lon = (Math.random() + Math.random() - 1.0) * 1.15;
                    const cosL = Math.cos(lat);
                    tmpDir.set(0, 0, 0)
                        .addScaledVector(mwU, Math.cos(lon) * cosL)
                        .addScaledVector(mwV, Math.sin(lon) * cosL)
                        .addScaledVector(mwNormal, Math.sin(lat))
                        .normalize();
                } else {
                    const u = Math.random(), v = Math.random();
                    const theta = 2.0 * Math.PI * u, phi = Math.acos(2.0 * v - 1.0);
                    tmpDir.set(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
                }

                positions[i * 3]     = tmpDir.x * r;
                positions[i * 3 + 1] = tmpDir.y * r;
                positions[i * 3 + 2] = tmpDir.z * r;

                const c = bvPalette[Math.floor(Math.pow(Math.random(), 1.18) * bvPalette.length)];
                const magRnd = Math.random();
                let lum, sz, spk = 0.0;

                if (magRnd > 0.9978 && brightCount < 32) {
                    // 最亮的 30 颗一等导航星（带极精致光学十字衍射星芒）
                    brightCount++;
                    lum = 2.2 + Math.random() * 1.6;
                    sz  = 14.0 + Math.random() * 7.0;
                    spk = 1.0;
                } else if (magRnd > 0.982) {
                    lum = 1.35 + Math.random() * 1.45;
                    sz  = 2.8 + Math.random() * 1.6;
                } else {
                    const dimScale = inGalacticPlane ? 0.85 : 1.0;
                    lum = (0.10 + Math.pow(magRnd, 3.6) * 1.05) * dimScale;
                    sz  = 0.95 + Math.pow(magRnd, 2.4) * 1.95;
                }

                colors[i * 3]     = c[0] * lum;
                colors[i * 3 + 1] = c[1] * lum;
                colors[i * 3 + 2] = c[2] * lum;
                sizes[i]  = sz;
                spikes[i] = spk;
                phases[i] = Math.random() * 6.28318;
            }

            const starGeo = new THREE.BufferGeometry();
            starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            starGeo.setAttribute('color',    new THREE.BufferAttribute(colors, 3));
            starGeo.setAttribute('aSize',    new THREE.BufferAttribute(sizes, 1));
            starGeo.setAttribute('aSpike',   new THREE.BufferAttribute(spikes, 1));
            starGeo.setAttribute('aPhase',   new THREE.BufferAttribute(phases, 1));

            const starMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: true,
                uniforms: {
                    uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
                    uTime: { value: 0 },
                    uSizeScale: { value: 1.0 },
                    uAlphaScale: { value: 1.0 }
                },
                vertexShader: [
                    'attribute vec3 color; attribute float aSize; attribute float aSpike; attribute float aPhase;',
                    'varying vec3 vCol; varying float vSpike; varying float vTwinkle;',
                    'uniform float uDpr; uniform float uTime; uniform float uSizeScale;',
                    'void main(){',
                    '    vCol = color;',
                    '    vSpike = aSpike;',
                    '    vTwinkle = 0.94 + 0.06 * sin(uTime * 1.8 + aPhase);',
                    '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                    '    gl_PointSize = aSize * uDpr * uSizeScale * 0.90;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vCol; varying float vSpike; varying float vTwinkle;',
                    'uniform float uAlphaScale;',
                    'void main(){',
                    '    if (uAlphaScale < 0.02) discard;',
                    '    vec2 uv = gl_PointCoord - 0.5;',
                    '    if (vSpike > 0.5) {',
                    '        float r = length(uv);',
                    '        if (r > 0.5) discard;',
                    '        float core = exp(-r * 20.0) * 0.85 + exp(-r * 8.0) * 0.14;',
                    '        float spH  = exp(-abs(uv.y) * 66.0) * exp(-abs(uv.x) * 5.0) * 0.42;',
                    '        float spV  = exp(-abs(uv.x) * 66.0) * exp(-abs(uv.y) * 5.0) * 0.42;',
                    '        float alpha = (core + spH + spV) * smoothstep(0.5, 0.30, r);',
                    '        gl_FragColor = vec4(clamp(vCol * alpha * vTwinkle * uAlphaScale, vec3(0.0), vec3(0.78)), 1.0);',
                    '    } else {',
                    '        float r = length(uv);',
                    '        float a = exp(-r * r * 26.0) * (1.0 - smoothstep(0.32, 0.48, r));',
                    '        if (a < 0.01) discard;',
                    '        gl_FragColor = vec4(clamp(vCol * a * vTwinkle * uAlphaScale * 0.92, vec3(0.0), vec3(0.72)), 1.0);',
                    '    }',
                    '}'
                ].join('\n')
            });
            const starFieldPoints = new THREE.Points(starGeo, starMat);
            starFieldPoints.userData.starMat = starMat;
            starFieldPoints.renderOrder = -998;
            starFieldPoints.frustumCulled = false;
            starFieldPointsRef = starFieldPoints;
            skyRoot.add(starFieldPoints);
            galaxyObjects.push(starFieldPoints);

            // 5. 镜头周围环绕式暗银灰微尘视差粒子 (克制密度、亮度与尺寸，消除“白色下雪感”)
            const dustCount = 340;
            const dSeeds = new Float32Array(dustCount * 3);
            const dSizes = new Float32Array(dustCount);
            const dDummy = new Float32Array(dustCount * 3);
            for (let i = 0; i < dustCount; i++) {
                dSeeds[i * 3]     = Math.random();
                dSeeds[i * 3 + 1] = Math.random();
                dSeeds[i * 3 + 2] = Math.random();
                dSizes[i] = 0.75 + Math.pow(Math.random(), 2.6) * 1.15;
            }
            const dustGeo = new THREE.BufferGeometry();
            dustGeo.setAttribute('position', new THREE.BufferAttribute(dDummy, 3));
            dustGeo.setAttribute('aSeed',    new THREE.BufferAttribute(dSeeds, 3));
            dustGeo.setAttribute('aSize',    new THREE.BufferAttribute(dSizes, 1));

            cosmicDustMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
                uniforms: {
                    uCamPos: { value: new THREE.Vector3() },
                    uTime:   { value: 0 },
                    uBox:    { value: 36.0 },
                    uDpr:    { value: Math.min(window.devicePixelRatio || 1, 2) },
                    uSizeScale:  { value: 1.0 },
                    uAlphaScale: { value: 1.0 }
                },
                vertexShader: `
                    attribute vec3 aSeed; attribute float aSize;
                    uniform vec3 uCamPos; uniform float uTime; uniform float uBox; uniform float uDpr;
                    uniform float uSizeScale; uniform float uAlphaScale;
                    varying float vAlpha; varying vec3 vTint;
                    void main(){
                        // 粒子在镜头周围 uBox 立方体内无缝循环包裹，形成极强空间视差
                        vec3 drift = vec3(
                            sin(uTime * 0.07 + aSeed.y * 12.0),
                            cos(uTime * 0.05 + aSeed.z * 11.0),
                            sin(uTime * 0.06 + aSeed.x * 13.0)
                        ) * 0.35;
                        vec3 worldBase = aSeed * uBox + drift;
                        vec3 rel = mod(worldBase - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
                        vec3 wPos = uCamPos + rel;

                        float dist = length(rel);
                        // 近镜头 4.5u 内完全淡出防“下雪感”，外边界柔和淡出防跳变
                        float nearFade = smoothstep(4.5, 11.0, dist);
                        float farFade  = 1.0 - smoothstep(uBox * 0.30, uBox * 0.48, dist);

                        // 克制的前向散射暗银灰星尘
                        vec3 toSun = normalize(-wPos);
                        vec3 toCam = normalize(uCamPos - wPos);
                        float fwdScatter = pow(max(0.0, dot(-toSun, toCam)), 3.6);
                        float sunAtten = clamp(48.0 / (length(wPos) + 24.0), 0.18, 0.90);

                        vAlpha = nearFade * farFade * (0.025 + 0.065 * fwdScatter) * sunAtten * uAlphaScale;
                        vTint  = mix(vec3(0.30, 0.32, 0.36), vec3(0.42, 0.43, 0.45), 0.35 + 0.65 * fwdScatter);

                        vec4 mv = viewMatrix * vec4(wPos, 1.0);
                        gl_Position = projectionMatrix * mv;
                        gl_PointSize = clamp(aSize * uDpr * uSizeScale * (6.8 / max(4.0, -mv.z)), 0.35, 1.35);
                    }
                `,
                fragmentShader: `
                    precision highp float; varying float vAlpha; varying vec3 vTint;
                    void main(){
                        float d = length(gl_PointCoord - 0.5);
                        if(d > 0.5) discard;
                        float soft = pow(1.0 - d * 2.0, 2.2);
                        gl_FragColor = vec4(vTint * vAlpha * soft, 1.0);
                    }
                `
            });
            cosmicDust = new THREE.Points(dustGeo, cosmicDustMat);
            cosmicDust.frustumCulled = false;
            scene.add(cosmicDust);
        }

        // ====================================================================
        // 4. 太阳光球层（NASA SDO 304Å 极紫外烈焰）+ 色球火羽薄壳 + 立体日珥 + 双态日冕
        // ====================================================================
        function createSunProminences(tiltGroup) {
            // 10 个轻量弯曲立体火焰日珥 / 磁环拱门（赤道与中低纬随机分布，低分段保证 50+ FPS）
            const promMat = createLogDepthShaderMaterial({
                uniforms: { uTime: { value: 0 } },
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                vertexShader: `
                    attribute float aSeed;
                    varying vec2 vUv;
                    varying float vSeed;
                    uniform float uTime;
                    void main() {
                        vUv = uv;
                        vSeed = aSeed;
                        // 缓慢磁弧涌动起伏（保持根部紧贴光球）
                        float archEnv = sin(uv.x * 3.14159265);
                        float pulse = sin(uTime * 0.9 + aSeed * 19.3 + uv.x * 4.5) * 0.018
                                    + sin(uTime * 1.7 - aSeed * 11.7 + uv.y * 5.0) * 0.008;
                        vec3 p = position + normal * (pulse * archEnv * uv.y);
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                    }
                `,
                fragmentShader: `
                    precision highp float;
                    varying vec2 vUv;
                    varying float vSeed;
                    uniform float uTime;
                    float h21(vec2 p) {
                        p = fract(p * vec2(123.34, 456.21));
                        p += dot(p, p + 45.32);
                        return fract(p.x * p.y);
                    }
                    float n2(vec2 p) {
                        vec2 i = floor(p), f = fract(p);
                        f = f * f * (3.0 - 2.0 * f);
                        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
                                   mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
                    }
                    void main() {
                        // 沿着拱门弧度流动的细丝火羽
                        float t = uTime * 0.32 + vSeed * 17.0;
                        float s1 = n2(vec2(vUv.x * 11.0 - t * 0.65, vUv.y * 8.5 + vSeed * 5.1));
                        float s2 = n2(vec2(vUv.x * 26.0 + t * 0.45, vUv.y * 16.0 - t * 0.30));
                        float s3 = 1.0 - abs(n2(vec2(vUv.x * 42.0 - t * 0.35, vUv.y * 22.0 + t * 0.25)) * 2.0 - 1.0);
                        float filament = s1 * 0.38 + s2 * 0.34 + s3 * 0.28;

                        // 全边缘高斯羽化衰减，消除硬纸片锯齿轮廓
                        float archX = sin(vUv.x * 3.14159265);
                        float archCurve = pow(max(archX, 0.0), 1.85);
                        float centerV = 0.34 + 0.28 * archX;
                        float ridge = exp(-pow((vUv.y - centerV) / (0.20 + 0.10 * filament), 2.0));
                        float baseFade = smoothstep(0.0, 0.28, vUv.y);
                        float topFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.1);
                        float wispMask = smoothstep(0.30, 0.88, filament);
                        float alpha = archCurve * ridge * baseFade * topFade * wispMask * 0.56;
                        if (alpha < 0.002) discard;

                        // 高透明暗橙红细丝火羽
                        vec3 baseFire = vec3(0.58, 0.11, 0.009);
                        vec3 tipFire  = vec3(0.95, 0.30, 0.032);
                        vec3 col = mix(baseFire, tipFire, smoothstep(0.40, 0.94, filament + vUv.y * 0.18));
                        gl_FragColor = vec4(col * alpha * 0.58, alpha);
                    }
                `
            });

            const promGroup = new THREE.Group();
            const segU = 20, segV = 6;

            function buildArchGeo(spanAngle, peakHeight, widthOffset, seed) {
                const positions = [];
                const uvs = [];
                const seeds = [];
                const indices = [];
                for (let iv = 0; iv <= segV; iv++) {
                    const v = iv / segV;
                    for (let iu = 0; iu <= segU; iu++) {
                        const u = iu / segU;
                        const ang = (u - 0.5) * spanAngle;
                        const arch = Math.sin(u * Math.PI);
                        const r = 0.992 + v * (0.04 + peakHeight * arch);
                        const x = Math.sin(ang) * r;
                        const y = Math.cos(ang) * r;
                        // 微微 S 形扭曲增加立体磁环感
                        const z = Math.sin(u * Math.PI * 2.0 + seed * 6.28) * widthOffset * v;
                        positions.push(x, y, z);
                        uvs.push(u, v);
                        seeds.push(seed);
                    }
                }
                const stride = segU + 1;
                for (let iv = 0; iv < segV; iv++) {
                    for (let iu = 0; iu < segU; iu++) {
                        const a = iv * stride + iu;
                        const b = a + 1;
                        const c = a + stride;
                        const d = c + 1;
                        indices.push(a, c, b, b, c, d);
                    }
                }
                const geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
                geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
                geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
                geo.setIndex(indices);
                geo.computeVertexNormals();
                return geo;
            }

            // 仅在 3 个非对称局部方位布置柔边低密度火羽日珥，彻底消除整圈均匀毛刺感
            const promSpecs = [
                { lon: 0.42,  latDeg:  24.0, span: 0.24, height: 0.145, twist: 0.032, tiltY:  0.32, seed: 0.17 },
                { lon: 3.68,  latDeg: -26.0, span: 0.20, height: 0.125, twist: 0.026, tiltY: -0.28, seed: 0.53 },
                { lon: 5.12,  latDeg: -14.0, span: 0.16, height: 0.095, twist: 0.020, tiltY:  0.22, seed: 0.89 }
            ];
            for (let i = 0; i < promSpecs.length; i++) {
                const s = promSpecs[i];
                const archGeo = buildArchGeo(s.span, s.height, s.twist, s.seed);
                const archMesh = new THREE.Mesh(archGeo, promMat);
                const holder = new THREE.Group();
                holder.rotation.y = s.lon;
                holder.rotation.z = THREE.MathUtils.degToRad(s.latDeg);
                archMesh.rotation.y = s.tiltY;
                holder.add(archMesh);
                promGroup.add(holder);
            }
            tiltGroup.add(promGroup);
            return { group: promGroup, mat: promMat };
        }

        function createSun(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const sunTex = new THREE.TextureLoader().load('./assets/textures/sun_2k.jpg');
            sunTex.encoding = THREE.sRGBEncoding;
            sunTex.wrapS = THREE.RepeatWrapping;
            sunTex.wrapT = THREE.ClampToEdgeWrapping;
            applySafeAnisotropy(sunTex);
            const sunMat = new THREE.MeshBasicMaterial({
                map: sunTex, color: 0xffffff, transparent: false, depthWrite: true, depthTest: true
            });
            let sunBrightness = CONFIG.sunBrightness;
            const sunTimeUniform = { value: 0 };
            const sunGainUniform = { value: THREE.MathUtils.clamp(sunBrightness / 4.2, 0.82, 1.08) };
            const sunEclipsePhotoUniform = { value: 0.0 };
            sunMat.uniforms = { uSunBrightness: {}, uSunTime: sunTimeUniform, uSunGain: sunGainUniform, uEclipsePhotoMode: sunEclipsePhotoUniform };
            Object.defineProperty(sunMat.uniforms.uSunBrightness, 'value', {
                get: () => sunBrightness,
                set: value => {
                    sunBrightness = value;
                    sunGainUniform.value = THREE.MathUtils.clamp(value / 4.2, 0.82, 1.08);
                }
            });
            sunMat.onBeforeCompile = shader => {
                shader.uniforms.uSunTime = sunTimeUniform;
                shader.uniforms.uSunGain = sunGainUniform;
                shader.uniforms.uEclipsePhotoMode = sunEclipsePhotoUniform;
                shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', [
                        '#include <common>',
                        'varying vec3 vSunLimbN;',
                        'varying vec3 vSunLimbV;',
                        'varying vec3 vSunLocalPos;'
                    ].join('\n'))
                    .replace('#include <project_vertex>', [
                        '#include <project_vertex>',
                        'vSunLimbN = normalize(normalMatrix * normal);',
                        'vSunLimbV = normalize(-mvPosition.xyz);',
                        'vSunLocalPos = normalize(position);'
                    ].join('\n'));
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', [
                        '#include <common>',
                        'varying vec3 vSunLimbN;',
                        'varying vec3 vSunLimbV;',
                        'varying vec3 vSunLocalPos;',
                        'uniform float uSunTime;',
                        'uniform float uSunGain;',
                        'uniform float uEclipsePhotoMode;',
                        GLSL_NOISE
                    ].join('\n'))
                    .replace('#include <dithering_fragment>', [
                        'float sunTexLum = clamp(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);',
                        'float st = uSunTime * 0.042;',
                        'vec3 sp = vSunLocalPos * 4.5;',
                        'vec3 sWarp = vec3(',
                        '    snoise(sp * 0.9 + vec3(st, -st * 0.6, 0.0)),',
                        '    snoise(sp * 0.9 + vec3(3.1, st * 0.7, -st)),',
                        '    snoise(sp * 0.9 + vec3(-2.4, 1.7, st * 0.8))',
                        ');',
                        'vec3 pFlow = vSunLocalPos + sWarp * 0.085;',
                        'float conv = fbm(pFlow * 6.8 + vec3(st * 0.8, 0.0, -st * 0.5));',
                        'float gran1 = snoise(pFlow * 30.0 + vec3(-st * 1.4, st * 1.1, 0.0)) * 0.5 + 0.5;',
                        'float gran2 = snoise(pFlow * 60.0 + vec3(st * 2.1, -st * 1.6, st * 0.9)) * 0.5 + 0.5;',
                        'float granFine = gran1 * 0.60 + gran2 * 0.40;',
                        'float filament = ridgedFbm(pFlow * 11.5 + vec3(0.0, -st * 0.9, st * 0.7));',
                        'float baseHeat = pow(max(sunTexLum, 0.0), 0.92);',
                        'float heat = clamp(baseHeat * 0.62 + 0.28 + (conv - 0.5) * 0.34 + (granFine - 0.5) * 0.38 + (filament - 0.5) * 0.18, 0.0, 1.0);',
                        'heat = smoothstep(0.05, 0.96, heat);',
                        'vec3 cSpot = vec3(0.32, 0.05, 0.01);',
                        'vec3 cMid  = vec3(1.00, 0.52, 0.10);',
                        'vec3 cHot  = vec3(1.16, 0.98, 0.68);',
                        'vec3 bbCol = mix(cSpot, cMid, smoothstep(0.04, 0.45, heat));',
                        'bbCol = mix(bbCol, cHot, smoothstep(0.42, 0.88, heat));',
                        'bbCol += vec3(0.06, 0.07, 0.08) * smoothstep(0.84, 1.0, heat);',
                        'float ndv = clamp(dot(normalize(vSunLimbN), normalize(vSunLimbV)), 0.0, 1.0);',
                        'float limb = pow(max(ndv, 0.0001), 0.65);',
                        'vec3 limbTint = mix(vec3(0.58, 0.14, 0.03), vec3(1.04, 1.00, 0.92), limb);',
                        'float softRim = pow(1.0 - ndv, 3.4);',
                        'vec3 normalSunCol = min(mix(bbCol * limbTint, vec3(1.08, 0.44, 0.08), softRim * 0.26) * uSunGain, vec3(1.28, 1.08, 0.76));',
                        'float photoLimb = pow(max(ndv, 0.0001), 0.56);',
                        'float photoVar = 0.78 + 0.22 * (baseHeat * 0.50 + granFine * 0.50);',
                        'vec3 photoCenter = vec3(1.00, 0.94, 0.80);',
                        'vec3 photoEdge   = vec3(0.76, 0.62, 0.42);',
                        'vec3 photoSunCol = min(mix(photoEdge, photoCenter, photoLimb) * photoVar, vec3(1.02, 0.96, 0.84));',
                        'gl_FragColor.rgb = mix(normalSunCol, photoSunCol, uEclipsePhotoMode);',
                        '#include <dithering_fragment>'
                    ].join('\n'));
            };
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 54), sunMat);
            tilt.add(mesh);

            // 薄层色球层柔光壳（Chromosphere Rim）：消除硬边，中心透明、外轮廓炽热橙金柔光
            const chromoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, depthTest: true,
                blending: THREE.AdditiveBlending, side: THREE.BackSide,
                uniforms: { uTime: sunTimeUniform },
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'void main() {',
                    '    vL = normalize(position);',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'uniform float uTime;',
                    'uniform float uFade;',
                    'uniform float uEclipseBlend;',
                    'uniform float uEclipsePhotoMode;',
                    'void main() {',
                    '    vec3 N = -normalize(vN);',
                    '    vec3 V = normalize(cameraPosition - vW);',
                    '    float mu = clamp(dot(N, V), 0.0, 1.0);',
                    '    float rim = pow(smoothstep(0.0, 0.215, mu), 1.85);',
                    '    float flick = 0.97 + 0.03 * sin(vL.x * 38.0 + uTime * 0.9) * cos(vL.y * 42.0 - uTime * 0.7);',
                    '    vec3 cEdge = mix(vec3(1.00, 0.24, 0.03), vec3(1.18, 0.68, 0.18), smoothstep(0.03, 0.20, mu));',
                    '    vec3 cBridge = mix(cEdge, vec3(1.00, 0.90, 0.72), smoothstep(0.0, 0.65, uEclipseBlend));',
                    '    vec3 cPhoto = mix(cBridge, vec3(0.96, 0.97, 1.00), uEclipsePhotoMode);',
                    '    float photoDim = mix(1.0, 0.10, uEclipsePhotoMode);',
                    '    gl_FragColor = vec4(cPhoto * rim * flick * 0.90 * uFade * photoDim, 1.0);',
                    '}'
                ].join('\n')
            });
            chromoMat.uniforms.uFade = { value: 1.0 };
            chromoMat.uniforms.uEclipseBlend = { value: 0.0 };
            chromoMat.uniforms.uEclipsePhotoMode = sunEclipsePhotoUniform;
            const chromosphere = new THREE.Mesh(new THREE.SphereGeometry(1.024, 64, 48), chromoMat);
            tilt.add(chromosphere);

            const glowCanvas = document.createElement('canvas');
            glowCanvas.width = glowCanvas.height = 512;
            const glowCtx = glowCanvas.getContext('2d');
            const glowGradient = glowCtx.createRadialGradient(256, 256, 0, 256, 256, 256);
            glowGradient.addColorStop(0.00, 'rgba(255,248,225,0.92)');
            glowGradient.addColorStop(0.42, 'rgba(255,236,188,0.88)');
            glowGradient.addColorStop(0.49, 'rgba(255,190,95,0.50)');
            glowGradient.addColorStop(0.58, 'rgba(255,135,45,0.20)');
            glowGradient.addColorStop(0.70, 'rgba(255,105,28,0.055)');
            glowGradient.addColorStop(0.80, 'rgba(255,95,20,0.012)');
            glowGradient.addColorStop(0.86, 'rgba(255,90,18,0.0)');
            glowGradient.addColorStop(1.00, 'rgba(255,90,18,0.0)');
            glowCtx.fillStyle = glowGradient;
            glowCtx.fillRect(0, 0, 512, 512);
            const glowTex = new THREE.CanvasTexture(glowCanvas);
            const glow = new THREE.Sprite(new THREE.SpriteMaterial({
                map: glowTex, color: 0xffffff, transparent: true,
                blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
            }));
            glow.scale.set(3.35, 3.35, 1);
            tilt.add(glow);

            // 缓慢旋转的径向日冕流光晕（干净炽白金内核 -> 淡橙指数衰减 -> 0.85–1.0 彻底归零）
            const coronaHaloMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, depthTest: true,
                blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
                uniforms: { uTime: sunTimeUniform },
                vertexShader: [
                    'varying vec2 vUv;',
                    'void main() {',
                    '    vUv = uv;',
                    '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec2 vUv;',
                    'uniform float uTime;',
                    'uniform float uFade;',
                    'uniform float uEclipseBlend;',
                    'uniform float uEclipsePhotoMode;',
                    'void main() {',
                    '    vec2 p = (vUv - 0.5) * 2.0;',
                    '    float r = length(p);',
                    '    if (r > 0.96) discard;',
                    '    float ang = atan(p.y, p.x);',
                    '    float d = max(r - 0.44, 0.0);',
                    '    float innerExp = exp(-d * 13.5);',
                    '    float outerExp = exp(-d * 8.2);',
                    '    float s1 = sin(ang * 9.0 + uTime * 0.05) * 0.5 + 0.5;',
                    '    float s2 = sin(ang * 17.0 - uTime * 0.035 + 1.7) * 0.5 + 0.5;',
                    '    float s3 = cos(ang * 29.0 + uTime * 0.025 - 0.8) * 0.5 + 0.5;',
                    '    float rays = pow(s1 * 0.45 + s2 * 0.35 + s3 * 0.20, 1.15);',
                    '    float innerFade = smoothstep(0.38, 0.46, r);',
                    '    float edgeCut = mix(1.0 - smoothstep(0.68, 0.88, r), 1.0 - smoothstep(0.52, 0.68, r), uEclipsePhotoMode);',
                    '    vec3 warmHalo = mix(vec3(1.06, 0.96, 0.78), vec3(0.92, 0.68, 0.42), smoothstep(0.45, 0.76, r));',
                    '    vec3 haloCol = mix(warmHalo, vec3(1.00, 0.90, 0.72), smoothstep(0.0, 0.65, uEclipseBlend));',
                    '    vec3 photoHalo = mix(vec3(0.96, 0.98, 1.00), vec3(0.88, 0.92, 0.98), smoothstep(0.45, 0.72, r));',
                    '    haloCol = mix(haloCol, photoHalo, uEclipsePhotoMode);',
                    '    float photoDim = mix(1.0, 0.10, uEclipsePhotoMode);',
                    '    float photoFall = mix(innerExp * 0.32 + outerExp * (0.10 + rays * 0.07), exp(-d * 17.5) * 0.38, uEclipsePhotoMode);',
                    '    float alpha = photoFall * innerFade * edgeCut * uFade * photoDim;',
                    '    gl_FragColor = vec4(haloCol * alpha, 1.0);',
                    '}'
                ].join('\n')
            });
            coronaHaloMat.uniforms.uFade = { value: 1.0 };
            coronaHaloMat.uniforms.uEclipseBlend = { value: 0.0 };
            coronaHaloMat.uniforms.uEclipsePhotoMode = sunEclipsePhotoUniform;
            const coronaHalo = new THREE.Mesh(new THREE.PlaneGeometry(3.25, 3.25), coronaHaloMat);
            group.add(coronaHalo);

            // 电影级宽银幕变形镜头水平拉丝微光（Anamorphic Lens Streak，克制衰减）
            const anamorphicStreakMat = new THREE.ShaderMaterial({
                transparent: true,
                depthWrite: false,
                depthTest: true,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
                uniforms: {
                    uVisibility: { value: 0.0 },
                    uStrength: { value: 1.0 }
                },
                vertexShader: [
                    'varying vec2 vUv;',
                    'void main() {',
                    '    vUv = uv;',
                    '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec2 vUv;',
                    'uniform float uVisibility;',
                    'uniform float uStrength;',
                    'void main() {',
                    '    vec2 p = (vUv - 0.5) * 2.0;',
                    '    float ax = abs(p.x);',
                    '    float ay = abs(p.y);',
                    '    if (ax > 0.99 || ay > 0.99) discard;',
                    '    float coreY = exp(-p.y * p.y * 55.0);',
                    '    float midY = exp(-p.y * p.y * 14.0);',
                    '    float coreX = exp(-p.x * p.x * 18.0);',
                    '    float wideX = exp(-p.x * p.x * 6.5);',
                    '    float edgeFade = pow(clamp(1.0 - ax, 0.0, 1.0), 2.8);',
                    '    float yFade = pow(clamp(1.0 - ay, 0.0, 1.0), 1.8);',
                    '    float streak = (coreY * (0.58 * coreX + 0.42 * wideX) + midY * 0.24 * coreX) * edgeFade * yFade;',
                    '    vec3 centerWarm = vec3(0.96, 0.92, 0.85);',
                    '    vec3 wingSilver = vec3(0.72, 0.77, 0.84);',
                    '    vec3 tint = mix(centerWarm, wingSilver, smoothstep(0.06, 0.52, ax));',
                    '    float peak = clamp(streak * 0.095 * uStrength * uVisibility, 0.0, 0.105);',
                    '    gl_FragColor = vec4(tint * peak, 1.0);',
                    '}'
                ].join('\n')
            });
            const anamorphicStreak = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), anamorphicStreakMat);
            anamorphicStreak.renderOrder = 20;
            anamorphicStreak.frustumCulled = false;
            group.add(anamorphicStreak);

            const coronaVolume = createSolarCorona();

            scene.add(group);
            bodies.sun = { data, group, tiltGroup: tilt, mesh, mat: sunMat, chromosphere, glow, coronaHalo, anamorphicStreak, coronaVolume, radius: data.cinRad };
        }

        // ====================================================================
        // 5. 八大行星与主要卫星物理写实材质（PBR 光度模型 + 高精微法线 + 真实大气）
        // ====================================================================

        // 5.1 水星：MESSENGER 真实石墨灰岩质 + 多层碗状陨石坑与辐射溅射纹 + Lommel-Seeliger/Oren-Nayar 真空岩石光照
        function createMercury(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const mat = createLogDepthShaderMaterial({
                uniforms: { uAlbedo: { value: CONFIG.planetAlbedo } },
                vertexShader: `
                    varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    varying vec3 vWT; varying vec3 vWB;
                    void main(){
                        vL = normalize(position);
                        vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(up, vL));
                        vec3 lB = cross(vL, lT);
                        mat3 m3 = mat3(modelMatrix);
                        vN  = normalize(m3 * normal);
                        vWT = normalize(m3 * lT);
                        vWB = normalize(m3 * lB);
                        vec4 w = modelMatrix * vec4(position, 1.0);
                        vW = w.xyz;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: `
                    precision highp float;
                    varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    varying vec3 vWT; varying vec3 vWB;
                    uniform float uAlbedo;
                    ${GLSL_NOISE}
                    float mercuryHeight(vec3 p){
                        float craters = multiCraterField(p);
                        // 卡洛里斯盆地 (Caloris-like) 巨型平滑撞击盆地
                        float caloris = smoothstep(0.45, 0.12, length(p - normalize(vec3(0.65, 0.35, 0.67))));
                        float macro   = (fbm(p * 4.2) - 0.5) * 0.28;
                        float grain   = (snoise(p * 42.0) * 0.5 + snoise(p * 88.0) * 0.25) * 0.045;
                        return 0.5 + craters * (1.0 - caloris * 0.65) + macro + grain - caloris * 0.22;
                    }
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(up, vL)), lB = cross(vL, lT);
                        float eps = 0.0045;
                        float h0 = mercuryHeight(vL);
                        float hx = mercuryHeight(normalize(vL + lT * eps));
                        float hy = mercuryHeight(normalize(vL + lB * eps));
                        vec3 bumpN = normalize(N + (normalize(vWT) * (h0 - hx) + normalize(vWB) * (h0 - hy)) * 12.5);

                        // MESSENGER 真实暗石墨灰/微暖硅酸盐矿床 + 高频岩石颗粒 + 新鲜撞击坑亮白溅射纹
                        float plains = smoothstep(0.32, 0.72, fbm6(vL * 3.4 + vec3(1.4, 2.2, 0.8)));
                        float micro  = fbm(vL * 28.0);
                        float freshW = worley(vL * 6.3 + vec3(4.2, -1.7, 3.5));
                        float rays   = smoothstep(0.38, 0.06, freshW) * smoothstep(0.35, 0.85, ridgedFbm(vL * 19.0));

                        vec3 charcoal = vec3(0.085, 0.082, 0.080);
                        vec3 regolith = vec3(0.24, 0.225, 0.205);
                        vec3 warmTint = vec3(0.28, 0.24, 0.19);
                        vec3 col = mix(charcoal, regolith, clamp(plains * 0.62 + (h0 - 0.35) * 0.52, 0.0, 1.0));
                        col = mix(col, warmTint, smoothstep(0.58, 0.85, fbm(vL * 2.1 + 3.7)) * 0.35);
                        col *= (0.82 + 0.36 * micro);
                        col += vec3(0.18, 0.175, 0.165) * rays * 0.75;

                        float ndl = dot(bumpN, L);
                        float ndv = dot(N, V);
                        // 混合 Lommel-Seeliger + Oren-Nayar，还原无大气月壤高对比硬朗质感
                        float photo = mix(orenNayar(bumpN, L, V, 0.96), lommelSeeliger(ndl, ndv), 0.52);
                        float shadowCut = smoothstep(-0.015, 0.055, dot(N, L));
                        gl_FragColor = vec4(col * photo * shadowCut * 1.95 * uAlbedo, 1.0);
                    }
                `
            });
            const mercuryBodyMat = makePlanetMaterial('mercury', true, mat);
            if (mercuryBodyMat.map) applySafeAnisotropy(mercuryBodyMat.map);
            mercuryBodyMat.envMap = null;
            mercuryBodyMat.envMapIntensity = 0;
            mercuryBodyMat.roughness = 0.96;
            mercuryBodyMat.metalness = 0.0;
            mercuryBodyMat.bumpScale = 0.018;
            mercuryBodyMat.color.setHex(0xc8c4be);
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 54), mercuryBodyMat);
            tilt.add(mesh);
            scene.add(group);
            bodies.mercury = { data, group, tiltGroup: tilt, mesh, mat, bodyMat: mercuryBodyMat, radius: data.cinRad };
        }

        // 5.2 金星：真实可见光奶油白硫酸云带（防摩尔纹）+ 立体宽晨昏线 + 连续米氏柔光
        function createVenus(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const mat = createLogDepthShaderMaterial({
                toneMapped: true,
                uniforms: { uTime: { value: 0 }, uAlbedo: { value: CONFIG.planetAlbedo } },
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vL = normalize(position);',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'uniform float uTime;',
                    'uniform float uAlbedo;',
                    GLSL_NOISE,
                    'void main(){',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float ndl = dot(N, L);',
                    '    float ndv = clamp(dot(N, V), 0.0, 1.0);',
                    '    float lat = vL.y;',
                    '    float lon = atan(vL.z, vL.x) - uTime * 0.045;',
                    '    // 掠射角抗摩尔纹衰减：避免边缘高频云纹混叠',
                    '    float aaMask = smoothstep(0.06, 0.34, ndv);',
                    '    vec3 w1 = vec3(',
                    '        fbm(vec3(cos(lon) * 1.6, lat * 2.6, sin(lon) * 1.6)),',
                    '        fbm(vec3(cos(lon) * 1.6 + 4.1, lat * 2.6, sin(lon) * 1.6)),',
                    '        0.0',
                    '    ) - 0.5;',
                    '    // 严格周期闭合的无接缝 3D 球面采样（chevLon 仅取整数倍，根治 ±π 竖向接缝）',
                    '    float chevLon = lon + pow(abs(lat), 1.28) * 2.45 + w1.x * 0.72;',
                    '    float yMacro  = fbm(vec3(cos(chevLon) * 1.85, lat * 3.4 + w1.y * 0.28, sin(chevLon) * 1.85));',
                    '    float streaks = fbm(vec3(cos(chevLon * 2.0) * 2.1, lat * 5.0, sin(chevLon * 2.0) * 2.1));',
                    '    float band    = sin(lat * 6.5 + w1.y * 1.6) * 0.5 + 0.5;',
                    '    float polarHood = smoothstep(0.56, 0.94, abs(lat));',
                    '    // 锁定低饱和奶油白 (#e6e0ce) 与淡灰褐/浅赭灰 (#a89c84)，温和提升约 18% 结构对比',
                    '    vec3 ochreBand = vec3(0.42, 0.37, 0.29);',
                    '    vec3 midBeige  = vec3(0.66, 0.61, 0.52);',
                    '    vec3 creamTop  = vec3(0.90, 0.88, 0.81);',
                    '    float macroMix = smoothstep(0.28, 0.72, yMacro * 0.64 + band * 0.36);',
                    '    vec3 baseCol = mix(ochreBand, midBeige, macroMix);',
                    '    float detailAmt = mix(0.14, 0.50, aaMask);',
                    '    vec3 col = mix(baseCol, creamTop, smoothstep(0.36, 0.76, streaks) * detailAmt + polarHood * 0.38);',
                    '    // 立体宽晨昏线（wrap 0.22）+ 柔和满相位临边昏暗（中心到边缘自然弧度）',
                    '    float wrapNdl = clamp((ndl + 0.22) / 1.22, 0.0, 1.0);',
                    '    float diffuse = pow(wrapNdl, 1.28) * smoothstep(-0.24, 0.34, ndl);',
                    '    float limbDark = mix(0.68, 1.04, pow(max(ndv, 0.001), 0.45));',
                    '    vec3 lit = col * diffuse * limbDark * 1.12 * uAlbedo;',
                    '    lit = lit / (vec3(1.0) + lit * 0.24);',
                    '    // 夜侧极微弱暗暖灰/暗金暮光（约 0.03–0.05，杜绝死黑断崖与平光白片）',
                    '    float nightMask = 1.0 - smoothstep(-0.24, 0.14, ndl);',
                    '    vec3 nightGlow = vec3(0.042, 0.036, 0.028) * (0.45 + 0.55 * pow(1.0 - ndv, 2.0)) * nightMask;',
                    '    gl_FragColor = vec4(clamp(lit + nightGlow, vec3(0.0), vec3(0.88)), 1.0);',
                    '}'
                ].join('\n')
            });
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 76, 56), mat);
            tilt.add(mesh);

            // 连续米氏散射淡奶油金/暖白薄辉光（AdditiveBlending BackSide：外缘自然归零、无暗褐硬描边）
            const vAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: true,
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float edgeFade = pow(clamp(dot(-N, V), 0.0, 1.0), 3.8);',
                    '    float sunWrap = smoothstep(-0.26, 0.44, dot(N, L));',
                    '    float mieFwd = 0.72 + 0.28 * pow(max(0.0, dot(-L, V)), 2.4);',
                    '    vec3 glowCol = mix(vec3(0.76, 0.68, 0.54), vec3(0.92, 0.88, 0.78), sunWrap);',
                    '    vec3 col = clamp(glowCol * edgeFade * sunWrap * mieFwd * 0.30, vec3(0.0), vec3(0.34));',
                    '    gl_FragColor = vec4(col, 1.0);',
                    '}'
                ].join('\n')
            });
            tilt.add(new THREE.Mesh(new THREE.SphereGeometry(1.045, 56, 40), vAtmoMat));

            scene.add(group);
            bodies.venus = { data, group, tiltGroup: tilt, mesh, mat, bodyMat: mat, radius: data.cinRad };
        }


        const EMBEDDED_EARTH_TEXTURES = {"day":"./assets/textures/01_day.webp","night":"./assets/textures/02_night.webp","clouds":"./assets/textures/03_clouds.webp","specular":"./assets/textures/04_specular.webp"};
        function configureEarthTexture(tex, key) {
            tex.flipY = true;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            applySafeAnisotropy(tex);
            tex.encoding = (key === 'day') ? THREE.sRGBEncoding : THREE.LinearEncoding;
            if (tex && tex.image) tex.needsUpdate = true;
            return tex;
        }
        function applyEarthCloudTexture(cloudMat, cloudMesh, tex) {
            if (!tex || !tex.image) return;
            const sample = document.createElement('canvas');
            sample.width = 64; sample.height = 32;
            const sampleCtx = sample.getContext('2d');
            sampleCtx.drawImage(tex.image, 0, 0, sample.width, sample.height);
            const pixels = sampleCtx.getImageData(0, 0, sample.width, sample.height).data;
            let hasAlpha = false;
            for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 240) { hasAlpha = true; break; }
            if (hasAlpha) {
                cloudMat.map = tex; cloudMat.alphaMap = null;
                tex.encoding = THREE.sRGBEncoding;
            } else {
                cloudMat.map = null; cloudMat.alphaMap = tex;
                tex.encoding = THREE.LinearEncoding;
            }
            tex.needsUpdate = true;
            cloudMat.needsUpdate = true;
            cloudMesh.visible = true;
            const targetEarthMat = cloudMat.userData && cloudMat.userData.earthMat;
            if (targetEarthMat && targetEarthMat.uniforms) {
                targetEarthMat.uniforms.uCloudMap.value = tex;
                targetEarthMat.uniforms.uCloudHasAlpha.value = hasAlpha ? 1.0 : 0.0;
                targetEarthMat.uniforms.uCloudReady.value = 1.0;
            }
        }
        function loadEmbeddedEarthTextures() {
            const textures = {};
            const status = document.getElementById('earth-texture-status');
            let remaining = 4;
            let failed = false;
            const loader = new THREE.TextureLoader();
            for (const key of Object.keys(EMBEDDED_EARTH_TEXTURES)) {
                textures[key] = loader.load(EMBEDDED_EARTH_TEXTURES[key], tex => {
                    configureEarthTexture(tex, key);
                    if (key === 'clouds') {
                        textures.cloudReady = tex;
                        if (textures.cloudMat && textures.cloudMesh) applyEarthCloudTexture(textures.cloudMat, textures.cloudMesh, tex);
                    }
                    remaining--;
                    if (!remaining && status && !failed) status.textContent = 'NASA 真实地球已加载 (本地 4K)';
                }, undefined, () => {
                    failed = true;
                    if (status) status.textContent = '地球贴图加载失败：' + key;
                    console.error('Earth texture failed to load:', key);
                });
            }
            return textures;
        }
        function setupEarthTextureOverrides(earth) {
            const zone = document.getElementById('earth-texture-drop');
            const input = document.getElementById('earth-texture-input');
            const status = document.getElementById('earth-texture-status');
            if (!zone || !input || !status) return;
            async function replaceFiles(files) {
                for (const file of files) {
                    const name = file.name.toLowerCase();
                    const key = /spec|water|mask/.test(name) ? 'specular'
                        : /night|black.?marble|light/.test(name) ? 'night'
                        : /cloud/.test(name) ? 'clouds'
                        : /day|albedo|blue.?marble|world/.test(name) ? 'day' : null;
                    if (!key || !file.type.startsWith('image/')) {
                        status.textContent = '无法识别贴图，请使用 day、night、cloud 或 spec 文件名';
                        continue;
                    }
                    const url = URL.createObjectURL(file);
                    try {
                        const tex = await new Promise((resolve, reject) => new THREE.TextureLoader().load(url, resolve, undefined, reject));
                        if (tex.image.width > renderer.capabilities.maxTextureSize || tex.image.height > renderer.capabilities.maxTextureSize) {
                            tex.dispose();
                            throw new Error('贴图超过显卡支持的尺寸');
                        }
                        if (Math.abs(tex.image.width / tex.image.height - 2) > 0.02) {
                            tex.dispose();
                            throw new Error('贴图必须为 2:1 等距柱状投影');
                        }
                        configureEarthTexture(tex, key);
                        const old = earth.textures[key];
                        earth.textures[key] = tex;
                        if (key === 'day') { earth.mat.map = tex; earth.mat.needsUpdate = true; }
                        if (key === 'night') { earth.mat.uniforms.uNightMap.value = tex; earth.mat.needsUpdate = true; }
                        if (key === 'specular') { earth.mat.uniforms.uSpecMap.value = tex; earth.mat.needsUpdate = true; }
                        if (key === 'clouds') {
                            applyEarthCloudTexture(earth.cloudMat, earth.cloudMesh, tex);
                        }
                        old.dispose();
                        status.textContent = '本地贴图已加载 (' + key + ', ' + tex.image.width + ' × ' + tex.image.height + ')';
                    } catch (error) {
                        status.textContent = '贴图加载失败：' + (error.message || file.name);
                    } finally {
                        URL.revokeObjectURL(url);
                    }
                }
            }
            input.addEventListener('change', () => { replaceFiles(Array.from(input.files)); input.value = ''; });
            zone.addEventListener('dragover', e => { e.preventDefault(); });
            zone.addEventListener('drop', e => { e.preventDefault(); replaceFiles(Array.from(e.dataTransfer.files)); });
        }

        function createMoon() {
            const moonTex = new THREE.TextureLoader().load('./assets/textures/moon_2k.jpg', tex => {
                tex.needsUpdate = true;
                moonMat.needsUpdate = true;
            });
            moonTex.encoding = THREE.sRGBEncoding;
            moonTex.wrapS = THREE.RepeatWrapping;
            moonTex.wrapT = THREE.ClampToEdgeWrapping;
            applySafeAnisotropy(moonTex);

            const moonRadius = 0.26;
            const moonMat = new THREE.MeshStandardMaterial({
                color: 0x888b90,
                map: moonTex,
                bumpMap: moonTex,
                bumpScale: moonRadius * 0.002,
                normalMap: null,
                roughnessMap: null,
                metalnessMap: null,
                roughness: 1.0,
                metalness: 0.0,
                emissive: 0x000000,
                emissiveIntensity: 0.0,
                envMap: null,
                envMapIntensity: 0.0
            });
            // 兼容 edu-ui / applyConfig / 动画循环对 moonMat.uniforms 的引用，并与 onBeforeCompile 共享
            const earthWorldPosUniform = { value: new THREE.Vector3() };
            const sunWorldPosUniform = { value: new THREE.Vector3(0, 0, 0) };
            const moonEarthshineGainUniform = { value: 1.0 };
            moonMat.uniforms = {
                uAlbedo: { value: CONFIG.planetAlbedo },
                uEarthPos: earthWorldPosUniform,
                uEarthWorldPos: earthWorldPosUniform,
                uSunWorldPos: sunWorldPosUniform,
                uEarthshineGain: moonEarthshineGainUniform
            };
            moonMat.onBeforeCompile = shader => {
                shader.uniforms.uSunWorldPos = moonMat.uniforms.uSunWorldPos;
                shader.uniforms.uEarthWorldPos = moonMat.uniforms.uEarthWorldPos;
                shader.uniforms.uAlbedo = moonMat.uniforms.uAlbedo;
                shader.uniforms.uEarthshineGain = moonMat.uniforms.uEarthshineGain;

                shader.vertexShader = shader.vertexShader
                    .replace(
                        '#include <common>',
                        '#include <common>\nvarying vec3 vMoonWorldPos;\nvarying vec3 vMoonGeoNormal;'
                    )
                    .replace(
                        '#include <worldpos_vertex>',
                        '#include <worldpos_vertex>\nvMoonWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMoonGeoNormal = normalize(mat3(modelMatrix) * objectNormal);'
                    );

                shader.fragmentShader = shader.fragmentShader
                    .replace(
                        '#include <common>',
                        '#include <common>\nuniform vec3 uSunWorldPos;\nuniform vec3 uEarthWorldPos;\nuniform float uAlbedo;\nuniform float uEarthshineGain;\nvarying vec3 vMoonWorldPos;\nvarying vec3 vMoonGeoNormal;'
                    )
                    .replace(
                        '#include <lights_fragment_end>',
                        `#include <lights_fragment_end>
vec3 sunToMoonVec = uSunWorldPos - vMoonWorldPos;
vec3 sunDirW = dot(sunToMoonVec, sunToMoonVec) > 1e-8 ? normalize(sunToMoonVec) : vec3(0.0, 0.0, 1.0);
vec3 geoNW = dot(vMoonGeoNormal, vMoonGeoNormal) > 1e-8 ? normalize(vMoonGeoNormal) : vec3(0.0, 1.0, 0.0);
float geoNdotL = dot(geoNW, sunDirW);
float geoShadow = smoothstep(-0.02, 0.14, geoNdotL);
reflectedLight.directDiffuse *= geoShadow;
reflectedLight.directSpecular = vec3(0.0);
reflectedLight.indirectSpecular = vec3(0.0);
vec3 earthToMoonVec = uEarthWorldPos - vMoonWorldPos;
vec3 earthDirW = dot(earthToMoonVec, earthToMoonVec) > 1e-8 ? normalize(earthToMoonVec) : vec3(0.0, 0.0, 1.0);
float earthFace = clamp(dot(geoNW, earthDirW) * 0.65 + 0.35, 0.0, 1.0);
vec3 earthshine = diffuseColor.rgb * vec3(0.032, 0.036, 0.044) * earthFace * (1.0 - geoShadow) * uEarthshineGain;
reflectedLight.indirectDiffuse += clamp(earthshine, vec3(0.0), vec3(0.06) * max(0.0, uEarthshineGain));`
                    )
                    .replace(
                        '#include <dithering_fragment>',
                        `gl_FragColor.r = (gl_FragColor.r >= 0.0 && gl_FragColor.r <= 16.0) ? gl_FragColor.r : 0.0;
gl_FragColor.g = (gl_FragColor.g >= 0.0 && gl_FragColor.g <= 16.0) ? gl_FragColor.g : 0.0;
gl_FragColor.b = (gl_FragColor.b >= 0.0 && gl_FragColor.b <= 16.0) ? gl_FragColor.b : 0.0;
#include <dithering_fragment>`
                    );
            };
            const moon = new THREE.Mesh(new THREE.SphereGeometry(moonRadius, 96, 96), moonMat);
            return { moon, moonMat };
        }

        // 5.3 地球（微地表细节增强 + 3D 云顶浮雕法线与实景投影 + 瑞利大气透视 + 锐利海洋菲涅尔 + 克制极光丝带）
        function createEarth(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);
            const textures = loadEmbeddedEarthTextures();
            const earthMat = new THREE.MeshStandardMaterial({
                map: textures.day, color: 0xffffff, roughness: 0.90, metalness: 0.0,
                emissive: 0x000000, emissiveIntensity: 0.0, emissiveMap: null,
                envMap: null, envMapIntensity: 0.0, toneMapped: true
            });
            // 注意：renderer.outputEncoding = THREE.LinearEncoding（HDR 后期统一 ACES + gamma 1/2.2）。
            // textures.day 已设为 THREE.sRGBEncoding，Three.js r128 MeshStandardMaterial 的 #include <map_fragment>
            // 会自动执行唯一一次 sRGB -> Linear 解码，Shader 内严禁再重复 pow(rgb, 2.2)。
            earthMat.uniforms = {
                uNightMap: { value: textures.night },
                uSpecMap: { value: textures.specular },
                uCloudMap: { value: textures.clouds },
                uCloudHasAlpha: { value: 0.0 },
                uCloudReady: { value: 0.0 },
                uCloudRotOffset: { value: 0.0 },
                uSunWorldPos: { value: new THREE.Vector3() }
            };
            earthMat.onBeforeCompile = shader => {
                Object.assign(shader.uniforms, earthMat.uniforms);
                shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', [
                        '#include <common>',
                        'varying vec3 vEarthWorldPos;',
                        'varying vec3 vEarthGeoNormal;',
                        'varying vec3 vEarthViewDir;',
                        'varying vec3 vEarthViewTangent;',
                        'varying vec3 vEarthViewBitangent;',
                        'varying vec3 vEarthLocalPos;',
                        'varying vec3 vEarthLocalT;',
                        'varying vec3 vEarthLocalB;',
                        'varying float vEarthCamDistR;'
                    ].join('\n'))
                    .replace('#include <begin_vertex>', [
                        '#include <begin_vertex>',
                        'vEarthWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
                        'vEarthGeoNormal = normalize(normalMatrix * objectNormal);',
                        'vec2 eEqXZ = vec2(objectNormal.z, -objectNormal.x);',
                        'vec3 eObjT = dot(eEqXZ, eEqXZ) > 1e-6 ? normalize(vec3(eEqXZ.x, 0.0, eEqXZ.y)) : vec3(0.0, 0.0, 1.0);',
                        'vec3 eObjB = normalize(cross(objectNormal, eObjT));',
                        'vEarthViewTangent = normalize(normalMatrix * eObjT);',
                        'vEarthViewBitangent = normalize(normalMatrix * eObjB);',
                        'vEarthLocalPos = position;',
                        'vEarthLocalT = eObjT;',
                        'vEarthLocalB = eObjB;',
                        'vec3 eWorldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
                        'float eWorldRad = max(length((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz), 0.0001);',
                        'vEarthCamDistR = length(cameraPosition - eWorldCenter) / eWorldRad;',
                        'vec4 earthMv = modelViewMatrix * vec4(transformed, 1.0);',
                        'vEarthViewDir = normalize(-earthMv.xyz);'
                    ].join('\n'));
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', [
                        '#include <common>',
                        'varying vec3 vEarthWorldPos;',
                        'varying vec3 vEarthGeoNormal;',
                        'varying vec3 vEarthViewDir;',
                        'varying vec3 vEarthViewTangent;',
                        'varying vec3 vEarthViewBitangent;',
                        'varying vec3 vEarthLocalPos;',
                        'varying vec3 vEarthLocalT;',
                        'varying vec3 vEarthLocalB;',
                        'varying float vEarthCamDistR;',
                        'uniform sampler2D uNightMap;',
                        'uniform sampler2D uSpecMap;',
                        'uniform sampler2D uCloudMap;',
                        'uniform float uCloudHasAlpha;',
                        'uniform float uCloudReady;',
                        'uniform float uCloudRotOffset;',
                        'uniform vec3 uSunWorldPos;',
                        'vec3 safeNormalize(vec3 v) { float lenV = length(v); return v / max(lenV, 0.0001); }',
                        '// 无缝 3D 模型空间噪声（仅近景陆地启用，避免 4K 贴图发糊与塑料感）',
                        'float eHash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }',
                        'float eNoise3(vec3 p) {',
                        '    vec3 i = floor(p), f = fract(p);',
                        '    f = f * f * (3.0 - 2.0 * f);',
                        '    float n000 = eHash31(i);',
                        '    float n100 = eHash31(i + vec3(1.0, 0.0, 0.0));',
                        '    float n010 = eHash31(i + vec3(0.0, 1.0, 0.0));',
                        '    float n110 = eHash31(i + vec3(1.0, 1.0, 0.0));',
                        '    float n001 = eHash31(i + vec3(0.0, 0.0, 1.0));',
                        '    float n101 = eHash31(i + vec3(1.0, 0.0, 1.0));',
                        '    float n011 = eHash31(i + vec3(0.0, 1.0, 1.0));',
                        '    float n111 = eHash31(i + vec3(1.0, 1.0, 1.0));',
                        '    return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);',
                        '}',
                        'float eFbm3(vec3 p) {',
                        '    float v = 0.0, a = 0.52;',
                        '    v += a * eNoise3(p); p = p * 2.07 + vec3(5.3, 2.7, 4.1); a *= 0.48;',
                        '    v += a * eNoise3(p); p = p * 2.11 + vec3(1.9, 6.2, 3.4); a *= 0.48;',
                        '    v += a * eNoise3(p);',
                        '    return clamp(v / 0.89, 0.0, 1.0);',
                        '}',
                        'float eMicroFbm(vec3 unitP) {',
                        '    float l1 = eFbm3(unitP * 38.0);',
                        '    float l2 = eFbm3(unitP * 112.0 + vec3(11.3, 4.7, 8.9));',
                        '    return l1 * 0.62 + l2 * 0.38;',
                        '}'
                    ].join('\n'))
                    .replace('#include <map_fragment>', [
                        '#include <map_fragment>',
                        'float earthRawSpec = texture2D(uSpecMap, vUv).r;',
                        '// 宽羽化海岸线过渡：保留 NASA 原图自带的浅海与大陆架自然色阶，避免“贴纸边缘”',
                        'float earthOceanMask = smoothstep(0.22, 0.85, earthRawSpec);',
                        '// 线性空间深海藏青托底（约对应 sRGB #111f35），仅在远离海岸的深海区极克制抬亮',
                        'vec3 deepNavyFloor = vec3(0.0028, 0.0095, 0.0320);',
                        'float deepOpenMask = smoothstep(0.45, 0.95, earthRawSpec);',
                        'vec3 oceanGraded = max(diffuseColor.rgb * vec3(0.88, 0.96, 1.08), deepNavyFloor * deepOpenMask);',
                        'diffuseColor.rgb = mix(diffuseColor.rgb, oceanGraded, earthOceanMask * 0.55);',
                        '// 近景程序化陆地微明暗肌理调制（远景权重 0，近景 ±6.5%，不改宏观色相）',
                        'float eLandAlbedoMask = 1.0 - earthOceanMask;',
                        'float eMicroFade = 1.0 - smoothstep(1.85, 3.60, vEarthCamDistR);',
                        'if (eLandAlbedoMask > 0.01 && eMicroFade > 0.001) {',
                        '    float eAlbedoNoise = eMicroFbm(safeNormalize(vEarthLocalPos));',
                        '    diffuseColor.rgb *= 1.0 + (eAlbedoNoise - 0.5) * 0.13 * eLandAlbedoMask * eMicroFade;',
                        '}'
                    ].join('\n'))
                    .replace('#include <roughnessmap_fragment>', [
                        '#include <roughnessmap_fragment>',
                        '// 陆地/冰盖严格保持哑光，海洋抬高基础粗糙度防止内置 GGX 在日面中心糊白',
                        'roughnessFactor = mix(0.96, 0.84, earthOceanMask);'
                    ].join('\n'))
                    .replace('#include <normal_fragment_maps>', [
                        '#include <normal_fragment_maps>',
                        '#ifdef USE_MAP',
                        'float eLandMask = 1.0 - earthOceanMask;',
                        'vec3 eBumpSunVP = (viewMatrix * vec4(uSunWorldPos, 1.0)).xyz;',
                        'vec3 eBumpVP = (viewMatrix * vec4(vEarthWorldPos, 1.0)).xyz;',
                        'float eBumpNdotL = dot(safeNormalize(vEarthGeoNormal), safeNormalize(eBumpSunVP - eBumpVP));',
                        'float eBumpDayGate = smoothstep(0.0, 0.14, eBumpNdotL);',
                        'if (eLandMask > 0.01 && eBumpDayGate > 0.001) {',
                        '    float eBumpStepU = 1.0 / 2048.0;',
                        '    float eBumpStepV = 1.0 / 1024.0;',
                        '    float eLumC = dot(texture2D(map, vUv).rgb, vec3(0.299, 0.587, 0.114));',
                        '    float eLumR = dot(texture2D(map, vUv + vec2(eBumpStepU, 0.0)).rgb, vec3(0.299, 0.587, 0.114));',
                        '    float eLumU = dot(texture2D(map, vUv + vec2(0.0, eBumpStepV)).rgb, vec3(0.299, 0.587, 0.114));',
                        '    float eBumpStr = 2.6 * eLandMask * eBumpDayGate;',
                        '    float eGradU = (eLumC - eLumR) * eBumpStr;',
                        '    float eGradV = (eLumC - eLumU) * eBumpStr;',
                        '    // 近景两层高频 3D fBM 微法线扰动（打破山脉/高原/平原的光滑色纸感）',
                        '    if (eMicroFade > 0.001) {',
                        '        vec3 eUnitLP = safeNormalize(vEarthLocalPos);',
                        '        float eEps = 0.0022;',
                        '        float eMH0 = eMicroFbm(eUnitLP);',
                        '        float eMHT = eMicroFbm(safeNormalize(eUnitLP + safeNormalize(vEarthLocalT) * eEps));',
                        '        float eMHB = eMicroFbm(safeNormalize(eUnitLP + safeNormalize(vEarthLocalB) * eEps));',
                        '        float eMicroBumpStr = 2.15 * eLandMask * eBumpDayGate * eMicroFade;',
                        '        eGradU += (eMH0 - eMHT) * eMicroBumpStr;',
                        '        eGradV += (eMH0 - eMHB) * eMicroBumpStr;',
                        '    }',
                        '    normal = safeNormalize(normal + safeNormalize(vEarthViewTangent) * eGradU + safeNormalize(vEarthViewBitangent) * eGradV);',
                        '}',
                        '#endif'
                    ].join('\n'))
                    .replace('#include <lights_fragment_end>', [
                        '#include <lights_fragment_end>',
                        'vec3 eSunVP = (viewMatrix * vec4(uSunWorldPos, 1.0)).xyz;',
                        'vec3 eVP = (viewMatrix * vec4(vEarthWorldPos, 1.0)).xyz;',
                        'vec3 eL = safeNormalize(eSunVP - eVP);',
                        'vec3 eN = safeNormalize(vEarthGeoNormal);',
                        'vec3 eV = safeNormalize(vEarthViewDir);',
                        'vec3 eT = safeNormalize(vEarthViewTangent);',
                        'vec3 eB = safeNormalize(vEarthViewBitangent);',
                        'float eNdotL = dot(eN, eL);',
                        'float eNdotV = max(dot(eN, eV), 0.0);',
                        '// 晨昏线软截断：严格切断暗面陆地与格陵兰/海岸线银白漏光锯齿',
                        'float eSpecGate = smoothstep(0.0, 0.14, eNdotL);',
                        'float eDayGate = smoothstep(0.0, 0.18, eNdotL);',
                        '// 当前像素真实云量（用于严密衰减海洋高光）',
                        'vec2 eCloudUvNow = vec2(vUv.x - uCloudRotOffset, clamp(vUv.y, 0.001, 0.999));',
                        'vec4 eCloudNow = texture2D(uCloudMap, eCloudUvNow);',
                        'float eCloudAlpha = clamp((uCloudHasAlpha > 0.5 ? eCloudNow.a : dot(eCloudNow.rgb, vec3(0.299, 0.587, 0.114))) * uCloudReady, 0.0, 1.0);',
                        'float eCloudSpecAtten = pow(max(1.0 - eCloudAlpha, 0.0), 1.8);',
                        '// 云层投射到地表的柔和阴影：沿太阳切线方向极小 UV 偏移（0.0018/0.0014），厚云下压暗 28%',
                        'float ePoleFade = smoothstep(0.02, 0.18, sin(vUv.y * 3.14159265));',
                        'vec2 eCloudShift = vec2(dot(eL, eT) * 0.0018, dot(eL, eB) * 0.0014) * ePoleFade;',
                        'vec2 eCloudShadowUv = vec2(fract(eCloudUvNow.x + eCloudShift.x), clamp(eCloudUvNow.y + eCloudShift.y, 0.001, 0.999));',
                        'vec4 eCloudSample = texture2D(uCloudMap, eCloudShadowUv);',
                        'float eCloudAmt = uCloudHasAlpha > 0.5 ? eCloudSample.a : dot(eCloudSample.rgb, vec3(0.299, 0.587, 0.114));',
                        'float eCloudShadow = 1.0 - smoothstep(0.18, 0.72, eCloudAmt) * 0.28 * eDayGate * uCloudReady;',
                        '// 克制的边缘压暗与直射中心柔压，保留深蓝海洋与云层层次、防止中心洗白',
                        'float eLimb = mix(0.76, 1.0, pow(max(eNdotV, 0.001), 0.42));',
                        'float eSubsolarSoft = mix(1.0, 0.88, smoothstep(0.65, 1.0, max(eNdotL, 0.0)));',
                        'reflectedLight.directDiffuse *= eCloudShadow * eLimb * eSubsolarSoft;',
                        '// 日面陆地物理瑞利蓝白空气透视薄雾（正面极轻、边缘略增，营造隔着大气俯瞰的空气感）',
                        'float eLandHazeMask = 1.0 - earthOceanMask;',
                        'float eAtmoFres = pow(max(1.0 - eNdotV, 0.0), 2.6);',
                        'float eHazeDay = smoothstep(0.0, 0.32, eNdotL);',
                        'float eHazeWeight = (0.045 + 0.165 * eAtmoFres) * eHazeDay * mix(0.25, 1.0, eLandHazeMask);',
                        'vec3 eRayleighCol = mix(vec3(0.42, 0.66, 0.96), vec3(0.70, 0.84, 1.00), eAtmoFres);',
                        'reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, eRayleighCol * (0.28 + 0.32 * max(eNdotL, 0.0)), clamp(eHazeWeight, 0.0, 0.24));',
                        '// 强制陆地与冰盖 specular 归零，暗面严格切断',
                        'reflectedLight.directSpecular *= earthOceanMask * eSpecGate * eCloudSpecAtten;',
                        '// 收紧后的海洋太阳高光（总强度下调 ~50%，云下严格衰减，限制峰值防 Bloom 糊白）',
                        'vec3 eH = safeNormalize(eL + eV);',
                        'float eNdotH = max(dot(eN, eH), 0.0);',
                        'float eBroad = pow(eNdotH, 24.0) * 0.035;',
                        'float eCore  = pow(eNdotH, 96.0) * 0.110;',
                        'float eOceanSpec = min(eBroad + eCore, 0.145) * earthOceanMask * eSpecGate * eCloudSpecAtten;',
                        'float eOceanFres = pow(1.0 - eNdotV, 3.8) * 0.032 * earthOceanMask * eSpecGate * eCloudSpecAtten;',
                        'reflectedLight.directSpecular += vec3(1.0, 0.96, 0.90) * eOceanSpec + vec3(0.14, 0.36, 0.78) * eOceanFres;'
                    ].join('\n'))
                    .replace('#include <emissivemap_fragment>', [
                        '#include <emissivemap_fragment>',
                        'vec3 sunViewPos = (viewMatrix * vec4(uSunWorldPos, 1.0)).xyz;',
                        'vec3 earthViewPos = (viewMatrix * vec4(vEarthWorldPos, 1.0)).xyz;',
                        'float ndotl = dot(safeNormalize(vEarthGeoNormal), safeNormalize(sunViewPos - earthViewPos));',
                        '// 夜景沿晨昏线在 +0.08 到 -0.18 之间平滑亮起',
                        'float nightMask = 1.0 - smoothstep(-0.18, 0.08, ndotl);',
                        'vec3 rawNight = texture2D(uNightMap, vUv).rgb;',
                        'float nLum = dot(rawNight, vec3(0.299, 0.587, 0.114));',
                        '// 放宽中低亮度阈值，保留连片大城市群与沿线城镇路网（不做重复 pow 2.2）',
                        'float cityBase = smoothstep(0.06, 0.52, nLum);',
                        'float cityCore = smoothstep(0.42, 0.90, nLum);',
                        'vec3 outerAmber = vec3(1.0, 0.68, 0.28);',
                        'vec3 midGold    = vec3(1.0, 0.74, 0.38);',
                        'vec3 coreWarm   = vec3(1.0, 0.89, 0.68);',
                        'vec3 cityTint = mix(outerAmber, midGold, smoothstep(0.10, 0.48, nLum));',
                        'cityTint = mix(cityTint, coreWarm, cityCore * 0.72);',
                        '// 云层对夜灯做柔和散射压暗（薄云下方城市仍隐约透出）',
                        'vec2 nCloudUv = vec2(vUv.x - uCloudRotOffset, clamp(vUv.y, 0.001, 0.999));',
                        'vec4 nCloudSample = texture2D(uCloudMap, nCloudUv);',
                        'float nCloudAlpha = clamp((uCloudHasAlpha > 0.5 ? nCloudSample.a : dot(nCloudSample.rgb, vec3(0.299, 0.587, 0.114))) * uCloudReady, 0.0, 1.0);',
                        'float nCloudDim = mix(1.0, 0.25, nCloudAlpha);',
                        'vec3 cityCol = cityTint * pow(cityBase, 1.08) * 0.88 * nCloudDim;',
                        '// 夜侧暗部锁定为极低亮度中性深蓝灰',
                        'vec3 nightFloor = vec3(0.0022, 0.0038, 0.0068);',
                        'totalEmissiveRadiance += (nightFloor + cityCol) * nightMask;'
                    ].join('\n'));
            };
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), earthMat);
            tilt.add(mesh);
            const cloudMat = new THREE.MeshStandardMaterial({
                map: null, alphaMap: null, color: 0xdde4ee,
                emissive: 0x000000, emissiveIntensity: 0.0, envMap: null, envMapIntensity: 0, roughness: 0.98, metalness: 0.0,
                opacity: 0.56, transparent: true, depthWrite: false, blending: THREE.NormalBlending
            });
            cloudMat.userData.earthMat = earthMat;
            const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(1.007, 84, 58), cloudMat);
            cloudMesh.visible = false;
            textures.cloudMat = cloudMat; textures.cloudMesh = cloudMesh;
            if (textures.cloudReady) applyEarthCloudTexture(cloudMat, cloudMesh, textures.cloudReady);
            tilt.add(cloudMesh);
            const atmosphereMat = new THREE.ShaderMaterial({
                side: THREE.FrontSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true,
                uniforms: { uSunWorldPos: earthMat.uniforms.uSunWorldPos },
                vertexShader: ['varying vec3 vWorldPos;', 'varying vec3 vViewNormal;', 'varying vec3 vViewDir;', '#include <common>', '#include <logdepthbuf_pars_vertex>', 'vec3 safeNormalize(vec3 v) { float lenV = length(v); return v / max(lenV, 0.0001); }', 'void main() {', 'vec4 worldPos = modelMatrix * vec4(position, 1.0);', 'vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);', 'vWorldPos = worldPos.xyz;', 'vViewNormal = safeNormalize(normalMatrix * normal);', 'vViewDir = safeNormalize(-mvPosition.xyz);', 'gl_Position = projectionMatrix * mvPosition;', '#include <logdepthbuf_vertex>', '}'].join('\n'),
                fragmentShader: ['precision highp float;', 'varying vec3 vWorldPos;', 'varying vec3 vViewNormal;', 'varying vec3 vViewDir;', 'uniform vec3 uSunWorldPos;', '#include <logdepthbuf_pars_fragment>', 'vec3 safeNormalize(vec3 v) { float lenV = length(v); return v / max(lenV, 0.0001); }', 'void main() {', 'vec3 N = safeNormalize(vViewNormal);', 'vec3 V = safeNormalize(vViewDir);', 'vec3 sunViewPos = (viewMatrix * vec4(uSunWorldPos, 1.0)).xyz;', 'vec3 L = safeNormalize(sunViewPos - (viewMatrix * vec4(vWorldPos, 1.0)).xyz);', 'float rim = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0001), 4.4);', 'float sunLit = smoothstep(-0.04, 0.36, dot(N, L));', 'vec3 col = clamp(vec3(0.20, 0.56, 1.0) * rim * sunLit * 0.42, vec3(0.0), vec3(0.42));', 'gl_FragColor = vec4(col, clamp(rim * sunLit * 0.42, 0.0, 0.42));', '#include <logdepthbuf_fragment>', '}'].join('\n')
            });
            const atmosphereMesh = new THREE.Mesh(new THREE.SphereGeometry(1.016, 72, 54), atmosphereMat);
            tilt.add(atmosphereMesh);
            const earthOrbiters = window.SOLAR_PROBES.createEarthOrbiters({ THREE, scene, renderer, getSurfaceTexture, createNavLightSprite });
            group.add(earthOrbiters.root);
            const seasonsOverlay = effects.createSeasonsOverlay(data.tiltDeg);
            group.add(seasonsOverlay.root);
            const { moon, moonMat } = createMoon();
            group.add(moon);
            scene.add(group);
            bodies.earth = { data, group, tiltGroup: tilt, mesh, cloudMesh, textures, mat: earthMat, cloudMat, atmosphereMesh, atmosphereMat, moonMat, moon, orbiters: earthOrbiters, seasonsOverlay, seasonsOverlayGroup: seasonsOverlay.root, radius: data.cinRad };
            setupEarthTextureOverrides(bodies.earth);
window.earthDebug = { earthMesh: mesh, cloudMesh, atmoMesh: atmosphereMesh, earthMat };
        }
        // 四季与黄赤交角 3D 教学参考叠加层（默认隐藏，不改地球本体材质）
        // 5.4 火星：MRO 实景级地貌（水手谷/奥林匹斯山盾状火山/大瑟提斯暗玄武岩/极地螺旋冰冠）+ 岩石沙尘光度模型 + 蓝调晨昏散射
        function createMars(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const mat = createLogDepthShaderMaterial({
                uniforms: { uAlbedo: { value: CONFIG.planetAlbedo } },
                vertexShader: `
                    varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    varying vec3 vWT; varying vec3 vWB;
                    void main(){
                        vL = normalize(position);
                        vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(up, vL));
                        vec3 lB = cross(vL, lT);
                        mat3 m3 = mat3(modelMatrix);
                        vN  = normalize(m3 * normal);
                        vWT = normalize(m3 * lT);
                        vWB = normalize(m3 * lB);
                        vec4 w = modelMatrix * vec4(position, 1.0);
                        vW = w.xyz;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: `
                    precision highp float;
                    varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    varying vec3 vWT; varying vec3 vWB;
                    uniform float uAlbedo;
                    ${GLSL_NOISE}
                    float marsHeight(vec3 p){
                        float macro = fbm(p * 3.6);
                        // 1. 水手谷 (Valles Marineris) 巨型赤道裂谷
                        float vmLat = exp(-pow((p.y + 0.14) / 0.16, 2.0)) * smoothstep(0.05, 0.55, p.x) * smoothstep(0.95, 0.45, p.x);
                        float canyon = smoothstep(0.16, 0.012, abs(snoise(p * 4.4 + vec3(1.2, 0.0, 2.4)))) * vmLat;
                        // 2. 塔尔西斯奥林匹斯盾状火山 + 火山口
                        float olyD = length(p - normalize(vec3(-0.48, 0.31, 0.82)));
                        float volcano = smoothstep(0.26, 0.03, olyD) * 0.45 - smoothstep(0.045, 0.012, olyD) * 0.14;
                        // 3. 南部高地撞击坑 + 高频风蚀沙丘/岩纹
                        float craters = multiCraterField(p * 1.1) * (0.28 + 0.55 * smoothstep(0.30, -0.35, p.y));
                        float grain   = (snoise(p * 44.0) * 0.6 + snoise(p * 86.0) * 0.4) * 0.045;
                        return macro * 0.68 - canyon * 0.48 + volcano + craters * 0.45 + grain;
                    }
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(up, vL)), lB = cross(vL, lT);
                        float eps = 0.0055;
                        float h0 = marsHeight(vL);
                        float hx = marsHeight(normalize(vL + lT * eps));
                        float hy = marsHeight(normalize(vL + lB * eps));
                        vec3 bumpN = normalize(N + (normalize(vWT) * (h0 - hx) + normalize(vWB) * (h0 - hy)) * 9.8);

                        // 真实氧化铁尘土 + 大瑟提斯暗玄武岩平原 + 赭黄沙丘
                        float basalt = smoothstep(0.46, 0.76, fbm6(vL * 3.1 + vec3(2.4, 0.5, 1.1)));
                        float dust   = fbm6(vL * 8.2 - vec3(1.2, 3.1, 0.6));
                        float micro  = fbm(vL * 30.0);
                        vec3 rustSand  = vec3(0.46, 0.155, 0.058);
                        vec3 darkRock  = vec3(0.11, 0.052, 0.034);
                        vec3 brightOcr = vec3(0.66, 0.29, 0.125);
                        vec3 col = mix(rustSand, darkRock, basalt * 0.88);
                        col = mix(col, brightOcr, smoothstep(0.45, 0.82, dust) * 0.46);
                        col *= (0.84 + 0.32 * micro);

                        // 南北极带螺旋槽纹的冰冠
                        float pAng = atan(vL.z, vL.x);
                        float spiral = sin(pAng * 4.0 + (1.0 - abs(vL.y)) * 55.0) * 0.018;
                        float capNoise = (fbm(vL * 11.0) - 0.5) * 0.075 + spiral;
                        float cap = smoothstep(0.855, 0.915, abs(vL.y) + capNoise);
                        col = mix(col, vec3(0.88, 0.85, 0.81), cap);

                        float ndl = dot(N, L);
                        float ndv = max(dot(N, V), 0.0);
                        float photo = mix(orenNayar(bumpN, L, V, 0.88), lommelSeeliger(dot(bumpN, L), ndv), 0.35);
                        float horizon = smoothstep(-0.03, 0.08, ndl);

                        // 淡赭红悬浮尘埃大气透视 + 真实火星蓝调晨昏前向散射
                        float fres = pow(1.0 - ndv, 3.4);
                        float twi  = smoothstep(-0.08, 0.04, ndl) * (1.0 - smoothstep(0.04, 0.22, ndl));
                        vec3 dustAtmo = vec3(0.66, 0.31, 0.15) * fres * smoothstep(-0.06, 0.36, ndl) * 0.34;
                        vec3 blueTwi  = vec3(0.24, 0.46, 0.82) * (0.32 + 0.68 * fres) * twi * 0.38;

                        gl_FragColor = vec4(col * photo * horizon * 1.72 * uAlbedo + dustAtmo + blueTwi, 1.0);
                    }
                `
            });
            const marsBodyMat = makePlanetMaterial('mars', true, mat);
            if (marsBodyMat.map) applySafeAnisotropy(marsBodyMat.map);
            marsBodyMat.envMap = null;
            marsBodyMat.envMapIntensity = 0;
            marsBodyMat.roughness = 0.94;
            marsBodyMat.metalness = 0.0;
            marsBodyMat.bumpScale = 0.004;
            marsBodyMat.color.setRGB(0.78, 0.71, 0.65);
            // 降饱和并压回写实红棕/赭石/暗灰，同时保留极冠冰帽清晰辨识度、杜绝 Bloom
            marsBodyMat.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <map_fragment>',
                    [
                        '#include <map_fragment>',
                        'float mLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
                        'float capKeep = smoothstep(0.62, 0.85, mLum);',
                        'vec3 mDesat = mix(vec3(mLum), diffuseColor.rgb, 0.76);',
                        'diffuseColor.rgb = mix(mDesat * 0.90, diffuseColor.rgb, capKeep * 0.85);'
                    ].join('\n')
                );
            };
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 76, 56), marsBodyMat);
            tilt.add(mesh);

            // 极度克制的极薄尘埃大气边缘壳（绝不盖糊地表细节）
            const mAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: true,
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float rim = pow(clamp(1.0 - dot(-N, V), 0.0, 1.0), 6.6);',
                    '    float ndl = dot(N, L);',
                    '    float dayF = smoothstep(-0.08, 0.34, ndl);',
                    '    vec3 dustCol = mix(vec3(0.76, 0.48, 0.34), vec3(0.86, 0.68, 0.56), dayF);',
                    '    vec3 col = clamp(dustCol * rim * dayF * 0.22, vec3(0.0), vec3(0.24));',
                    '    gl_FragColor = vec4(col, 1.0);',
                    '}'
                ].join('\n')
            });
            tilt.add(new THREE.Mesh(new THREE.SphereGeometry(1.010, 56, 40), mAtmoMat));

            // 火卫一 (Phobos) 与火卫二 (Deimos)：高细分（96×64）温和三轴椭球 + 斯蒂克尼大坑/沟槽雕刻 + 1024×512 PBR（Albedo+AO / Sobel NormalMap / RoughnessMap）
            function makePotatoMoonGeo(rad, seed, axX, axY, axZ, isPhobos) {
                const geo = new THREE.SphereGeometry(rad, 96, 64);
                const pos = geo.attributes.position;
                // 标志性大型撞击坑中心方向（火卫一：斯蒂克尼大坑 Stickney）
                const stickneyDir = new THREE.Vector3(0.72, 0.16, 0.67).normalize();
                for (let i = 0; i < pos.count; i++) {
                    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
                    const len = Math.hypot(x, y, z) || 1;
                    const nx = x / len, ny = y / len, nz = z / len;
                    const n1 = Math.sin(nx * 2.3 + seed) * Math.cos(ny * 2.0 - seed * 0.6) * Math.sin(nz * 2.4 + seed * 1.1);
                    const n2 = Math.cos(nx * 4.6 - nz * 4.1 + seed * 1.7) * Math.sin(ny * 4.2 + seed * 0.8);
                    const n3 = Math.sin(nx * 8.2 + ny * 7.5 - seed * 2.3) * Math.cos(nz * 8.0 + seed);
                    let craterDisp = 0;
                    if (isPhobos) {
                        const dotS = Math.max(-1, Math.min(1, nx * stickneyDir.x + ny * stickneyDir.y + nz * stickneyDir.z));
                        const ang = Math.acos(dotS);
                        const bowl = Math.max(0, 1.0 - ang / 0.62);
                        const rim = Math.exp(-Math.pow((ang - 0.62) / 0.14, 2.0)) * 0.012;
                        craterDisp = -(bowl * bowl) * 0.075 + rim;
                    } else {
                        // 火卫二更圆润平滑，仅保留极浅起伏
                        const rawC = Math.max(0, Math.sin(nx * 4.2 + seed * 0.9) * Math.cos(ny * 4.0 + nz * 3.8 - seed) - 0.68);
                        craterDisp = -(rawC * rawC) * 0.07;
                    }
                    const deform = isPhobos
                        ? THREE.MathUtils.clamp(1.0 + 0.058 * n1 + 0.018 * n2 + 0.005 * n3 + craterDisp, 0.90, 1.10)
                        : THREE.MathUtils.clamp(1.0 + 0.042 * n1 + 0.012 * n2 + craterDisp, 0.92, 1.07);
                    pos.setXYZ(i, nx * rad * axX * deform, ny * rad * axY * deform, nz * rad * axZ * deform);
                }
                geo.computeVertexNormals();
                return geo;
            }
            function makeMoonPBRMaps(seed, isPhobos) {
                const W = 1024, H = 512;
                const height = new Float32Array(W * H);
                const aoField = new Float32Array(W * H);
                const rng = (() => {
                    let s = Math.floor(seed * 100000) || 4219;
                    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
                })();
                // 预生成多尺度陨石坑清单（边缘羽化柔和、低对比度自然分布）
                const craters = [];
                if (isPhobos) {
                    // 标志性斯蒂克尼大坑 (Stickney)，柔和凹陷、无生硬亮边
                    craters.push({ u: 0.12, v: 0.45, r: 0.098, depth: 0.22, rim: 0.045, ejecta: 0.04 });
                }
                const count = isPhobos ? 180 : 120;
                for (let i = 0; i < count; i++) {
                    const isLarge = i < (isPhobos ? 16 : 10);
                    craters.push({
                        u: rng(),
                        v: 0.08 + rng() * 0.84,
                        r: isLarge ? (0.028 + rng() * 0.032) : (0.008 + rng() * 0.018),
                        depth: isLarge ? (0.11 + rng() * 0.08) : (0.05 + rng() * 0.06),
                        rim: isLarge ? (0.028 + rng() * 0.020) : (0.014 + rng() * 0.014),
                        ejecta: isLarge ? (0.025 + rng() * 0.025) : 0.008
                    });
                }
                // 1. 构建共享多尺度高度场（水平无缝环绕）
                const hash = (ix, iy) => {
                    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
                    return n - Math.floor(n);
                };
                const vnoise = (x, y, px) => {
                    const ix = Math.floor(x), iy = Math.floor(y);
                    const fx = x - ix, fy = y - iy;
                    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
                    const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px;
                    const a = hash(x0, iy), b = hash(x1, iy);
                    const c = hash(x0, iy + 1), d = hash(x1, iy + 1);
                    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
                };
                for (let y = 0; y < H; y++) {
                    const v = y / (H - 1);
                    const latScale = Math.max(0.22, Math.sin(v * Math.PI));
                    for (let x = 0; x < W; x++) {
                        const u = x / W;
                        let h = 0.52;
                        h += (vnoise(u * 8, v * 4, 8) - 0.5) * 0.14;
                        h += (vnoise(u * 16, v * 8, 16) - 0.5) * 0.09;
                        h += (vnoise(u * 32, v * 16, 32) - 0.5) * (isPhobos ? 0.055 : 0.035);
                        h += (vnoise(u * 64, v * 32, 64) - 0.5) * (isPhobos ? 0.03 : 0.018);
                        height[y * W + x] = h;
                        aoField[y * W + x] = 1.0;
                    }
                }
                // 将陨石坑雕刻进高度场并同步烘焙坑底 AO（纯连续高斯剖面 + 水平无缝环绕，消除坑缘细黑线与硬接缝）
                for (let ci = 0; ci < craters.length; ci++) {
                    const cr = craters[ci];
                    const radPxY = Math.max(2, Math.ceil(cr.r * H * 2.2));
                    const cy = Math.round(cr.v * (H - 1));
                    const cx = Math.round(((cr.u % 1) + 1) % 1 * W);
                    const centerLat = Math.max(0.28, Math.sin(cr.v * Math.PI));
                    const radPxX = Math.min(Math.floor(W / 2) - 1, Math.max(2, Math.ceil(radPxY / centerLat)));
                    for (let dy = -radPxY; dy <= radPxY; dy++) {
                        const yy = cy + dy;
                        if (yy < 0 || yy >= H) continue;
                        const dv = dy / H;
                        const rowLat = Math.max(0.28, Math.sin((yy / (H - 1)) * Math.PI));
                        for (let dx = -radPxX; dx <= radPxX; dx++) {
                            const xx = ((cx + dx) % W + W) % W;
                            const wrappedDx = ((xx - cx + W * 1.5) % W) - W * 0.5;
                            const du = (wrappedDx / W) * rowLat;
                            const dist = Math.hypot(du, dv) / cr.r;
                            if (dist > 2.15) continue;
                            const idx = yy * W + xx;
                            const bowl = Math.exp(-Math.pow(dist / 0.62, 2.0));
                            const rimG = Math.exp(-Math.pow((dist - 1.05) / 0.34, 2.0));
                            height[idx] += rimG * cr.rim - bowl * cr.depth;
                            aoField[idx] = THREE.MathUtils.clamp(
                                aoField[idx] * (1.0 - bowl * (isPhobos ? 0.18 : 0.14)) + rimG * cr.ejecta * 0.55,
                                0.78, 1.06
                            );
                        }
                    }
                }
                // 2. 从同一高度场生成 Albedo（深炭灰褐岩石 + AO 压暗 + 浅色溅射）、Sobel NormalMap、RoughnessMap
                const cAlb = document.createElement('canvas'); cAlb.width = W; cAlb.height = H;
                const ctxAlb = cAlb.getContext('2d');
                const imgAlb = ctxAlb.createImageData(W, H);

                const cNrm = document.createElement('canvas'); cNrm.width = W; cNrm.height = H;
                const ctxNrm = cNrm.getContext('2d');
                const imgNrm = ctxNrm.createImageData(W, H);

                const cRgh = document.createElement('canvas'); cRgh.width = W; cRgh.height = H;
                const ctxRgh = cRgh.getContext('2d');
                const imgRgh = ctxRgh.createImageData(W, H);

                const cBmp = document.createElement('canvas'); cBmp.width = W; cBmp.height = H;
                const ctxBmp = cBmp.getContext('2d');
                const imgBmp = ctxBmp.createImageData(W, H);

                const normalStrength = isPhobos ? 0.65 : 0.45;
                const sampleH = (xx, yy) => {
                    const sx = ((xx % W) + W) % W;
                    const sy = yy < 0 ? 0 : (yy >= H ? H - 1 : yy);
                    return height[sy * W + sx];
                };

                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const i = y * W + x;
                        const o = i * 4;
                        const hVal = THREE.MathUtils.clamp(height[i], 0.18, 0.85);
                        height[i] = hVal;
                        const ao = aoField[i];
                        // Albedo: 柔和自然的灰褐尘土色（低对比度，无纯黑/纯白像素）
                        const baseL = isPhobos ? 112 : 124;
                        const detail = THREE.MathUtils.clamp(0.88 + (hVal - 0.52) * 0.34, 0.76, 1.12);
                        const lum = THREE.MathUtils.clamp(baseL * detail * ao, 62, 152);
                        imgAlb.data[o]     = Math.round(lum * 1.04);
                        imgAlb.data[o + 1] = Math.round(lum * 0.96);
                        imgAlb.data[o + 2] = Math.round(lum * 0.88);
                        imgAlb.data[o + 3] = 255;

                        // 平滑柔和的灰度凹凸图（供 bumpMap 使用）
                        const bv = Math.round(THREE.MathUtils.clamp(hVal * 255, 0, 255));
                        imgBmp.data[o] = bv; imgBmp.data[o + 1] = bv; imgBmp.data[o + 2] = bv; imgBmp.data[o + 3] = 255;

                        // 柔和低强度切线空间法线贴图（平地为 rgb(128,128,255)，LinearEncoding）
                        const tl = sampleH(x - 1, y - 1), tc = sampleH(x, y - 1), tr = sampleH(x + 1, y - 1);
                        const ml = sampleH(x - 1, y),                             mr = sampleH(x + 1, y);
                        const bl = sampleH(x - 1, y + 1), bc = sampleH(x, y + 1), br = sampleH(x + 1, y + 1);
                        const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
                        const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
                        let nx = -gx * normalStrength;
                        let ny = -gy * normalStrength;
                        let nz = 1.0;
                        const invL = 1.0 / Math.hypot(nx, ny, nz);
                        nx *= invL; ny *= invL; nz *= invL;
                        imgNrm.data[o]     = Math.round((nx * 0.5 + 0.5) * 255);
                        imgNrm.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
                        imgNrm.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
                        imgNrm.data[o + 3] = 255;

                        // Roughness: 固定 0.94–0.98 纯哑光风化尘土
                        const rgh = THREE.MathUtils.clamp(0.95 + (1.0 - Math.min(1.0, ao)) * 0.04 + (0.52 - hVal) * 0.03, 0.94, 0.98);
                        const rv = Math.round(rgh * 255);
                        imgRgh.data[o] = rv; imgRgh.data[o + 1] = rv; imgRgh.data[o + 2] = rv; imgRgh.data[o + 3] = 255;
                    }
                }
                ctxAlb.putImageData(imgAlb, 0, 0);
                ctxBmp.putImageData(imgBmp, 0, 0);
                ctxNrm.putImageData(imgNrm, 0, 0);
                ctxRgh.putImageData(imgRgh, 0, 0);

                const mkTex = (canvas, isSRGB) => {
                    const t = new THREE.CanvasTexture(canvas);
                    t.wrapS = THREE.RepeatWrapping;
                    t.wrapT = THREE.ClampToEdgeWrapping;
                    applySafeAnisotropy(t);
                    t.encoding = isSRGB ? THREE.sRGBEncoding : THREE.LinearEncoding;
                    t.needsUpdate = true;
                    return t;
                };
                return {
                    albedoMap: mkTex(cAlb, true),
                    bumpMap: mkTex(cBmp, false),
                    normalMap: mkTex(cNrm, false),
                    roughnessMap: mkTex(cRgh, false)
                };
            }
            // 纯哑光火卫几何法线暗面截断：严禁 bumpMap/掠射 Fresnel/envMap/IBL 在背光面冒出任何银白边
            const applyMatteMoonTerminatorShader = (mat) => {
                if (!mat) return;
                mat.customProgramCacheKey = () => 'mars-moon-matte-v1';
                mat.onBeforeCompile = (shader) => {
                    shader.vertexShader = shader.vertexShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vMarsMoonGeoNormalW;',
                            'varying vec3 vMarsMoonWorldPos;'
                        ].join('\n'))
                        .replace('#include <begin_vertex>', [
                            '#include <begin_vertex>',
                            'vMarsMoonGeoNormalW = normalize(mat3(modelMatrix) * objectNormal);',
                            'vMarsMoonWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
                        ].join('\n'));
                    shader.fragmentShader = shader.fragmentShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vMarsMoonGeoNormalW;',
                            'varying vec3 vMarsMoonWorldPos;'
                        ].join('\n'))
                        .replace('#include <lights_fragment_end>', [
                            '#include <lights_fragment_end>',
                            'vec3 mGeoN = normalize(vMarsMoonGeoNormalW);',
                            'vec3 mSunDirW = normalize(-vMarsMoonWorldPos);',
                            'float mGeoGate = smoothstep(-0.02, 0.10, dot(mGeoN, mSunDirW));',
                            'reflectedLight.directDiffuse *= mGeoGate;',
                            'reflectedLight.directSpecular = vec3(0.0);',
                            'reflectedLight.indirectSpecular = vec3(0.0);',
                            'reflectedLight.indirectDiffuse = min(reflectedLight.indirectDiffuse, diffuseColor.rgb * 0.025);'
                        ].join('\n'));
                };
            };
            const phobosPBR = makeMoonPBRMaps(1.3, true);
            const deimosPBR = makeMoonPBRMaps(4.7, false);
            const phobosMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: phobosPBR.albedoMap,
                bumpMap: phobosPBR.bumpMap,
                bumpScale: 0.012,
                normalMap: null,
                roughnessMap: null,
                roughness: 1.0,
                metalness: 0.0,
                emissive: 0x000000,
                emissiveIntensity: 0.0,
                envMapIntensity: 0.0,
                envMap: null
            });
            applyMatteMoonTerminatorShader(phobosMat);
            const phobosMesh = new THREE.Mesh(makePotatoMoonGeo(0.058, 1.3, 1.20, 0.86, 0.96, true), phobosMat);
            const deimosMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: deimosPBR.albedoMap,
                bumpMap: deimosPBR.bumpMap,
                bumpScale: 0.009,
                normalMap: null,
                roughnessMap: null,
                roughness: 1.0,
                metalness: 0.0,
                emissive: 0x000000,
                emissiveIntensity: 0.0,
                envMapIntensity: 0.0,
                envMap: null
            });
            applyMatteMoonTerminatorShader(deimosMat);
            const deimosMesh = new THREE.Mesh(makePotatoMoonGeo(0.036, 4.7, 1.12, 0.90, 0.98, false), deimosMat);
            tilt.add(phobosMesh);
            tilt.add(deimosMesh);

            // 异步加载真实扫描火卫 GLB（重算平滑法线 + 注入高对比 Sobel 法线/粗糙度 + 零 emissive 锐利晨昏线）
            if (typeof THREE.GLTFLoader === 'function') {
                const moonLoader = new THREE.GLTFLoader();
                const loadMoonGlb = (url, anchorMesh, targetRadius, pbrSet) => {
                    moonLoader.load(
                        url,
                        (gltf) => {
                            const model = gltf && gltf.scene;
                            if (!model) return;
                            const box = new THREE.Box3().setFromObject(model);
                            const size = box.getSize(new THREE.Vector3());
                            const center = box.getCenter(new THREE.Vector3());
                            const maxDim = Math.max(size.x, size.y, size.z) || 1;
                            const scale = (targetRadius * 2.0) / maxDim;

                            const wrapper = new THREE.Group();
                            model.position.sub(center);
                            wrapper.scale.setScalar(scale);
                            wrapper.add(model);

                            model.traverse((child) => {
                                if (!child.isMesh || !child.material) return;
                                if (child.geometry && typeof child.geometry.computeVertexNormals === 'function') {
                                    child.geometry.computeVertexNormals();
                                }
                                const mats = Array.isArray(child.material) ? child.material : [child.material];
                                mats.forEach((m) => {
                                    if (!m) return;
                                    if (m.map) {
                                        m.map.encoding = THREE.sRGBEncoding;
                                        applySafeAnisotropy(m.map);
                                        m.map.needsUpdate = true;
                                    } else if (pbrSet && pbrSet.albedoMap) {
                                        m.map = pbrSet.albedoMap;
                                    }
                                    if (pbrSet && pbrSet.bumpMap) {
                                        m.bumpMap = pbrSet.bumpMap;
                                        m.bumpScale = (targetRadius > 0.045) ? 0.012 : 0.009;
                                    }
                                    m.normalMap = null;
                                    m.roughnessMap = null;
                                    if ('metalnessMap' in m) m.metalnessMap = null;
                                    if ('emissiveMap' in m) m.emissiveMap = null;
                                    m.envMap = null;
                                    m.envMapIntensity = 0.0;
                                    if ('metalness' in m) m.metalness = 0.0;
                                    if ('roughness' in m) m.roughness = 1.0;
                                    if ('emissive' in m && m.emissive) {
                                        m.emissive.setHex(0x000000);
                                        m.emissiveIntensity = 0.0;
                                    }
                                    if (m.color) {
                                        // 柔和自然灰褐风化岩石色，避免纯黑或惨白高光
                                        m.color.setHex(m.map ? 0x9e9286 : 0x867b70);
                                    }
                                    applyMatteMoonTerminatorShader(m);
                                    m.needsUpdate = true;
                                });
                            });

                            anchorMesh.add(wrapper);
                            if (anchorMesh.material) anchorMesh.material.visible = false;
                        },
                        undefined,
                        () => { /* 加载失败静默保留高细分程序化 PBR 火卫 */ }
                    );
                };
                loadMoonGlb('./assets/models/phobos.glb', phobosMesh, 0.058, phobosPBR);
                loadMoonGlb('./assets/models/deimos.glb', deimosMesh, 0.036, deimosPBR);
            }

            scene.add(group);
            bodies.mars = { data, group, tiltGroup: tilt, mesh, mat, bodyMat: marsBodyMat, phobos: phobosMesh, deimos: deimosMesh, radius: data.cinRad };
        }

        // 5.5 木星：朱诺/卡西尼级非对称流体气带 + 涡旋大红斑与湍流尾迹 + 云顶微浮雕 + Minnaert 大气壳 + 4颗伽利略卫星凌日投影
        function createJupiter(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const moonPosArr = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
            const moonRadArr = [0.11, 0.095, 0.14, 0.125];

            const jupSunPos = new THREE.Vector3(0, 0, 0);
            const jupMat = createLogDepthShaderMaterial({
                uniforms: {
                    uTime: { value: 0 }, uAlbedo: { value: CONFIG.planetAlbedo },
                    uMoonPos: { value: moonPosArr }, uMoonRad: { value: moonRadArr },
                    uSunWorldPos: { value: jupSunPos }
                },
                vertexShader: `varying vec3 vN; varying vec3 vL; varying vec3 vW; void main(){ vL=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    uniform float uTime; uniform float uAlbedo;
                    uniform vec3 uMoonPos[4]; uniform float uMoonRad[4];
                    ${GLSL_NOISE}
                    // 真实天文木星非对称纬向色彩分布（告别生硬 sin 条纹）
                    vec3 jupiterZonalColor(float y, float detail){
                        vec3 ez     = vec3(0.84, 0.77, 0.65); // 赤道亮带
                        vec3 neb    = vec3(0.38, 0.16, 0.08); // 北赤道深棕红带
                        vec3 seb    = vec3(0.46, 0.21, 0.10); // 南赤道红褐带
                        vec3 ntrZ   = vec3(0.87, 0.82, 0.72); // 北热带奶油白带
                        vec3 strZ   = vec3(0.82, 0.76, 0.66); // 南热带浅象牙带
                        vec3 tempB  = vec3(0.54, 0.37, 0.23); // 温带赭棕细带
                        vec3 hiLat  = vec3(0.44, 0.40, 0.36); // 高纬暖灰带
                        vec3 polar  = vec3(0.20, 0.25, 0.34); // 朱诺实拍蓝灰极区气旋

                        vec3 c = ez;
                        c = mix(c, neb,   exp(-pow((y - 0.19) / 0.082, 2.0)) * (0.78 + 0.22 * detail));
                        c = mix(c, seb,   exp(-pow((y + 0.25) / 0.105, 2.0)) * (0.76 + 0.24 * detail));
                        c = mix(c, ntrZ,  exp(-pow((y - 0.34) / 0.068, 2.0)));
                        c = mix(c, strZ,  exp(-pow((y + 0.40) / 0.062, 2.0)));
                        c = mix(c, tempB, exp(-pow((y - 0.45) / 0.055, 2.0)) * 0.88);
                        c = mix(c, tempB, exp(-pow((y + 0.51) / 0.060, 2.0)) * 0.85);
                        c = mix(c, ntrZ,  exp(-pow((y - 0.56) / 0.048, 2.0)) * 0.75);
                        c = mix(c, hiLat, smoothstep(0.55, 0.78, abs(y)) * 0.78);
                        c = mix(c, polar, smoothstep(0.72, 0.96, abs(y)));
                        // 细密亚带纹
                        float subBands = sin(y * 54.0 + detail * 2.2) * 0.5 + 0.5;
                        c *= (0.90 + 0.18 * subBands);
                        return c;
                    }
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float lat = vL.y;
                        float lon = atan(vL.z, vL.x);

                        // 大红斑 (Great Red Spot) 绕流偏转 + 西侧标志性混沌湍流尾迹 (Turbulent Wake)
                        float dLon = mod(lon - 0.52 + 3.14159265, 6.2831853) - 3.14159265;
                        float dLat = lat + 0.33;
                        vec2 g = vec2(dLon / 0.29, dLat / 0.148);
                        float gR2 = dot(g, g);
                        float deflect = exp(-gR2 * 0.88) * 0.095 * sign(dLat);
                        float wakeMask = smoothstep(0.05, -0.35, dLon) * smoothstep(-1.45, -0.55, dLon) * exp(-pow((lat + 0.29) / 0.095, 2.0));

                        // 三级 Domain-Warped 流体急流剪切涡旋
                        vec3 sp = vec3(cos(lon) * 2.4, lat * 6.5, sin(lon) * 2.4);
                        float shear = sin(lat * 20.0) * 0.22;
                        float w1 = fbm(sp * 1.4 + vec3(uTime * 0.018, shear, 1.7)) - 0.5;
                        float w2 = fbm6(sp * 3.4 + vec3(w1 * 1.8 - uTime * 0.025, lat * 4.5, w1 * 1.4)) - 0.5;
                        float eddies = (ridgedFbm(sp * 6.2 + vec3(w2 * 2.2, 0.0, 3.1)) - 0.5) * (0.045 + wakeMask * 0.09);
                        float y = lat + deflect + w1 * 0.068 + w2 * 0.036 + eddies;

                        float microCloud = fbm6(vec3(cos(lon)*11.0 + w2*2.5, y*38.0, sin(lon)*11.0));
                        vec3 col = jupiterZonalColor(y, microCloud);

                        // 赤道带北缘标志性深蓝灰气旋花边 (Equatorial Festoons) + 白色氨冰上升羽毛
                        float festBand = exp(-pow((y - 0.115) / 0.032, 2.0));
                        float festN    = smoothstep(0.50, 0.82, fbm(vec3(cos(lon)*6.5, y*18.0, sin(lon)*6.5 + 2.4)));
                        col = mix(col, vec3(0.24, 0.30, 0.38), festBand * festN * 0.72);
                        col = mix(col, vec3(0.92, 0.90, 0.85), wakeMask * smoothstep(0.52, 0.84, microCloud) * 0.62);

                        // 多层旋转涡旋大红斑（苍白凹槽外环 + 砖红风暴眼墙 + 暖橙旋臂）
                        float gDist = sqrt(gR2);
                        if(gDist < 1.38){
                            float ang = atan(g.y, g.x) + (1.38 - gDist) * 4.4 - uTime * 0.22;
                            float spNoise = fbm6(vec3(cos(ang) * gDist * 3.4, sin(ang) * gDist * 3.4, 2.1));
                            float collar  = smoothstep(1.32, 0.98, gDist) * smoothstep(0.68, 0.95, gDist);
                            float body    = smoothstep(1.02, 0.48, gDist);
                            float eye     = smoothstep(0.32, 0.05, gDist);
                            col = mix(col, vec3(0.88, 0.83, 0.74), collar * 0.68);
                            vec3 grsCol = mix(vec3(0.54, 0.13, 0.055), vec3(0.84, 0.34, 0.14), spNoise);
                            grsCol = mix(grsCol, vec3(0.45, 0.10, 0.045), eye * 0.45);
                            col = mix(col, grsCol, body * 0.96);
                        }

                        // 南温带白卵风暴链 (Oval BA + 珍珠风暴)
                        vec2 o1 = vec2(mod(lon + 1.15 + 3.14159, 6.28318) - 3.14159, lat + 0.50) / vec2(0.125, 0.062);
                        vec2 o2 = vec2(mod(lon - 1.45 + 3.14159, 6.28318) - 3.14159, lat + 0.53) / vec2(0.095, 0.050);
                        vec2 o3 = vec2(mod(lon + 2.35 + 3.14159, 6.28318) - 3.14159, lat + 0.52) / vec2(0.088, 0.048);
                        float ovals = exp(-dot(o1, o1) * 3.2) + exp(-dot(o2, o2) * 3.5) + exp(-dot(o3, o3) * 3.6);
                        col = mix(col, vec3(0.91, 0.89, 0.84), clamp(ovals * 0.82, 0.0, 0.88));

                        // 实时计算 4 颗伽利略卫星投射在木星云顶的锐利黑色圆形凌日阴影
                        float transitShadow = 1.0;
                        for(int i = 0; i < 4; i++){
                            vec3 toM = uMoonPos[i] - vW;
                            float proj = dot(toM, L);
                            if(proj > 0.0){
                                float perp = length(toM - L * proj);
                                float s = smoothstep(uMoonRad[i] * 0.80, uMoonRad[i] * 1.14, perp);
                                transitShadow = min(transitShadow, mix(0.012, 1.0, s));
                            }
                        }

                        // 云顶高度微浮雕 + 气态巨行星柔和临边昏暗 + 宽过渡晨昏线（消除冷蓝灰夜侧偏色）
                        float ndl = dot(N, L);
                        float ndv = max(dot(N, V), 0.001);
                        float wrapDiff = pow(clamp((ndl + 0.10) / 1.10, 0.0, 1.0), 1.08);
                        float limbDark = mix(0.64, 1.02, pow(ndv, 0.38));
                        float cloudRelief = 0.94 + 0.12 * microCloud;
                        vec3 rawDay = col * wrapDiff * limbDark * cloudRelief * transitShadow * 0.92 * uAlbedo;
                        vec3 dayCol = rawDay / (vec3(1.0) + rawDay * 0.30);
                        vec3 nightCol = col * vec3(0.025, 0.023, 0.020) * mix(1.0, 0.25, wrapDiff);

                        gl_FragColor = vec4(dayCol + nightCol, 1.0);
                    }
                `
            });
            const jupBodyMat = makePlanetMaterial('jupiter', false, jupMat);
            jupBodyMat.color.setHex(0xd8cfc2);
            jupBodyMat.roughness = 0.98;
            jupBodyMat.metalness = 0.0;
            jupBodyMat.envMap = null;
            jupBodyMat.envMapIntensity = 0.0;
            if (jupBodyMat.map) {
                jupBodyMat.map.encoding = THREE.sRGBEncoding;
                applySafeAnisotropy(jupBodyMat.map);
                jupBodyMat.map.needsUpdate = true;
            }
            if (!jupBodyMat.userData._jupiterTransitPatched) {
                jupBodyMat.userData._jupiterTransitPatched = true;
                jupBodyMat.onBeforeCompile = shader => {
                    shader.uniforms.uMoonPos = jupMat.uniforms.uMoonPos;
                    shader.uniforms.uMoonRad = jupMat.uniforms.uMoonRad;
                    shader.uniforms.uSunWorldPos = jupMat.uniforms.uSunWorldPos;
                    shader.vertexShader = shader.vertexShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vJupWorldPos;',
                            'varying vec3 vJupWorldNormal;'
                        ].join('\n'))
                        .replace('#include <worldpos_vertex>', [
                            '#include <worldpos_vertex>',
                            'vJupWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
                            'vJupWorldNormal = normalize(mat3(modelMatrix) * objectNormal);'
                        ].join('\n'));
                    shader.fragmentShader = shader.fragmentShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vJupWorldPos;',
                            'varying vec3 vJupWorldNormal;',
                            'uniform vec3 uMoonPos[4];',
                            'uniform float uMoonRad[4];',
                            'uniform vec3 uSunWorldPos;'
                        ].join('\n'))
                        .replace('#include <lights_fragment_end>', [
                            '#include <lights_fragment_end>',
                            'vec3 jupL = normalize(uSunWorldPos - vJupWorldPos);',
                            'vec3 jupN = normalize(vJupWorldNormal);',
                            'vec3 jupV = normalize(cameraPosition - vJupWorldPos);',
                            'float jupNdl = dot(jupN, jupL);',
                            'float jupNdv = max(dot(jupN, jupV), 0.001);',
                            'float jupWrap = clamp((jupNdl + 0.10) / 1.10, 0.0, 1.0);',
                            'float jupDiffuse = pow(jupWrap, 1.08);',
                            'float jupLimb = mix(0.64, 1.02, pow(jupNdv, 0.38));',
                            'float jupSunFace = smoothstep(-0.08, 0.06, jupNdl);',
                            'float transitShadow = 1.0;',
                            'if (jupSunFace > 0.001) {',
                            '    for (int i = 0; i < 4; i++) {',
                            '        vec3 toM = uMoonPos[i] - vJupWorldPos;',
                            '        float proj = dot(toM, jupL);',
                            '        if (proj > 0.0) {',
                            '            float perp = length(toM - jupL * proj);',
                            '            float s = smoothstep(uMoonRad[i] * 0.72, uMoonRad[i] * 1.18, perp);',
                            '            transitShadow = min(transitShadow, mix(0.035, 1.0, s));',
                            '        }',
                            '    }',
                            '}',
                            'float jupShadow = mix(1.0, transitShadow, jupSunFace);',
                            'vec3 jupRawDirect = diffuseColor.rgb * jupDiffuse * jupLimb * jupShadow * 0.88;',
                            'reflectedLight.directDiffuse = jupRawDirect / (vec3(1.0) + jupRawDirect * 0.32);',
                            'reflectedLight.indirectDiffuse = (diffuseColor.rgb * vec3(0.026, 0.024, 0.021) + vec3(0.006, 0.005, 0.004)) * mix(1.0, 0.30, jupWrap);',
                            'reflectedLight.directSpecular *= jupShadow * 0.04;',
                            'reflectedLight.indirectSpecular = vec3(0.0);'
                        ].join('\n'));
                };
            }
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), jupBodyMat);
            mesh.scale.set(1, 0.935, 1);
            // 初始自转相位角对齐大红斑至向阳 3/4 侧光黄金位置
            mesh.rotation.y = initialPhases.jupiter + Math.PI * 0.42;
            tilt.add(mesh);

            // 木星稀薄高空瑞利散射薄雾外圈
            const jAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
                vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vW;
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float rim = pow(clamp(1.0 - dot(-N, V), 0.0, 1.0), 5.6);
                        float dayF = smoothstep(-0.10, 0.32, dot(N, L));
                        gl_FragColor = vec4(vec3(0.62, 0.56, 0.48) * rim * dayF * 0.11, 1.0);
                    }
                `
            });
            const jAtmo = new THREE.Mesh(new THREE.SphereGeometry(1.022, 56, 40), jAtmoMat);
            jAtmo.scale.set(1, 0.935, 1);
            tilt.add(jAtmo);

            // 木星暗微尘光环（1.35x - 1.85x，沿木星赤道面，含木星本体解析阴影）
            const jupRingGeo = new THREE.RingGeometry(1.35, 1.85, 160, 2);
            jupRingGeo.rotateX(-Math.PI / 2);
            const jupRingMat = createLogDepthShaderMaterial({
                transparent: true,
                depthWrite: false,
                depthTest: true,
                side: THREE.DoubleSide,
                uniforms: {
                    uPlanetCenter: { value: new THREE.Vector3() },
                    uPlanetRadius: { value: data.cinRad },
                    uSunWorldPos: jupMat.uniforms.uSunWorldPos,
                    uAlbedo: { value: CONFIG.planetAlbedo }
                },
                vertexShader: [
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'void main() {',
                    '    vL = position;',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'uniform vec3 uPlanetCenter;',
                    'uniform float uPlanetRadius;',
                    'uniform vec3 uSunWorldPos;',
                    'uniform float uAlbedo;',
                    'void main() {',
                    '    float r = length(vL.xz);',
                    '    float innerFade = smoothstep(1.35, 1.56, r);',
                    '    float outerFade = 1.0 - smoothstep(1.62, 1.85, r);',
                    '    float mainBand = smoothstep(1.48, 1.62, r) * (1.0 - smoothstep(1.66, 1.82, r));',
                    '    float fineBands = 0.88 + 0.07 * sin(r * 110.0) + 0.05 * cos(r * 220.0 + 0.9);',
                    '    float dens = pow(innerFade * outerFade, 1.35) * (0.42 + 0.58 * mainBand) * fineBands;',
                    '    if (dens < 0.002) discard;',
                    '    vec3 L = normalize(uSunWorldPos - vW);',
                    '    vec3 V = normalize(cameraPosition - vW);',
                    '    vec3 rel = vW - uPlanetCenter;',
                    '    float proj = dot(rel, L);',
                    '    float shadow = 1.0;',
                    '    if (proj < 0.0) {',
                    '        float perp = length(rel - L * proj) / uPlanetRadius;',
                    '        shadow = smoothstep(0.92, 1.04, perp);',
                    '    }',
                    '    float fwd = pow(max(0.0, dot(-L, V)), 3.2);',
                    '    float graze = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 1.8);',
                    '    float angleLift = clamp(fwd * 0.78 + graze * 0.34, 0.0, 1.0);',
                    '    vec3 baseCol = mix(vec3(0.20, 0.175, 0.148), vec3(0.262, 0.223, 0.181), mainBand * 0.72);',
                    '    float scatter = mix(0.72, 1.35, angleLift);',
                    '    float alpha = clamp(dens * mix(0.022, 0.085, angleLift), 0.0, 0.095);',
                    '    vec3 finalCol = baseCol * scatter * shadow * uAlbedo;',
                    '    gl_FragColor = vec4(finalCol, alpha);',
                    '}'
                ].join('\n')
            });
            const jupRing = new THREE.Mesh(jupRingGeo, jupRingMat);
            tilt.add(jupRing);

            // 4 颗伽利略卫星独立写实程序化着色器（切线空间有限差分凹凸法线 + Voyager/Galileo 真实线性反照率）
            const sunDirAngleAtJup = initialPhases.jupiter + Math.PI;
            const gDefs = [
                { name: 'Io',       type: 0, dist: 1.72, rad: 0.072, speed: 1.60, phase: sunDirAngleAtJup - 0.10 },
                { name: 'Europa',   type: 1, dist: 2.28, rad: 0.062, speed: 0.95, phase: sunDirAngleAtJup + 0.42 },
                { name: 'Ganymede', type: 2, dist: 3.05, rad: 0.095, speed: 0.55, phase: sunDirAngleAtJup + 2.15 },
                { name: 'Callisto', type: 3, dist: 3.92, rad: 0.086, speed: 0.30, phase: sunDirAngleAtJup - 1.85 }
            ];
            const galileanMoons = gDefs.map(gd => {
                const mMat = createLogDepthShaderMaterial({
                    uniforms: { uType: { value: gd.type }, uAlbedo: { value: CONFIG.planetAlbedo } },
                    vertexShader: `
                        varying vec3 vN; varying vec3 vL; varying vec3 vW;
                        varying vec3 vWT; varying vec3 vWB;
                        void main(){
                            vL = normalize(position);
                            vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                            vec3 lT = normalize(cross(up, vL));
                            vec3 lB = cross(vL, lT);
                            mat3 m3 = mat3(modelMatrix);
                            vN  = normalize(m3 * normal);
                            vWT = normalize(m3 * lT);
                            vWB = normalize(m3 * lB);
                            vec4 w = modelMatrix * vec4(position, 1.0);
                            vW = w.xyz;
                            gl_Position = projectionMatrix * viewMatrix * w;
                        }
                    `,
                    fragmentShader: `
                        precision highp float;
                        varying vec3 vN; varying vec3 vL; varying vec3 vW;
                        varying vec3 vWT; varying vec3 vWB;
                        uniform float uType; uniform float uAlbedo;
                        ${GLSL_NOISE}
                        float moonH(vec3 p){
                            if(uType < 0.5){
                                // 木卫一 Io：火山盾丘与塌陷破火山口
                                float cal = craterProfile(worley(p * 5.5 + 1.1), 0.34) * 0.45;
                                return 0.5 + cal + (fbm(p * 6.0) - 0.5) * 0.25;
                            } else if(uType < 1.5){
                                // 木卫二 Europa：冰壳微隆起裂谷带 (Lineae)
                                float r1 = smoothstep(0.14, 0.01, abs(snoise(p * 7.5 + 0.6)));
                                float r2 = smoothstep(0.11, 0.01, abs(snoise(p * 13.0 + 3.4))) * 0.65;
                                return 0.5 + (r1 + r2) * 0.16 + (fbm(p * 9.0) - 0.5) * 0.10;
                            } else {
                                // 木卫三/四：古老冰岩重撞击环形山与沟槽地貌
                                return 0.5 + multiCraterField(p * 1.2) * 0.72 + (fbm(p * 6.5) - 0.5) * 0.22;
                            }
                        }
                        void main(){
                            vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                            vec3 up = abs(vL.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                            vec3 lT = normalize(cross(up, vL)), lB = cross(vL, lT);
                            float eps = 0.008;
                            float h0 = moonH(vL), hx = moonH(normalize(vL + lT * eps)), hy = moonH(normalize(vL + lB * eps));
                            float bumpStr = (uType > 0.5 && uType < 1.5) ? 6.8 : 11.5;
                            vec3 bumpN = normalize(N + (normalize(vWT) * (h0 - hx) + normalize(vWB) * (h0 - hy)) * bumpStr);

                            vec3 col = vec3(0.4);
                            vec3 emissive = vec3(0.0);
                            float micro = fbm(vL * 24.0);
                            if(uType < 0.5){
                                // 木卫一 Io：柔和斑驳淡硫磺黄 / 奶白二氧化硫霜 / 浅赭石火山平原 + 极少量暗褐破火山口斑块 + 5处羽化余烬微光热点
                                float n1 = fbm6(vL * 3.6);
                                float n2 = fbm(vL * 6.8 + 1.9);
                                float frost = smoothstep(0.56, 0.84, fbm(vL * 5.2 + 2.7));
                                float ochre = smoothstep(0.42, 0.78, fbm(vL * 4.4 - 1.3));
                                // 低饱和柔和漫反射底色（避免高饱和荧光橙）
                                col = mix(vec3(0.62, 0.56, 0.34), vec3(0.72, 0.68, 0.48), n1);
                                col = mix(col, vec3(0.54, 0.40, 0.23), ochre * 0.42);
                                col = mix(col, vec3(0.78, 0.76, 0.69), frost * 0.46);
                                // 仅 5 处分布不均、大小不一的不规则热点（无密集均布圆点）
                                float warp = (fbm(vL * 14.0 + 3.1) - 0.5) * 0.022;
                                float h1 = smoothstep(0.080, 0.014, distance(vL, normalize(vec3( 0.68,  0.22,  0.70))) + warp);
                                float h2 = smoothstep(0.056, 0.010, distance(vL, normalize(vec3(-0.74, -0.18,  0.65))) + warp * 0.8);
                                float h3 = smoothstep(0.064, 0.012, distance(vL, normalize(vec3(-0.22,  0.44, -0.87))) - warp * 0.9);
                                float h4 = smoothstep(0.048, 0.008, distance(vL, normalize(vec3( 0.35, -0.52, -0.78))) + warp * 0.7);
                                float h5 = smoothstep(0.052, 0.010, distance(vL, normalize(vec3(-0.56,  0.66,  0.50))) - warp * 0.6);
                                float pateraPatch = clamp(h1 + h2 + h3 + h4 + h5, 0.0, 1.0);
                                float darkStain = smoothstep(0.62, 0.90, fbm(vL * 8.5 - 2.1)) * 0.22;
                                col = mix(col, vec3(0.24, 0.16, 0.10), clamp(pateraPatch * 0.62 + darkStain, 0.0, 0.75));
                                // 暗面火山余烬自发光：收敛为 5 处微小暗红/深橙羽化点，强度 0.42
                                float lavaMask = clamp(h1 * 0.92 + h2 * 0.70 + h3 * 0.78 + h4 * 0.62 + h5 * 0.58, 0.0, 1.0);
                                float nightMask = smoothstep(0.04, -0.32, dot(N, L));
                                vec3 emberCol = mix(vec3(0.50, 0.08, 0.02), vec3(0.84, 0.24, 0.04), lavaMask * lavaMask);
                                emissive = emberCol * lavaMask * nightMask * 0.42 * n2;
                            } else if(uType < 1.5){
                                // 木卫二 Europa：明亮微暖水冰壳 + 细密红褐色盐渍双脊裂隙
                                float chaos = smoothstep(0.52, 0.82, fbm6(vL * 4.5 + 1.8));
                                float l1 = smoothstep(0.12, 0.008, abs(snoise(vL * 7.5 + 0.6)));
                                float l2 = smoothstep(0.09, 0.008, abs(snoise(vL * 13.0 + 3.4))) * 0.65;
                                col = mix(vec3(0.68, 0.64, 0.56), vec3(0.44, 0.32, 0.22), chaos * 0.45);
                                col = mix(col, vec3(0.32, 0.18, 0.11), clamp(l1 + l2, 0.0, 0.82));
                            } else if(uType < 2.5){
                                // 木卫三 Ganymede：伽利略暗区 + 较年轻亮色冰沟槽 + 亮冰溅射坑
                                float darkReg = smoothstep(0.38, 0.68, fbm6(vL * 3.4));
                                float grooves = ridgedFbm(vL * 14.0) * 0.16;
                                float iceRay  = smoothstep(0.28, 0.05, worley(vL * 6.3 + vec3(4.2, -1.7, 3.5))) * 0.26;
                                col = mix(vec3(0.15, 0.14, 0.125), vec3(0.42, 0.39, 0.35), darkReg) + vec3(grooves + iceRay);
                            } else {
                                // 木卫四 Callisto：深炭黑古老冰岩表面 + 密集星点状亮白冰撞击坑
                                float base = fbm6(vL * 4.8);
                                float brightPits = smoothstep(0.22, 0.04, worley(vL * 13.7 + vec3(-2.1, 5.4, 1.8))) * 0.34;
                                col = mix(vec3(0.085, 0.080, 0.075), vec3(0.22, 0.20, 0.18), base) + vec3(0.55, 0.56, 0.58) * brightPits;
                            }
                            col *= (0.86 + 0.28 * micro);
                            float photo = mix(orenNayar(bumpN, L, V, 0.94), lommelSeeliger(dot(bumpN, L), dot(N, V)), 0.48);
                            float horizon = smoothstep(-0.02, 0.06, dot(N, L));
                            gl_FragColor = vec4(col * photo * horizon * 1.48 * uAlbedo + emissive, 1.0);
                        }
                    `
                });
                const m = new THREE.Mesh(new THREE.SphereGeometry(gd.rad, 36, 28), mMat);
                tilt.add(m);
                return { mesh: m, mat: mMat, def: gd };
            });

            scene.add(group);
            bodies.jupiter = { data, group, tiltGroup: tilt, mesh, mat: jupMat, faintRing: jupRing, faintRingMat: jupRingMat, galileanMoons, moonPosArr, moonRadArr, radius: data.cinRad };
        }

        // 5.6 土星：卡西尼实拍奶油金/浅橄榄非对称氨雾气带 + 北极六边形中央旋涡 + 环光反照 + 超精细光散射土星环 + 橙雾土卫六
        function createSaturn(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const saturnMat = createLogDepthShaderMaterial({
                uniforms: {
                    uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
                    uPlanetCenter: { value: new THREE.Vector3() },
                    uPlanetRadius: { value: data.cinRad },
                    uAlbedo: { value: CONFIG.planetAlbedo }
                },
                vertexShader: `varying vec3 vN; varying vec3 vL; varying vec3 vW; void main(){ vL=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    uniform vec3 uRingNormal; uniform vec3 uPlanetCenter; uniform float uPlanetRadius; uniform float uAlbedo;
                    ${GLSL_NOISE}
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float lat = vL.y;
                        float lon = atan(vL.z, vL.x);

                        // 柔和丝滑的高空氨雾带 + 极轻微纬向波动（卡西尼真彩色）
                        float wave = (fbm(vec3(cos(lon)*2.2, lat*10.0, sin(lon)*2.2)) - 0.5) * 0.028;
                        float y = lat + wave;

                        vec3 eqBright = vec3(0.88, 0.81, 0.62);
                        vec3 midGold  = vec3(0.74, 0.63, 0.44);
                        vec3 warmBelt = vec3(0.58, 0.47, 0.31);
                        vec3 oliveHi  = vec3(0.46, 0.48, 0.40);
                        vec3 polarTea = vec3(0.22, 0.34, 0.38);

                        vec3 col = midGold;
                        col = mix(col, eqBright, exp(-pow(y / 0.19, 2.0)) * 0.85);
                        col = mix(col, warmBelt, exp(-pow((y - 0.28) / 0.085, 2.0)) * 0.65);
                        col = mix(col, warmBelt, exp(-pow((y + 0.30) / 0.095, 2.0)) * 0.62);
                        col = mix(col, eqBright * 0.94, exp(-pow((y - 0.44) / 0.065, 2.0)) * 0.55);
                        col = mix(col, oliveHi, smoothstep(0.54, 0.80, abs(y)) * 0.68);
                        float fineBands = sin(y * 62.0) * 0.5 + 0.5;
                        col *= (0.93 + 0.13 * fineBands);

                        // 北极六边形风暴 (North Polar Hexagon) + 深邃中心眼旋涡
                        if(vL.y > 0.72){
                            float ang = atan(vL.z, vL.x);
                            float r = length(vL.xz);
                            float hexR = r * cos(mod(ang + 0.5236, 1.0472) - 0.5236);
                            float hexEdge = smoothstep(0.24, 0.19, abs(hexR - 0.25)) * smoothstep(0.75, 0.88, vL.y);
                            col = mix(col, polarTea, smoothstep(0.80, 0.95, vL.y) * 0.82);
                            col = mix(col, vec3(0.78, 0.70, 0.52), hexEdge * 0.50);
                            col = mix(col, vec3(0.10, 0.16, 0.20), smoothstep(0.96, 0.995, vL.y) * 0.75);
                        }

                        // 土星环投射到云顶上的精细多带阴影
                        float denom = dot(L, uRingNormal);
                        float ringShadow = 1.0;
                        if(abs(denom) > 0.001){
                            float t = dot(uPlanetCenter - vW, uRingNormal) / denom;
                            if(t > 0.0){
                                float rr = length((vW + L * t) - uPlanetCenter) / uPlanetRadius;
                                if(rr > 1.18 && rr < 2.38){
                                    float cOp = smoothstep(1.18, 1.24, rr) * (1.0 - smoothstep(1.48, 1.52, rr)) * 0.24;
                                    float bOp = smoothstep(1.48, 1.53, rr) * (1.0 - smoothstep(1.90, 1.93, rr)) * 0.84;
                                    float aOp = smoothstep(1.99, 2.02, rr) * (1.0 - smoothstep(2.34, 2.38, rr)) * 0.60;
                                    float encke = smoothstep(2.252, 2.260, rr) * (1.0 - smoothstep(2.276, 2.284, rr));
                                    float opacity = clamp(cOp + bOp + aOp * (1.0 - encke * 0.9), 0.0, 0.88);
                                    ringShadow = 1.0 - opacity;
                                }
                            }
                        }

                        float ndl = dot(N, L);
                        float ndv = max(dot(N, V), 0.0);
                        float atmoLight = minnaert(ndl, ndv, 1.16);

                        // 物理环光反照 (Ring-shine) 柔和照亮土星背光夜面
                        float nightMask = smoothstep(0.16, -0.32, ndl);
                        float sunSide = sign(dot(L, uRingNormal));
                        float ringHemi = smoothstep(-0.15, 0.45, vL.y * sunSide) * (1.0 - abs(vL.y) * 0.65);
                        vec3 ringShine = vec3(0.11, 0.095, 0.072) * nightMask * (0.28 + 0.72 * ringHemi) * 0.88;

                        // 卡西尼实拍特有的柔和金蓝高层薄雾边缘
                        vec3 atmoRim = mix(vec3(0.86, 0.78, 0.58), vec3(0.55, 0.74, 0.92), smoothstep(0.3, 0.9, abs(lat)))
                                     * pow(1.0 - ndv, 4.0) * smoothstep(-0.08, 0.32, ndl) * 0.26;
                        gl_FragColor = vec4(col * atmoLight * ringShadow * 1.38 * uAlbedo + col * ringShine + atmoRim, 1.0);
                    }
                `
            });
            const saturnBodyMat = makePlanetMaterial('saturn', false, saturnMat);
            if (saturnBodyMat.map) applySafeAnisotropy(saturnBodyMat.map);
            if (!saturnBodyMat.userData._saturnRingShadowPatched) {
                saturnBodyMat.userData._saturnRingShadowPatched = true;
                saturnBodyMat.onBeforeCompile = shader => {
                    shader.uniforms.uRingNormal = saturnMat.uniforms.uRingNormal;
                    shader.uniforms.uPlanetCenter = saturnMat.uniforms.uPlanetCenter;
                    shader.uniforms.uPlanetRadius = saturnMat.uniforms.uPlanetRadius;
                    shader.vertexShader = shader.vertexShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vSaturnWorldPos;',
                            'varying vec3 vSaturnWorldNormal;'
                        ].join('\n'))
                        .replace('#include <worldpos_vertex>', [
                            '#include <worldpos_vertex>',
                            'vSaturnWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
                            'vSaturnWorldNormal = normalize(mat3(modelMatrix) * objectNormal);'
                        ].join('\n'));
                    shader.fragmentShader = shader.fragmentShader
                        .replace('#include <common>', [
                            '#include <common>',
                            'varying vec3 vSaturnWorldPos;',
                            'varying vec3 vSaturnWorldNormal;',
                            'uniform vec3 uRingNormal;',
                            'uniform vec3 uPlanetCenter;',
                            'uniform float uPlanetRadius;'
                        ].join('\n'))
                        .replace('#include <lights_fragment_end>', [
                            '#include <lights_fragment_end>',
                            'vec3 satL = normalize(-vSaturnWorldPos);',
                            'float satDenom = dot(satL, uRingNormal);',
                            'float satRingShadow = 1.0;',
                            'if (abs(satDenom) > 0.002) {',
                            '    float satT = dot(uPlanetCenter - vSaturnWorldPos, uRingNormal) / satDenom;',
                            '    if (satT > 0.0) {',
                            '        float rr = length((vSaturnWorldPos + satL * satT) - uPlanetCenter) / max(uPlanetRadius, 0.001);',
                            '        if (rr > 1.16 && rr < 2.40) {',
                            '            float cOp = smoothstep(1.16, 1.24, rr) * (1.0 - smoothstep(1.48, 1.52, rr)) * 0.24;',
                            '            float bOp = smoothstep(1.48, 1.53, rr) * (1.0 - smoothstep(1.90, 1.93, rr)) * 0.78;',
                            '            float aOp = smoothstep(1.99, 2.02, rr) * (1.0 - smoothstep(2.34, 2.38, rr)) * 0.56;',
                            '            float encke = smoothstep(2.250, 2.260, rr) * (1.0 - smoothstep(2.276, 2.286, rr));',
                            '            float rOp = clamp(cOp + bOp + aOp * (1.0 - encke * 0.9), 0.0, 0.80);',
                            '            satRingShadow = 1.0 - rOp * smoothstep(0.002, 0.03, abs(satDenom));',
                            '        }',
                            '    }',
                            '}',
                            'reflectedLight.directDiffuse *= satRingShadow;',
                            'reflectedLight.directSpecular *= satRingShadow;',
                            'float satNdl = dot(normalize(vSaturnWorldNormal), satL);',
                            'float satNight = smoothstep(0.18, -0.32, satNdl);',
                            'float satSunSide = sign(satDenom);',
                            'float satLat = dot(normalize(vSaturnWorldPos - uPlanetCenter), uRingNormal);',
                            'float satRingHemi = smoothstep(-0.18, 0.45, satLat * satSunSide) * (1.0 - abs(satLat) * 0.65);',
                            'reflectedLight.indirectDiffuse += vec3(0.045, 0.038, 0.028) * satNight * (0.35 + 0.65 * satRingHemi);'
                        ].join('\n'));
                };
            }
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), saturnBodyMat);
            mesh.scale.set(1, 0.902, 1);
            tilt.add(mesh);

            // 土星稀薄高层薄雾外圈
            const sAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
                vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vW;
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float rim = pow(clamp(1.0 - dot(-N, V), 0.0, 1.0), 5.6);
                        float dayF = smoothstep(-0.10, 0.30, dot(N, L));
                        gl_FragColor = vec4(vec3(0.84, 0.78, 0.62) * rim * dayF * 0.45, 1.0);
                    }
                `
            });
            const sAtmo = new THREE.Mesh(new THREE.SphereGeometry(1.024, 56, 40), sAtmoMat);
            sAtmo.scale.set(1, 0.902, 1);
            tilt.add(sAtmo);

            // 超精细多频冰粒土星环：D/C 环半透明层 + B 环 + 卡西尼缝 + A 环 + 恩克缝 + 基勒缝 + 柔和大气折射半影
            const ringGeo = new THREE.RingGeometry(1.16, 2.38, 180, 2);
            ringGeo.rotateX(-Math.PI / 2);
            const ringMat = createLogDepthShaderMaterial({
                transparent: true, side: THREE.DoubleSide, depthWrite: false,
                uniforms: {
                    uPlanetCenter: { value: new THREE.Vector3() },
                    uPlanetRadius: { value: data.cinRad },
                    uRingTranslucency: { value: CONFIG.ringTranslucency },
                    uAlbedo: { value: CONFIG.planetAlbedo }
                },
                vertexShader: `varying vec3 vL; varying vec3 vW; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vL; varying vec3 vW;
                    uniform vec3 uPlanetCenter; uniform float uPlanetRadius;
                    uniform float uRingTranslucency; uniform float uAlbedo;
                    void main(){
                        float r = length(vL.xz);
                        float cRing = smoothstep(1.17, 1.24, r) * (1.0 - smoothstep(1.48, 1.52, r)) * 0.25;
                        float bRing = smoothstep(1.48, 1.53, r) * (1.0 - smoothstep(1.90, 1.93, r)) * 0.92;
                        float cassiniDust = smoothstep(1.92, 1.95, r) * (1.0 - smoothstep(1.97, 2.00, r)) * 0.045;
                        float aRing = smoothstep(1.99, 2.02, r) * (1.0 - smoothstep(2.34, 2.38, r)) * 0.66;
                        float encke = smoothstep(2.252, 2.259, r) * (1.0 - smoothstep(2.275, 2.282, r));
                        float keeler = smoothstep(2.345, 2.349, r) * (1.0 - smoothstep(2.354, 2.358, r));
                        // 多重非谐波冰环密纹（避免单一正弦规律伪影）
                        float ringlets = 0.76
                                       + 0.11 * sin(r * 92.0)
                                       + 0.07 * cos(r * 217.0 + 1.3)
                                       + 0.04 * sin(r * 410.0 - 0.7)
                                       + 0.025 * cos(r * 680.0);
                        float dens = (cRing + bRing + cassiniDust + aRing * (1.0 - encke * 0.95) * (1.0 - keeler * 0.85)) * ringlets;

                        vec3 colC = vec3(0.36, 0.34, 0.32);
                        vec3 colB = vec3(0.92, 0.85, 0.72);
                        vec3 colA = vec3(0.75, 0.70, 0.61);
                        vec3 baseCol = mix(colC, colB, smoothstep(1.46, 1.56, r));
                        baseCol = mix(baseCol, colA, smoothstep(1.94, 2.02, r));
                        baseCol *= (0.90 + 0.16 * sin(r * 165.0));

                        vec3 L = normalize(-vW), V = normalize(cameraPosition - vW);
                        vec3 rel = vW - uPlanetCenter;
                        float proj = dot(rel, L);
                        float shadow = 1.0;
                        vec3 penumbraTint = vec3(1.0);
                        if(proj < 0.0){
                            float perp = length(rel - L * proj) / uPlanetRadius;
                            shadow = smoothstep(0.89, 1.08, perp);
                            float penEdge = smoothstep(0.89, 0.99, perp) * (1.0 - smoothstep(0.99, 1.09, perp));
                            penumbraTint = mix(vec3(1.0), vec3(1.08, 0.90, 0.76), penEdge * 0.45);
                        }
                        // 冰粒前向米氏透射 + 后向冲日效应 (Opposition Surge)，克制亮度防止触发全局 Bloom 泛白
                        float fwd = pow(max(0.0, dot(-L, V)), 4.0) * 0.38 * min(uRingTranslucency, 1.5);
                        float opp = pow(max(0.0, dot(L, V)), 6.0) * 0.14;
                        float scatter = 0.50 + fwd + opp;
                        vec3 ringRgb = baseCol * penumbraTint * scatter * shadow * 1.02 * uAlbedo;
                        float ringPeak = max(ringRgb.r, max(ringRgb.g, ringRgb.b));
                        if (ringPeak > 0.90) ringRgb *= (0.90 / ringPeak);
                        gl_FragColor = vec4(ringRgb, clamp(dens, 0.0, 0.94));
                    }
                `
            });
            tilt.add(new THREE.Mesh(ringGeo, ringMat));

            // 土卫六 Titan（1024×512 程序化雾霾云带 PBR 漫反射+法线+粗糙度贴图 + 金橙色浓密氮气/甲烷 Fresnel 大气晕壳）
            const titanGroup = new THREE.Group();
            const titanMaps = (() => {
                const W = 1024, H = 512;
                const cAlb = document.createElement('canvas'); cAlb.width = W; cAlb.height = H;
                const ctxA = cAlb.getContext('2d');
                const imgA = ctxA.createImageData(W, H);
                const cNrm = document.createElement('canvas'); cNrm.width = W; cNrm.height = H;
                const ctxN = cNrm.getContext('2d');
                const imgN = ctxN.createImageData(W, H);
                const hField = new Float32Array(W * H);
                for (let y = 0; y < H; y++) {
                    const v = y / (H - 1);
                    const lat = (v - 0.5) * 2.0; // -1..1 (北极负向 / 南极正向)
                    const polarNorth = Math.exp(-Math.pow((lat + 0.88) / 0.24, 2.0));
                    const polarSouth = Math.exp(-Math.pow((lat - 0.92) / 0.20, 2.0)) * 0.28;
                    const latGrad = Math.cos(lat * Math.PI * 0.45); // 赤道微亮、高纬柔和变暗
                    const latBand = Math.sin(lat * 6.5) * 0.025 + Math.sin(lat * 13.0) * 0.012;
                    for (let x = 0; x < W; x++) {
                        const u = x / W;
                        const phi = u * Math.PI * 2.0;
                        // 极柔和的大气纬向微差，不画任何假陆地或陨石坑
                        const subtleWave = Math.sin(phi * 2.0 + lat * 3.5) * 0.012;
                        const hv = 0.5 + latBand * 0.65 + subtleWave * 0.4;
                        hField[y * W + x] = hv;
                        const shade = THREE.MathUtils.clamp(0.84 + latGrad * 0.14 + latBand + subtleWave - polarSouth * 0.10, 0.68, 1.03);
                        // 橙金色浓密厚雾霾基底（卡西尼真彩可见光基调）
                        let r = 204 * shade;
                        let g = 146 * shade;
                        let b = 74 * shade;
                        // 极区暗青灰色极地雾冠（Polar Hood）
                        const hoodMix = THREE.MathUtils.clamp(polarNorth * 0.62, 0.0, 0.62);
                        r = r * (1.0 - hoodMix) + 92 * hoodMix;
                        g = g * (1.0 - hoodMix) + 104 * hoodMix;
                        b = b * (1.0 - hoodMix) + 114 * hoodMix;
                        // 极区暗环过渡微调
                        const collar = Math.exp(-Math.pow((lat + 0.60) / 0.11, 2.0)) * 0.09;
                        const collarScale = 1.0 - collar;
                        const o = (y * W + x) * 4;
                        imgA.data[o]     = Math.round(THREE.MathUtils.clamp(r * collarScale, 0, 224));
                        imgA.data[o + 1] = Math.round(THREE.MathUtils.clamp(g * collarScale, 0, 174));
                        imgA.data[o + 2] = Math.round(THREE.MathUtils.clamp(b * collarScale, 0, 130));
                        imgA.data[o + 3] = 255;
                    }
                }
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const xm = (x - 1 + W) % W, xp = (x + 1) % W;
                        const ym = Math.max(0, y - 1), yp = Math.min(H - 1, y + 1);
                        const gx = (hField[y * W + xp] - hField[y * W + xm]) * 2.2;
                        const gy = (hField[yp * W + x] - hField[ym * W + x]) * 2.2;
                        let nx = -gx, ny = -gy, nz = 1.0;
                        const inv = 1.0 / Math.hypot(nx, ny, nz);
                        const o = (y * W + x) * 4;
                        imgN.data[o]     = Math.round((nx * inv * 0.5 + 0.5) * 255);
                        imgN.data[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
                        imgN.data[o + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
                        imgN.data[o + 3] = 255;
                    }
                }
                ctxA.putImageData(imgA, 0, 0);
                ctxN.putImageData(imgN, 0, 0);
                const tA = new THREE.CanvasTexture(cAlb);
                tA.wrapS = THREE.RepeatWrapping; tA.wrapT = THREE.ClampToEdgeWrapping;
                applySafeAnisotropy(tA);
                tA.encoding = THREE.sRGBEncoding; tA.needsUpdate = true;
                const tN = new THREE.CanvasTexture(cNrm);
                tN.wrapS = THREE.RepeatWrapping; tN.wrapT = THREE.ClampToEdgeWrapping;
                applySafeAnisotropy(tN);
                tN.encoding = THREE.LinearEncoding; tN.needsUpdate = true;
                return { albedo: tA, normal: tN };
            })();
            const titanMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: titanMaps.albedo,
                normalMap: titanMaps.normal,
                normalScale: new THREE.Vector2(0.28, 0.28),
                roughness: 0.94,
                metalness: 0.0,
                emissive: 0x000000,
                emissiveIntensity: 0.0,
                envMapIntensity: 0,
                envMap: null
            });
            titanGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.145, 48, 36), titanMat));
            const titanHazeMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main() {',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main() {',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float mu = clamp(dot(-N, V), 0.0, 1.0);',
                    '    // 紧贴 1.048R 壳层：边缘向内单调增强至星球轮廓处（mu≈0.30），消除暗缝与独立外环感',
                    '    float falloff = pow(clamp(mu / 0.31, 0.0, 1.0), 1.85);',
                    '    float outerBlue = smoothstep(0.0, 0.24, mu);',
                    '    float sunWrap = smoothstep(-0.22, 0.48, dot(N, L));',
                    '    // 外层极薄淡蓝白色高层分离雾霾，向内柔和过渡至淡暖金色下层薄雾',
                    '    vec3 col = mix(vec3(0.58, 0.76, 0.96), vec3(0.92, 0.66, 0.34), outerBlue * 0.55);',
                    '    vec3 haze = clamp(col * falloff * sunWrap * 0.36, vec3(0.0), vec3(0.28));',
                    '    gl_FragColor = vec4(haze, 1.0);',
                    '}'
                ].join('\n')
            });
            titanGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.152, 36, 24), titanHazeMat));
            tilt.add(titanGroup);

            scene.add(group);
            bodies.saturn = { data, group, tiltGroup: tilt, mesh, saturnMat, ringMat, titanGroup, titanMat, radius: data.cinRad };
        }

        // 5.7 天王星：严格 97.77° 侧躺自转 + JWST 实拍极区亮雾帽与柔和甲烷带 + 多道细微冰环（含 Epsilon 环与行星阴影）
        function createUranus(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const mat = createLogDepthShaderMaterial({
                uniforms: { uAlbedo: { value: CONFIG.planetAlbedo } },
                vertexShader: `varying vec3 vN; varying vec3 vL; varying vec3 vW; void main(){ vL=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vL; varying vec3 vW; uniform float uAlbedo;
                    ${GLSL_NOISE}
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float lat = vL.y;
                        float haze = fbm(vL * 4.5) * 0.06;
                        float band = sin((lat + haze) * 16.0) * 0.5 + 0.5;
                        float northHood = smoothstep(0.42, 0.92, lat);
                        float southCap  = smoothstep(0.62, 0.94, -lat);

                        vec3 deepAqua = vec3(0.22, 0.56, 0.68);
                        vec3 paleCyan = vec3(0.42, 0.76, 0.83);
                        vec3 mistCap  = vec3(0.68, 0.90, 0.92);
                        vec3 col = mix(deepAqua, paleCyan, band * 0.50 + 0.25);
                        col = mix(col, mistCap, northHood * 0.52 + southCap * 0.22);

                        float ndl = dot(N, L), ndv = max(dot(N, V), 0.0);
                        float atmoLight = minnaert(ndl, ndv, 1.15);
                        float rim = pow(1.0 - ndv, 3.6) * smoothstep(-0.08, 0.30, ndl);
                        gl_FragColor = vec4(col * atmoLight * 1.36 * uAlbedo + vec3(0.50, 0.90, 0.98) * rim * 0.42, 1.0);
                    }
                `
            });
            const uranusBodyMat = makePlanetMaterial('uranus', false, mat);
            if (uranusBodyMat.map) applySafeAnisotropy(uranusBodyMat.map);
            uranusBodyMat.envMap = null;
            uranusBodyMat.envMapIntensity = 0;
            uranusBodyMat.roughness = 0.94;
            uranusBodyMat.metalness = 0.0;
            uranusBodyMat.color.setRGB(0.84, 0.95, 0.94);
            uranusBodyMat.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <map_fragment>',
                    [
                        '#include <map_fragment>',
                        'float uLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
                        'vec3 paleCyan = vec3(0.72, 0.88, 0.87) * (0.86 + 0.18 * uLum);',
                        'diffuseColor.rgb = mix(diffuseColor.rgb, paleCyan, 0.42);'
                    ].join('\n')
                );
            };
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), uranusBodyMat);
            mesh.scale.set(1, 0.977, 1);
            tilt.add(mesh);

            // 同色系极薄淡青绿大气边缘微光（严格低于 Bloom 阈值）
            const uAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: true,
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float rim = pow(clamp(1.0 - dot(-N, V), 0.0, 1.0), 5.6);',
                    '    float dayF = smoothstep(-0.08, 0.34, dot(N, L));',
                    '    vec3 col = clamp(vec3(0.58, 0.84, 0.86) * rim * dayF * 0.28, vec3(0.0), vec3(0.30));',
                    '    gl_FragColor = vec4(col, 1.0);',
                    '}'
                ].join('\n')
            });
            tilt.add(new THREE.Mesh(new THREE.SphereGeometry(1.018, 52, 38), uAtmoMat));

            const uRingGeo = new THREE.RingGeometry(1.52, 2.12, 160, 1);
            uRingGeo.rotateX(-Math.PI / 2);
            const uRingMat = createLogDepthShaderMaterial({
                transparent: true, side: THREE.DoubleSide, depthTest: true, depthWrite: false, toneMapped: true,
                uniforms: {
                    uPlanetCenter: { value: new THREE.Vector3() },
                    uPlanetRadius: { value: data.cinRad },
                    uAlbedo: { value: CONFIG.planetAlbedo }
                },
                vertexShader: [
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vL = position;',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'uniform vec3 uPlanetCenter;',
                    'uniform float uPlanetRadius;',
                    'uniform float uAlbedo;',
                    'void main(){',
                    '    float r = length(vL.xz);',
                    '    float r1 = exp(-pow((r - 1.62) / 0.009, 2.0)) * 0.14;',
                    '    float r2 = exp(-pow((r - 1.72) / 0.011, 2.0)) * 0.17;',
                    '    float r3 = exp(-pow((r - 1.84) / 0.010, 2.0)) * 0.19;',
                    '    float r4 = exp(-pow((r - 1.92) / 0.008, 2.0)) * 0.16;',
                    '    float epsRing = exp(-pow((r - 2.02) / 0.016, 2.0)) * 0.42;',
                    '    float dustVeil = smoothstep(1.52, 1.60, r) * (1.0 - smoothstep(2.06, 2.12, r)) * 0.032;',
                    '    float alpha = r1 + r2 + r3 + r4 + epsRing + dustVeil;',
                    '    vec3 L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    vec3 rel = vW - uPlanetCenter;',
                    '    float proj = dot(rel, L);',
                    '    float shadow = 1.0;',
                    '    if (proj < 0.0) {',
                    '        float perp = length(rel - L * proj) / max(uPlanetRadius, 1e-4);',
                    '        shadow = smoothstep(0.92, 1.06, perp);',
                    '    }',
                    '    float epsBright = smoothstep(1.94, 2.04, r) * 0.24;',
                    '    float sheen = 0.72 + 0.36 * pow(max(0.0, dot(-L, V)), 3.0);',
                    '    vec3 ringCol = mix(vec3(0.42, 0.45, 0.48), vec3(0.68, 0.72, 0.74), epsBright);',
                    '    gl_FragColor = vec4(ringCol * sheen * shadow * uAlbedo, clamp(alpha, 0.0, 0.56));',
                    '}'
                ].join('\n')
            });
            tilt.add(new THREE.Mesh(uRingGeo, uRingMat));
            scene.add(group);
            bodies.uranus = { data, group, tiltGroup: tilt, mesh, mat, bodyMat: uranusBodyMat, uRingMat, radius: data.cinRad };
        }

        // 5.8 海王星：旅行者2号深邃钴蓝甲烷气带 + 伴生亮白卷云大暗斑 + 投射微影的高空甲烷卷云 + 瑞利蓝大气壳
        function createNeptune(data) {
            const group = new THREE.Group();
            const tilt = new THREE.Group();
            tilt.rotation.z = THREE.MathUtils.degToRad(data.tiltDeg);
            group.add(tilt);

            const mat = createLogDepthShaderMaterial({
                uniforms: { uTime: { value: 0 }, uAlbedo: { value: CONFIG.planetAlbedo } },
                vertexShader: `varying vec3 vN; varying vec3 vL; varying vec3 vW; void main(){ vL=normalize(position); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
                fragmentShader: `
                    precision highp float; varying vec3 vN; varying vec3 vL; varying vec3 vW;
                    uniform float uTime; uniform float uAlbedo;
                    ${GLSL_NOISE}
                    void main(){
                        vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);
                        float lat = vL.y, lon = atan(vL.z, vL.x);
                        float warp = (fbm(vec3(cos(lon)*2.4 + uTime*0.02, lat*7.5, sin(lon)*2.4)) - 0.5) * 0.08;
                        float y = lat + warp;

                        vec3 deepIndigo = vec3(0.028, 0.095, 0.44);
                        vec3 cobaltBlue = vec3(0.09, 0.24, 0.72);
                        vec3 azureZone  = vec3(0.18, 0.42, 0.88);
                        vec3 col = mix(deepIndigo, cobaltBlue, exp(-pow(y / 0.42, 2.0)));
                        col = mix(col, azureZone, exp(-pow((y - 0.22) / 0.09, 2.0)) * 0.55 + exp(-pow((y + 0.16) / 0.10, 2.0)) * 0.45);
                        col *= (0.90 + 0.18 * sin(y * 34.0 + fbm(vL * 6.0) * 2.0));

                        // 大暗斑 (Great Dark Spot) + 边缘明亮伴生甲烷冰云 (Scooter)
                        float dLon = mod(lon - 0.75 + 3.14159265, 6.2831853) - 3.14159265;
                        vec2 g = vec2(dLon, lat + 0.30) / vec2(0.26, 0.13);
                        float spot = exp(-dot(g, g) * 2.8);
                        col = mix(col, vec3(0.015, 0.038, 0.20), spot * 0.92);
                        vec2 comp = vec2(dLon - 0.11, lat + 0.41) / vec2(0.23, 0.042);
                        col = mix(col, vec3(0.86, 0.94, 1.0), exp(-dot(comp, comp) * 3.2) * 0.88);

                        // 高空拉丝白色甲烷卷云 + 投射到下方深蓝云层的微弱暗影
                        float cVal = fbm6(vec3(cos(lon)*4.2 + uTime*0.035, lat*26.0, sin(lon)*4.2 + 1.8));
                        float cShd = fbm6(vec3(cos(lon-0.025)*4.2 + uTime*0.035, (lat-0.012)*26.0, sin(lon-0.025)*4.2 + 1.8));
                        float latFade = smoothstep(0.84, 0.22, abs(lat));
                        float cirrus = smoothstep(0.68, 0.86, cVal) * latFade;
                        float cirShd = smoothstep(0.68, 0.86, cShd) * latFade * (1.0 - cirrus);
                        col *= (1.0 - cirShd * 0.32);
                        col = mix(col, vec3(0.88, 0.95, 1.0), cirrus * 0.78);

                        float ndl = dot(N, L), ndv = max(dot(N, V), 0.0);
                        float atmoLight = minnaert(ndl, ndv, 1.16);
                        float rim = pow(1.0 - ndv, 3.4) * smoothstep(-0.08, 0.30, ndl);
                        gl_FragColor = vec4(col * atmoLight * 1.48 * uAlbedo + vec3(0.22, 0.52, 1.0) * rim * 0.58, 1.0);
                    }
                `
            });
            const neptuneBodyMat = makePlanetMaterial('neptune', false, mat);
            if (neptuneBodyMat.map) applySafeAnisotropy(neptuneBodyMat.map);
            neptuneBodyMat.envMap = null;
            neptuneBodyMat.envMapIntensity = 0;
            neptuneBodyMat.roughness = 0.94;
            neptuneBodyMat.metalness = 0.0;
            neptuneBodyMat.color.setRGB(0.84, 0.92, 0.98);
            // 校准至真实可见光的清透淡天蓝/浅钴蓝（保留高空白色甲烷卷云与暗斑细节，告别过饱和深蓝）
            neptuneBodyMat.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace(
                    '#include <map_fragment>',
                    [
                        '#include <map_fragment>',
                        'float nLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
                        'vec3 skyCobalt = vec3(0.54, 0.74, 0.88) * (0.72 + 0.42 * nLum);',
                        'float cirrusMask = smoothstep(0.55, 0.85, nLum);',
                        'diffuseColor.rgb = mix(mix(diffuseColor.rgb, skyCobalt, 0.62), vec3(0.90, 0.95, 0.98), cirrusMask * 0.35);'
                    ].join('\n')
                );
            };
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 68, 50), neptuneBodyMat);
            mesh.scale.set(1, 0.983, 1);
            tilt.add(mesh);

            // 同色系极薄淡天蓝大气边缘微光（严格低于 Bloom 阈值）
            const nAtmoMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, toneMapped: true,
                vertexShader: [
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vN = normalize(mat3(modelMatrix) * normal);',
                    '    vec4 w = modelMatrix * vec4(position, 1.0);',
                    '    vW = w.xyz;',
                    '    gl_Position = projectionMatrix * viewMatrix * w;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vN;',
                    'varying vec3 vW;',
                    'void main(){',
                    '    vec3 N = normalize(vN), L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float rim = pow(clamp(1.0 - dot(-N, V), 0.0, 1.0), 5.6);',
                    '    float dayF = smoothstep(-0.08, 0.34, dot(N, L));',
                    '    vec3 col = clamp(vec3(0.52, 0.76, 0.94) * rim * dayF * 0.28, vec3(0.0), vec3(0.30));',
                    '    gl_FragColor = vec4(col, 1.0);',
                    '}'
                ].join('\n')
            });
            tilt.add(new THREE.Mesh(new THREE.SphereGeometry(1.018, 52, 38), nAtmoMat));

            scene.add(group);
            bodies.neptune = { data, group, tiltGroup: tilt, mesh, mat, bodyMat: neptuneBodyMat, radius: data.cinRad };
        }

        function createPlanets() {
            createSun(PLANET_DATA[0]);
            createMercury(PLANET_DATA[1]);
            createVenus(PLANET_DATA[2]);
            createEarth(PLANET_DATA[3]);
            createMars(PLANET_DATA[4]);
            createJupiter(PLANET_DATA[5]);
            createSaturn(PLANET_DATA[6]);
            createUranus(PLANET_DATA[7]);
            createNeptune(PLANET_DATA[8]);
        }

        // ====================================================================
        // 6. 活跃双尾周期彗星（严格背日蓝离子尾 + 沿轨道尾迹真实弯曲的尘埃尾）
        // ====================================================================
        function createGoldFoilTexture() {
            const c = document.createElement('canvas'); c.width = 256; c.height = 256;
            const ctx = c.getContext('2d');
            const img = ctx.createImageData(256, 256);
            const buf = img.data;
            for (let y = 0; y < 256; y++) {
                for (let x = 0; x < 256; x++) {
                    const f = Math.sin(x * 0.23 + Math.cos(y * 0.19) * 2.5) * 0.35
                            + Math.cos(y * 0.31 - Math.sin(x * 0.27) * 2.2) * 0.35
                            + Math.sin((x + y) * 0.45) * 0.18
                            + Math.cos((x - y) * 0.62) * 0.12;
                    const v = Math.floor(Math.max(0, Math.min(255, 128 + f * 120)));
                    const i = (y * 256 + x) * 4;
                    buf[i] = v; buf[i + 1] = v; buf[i + 2] = v; buf[i + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(3, 3);
            return tex;
        }

        // 创建闪烁遥测导航光晕精灵
        function createNavLightSprite(hexColor) {
            const mat=createLogDepthShaderMaterial({
                transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
                uniforms:{
                    uColor:{value:new THREE.Color(hexColor).multiplyScalar(2)},
                    uOpacity:{value:1}, uHeight:{value:window.innerHeight}
                },
                vertexShader:'uniform float uHeight; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(length(modelMatrix[0].xyz)*projectionMatrix[1][1]*uHeight*0.5/max(-mv.z,0.001),1.0,128.0); }',
                fragmentShader:'precision highp float; uniform vec3 uColor; uniform float uOpacity; void main(){ float r=length(gl_PointCoord-0.5); float a=exp(-r*r*18.0)*(1.0-smoothstep(0.35,0.5,r)); gl_FragColor=vec4(uColor,a*uOpacity); }'
            });
            const light=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',
                new THREE.Float32BufferAttribute([0,0,0],3)),mat);
            light.onBeforeRender=()=>{
                mat.uniforms.uOpacity.value=mat.opacity;
                mat.uniforms.uHeight.value=window.innerHeight*renderer.getPixelRatio();
                mat.uniformsNeedUpdate=true;
            };
            return light;
        }

        // ====================================================================
        // 6B. 真实感碎裂陨石几何雕刻 + 真空岩石微法线 PBR 着色器（彻底告别纸团与塑料块）
        // ====================================================================
        function createSculptedAsteroidGeometry(seed, detail, axisRatio, craterCount) {
            const geo = new THREE.IcosahedronGeometry(1.0, detail);
            const pos = geo.attributes.position;
            let s = seed >>> 0;
            const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

            // 生成随机地质断裂平面（模拟小行星碰撞崩解后的真实硬朗棱面）
            const planes = [];
            for (let p = 0; p < 5; p++) {
                const u = rand() * Math.PI * 2, z = rand() * 2 - 1, r = Math.sqrt(Math.max(0, 1 - z * z));
                planes.push({
                    nx: r * Math.cos(u), ny: z, nz: r * Math.sin(u),
                    dist: 0.74 + rand() * 0.24,
                    sharp: 0.22 + rand() * 0.24
                });
            }

            // 生成真实凹陷碗状撞击坑（带坑缘隆起）
            const craters = [];
            for (let c = 0; c < craterCount; c++) {
                const u = rand() * Math.PI * 2, z = rand() * 2 - 1, r = Math.sqrt(Math.max(0, 1 - z * z));
                craters.push({
                    cx: r * Math.cos(u), cy: z, cz: r * Math.sin(u),
                    rad: 0.16 + Math.pow(rand(), 1.6) * 0.34,
                    depth: 0.09 + rand() * 0.14
                });
            }

            // 确定性 3D 哈希噪声（无 sin*cos 规律纸团波纹）
            const hash3 = (ix, iy, iz) => {
                let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed, 1274126177);
                n = (n ^ (n >>> 13)) >>> 0;
                n = Math.imul(n, 1274126177) >>> 0;
                return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
            };
            const vNoise = (x, y, z) => {
                const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
                const fx = x - ix, fy = y - iy, fz = z - iz;
                const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
                const n000 = hash3(ix, iy, iz),     n100 = hash3(ix+1, iy, iz);
                const n010 = hash3(ix, iy+1, iz),   n110 = hash3(ix+1, iy+1, iz);
                const n001 = hash3(ix, iy, iz+1),   n101 = hash3(ix+1, iy, iz+1);
                const n011 = hash3(ix, iy+1, iz+1), n111 = hash3(ix+1, iy+1, iz+1);
                const x00 = n000 + u * (n100 - n000), x10 = n010 + u * (n110 - n010);
                const x01 = n001 + u * (n101 - n001), x11 = n011 + u * (n111 - n011);
                return (x00 + v * (x10 - x00)) * (1 - w) + (x01 + v * (x11 - x01)) * w;
            };

            for (let i = 0; i < pos.count; i++) {
                let vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
                const invL = 1.0 / Math.max(1e-6, Math.hypot(vx, vy, vz));
                const dx = vx * invL, dy = vy * invL, dz = vz * invL;

                // 1. 基础岩石轮廓（多频非对称脊状起伏）
                const n1 = vNoise(dx * 2.1 + 3.1, dy * 2.1 + 1.7, dz * 2.1 + 5.3) - 0.5;
                const n2 = 1.0 - Math.abs(vNoise(dx * 4.6 + 8.2, dy * 4.6 + 2.9, dz * 4.6 + 4.1) * 2.0 - 1.0);
                const n3 = vNoise(dx * 9.8 + 1.4, dy * 9.8 + 6.5, dz * 9.8 + 2.8) - 0.5;
                let r = 0.88 + n1 * 0.28 + (n2 - 0.5) * 0.16 + n3 * 0.08;

                // 2. 地质断裂切削面（软化最大截断，形成真实硬朗岩壁）
                for (let p = 0; p < planes.length; p++) {
                    const pl = planes[p];
                    const proj = dx * pl.nx + dy * pl.ny + dz * pl.nz;
                    if (proj > pl.dist) {
                        const excess = proj - pl.dist;
                        r -= excess * pl.sharp * 1.45;
                    }
                }

                // 3. 真实凹陷撞击坑 + 坑缘隆起
                for (let c = 0; c < craters.length; c++) {
                    const cr = craters[c];
                    const dot = Math.max(-1, Math.min(1, dx * cr.cx + dy * cr.cy + dz * cr.cz));
                    const ang = Math.acos(dot);
                    if (ang < cr.rad * 1.45) {
                        const t = ang / cr.rad;
                        if (t < 1.0) {
                            r -= cr.depth * (1.0 - t * t);
                        } else {
                            const rimT = (t - 1.0) / 0.45;
                            r += cr.depth * 0.28 * Math.exp(-rimT * rimT * 4.5);
                        }
                    }
                }

                r = Math.max(0.42, r);
                pos.setXYZ(i, dx * r * axisRatio[0], dy * r * axisRatio[1], dz * r * axisRatio[2]);
            }
            geo.computeVertexNormals();
            return geo;
        }

        // 真空小行星物理材质：对象空间3D微裂纹/微陨石坑切线法线 + Lommel-Seeliger/Oren-Nayar 光照（支持 InstancedMesh 与单体高模）
        function createRockyAsteroidMaterial(isInstanced, isIcy, suppressBacklit = false) {
            const instDecl = isInstanced ? 'attribute vec3 aTint; attribute float aSeed;' : '';
            const matExpr  = isInstanced ? 'modelMatrix * instanceMatrix' : 'modelMatrix';
            const tintExpr = isInstanced ? 'aTint' : 'vec3(0.26, 0.235, 0.21)';
            const seedExpr = isInstanced ? 'aSeed' : '1.37';
            const vertSuppress = suppressBacklit ? `
                        vec4 instOriginW = mMat * vec4(0.0, 0.0, 0.0, 1.0);
                        float camSunDist = max(length(cameraPosition), 0.001);
                        vec3 camToSun = -cameraPosition / camSunDist;
                        vec3 toInst = instOriginW.xyz - cameraPosition;
                        float instDist = length(toInst);
                        float sunAlign = dot(toInst / max(instDist, 0.001), camToSun);
                        float sinDisk = clamp(4.9 / camSunDist, 0.02, 0.94);
                        float cosDisk = sqrt(max(0.0, 1.0 - sinDisk * sinDisk));
                        float sinHalo = clamp(12.5 / camSunDist, 0.06, 0.97);
                        float cosHalo = sqrt(max(0.0, 1.0 - sinHalo * sinHalo));
                        float inFront = smoothstep(camSunDist + 1.0, camSunDist - 4.5, instDist);
                        float closeSuppress = 1.0 - smoothstep(10.0, 28.0, instDist);
                        float diskHide = inFront * smoothstep(cosHalo, cosDisk, sunAlign);
                        float lowAngleShrink = inFront * smoothstep(cosHalo - 0.06, cosDisk, sunAlign);
                        vBacklit = clamp(inFront * smoothstep(cosHalo - 0.08, cosHalo + 0.02, sunAlign), 0.0, 1.0);
                        float scaleSuppress = mix(1.0, 0.42, max(lowAngleShrink * 0.85, closeSuppress * 0.45));
                        scaleSuppress *= (1.0 - smoothstep(0.55, 0.98, diskHide));
                        vec3 localPos = position * scaleSuppress;` : `
                        vBacklit = 0.0;
                        vec3 localPos = position;`;
            const fragSuppress = suppressBacklit ? `
                        float silMask = (1.0 - selfShadow) * vBacklit;
                        vec3 glareVeil = vec3(0.55, 0.36, 0.18) * 0.38;
                        finalCol = mix(finalCol, max(finalCol, glareVeil), silMask * 0.65);` : '';
            return createLogDepthShaderMaterial({
                transparent: true,
                depthWrite: true,
                uniforms: {
                    uAlbedo:  { value: CONFIG.planetAlbedo },
                    uIcy:     { value: isIcy ? 1.0 : 0.0 },
                    uOpacity: { value: 1.0 }
                },
                vertexShader: `
                    ${instDecl}
                    varying vec3 vW; varying vec3 vN; varying vec3 vObj;
                    varying vec3 vLN; varying vec3 vWT; varying vec3 vWB;
                    varying vec3 vTint; varying float vSeed; varying float vBacklit;
                    void main(){
                        vObj  = position;
                        vTint = ${tintExpr};
                        vSeed = ${seedExpr};
                        mat4 mMat = ${matExpr};
                        mat3 nMat = mat3(mMat);
                        vec3 lN = normalize(normal);
                        vec3 up = abs(lN.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(up, lN));
                        vec3 lB = cross(lN, lT);

                        vLN = lN;
                        vN  = normalize(nMat * lN);
                        vWT = normalize(nMat * lT);
                        vWB = normalize(nMat * lB);
                        ${vertSuppress}
                        vec4 w = mMat * vec4(localPos, 1.0);
                        vW = w.xyz;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: `
                    precision highp float;
                    varying vec3 vW; varying vec3 vN; varying vec3 vObj;
                    varying vec3 vLN; varying vec3 vWT; varying vec3 vWB;
                    varying vec3 vTint; varying float vSeed; varying float vBacklit;
                    uniform float uAlbedo; uniform float uIcy; uniform float uOpacity;
                    ${GLSL_NOISE}
                    float rockRelief(vec3 p){
                        float strata = ridgedFbm(p * 3.8 + vec3(vSeed * 4.1, 1.7, vSeed * 2.3));
                        float pits   = smoothstep(0.10, 0.42, worley(p * 5.2 + vSeed * 3.0));
                        float grit   = snoise(p * 18.0 + vSeed * 7.0) * 0.5 + 0.5;
                        return strata * 0.45 + pits * 0.38 + grit * 0.17;
                    }
                    void main(){
                        vec3 N = normalize(vN);
                        vec3 L = normalize(-vW);
                        vec3 V = normalize(cameraPosition - vW);

                        // 沿对象空间精确切线基计算 3D 岩石凹凸微法线（所有朝向均无拉伸伪影）
                        vec3 lN = normalize(vLN);
                        vec3 lUp = abs(lN.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                        vec3 lT = normalize(cross(lUp, lN));
                        vec3 lB = cross(lN, lT);
                        vec3 p = vObj * 1.45;
                        float eps = 0.022;
                        float h0 = rockRelief(p);
                        float hx = rockRelief(p + lT * eps);
                        float hy = rockRelief(p + lB * eps);
                        vec3 bumpN = normalize(N + (normalize(vWT) * (h0 - hx) + normalize(vWB) * (h0 - hy)) * 5.6);

                        // 矿物反照率微变（C型碳质暗岩 / S型硅酸盐岩 / 冰质柯伊伯带霜纹）
                        float crevice = smoothstep(0.20, 0.72, h0);
                        float speckle = fbm(p * 8.5 + vSeed * 5.0);
                        vec3 rockCol = vTint * (0.42 + 0.88 * crevice) * (0.76 + 0.48 * speckle);

                        // 冰质柯伊伯带天体增加微弱霜白晶体微闪
                        if(uIcy > 0.5){
                            float frost = smoothstep(0.58, 0.86, speckle);
                            rockCol = mix(rockCol, vec3(0.58, 0.72, 0.86), frost * 0.45);
                        }

                        // 真实真空岩石光照：Lommel-Seeliger + Oren-Nayar（零塑料高光、暗面深邃宇宙黑）
                        float ndl = dot(bumpN, L);
                        float ndv = dot(N, V);
                        float photo = mix(orenNayar(bumpN, L, V, 0.96), lommelSeeliger(ndl, ndv), 0.48);
                        float selfShadow = smoothstep(-0.04, 0.10, dot(N, L));

                        // 冰质天体极克制的霜粒掠射反光
                        vec3 H = normalize(L + V);
                        float iceGlint = uIcy * pow(max(dot(bumpN, H), 0.0), 48.0) * smoothstep(0.55, 0.88, speckle) * 0.22 * selfShadow;

                        // 极微弱星光暗底，保证轮廓深沉但不死灰
                        if (uOpacity < 0.005) discard;
                        float camRockFade = smoothstep(2.5, 14.0, length(cameraPosition - vW));
                        float rockGain = uIcy > 0.5 ? 2.05 : 1.62;
                        vec3 starFill = rockCol * 0.016;
                        vec3 finalCol = rockCol * photo * selfShadow * rockGain * uAlbedo + vec3(0.75, 0.88, 1.0) * iceGlint + starFill;
                        ${fragSuppress}
                        gl_FragColor = vec4(finalCol, clamp(uOpacity * camRockFade, 0.0, 1.0));
                    }
                `
            });
        }

        let asteroidDustRing = null, rockyMaterials = [], mainBeltMatRef = null, kuiperBeltMatRef = null;

        function createExtras() {
            orbitLinesGroup = new THREE.Group();
            PLANET_DATA.forEach(d => {
                if (d.id === 'sun') return;
                const pts = [];
                const inc = THREE.MathUtils.degToRad(d.incDeg);
                for (let i = 0; i <= 128; i++) {
                    const a = (i / 128) * Math.PI * 2;
                    const r = d.cinDist * (1 - d.ecc * d.ecc) / (1 + d.ecc * Math.cos(a));
                    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * Math.sin(inc), Math.sin(a) * r * Math.cos(inc)));
                }
                const isInner = ['mercury', 'venus', 'earth', 'mars'].includes(d.id);
                const line = new THREE.Line(
                    new THREE.BufferGeometry().setFromPoints(pts),
                    new THREE.LineBasicMaterial({
                        color: isInner ? 0xd4b898 : 0x8ea4be,
                        transparent: true, depthTest: true, toneMapped: true,
                        opacity: isInner ? 0.11 : 0.17
                    })
                );
                line.userData.planetId = d.id;
                orbitLinesGroup.add(line);
            });
            const wantOrbitVis = CONFIG.showOrbits && !state.eclipseHideSceneGuides;
            if (state.cinemaMode && state.pureView === 'macro' && state._pureOrbitSaved) {
                state._savedOrbitVis = wantOrbitVis;
                state._savedCometOrbitVis = wantOrbitVis;
                orbitLinesGroup.visible = false;
                if (cometOrbitLine) cometOrbitLine.visible = false;
            } else {
                orbitLinesGroup.visible = wantOrbitVis;
                if (cometOrbitLine) cometOrbitLine.visible = wantOrbitVis;
            }
            scene.add(orbitLinesGroup);

            // ================================================================
            // 1. 电影级主小行星带：3 种不同形态碎裂陨石高模 + 幂律尺寸分布 + 太阳背光黄道尘埃盘
            // ================================================================
            asteroidBelt = new THREE.Group();
            rockyMaterials = [];

            const mainBeltMat = createRockyAsteroidMaterial(true, false, true);
            mainBeltMat.envMap = null;
            mainBeltMat.envMapIntensity = 0;
            mainBeltMatRef = mainBeltMat;
            rockyMaterials.push(mainBeltMat);

            const beltArchetypes = [
                { geo: createSculptedAsteroidGeometry(101, 2, [1.38, 0.82, 0.96], 8),  count: 950 }, // 爱神星式不规则长岩块
                { geo: createSculptedAsteroidGeometry(209, 2, [1.08, 0.94, 0.92], 10), count: 850 }, // 灶神星式重撞击球岩体
                { geo: createSculptedAsteroidGeometry(317, 2, [1.62, 0.68, 0.80], 7),  count: 800 }  // 丝川式碎裂长条棱岩
            ];

            const dummy = new THREE.Object3D();
            // 真实小行星光谱分类颜色（C型暗碳质 60% / S型硅酸盐暖灰 30% / M型镍铁灰褐 10%）
            const pickAsteroidTint = () => {
                const t = Math.random();
                if (t < 0.60) {
                    const g = 0.13 + Math.random() * 0.10;
                    return [g * 1.04, g * 0.98, g * 0.92];
                } else if (t < 0.90) {
                    const g = 0.24 + Math.random() * 0.14;
                    return [g * 1.15, g * 1.00, g * 0.84];
                } else {
                    const g = 0.26 + Math.random() * 0.12;
                    return [g * 1.05, g * 1.04, g * 1.06];
                }
            };

            beltArchetypes.forEach(arch => {
                const instGeo = arch.geo;
                const tints = new Float32Array(arch.count * 3);
                const seeds = new Float32Array(arch.count);
                const im = new THREE.InstancedMesh(instGeo, mainBeltMat, arch.count);
                im.frustumCulled = false;

                for (let i = 0; i < arch.count; i++) {
                    const a = Math.random() * Math.PI * 2;
                    // 模拟柯克伍德共振疏密分布（高斯主核 + 稀疏内外缘）
                    const gDist = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
                    const r = 33.4 + gDist * 4.4 + (Math.random() - 0.5) * 1.4;
                    const incY = (Math.random() - 0.5) * (0.9 + Math.abs(gDist) * 1.4);
                    dummy.position.set(Math.cos(a) * r, incY, Math.sin(a) * r);
                    dummy.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);

                    // 真实天文幂律尺寸分布：绝大多数为细碎锐利岩屑，少量中型岩块，极少数巨型主带小行星（谷神星/灶神星级）
                    const sr = Math.random();
                    let sc;
                    if (sr > 0.992)      sc = 0.13 + Math.random() * 0.08; // 主带巨型小行星
                    else if (sr > 0.92)  sc = 0.055 + Math.random() * 0.05;
                    else                 sc = 0.016 + Math.pow(sr / 0.92, 2.6) * 0.038;

                    dummy.scale.set(sc * (0.85 + Math.random() * 0.35), sc * (0.8 + Math.random() * 0.35), sc * (0.85 + Math.random() * 0.35));
                    dummy.updateMatrix();
                    im.setMatrixAt(i, dummy.matrix);

                    const c = pickAsteroidTint();
                    tints[i * 3] = c[0]; tints[i * 3 + 1] = c[1]; tints[i * 3 + 2] = c[2];
                    seeds[i] = Math.random() * 10.0;
                }
                instGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
                instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
                asteroidBelt.add(im);
            });

            // 主小行星带极克制的阳光尘埃盘（赋予全景中真实星际碎片带的体积层次，杜绝杂乱塑料点感）
            const dustBeltGeo = new THREE.RingGeometry(28.5, 38.8, 128, 1);
            dustBeltGeo.rotateX(-Math.PI / 2);
            const dustBeltMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: true,
                uniforms: { uAlphaScale: { value: 1.0 } },
                vertexShader: [
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec3 vL;',
                    'varying vec3 vW;',
                    'uniform float uAlphaScale;',
                    GLSL_NOISE,
                    'void main(){',
                    '    if (uAlphaScale < 0.02) discard;',
                    '    float r = length(vL.xz);',
                    '    float band = exp(-pow((r - 33.5) / 2.6, 2.0));',
                    '    float n = 0.65 + 0.35 * fbm(vL * 0.14);',
                    '    vec3 L = normalize(-vW), V = normalize(cameraPosition - vW);',
                    '    float scatter = 0.40 + 0.45 * pow(max(0.0, dot(-L, V)), 3.2);',
                    '    vec3 col = vec3(0.018, 0.019, 0.022) * band * n * scatter * uAlphaScale;',
                    '    gl_FragColor = vec4(col, band * 0.14 * uAlphaScale);',
                    '}'
                ].join('\n')
            });
            asteroidDustMat = dustBeltMat;
            asteroidDustRing = new THREE.Mesh(dustBeltGeo, dustBeltMat);
            asteroidDustRing.frustumCulled = false;
            asteroidBelt.add(asteroidDustRing);
            scene.add(asteroidBelt);

            // ================================================================
            // 2. 外太阳系柯伊伯带（2 种雕刻冰质不规则星体 + 冰霜微法线着色器，告别八面体塑料钻）
            // ================================================================
            kuiperBelt = new THREE.Group();
            const kuiperMat = createRockyAsteroidMaterial(true, true);
            kuiperMat.envMap = null;
            kuiperMat.envMapIntensity = 0;
            kuiperBeltMatRef = kuiperMat;
            rockyMaterials.push(kuiperMat);

            const kuiperArchs = [
                { geo: createSculptedAsteroidGeometry(521, 2, [1.45, 0.78, 0.92], 7), count: 700 },
                { geo: createSculptedAsteroidGeometry(613, 2, [1.12, 0.95, 0.88], 9), count: 600 }
            ];
            kuiperArchs.forEach(arch => {
                const instGeo = arch.geo;
                const tints = new Float32Array(arch.count * 3);
                const seeds = new Float32Array(arch.count);
                const km = new THREE.InstancedMesh(instGeo, kuiperMat, arch.count);
                km.frustumCulled = false;
                for (let i = 0; i < arch.count; i++) {
                    const a = Math.random() * Math.PI * 2;
                    const r = 91.0 + Math.random() * 28.0;
                    dummy.position.set(Math.cos(a) * r, (Math.random() - 0.5) * 6.5, Math.sin(a) * r);
                    dummy.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
                    const sc = 0.032 + Math.pow(Math.random(), 2.2) * 0.11;
                    dummy.scale.setScalar(sc);
                    dummy.updateMatrix();
                    km.setMatrixAt(i, dummy.matrix);

                    // 柯伊伯带暗冰蓝灰 / 托林红褐霜岩配色
                    const warmTholin = Math.random() < 0.35;
                    const b = 0.18 + Math.random() * 0.16;
                    tints[i * 3]     = warmTholin ? b * 1.18 : b * 0.82;
                    tints[i * 3 + 1] = warmTholin ? b * 0.88 : b * 0.96;
                    tints[i * 3 + 2] = warmTholin ? b * 0.76 : b * 1.16;
                    seeds[i] = Math.random() * 10.0;
                }
                instGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
                instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
                kuiperBelt.add(km);
            });
            scene.add(kuiperBelt);

            // ================================================================
            // 3. 精细升级版前景深空探测器 + 高精雕刻陨石锚点（OSIRIS-REx / Rosetta 级岩石质感）
            // ================================================================
            anchorGroup = new THREE.Group();

            // 英雄级高精断裂撞击坑岩石小行星（detail=4，5120 三角面 + 自定义微裂纹/撞击坑 PBR 岩石着色器，彻底摆脱纸团感！）
            const heroRockGeo = createSculptedAsteroidGeometry(777, 4, [1.24, 0.84, 0.96], 16);
            const heroRockMat = createRockyAsteroidMaterial(false, false);
            rockyMaterials.push(heroRockMat);
            const rock = new THREE.Mesh(heroRockGeo, heroRockMat);
            rock.scale.setScalar(0.86);
            rock.position.set(-2.28, -0.88, 0.35);
            rock.rotation.set(0.4, 0.9, -0.2);
            anchorGroup.add(rock);

            // 卡西尼/旅行者风格深空探测器主装配体（严谨分层坐标机械装配，彻底零穿模！）
            // 局部坐标系约定：+Y 为主抛物面天线朝向，主体舱位于 Y∈[-0.18, +0.18]，所有外部挂件严格从壳体外缘向外伸展
            probeRig = new THREE.Group();
            const foilTex = getSurfaceTexture('foilBump', true);
            const goldFoilMat = new THREE.MeshStandardMaterial({
                color: 0xcfa862, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('foil'), roughness: 0.50, metalness: 0.60,
                emissive: 0x1a0e02, emissiveIntensity: 0.04
            });
            const dishMat = new THREE.MeshStandardMaterial({
                color: 0xa4aab0, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('dish'), roughness: 0.74, metalness: 0.10, emissive: 0x000000, emissiveIntensity: 0, side: THREE.DoubleSide
            });
            const darkTitaniumMat = new THREE.MeshStandardMaterial({
                color: 0xc8ced4, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('titanium'), roughness: 0.60, metalness: 0.55
            });
            const rtgMat = new THREE.MeshStandardMaterial({
                color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('rtg'), roughness: 0.72, metalness: 0.55
            });
            const lensGlassMat = new THREE.MeshStandardMaterial({
                color: 0x1d4ed8, roughness: 0.25, metalness: 0.45, emissive: 0x0a1c42, emissiveIntensity: 0.10
            });

            // (a) 顶部高增益抛物面主天线装配体（通过转接颈清晰抬升至 Y = +0.25，与主体舱完全隔离零穿模）
            const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.145, 0.08, 16), darkTitaniumMat);
            neckCollar.position.set(0, 0.22, 0);
            probeRig.add(neckCollar);

            const dishGroup = new THREE.Group();
            dishGroup.position.set(0, 0.26, 0);
            const dishProfile = [];
            for (let i = 0; i <= 12; i++) {
                const t = i / 12;
                dishProfile.push(new THREE.Vector2(Math.max(0.008, t * 0.44), t * t * 0.135));
            }
            const dish = new THREE.Mesh(new THREE.LatheGeometry(dishProfile, 40), dishMat);
            dishGroup.add(dish);

            const feedRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.010, 8, 40), darkTitaniumMat);
            feedRim.position.set(0, 0.135, 0);
            feedRim.rotation.x = Math.PI / 2;
            dishGroup.add(feedRim);

            const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.044, 0.085, 14), goldFoilMat);
            feedHorn.position.set(0, 0.30, 0);
            dishGroup.add(feedHorn);

            // 精确首尾相接的三脚馈源支杆（起点在盘面 r=0.33, y=0.076，终点在馈源底部 y=0.265）
            const strutEnd = new THREE.Vector3(0, 0.265, 0);
            for (let s = 0; s < 3; s++) {
                const ang = (s / 3) * Math.PI * 2;
                const strutStart = new THREE.Vector3(Math.cos(ang) * 0.33, 0.076, Math.sin(ang) * 0.33);
                const diff = strutEnd.clone().sub(strutStart);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0055, diff.length(), 6), darkTitaniumMat);
                strut.position.copy(strutStart).addScaledVector(diff, 0.5);
                strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.clone().normalize());
                dishGroup.add(strut);
            }
            probeRig.add(dishGroup);

            // (b) 十二边形金色多层隔热箔主体舱 (Y: -0.18 ~ +0.18, r = 0.20) + 下部推进舱 (Y: -0.34 ~ -0.18, r = 0.16)
            const busUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.205, 0.36, 12), goldFoilMat);
            busUpper.position.set(0, 0.0, 0);
            probeRig.add(busUpper);

            const busLower = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.16, 12), darkTitaniumMat);
            busLower.position.set(0, -0.26, 0);
            probeRig.add(busLower);

            const mainNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.068, 0.10, 16, 1, true), rtgMat);
            mainNozzle.position.set(0, -0.39, 0);
            probeRig.add(mainNozzle);

            // (c) 惠更斯号金色隔热盾牌（通过支撑架挂在 -X 外侧 x = -0.235，完全在壳体外部零穿模）
            const huyBracket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.04, 10), darkTitaniumMat);
            huyBracket.rotation.z = Math.PI / 2;
            huyBracket.position.set(-0.215, 0.0, 0.0);
            const huygens = new THREE.Mesh(new THREE.ConeGeometry(0.165, 0.055, 28), goldFoilMat);
            huygens.rotation.z = Math.PI / 2;
            huygens.position.set(-0.265, 0.0, 0.0);
            probeRig.add(huyBracket, huygens);

            // (d) 三联装 RTG 核电池（在下部推进舱外缘以放射状枢轴向外延伸，绝不互穿）
            for (let r = 0; r < 3; r++) {
                const a = -0.75 + r * 0.65;
                const rtgPivot = new THREE.Group();
                rtgPivot.position.set(0, -0.26, 0);
                rtgPivot.rotation.y = a;
                const rtgMount = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.10, 6), darkTitaniumMat);
                rtgMount.rotation.z = Math.PI / 2;
                rtgMount.position.set(0.19, 0, 0);
                const rtgBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 10), rtgMat);
                rtgBody.rotation.z = -Math.PI * 0.42;
                rtgBody.position.set(0.32, -0.04, 0);
                rtgPivot.add(rtgMount, rtgBody);
                probeRig.add(rtgPivot);
            }

            // (e) 11米磁强计桁架伸展臂（锚点严格固定在 +X 外壳 x = +0.20 处向外伸出，末端装配球形磁传感器）
            const magPivot = new THREE.Group();
            magPivot.position.set(0.20, -0.06, -0.04);
            magPivot.rotation.set(0.0, -0.18, -0.32);
            const magLen = 1.42;
            const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.012, magLen, 8), darkTitaniumMat);
            magBoom.rotation.z = -Math.PI / 2;
            magBoom.position.set(magLen * 0.5, 0, 0);
            const magTip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), goldFoilMat);
            magTip.position.set(magLen, 0, 0);
            magPivot.add(magBoom, magTip);
            probeRig.add(magPivot);

            // (f) 三叉等离子体波细长天线（每根在 -Z 外壳处通过独立枢轴向外放射，绝不穿插舱体）
            const whipEulers = [[0.45, 0.35, 0.55], [0.15, -0.15, -0.45], [-0.40, 0.25, 0.15]];
            whipEulers.forEach(eu => {
                const wPivot = new THREE.Group();
                wPivot.position.set(0.0, -0.04, -0.205);
                wPivot.rotation.set(eu[0], eu[1], eu[2]);
                const wLen = 0.98;
                const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, wLen, 5), darkTitaniumMat);
                whip.rotation.x = -Math.PI / 2;
                whip.position.set(0, 0, -wLen * 0.5);
                wPivot.add(whip);
                probeRig.add(wPivot);
            });

            // (g) 光学遥感科学仪器平台（清晰挂载在 +Z 前侧外缘，镜头朝向太空）
            const sciMount = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.12), darkTitaniumMat);
            sciMount.position.set(0.06, 0.04, 0.25);
            const camBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.095, 16), darkTitaniumMat);
            camBarrel.rotation.x = Math.PI / 2;
            camBarrel.position.set(0.06, 0.04, 0.34);
            const camLens = new THREE.Mesh(new THREE.CircleGeometry(0.028, 16), lensGlassMat);
            camLens.position.set(0.06, 0.04, 0.388);
            probeRig.add(sciMount, camBarrel, camLens);

            // (h) 闪烁遥测红 / 绿导航灯 + 磁强计末端白信标（精确吸附外挂件表面）
            probeNavLights = [];
            const navDefs = [
                { parent: probeRig, pos: [-0.265,  0.14,  0.04], color: 0xff3b30, period: 2.2, offset: 0.0, size: 0.12 },
                { parent: probeRig, pos: [ 0.135,  0.07,  0.29], color: 0x22c55e, period: 2.2, offset: 1.1, size: 0.12 },
                { parent: magPivot, pos: [ magLen, 0.0,   0.0 ], color: 0xf8fafc, period: 3.6, offset: 0.4, size: 0.10 }
            ];
            navDefs.forEach(nd => {
                const bulb = new THREE.Mesh(
                    new THREE.SphereGeometry(0.010, 8, 8),
                    new THREE.MeshBasicMaterial({ color: nd.color })
                );
                bulb.position.set(...nd.pos);
                const halo = createNavLightSprite(nd.color);
                halo.position.set(...nd.pos);
                nd.parent.add(bulb, halo);
                probeNavLights.push({ bulb, halo, def: nd });
            });

            probeRig.position.set(-0.88, -0.52, 1.05);
            probeRig.rotation.set(-0.92, 0.48, -0.28);
            anchorGroup.add(probeRig);
            anchorGroup.position.set(0, 1.45, 57.0);
            scene.add(anchorGroup);

            const cometResult = effects.createComet();
            cometObj = cometResult.cometObj;
            cometOrbitLine = cometResult.cometOrbitLine;

            scene.add(new THREE.PointLight(0xfff3e0, 1.85, 5000, 2));
            scene.add(new THREE.HemisphereLight(0x888c94, 0x888c94, 0.035));
        }

        // ====================================================================
        // 7. 实时太阳遮挡、钻石环与平衡自动曝光计算
        // ====================================================================
        const _tmpCamToSun = new THREE.Vector3();
        const _tmpCamToOcc = new THREE.Vector3();
        const _tmpWorldPos = new THREE.Vector3();
        const _tmpCamFwd = new THREE.Vector3();

        function computeSolarOcclusionAndAutoExposure(dt, sunUV, sunInFront) {
            const camPos = camera.position;
            _tmpCamToSun.copy(bodies.sun.group.position).sub(camPos);
            const distSun = _tmpCamToSun.length();
            const dirSun = _tmpCamToSun.clone().divideScalar(Math.max(1e-4, distSun));
            const thetaS = Math.asin(Math.min(0.999, bodies.sun.radius / Math.max(bodies.sun.radius + 0.01, distSun)));

            let occVis = 1.0;
            let moonOccVis = 1.0;
            let planetOccVis = 1.0;
            let moonTheta = 0.0;
            let moonWorldPosEclipse = null;
            function testOccluder(worldPos, radius, isMoon) {
                _tmpCamToOcc.copy(worldPos).sub(camPos);
                const distOcc = _tmpCamToOcc.length();
                if (distOcc <= radius || distOcc >= distSun) return;
                const dotVal = _tmpCamToOcc.dot(dirSun) / distOcc;
                if (dotVal <= 0.0) return;
                const alpha = Math.acos(Math.min(1.0, Math.max(-1.0, dotVal)));
                const thetaP = Math.asin(Math.min(0.999, radius / distOcc));
                if (isMoon) { moonTheta = thetaP; }
                if (alpha >= thetaS + thetaP) return;
                // 严格基于「遮挡天体与太阳的视半径投影圆盘交叠面积比」计算遮挡率（禁止单射线二值判定）
                let coveredRatio = 0.0;
                const sunArea = Math.max(1e-10, Math.PI * thetaS * thetaS);
                if (alpha <= Math.abs(thetaS - thetaP)) {
                    const minR = Math.min(thetaS, thetaP);
                    coveredRatio = Math.min(1.0, (Math.PI * minR * minR) / sunArea);
                } else {
                    const r1 = thetaS, r2 = thetaP, d = alpha;
                    const r1Sq = r1 * r1, r2Sq = r2 * r2, dSq = d * d;
                    const cosA = THREE.MathUtils.clamp((dSq + r1Sq - r2Sq) / (2.0 * d * r1), -1.0, 1.0);
                    const cosB = THREE.MathUtils.clamp((dSq + r2Sq - r1Sq) / (2.0 * d * r2), -1.0, 1.0);
                    const part1 = r1Sq * Math.acos(cosA);
                    const part2 = r2Sq * Math.acos(cosB);
                    const term = (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2);
                    const part3 = 0.5 * Math.sqrt(Math.max(0.0, term));
                    coveredRatio = THREE.MathUtils.clamp((part1 + part2 - part3) / sunArea, 0.0, 1.0);
                }
                const localVis = 1.0 - coveredRatio;
                if (isMoon) moonOccVis = localVis;
                else planetOccVis = Math.min(planetOccVis, localVis);
                occVis = Math.min(occVis, localVis);
            }

            // 仅计算大型天体（八大行星 + 月球 + 土卫六），完全忽略小行星带、微尘、探测器
            PLANET_DATA.forEach(d => {
                if (d.id === 'sun') return;
                testOccluder(bodies[d.id].group.position, bodies[d.id].radius, false);
            });
            bodies.earth.moon.getWorldPosition(_tmpWorldPos);
            moonWorldPosEclipse = _tmpWorldPos.clone();
            testOccluder(_tmpWorldPos, 0.26 * bodies.earth.radius, true);
            bodies.saturn.titanGroup.getWorldPosition(_tmpWorldPos);
            testOccluder(_tmpWorldPos, 0.145 * bodies.saturn.radius, false);

            // 仅当大型行星投影遮挡太阳面积 >= 20% 时才认定被遮挡；小行星/内行星凌日 (< 20%) 绝不触发二值跳变或大幅抬曝光
            const occArea = THREE.MathUtils.clamp(1.0 - occVis, 0.0, 1.0);
            const planetOccArea = THREE.MathUtils.clamp(1.0 - planetOccVis, 0.0, 1.0);
            const planetBlocked = planetOccArea >= 0.20;
            state._planetBlockedEclipse = planetBlocked;

            const edgeX = Math.max(0, Math.min(1, 1.0 - Math.max(0, Math.abs(sunUV.x - 0.5) - 0.42) / 0.18));
            const edgeY = Math.max(0, Math.min(1, 1.0 - Math.max(0, Math.abs(sunUV.y - 0.5) - 0.42) / 0.18));
            const sunEdge = (sunInFront && !planetBlocked) ? edgeX * edgeY : 0.0;

            // 日全食分段平滑过渡：
            // 1) 可见度 >= 12% 时完全保留太阳原始米粒对流纹理（photoMode = 0.0），仅在 12%→0% 阻尼提亮至 0.50
            // 2) 全食银白日冕严格收紧至 6%→0% 渐显（>= 6% 时严格为 0.0）
            const inTotalityScope = !!(state.eclipseAlign && sunInFront && !planetBlocked && moonOccVis < 0.99);
            const deepPartial = inTotalityScope ? (1.0 - THREE.MathUtils.smoothstep(occVis, 0.0, 0.12)) : 0.0;
            const targetPhotoMode = deepPartial * 0.50;
            const prePhase = inTotalityScope ? (1.0 - THREE.MathUtils.smoothstep(occVis, 0.04, 0.12)) : 0.0;
            const totPhase = inTotalityScope ? (1.0 - THREE.MathUtils.smoothstep(occVis, 0.0, 0.06)) : 0.0;
            const targetEclipseBlend = inTotalityScope ? (prePhase * 0.35 + totPhase * 0.65) : 0.0;
            const targetCoronaVis = inTotalityScope ? totPhase : 0.0;
            const rawDiamond = inTotalityScope
                ? THREE.MathUtils.smoothstep(occVis, 0.002, 0.010) * (1.0 - THREE.MathUtils.smoothstep(occVis, 0.028, 0.058))
                : 0.0;
            const rawBeads = inTotalityScope
                ? THREE.MathUtils.smoothstep(occVis, 0.0025, 0.008) * (1.0 - THREE.MathUtils.smoothstep(occVis, 0.022, 0.052))
                : 0.0;

            if (!state.eclipseAlign || planetBlocked) {
                state._eclipsePhotoMode = 0.0;
                state._eclipseBlend = 0.0;
                state._totalityBlend = 0.0;
                state._diamondBlend = 0.0;
                state._beadsBlend = 0.0;
            } else {
                const dampPhoto = 1.0 - Math.exp(-dt * 3.2);
                const dampSlow = 1.0 - Math.exp(-dt * 2.8);
                const dampFlash = 1.0 - Math.exp(-dt * 12.0);
                state._eclipsePhotoMode = (state._eclipsePhotoMode || 0) + (targetPhotoMode - (state._eclipsePhotoMode || 0)) * dampPhoto;
                state._eclipseBlend = (state._eclipseBlend || 0) + (targetEclipseBlend - (state._eclipseBlend || 0)) * dampSlow;
                state._totalityBlend = (state._totalityBlend || 0) + (targetCoronaVis - (state._totalityBlend || 0)) * dampSlow;
                if (state._totalityBlend < 1e-4 && targetCoronaVis === 0.0) state._totalityBlend = 0.0;
                state._diamondBlend = (state._diamondBlend || 0) + (rawDiamond - (state._diamondBlend || 0)) * dampFlash;
                state._beadsBlend = (state._beadsBlend || 0) + (rawBeads - (state._beadsBlend || 0)) * dampFlash;
            }

            // 偏食外围大雾收窄（仅 > 6% 时压低外围宽橙晕，不动日面本体清晰度）
            const partialHazeTrim = (inTotalityScope && occVis > 0.06) ? 1.0 : 0.0;
            const photoMode = state._eclipsePhotoMode || 0;
            const eb = state._eclipseBlend || 0;
            const normalSunFade = 1.0 - THREE.MathUtils.smoothstep(eb, 0.32, 0.94);
            const warmBridge = THREE.MathUtils.smoothstep(eb, 0.0, 0.65);
            if (bodies.sun && bodies.sun.mat && bodies.sun.mat.uniforms && bodies.sun.mat.uniforms.uEclipsePhotoMode) {
                bodies.sun.mat.uniforms.uEclipsePhotoMode.value = photoMode;
            }
            if (bodies.sun && bodies.sun.glow && bodies.sun.glow.material) {
                const glowPhotoDim = THREE.MathUtils.lerp(1.0, 0.08, photoMode);
                const hazeOpacityMul = THREE.MathUtils.lerp(1.0, 0.42, partialHazeTrim);
                bodies.sun.glow.material.opacity = normalSunFade * glowPhotoDim * hazeOpacityMul;
                const baseGlowSc = THREE.MathUtils.lerp(4.0, 2.95, partialHazeTrim);
                const glowSc = THREE.MathUtils.lerp(baseGlowSc, 2.75, photoMode);
                bodies.sun.glow.scale.set(glowSc, glowSc, 1);
                const bR = THREE.MathUtils.lerp(1.0, 0.98, photoMode);
                const bG = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.0, 0.94, warmBridge), 0.94, photoMode);
                const bB = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.0, 0.82, warmBridge), 0.86, photoMode);
                bodies.sun.glow.material.color.setRGB(bR, bG, bB);
            }
            if (bodies.sun && bodies.sun.coronaHalo && bodies.sun.coronaHalo.material.uniforms.uFade) {
                const haloTrim = THREE.MathUtils.lerp(1.0, 0.55, partialHazeTrim);
                bodies.sun.coronaHalo.material.uniforms.uFade.value = normalSunFade * haloTrim;
                bodies.sun.coronaHalo.material.uniforms.uEclipseBlend.value = eb;
            }
            if (bodies.sun && bodies.sun.chromosphere && bodies.sun.chromosphere.material.uniforms.uFade) {
                bodies.sun.chromosphere.material.uniforms.uFade.value = normalSunFade;
                bodies.sun.chromosphere.material.uniforms.uEclipseBlend.value = eb;
            }
            if (bodies.sun && bodies.sun.anamorphicStreak && bodies.sun.anamorphicStreak.material.uniforms.uVisibility) {
                const eclipseStreakGate = state.eclipseAlign ? THREE.MathUtils.smoothstep(occVis, 0.010, 0.040) : 1.0;
                const targetStreakVis = planetBlocked ? 0.0 : (occVis * sunEdge * eclipseStreakGate);
                const dampStreak = 1.0 - Math.exp(-dt * 8.0);
                state._anamorphicStreakVis = planetBlocked ? 0.0 : ((state._anamorphicStreakVis || 0) + (targetStreakVis - (state._anamorphicStreakVis || 0)) * dampStreak);
                const streakVis = state._anamorphicStreakVis < 0.001 ? 0.0 : state._anamorphicStreakVis;
                const su = bodies.sun.anamorphicStreak.material.uniforms;
                su.uVisibility.value = streakVis;
                su.uStrength.value = THREE.MathUtils.clamp((CONFIG.anamorphicIntensity != null ? CONFIG.anamorphicIntensity : 0.25) / 0.25, 0.0, 1.2);
                bodies.sun.anamorphicStreak.visible = !planetBlocked && streakVis > 0.001 && su.uStrength.value > 0.001;
            }
            // 月面地球反照严格绑定阻尼后的 eclipseBlend，并压低峰值约 35%（非日食保持原值 1.0）
            if (bodies.earth && bodies.earth.moonMat && bodies.earth.moonMat.uniforms.uEarthshineGain) {
                bodies.earth.moonMat.uniforms.uEarthshineGain.value = state.eclipseAlign
                    ? THREE.MathUtils.lerp(0.0, 0.65, eb)
                    : 1.0;
            }

            if (compositeMat) {
                const cu = compositeMat.uniforms;
                cu.uEclipseTotality.value = state._totalityBlend || 0;
                cu.uEclipseDiamond.value = state._diamondBlend || 0;
                cu.uEclipseBeads.value = state._beadsBlend || 0;
                if (inTotalityScope && moonWorldPosEclipse) {
                    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
                    const mp = moonWorldPosEclipse.project(camera);
                    const muvX = mp.x * 0.5 + 0.5;
                    const muvY = mp.y * 0.5 + 0.5;
                    cu.uMoonScreenPos.value.set(muvX, muvY);
                    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
                    cu.uMoonScreenR.value = Math.tan(Math.max(0.001, moonTheta)) / (2.0 * tanHalfFov);
                    const dx = (sunUV.x - muvX) * aspect;
                    const dy = sunUV.y - muvY;
                    const dl = Math.hypot(dx, dy);
                    if (dl > 1e-5) cu.uContactDir.value.set(dx / dl, dy / dl);
                }
            }


            // 稳定自动曝光（禁止读回亮度造成反馈振荡；内行星凌日遮挡面积 < 20% 绝不抬曝光）
            camera.getWorldDirection(_tmpCamFwd);
            const facing = Math.max(0.0, _tmpCamFwd.dot(dirSun));
            const isPanoramaMode = !state.eclipseAlign && (
                (!state.lockedId && (CONFIG.camPreset === 'imax' || CONFIG.camPreset === 'overview' || distSun > 45.0)) ||
                (distSun > 75.0 && state.lockedId !== 'sun')
            );
            const effectiveOccLift = (occArea >= 0.20) ? THREE.MathUtils.smoothstep(occArea, 0.20, 0.90) : 0.0;
            let targetAE = 1.0;
            if (CONFIG.autoExposure) {
                if (isPanoramaMode) {
                    // IMAX 全景 / 远距太阳系全景：收窄锁定在 [0.58, 0.72]，仅随相机到太阳距离平稳映射
                    const distFactor = THREE.MathUtils.smoothstep(distSun, 45.0, 220.0);
                    const panAE = THREE.MathUtils.lerp(0.62, 0.70, distFactor) + effectiveOccLift * 0.02;
                    targetAE = THREE.MathUtils.clamp(panAE, 0.58, 0.72);
                } else {
                    const effectiveOccVis = (occArea >= 0.20) ? occVis : 1.0;
                    const glareLoad = Math.pow(facing, 3.5) * effectiveOccVis * sunEdge;
                    const eclipseGlare = state.eclipseAlign ? Math.pow(facing, 2.5) * sunEdge * 0.42 : 0.0;
                    const nearExpScale = (state.lockedId && state.lockedId !== 'sun')
                        ? THREE.MathUtils.lerp(1.0, 0.88, state._nearLoadFactor || 0)
                        : 1.0;
                    const rawAE = 0.96 * nearExpScale - 0.42 * Math.min(1.0, Math.max(glareLoad * 1.15, eclipseGlare));
                    targetAE = THREE.MathUtils.clamp(rawAE, 0.52, 0.96);
                }
            }
            if (typeof state._openingExpClamp === 'number' && state._openingExpClamp > 0) {
                state._openingExpClamp = Math.max(0, state._openingExpClamp - dt * 0.65);
                const capAE = THREE.MathUtils.lerp(1.08, 0.88, state._openingExpClamp);
                targetAE = Math.min(targetAE, capAE);
            }
            // 曝光死区阈值 + 慢速指数阻尼，杜绝周期性忽明忽暗
            const aeDeadzone = isPanoramaMode ? 0.008 : 0.004;
            const aeDiff = targetAE - state.currentAutoExp;
            if (Math.abs(aeDiff) > aeDeadzone) {
                const dampRate = isPanoramaMode ? 0.85 : 1.6;
                state.currentAutoExp += aeDiff * (1.0 - Math.exp(-dt * dampRate));
            }

            if (compositeMat) {
                compositeMat.uniforms.uAutoExp.value = state.currentAutoExp;
            }
            document.getElementById('tel-ae').textContent = `${state.currentAutoExp.toFixed(2)}×`;
            const telOccEl = document.getElementById('tel-occ');
            if (telOccEl) {
                const telOccLabelEl = document.getElementById('tel-occ-label') || telOccEl.previousElementSibling;
                const probeTelMap = {
                    parker: { label: '防热罩温 / 近日', value: '~1370 °C · 0.046 AU' },
                    jwst: { label: '工作位置 / 温区', value: '日地 L2 · -233 °C' },
                    queqiao2: { label: '轨道类型', value: '环月大椭圆冻结轨' },
                    tianwen1: { label: '距火任务轨', value: '环火遥感极轨' },
                    juno: { label: '木星极轨 / 倾角', value: '倾角 90° · 通信 ~43分' }
                };
                const pt = state.lockedId ? probeTelMap[state.lockedId] : null;
                if (pt) {
                    if (telOccLabelEl) telOccLabelEl.textContent = pt.label;
                    telOccEl.textContent = pt.value;
                } else {
                    const isSunOrEclipse = state.lockedId === 'sun'
                        || !!state.eclipseAlign
                        || state.activeDemo === 'eclipse'
                        || CONFIG.camPreset === 'sun'
                        || CONFIG.camPreset === 'eclipse';
                    const isPlanetOrMoon = !isSunOrEclipse && !!state.lockedId && state.lockedId !== 'iss';
                    if (telOccLabelEl) {
                        telOccLabelEl.textContent = isPlanetOrMoon ? '受光相位' : '日面可见度';
                    }
                    if (isPlanetOrMoon) {
                        let phasePct = occVis * 100;
                        const targetPos = new THREE.Vector3();
                        if (getLockedBodyPos(state.lockedId, targetPos) && camera && camera.position) {
                            const sunPos = (bodies.sun && bodies.sun.group) ? bodies.sun.group.position : new THREE.Vector3(0, 0, 0);
                            const toSun = sunPos.clone().sub(targetPos).normalize();
                            const toCam = camera.position.clone().sub(targetPos).normalize();
                            const phaseFrac = THREE.MathUtils.clamp((1.0 + toSun.dot(toCam)) * 0.5, 0.0, 1.0);
                            phasePct = phaseFrac * 100;
                        }
                        telOccEl.textContent = `${Math.round(phasePct)}%`;
                    } else {
                        telOccEl.textContent = `${Math.round(occVis * 100)}%`;
                    }
                }
            }
        }

        // ====================================================================
        // 8. 轨道力学、CONFIG 同步与 8 个电影级运镜预设
        // ====================================================================
        function getOrbitPos(d, days, scaleMode) {
            if (d.id === 'sun') return new THREE.Vector3(0, 0, 0);
            const a = initialPhases[d.id] + (days / d.periodDays) * Math.PI * 2;
            const blend = typeof scaleMode === 'number' ? scaleMode : (scaleMode === 'true' ? 1.0 : 0.0);
            const distBase = THREE.MathUtils.lerp(d.cinDist, d.au * 110.0, blend);
            const r = distBase * (1 - d.ecc * d.ecc) / (1 + d.ecc * Math.cos(a));
            const inc = THREE.MathUtils.degToRad(d.incDeg);
            return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * Math.sin(inc), Math.sin(a) * r * Math.cos(inc));
        }

        function applyScaleBlend(t) {
            PLANET_DATA.forEach(d => {
                const b = bodies[d.id];
                if (!b) return;
                const rad = THREE.MathUtils.lerp(d.cinRad, d.trueRad, t);
                b.radius = rad;
                b.group.scale.setScalar(rad);
                if (d.id === 'saturn') {
                    b.saturnMat.uniforms.uPlanetRadius.value = rad;
                    b.ringMat.uniforms.uPlanetRadius.value = rad;
                }
                if (d.id === 'uranus') {
                    b.uRingMat.uniforms.uPlanetRadius.value = rad;
                }
            });
            orbitLinesGroup.children.forEach(line => {
                const d = PLANET_DATA.find(p => p.id === line.userData.planetId);
                if (!d) return;
                line.scale.setScalar(THREE.MathUtils.lerp(1.0, (d.au * 110.0) / d.cinDist, t));
            });
            if (asteroidBelt) asteroidBelt.scale.setScalar(THREE.MathUtils.lerp(1.0, 10.5, t));
            const sunViewDistance = camera.position.distanceTo(bodies.sun.group.position);
            const orbitSunFade = THREE.MathUtils.smoothstep(sunViewDistance, bodies.sun.radius * 2.4, bodies.sun.radius * 8.0);
            const overviewInnerTrim = THREE.MathUtils.lerp(1.0, 0.68, THREE.MathUtils.smoothstep(sunViewDistance, 90.0, 220.0));
            const opFade = state.openingTakeoverActive ? Math.max(0, Math.min(1, state.openingElementsFade || 0)) : 1.0;
            const showOrbitsFrame = !!CONFIG.showOrbits && !state.eclipseHideSceneGuides && opFade > 0.01;
            orbitLinesGroup.visible = showOrbitsFrame;
            orbitLinesGroup.children.forEach(line => {
                const innerOrbit = ['mercury', 'venus', 'earth', 'mars'].includes(line.userData.planetId);
                line.material.opacity = (innerOrbit ? (0.11 * orbitSunFade * overviewInnerTrim) : 0.17) * opFade;
            });
            if (cometOrbitLine) {
                cometOrbitLine.visible = showOrbitsFrame;
                if (cometOrbitLine.material && typeof cometOrbitLine.material.opacity === 'number') {
                    if (typeof cometOrbitLine.userData._opBaseOpacity !== 'number') {
                        cometOrbitLine.userData._opBaseOpacity = cometOrbitLine.material.opacity;
                    }
                    cometOrbitLine.material.opacity = cometOrbitLine.userData._opBaseOpacity * opFade;
                }
            }
            if (kuiperBelt) kuiperBelt.scale.setScalar(THREE.MathUtils.lerp(1.0, 24.0, t));
            if (cometOrbitLine) cometOrbitLine.scale.setScalar(THREE.MathUtils.lerp(1.0, 185.0 / 28.5, t));
            updateCameraLimitsForTarget(state.lockedId);
            if (state.lockedId && !state.camTransition) {
                if (orbit.targetSpherical.radius < orbit.minDistance) orbit.targetSpherical.radius = orbit.minDistance;
            }
        }

        function applyScaleMode(mode, silent, instant) {
            CONFIG.scaleMode = (mode === 'true') ? 'true' : 'compressed';
            const isTrue = CONFIG.scaleMode === 'true';
            const target = isTrue ? 1.0 : 0.0;
            state.targetScaleBlend = target;
            if (!state._scaleInitialized || instant) {
                state.scaleBlend = target;
                state._scaleInitialized = true;
                applyScaleBlend(target);
            }
            document.getElementById('btn-scale-compressed').classList.toggle('active', !isTrue);
            document.getElementById('btn-scale-true').classList.toggle('active', isTrue);
            document.getElementById('scale-badge').textContent = isTrue ? '相对真实比例' : '教学示意比例';
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.syncControls === 'function' && window.__SOLAR_APP_API__) {
                window.SOLAR_EDU_UI.syncControls(window.__SOLAR_APP_API__);
            }
            if (!silent) showToast(isTrue ? '正在平滑过渡至相对真实尺寸比例' : '正在平滑过渡至教学示意比例');
        }

        function updateLiveConfigValue(key) {
            // Sliders update only the affected live uniforms; scale/layout rebuilds remain explicit.
            const v = CONFIG[key];
            if (key === 'fov') { camera.fov = v; camera.updateProjectionMatrix(); }
            if (compositeMat) {
                const map = { godRaysIntensity:'uGodRays', anamorphicIntensity:'uAnamorphic', ghostingIntensity:'uGhosting', exposure:'uExposure', acesContrast:'uAcesContrast', bloomStrength:'uBloomStr', flareStrength:'uFlareStr', chromaticAberration:'uChroma', vignette:'uVignette', filmGrain:'uGrain' };
                if (map[key]) {
                    compositeMat.uniforms[map[key]].value = key === 'bloomStrength'
                        ? v * THREE.MathUtils.lerp(1.0, 0.38, state._nearLoadFactor || 0)
                        : v;
                }
            }
            if (bodies && bodies.sun && bodies.sun.mat && bodies.sun.mat.uniforms && bodies.sun.mat.uniforms.uSunBrightness) {
                if (key === 'sunBrightness') bodies.sun.mat.uniforms.uSunBrightness.value = v;
            }
            if (bodies && bodies.jupiter && key === 'planetAlbedo') {
                if (bodies.jupiter.mat && bodies.jupiter.mat.uniforms && bodies.jupiter.mat.uniforms.uAlbedo) bodies.jupiter.mat.uniforms.uAlbedo.value = v;
                if (bodies.jupiter.faintRingMat && bodies.jupiter.faintRingMat.uniforms && bodies.jupiter.faintRingMat.uniforms.uAlbedo) bodies.jupiter.faintRingMat.uniforms.uAlbedo.value = v;
            }
            if (bodies && bodies.saturn && key === 'planetAlbedo') {
                if (bodies.saturn.titanMat && bodies.saturn.titanMat.uniforms && bodies.saturn.titanMat.uniforms.uAlbedo) bodies.saturn.titanMat.uniforms.uAlbedo.value = v;
            }
            if (bodies && bodies.saturn && key === 'ringTranslucency') {
                if (bodies.saturn.ringMat && bodies.saturn.ringMat.uniforms && bodies.saturn.ringMat.uniforms.uRingTranslucency) bodies.saturn.ringMat.uniforms.uRingTranslucency.value = v;
            }
            const valueEl = document.getElementById('val-' + key);
            if (valueEl) valueEl.textContent = key === 'orbitSpeed' ? `${Number(v).toFixed(2)}×` : Number(v).toFixed(2);
            if (key === 'orbitSpeed' && window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.syncControls === 'function' && window.__SOLAR_APP_API__) {
                window.SOLAR_EDU_UI.syncControls(window.__SOLAR_APP_API__);
            }
        }

        function applyConfig(silentScale) {
            if (camera.fov !== CONFIG.fov) { camera.fov = CONFIG.fov; camera.updateProjectionMatrix(); }
            if (compositeMat) {
                compositeMat.uniforms.uExposure.value = CONFIG.exposure;
                compositeMat.uniforms.uAcesContrast.value = CONFIG.acesContrast;
                compositeMat.uniforms.uBloomStr.value = CONFIG.bloomStrength;
                compositeMat.uniforms.uFlareStr.value = CONFIG.flareStrength;
                compositeMat.uniforms.uChroma.value = CONFIG.chromaticAberration;
                compositeMat.uniforms.uVignette.value = CONFIG.vignette;
                compositeMat.uniforms.uGrain.value = CONFIG.filmGrain;
                compositeMat.uniforms.uDither.value = CONFIG.dither ? 1.0 : 0.0;
                compositeMat.uniforms.uFlareStr.value = CONFIG.flareStrength;
                compositeMat.uniforms.uGodRays.value = CONFIG.godRaysIntensity;
                compositeMat.uniforms.uAnamorphic.value = CONFIG.anamorphicIntensity;
                compositeMat.uniforms.uGhosting.value = CONFIG.ghostingIntensity;
            }
            if (bodies.sun && bodies.sun.mat && bodies.sun.mat.uniforms && bodies.sun.mat.uniforms.uSunBrightness) {
                bodies.sun.mat.uniforms.uSunBrightness.value = CONFIG.sunBrightness;
            }

            const setMatUniform = (mat, name, val) => {
                if (mat && mat.uniforms && mat.uniforms[name]) mat.uniforms[name].value = val;
            };
            ['mercury', 'venus', 'mars', 'jupiter', 'uranus', 'neptune'].forEach(id => {
                if (bodies[id]) setMatUniform(bodies[id].mat, 'uAlbedo', CONFIG.planetAlbedo);
            });
            if (bodies.jupiter) {
                setMatUniform(bodies.jupiter.faintRingMat, 'uAlbedo', CONFIG.planetAlbedo);
                if (bodies.jupiter.galileanMoons) {
                    bodies.jupiter.galileanMoons.forEach(gm => setMatUniform(gm.mat, 'uAlbedo', CONFIG.planetAlbedo));
                }
            }
            if (bodies.uranus) setMatUniform(bodies.uranus.uRingMat, 'uAlbedo', CONFIG.planetAlbedo);
            if (bodies.earth) setMatUniform(bodies.earth.moonMat, 'uAlbedo', CONFIG.planetAlbedo);
            if (bodies.saturn) {
                setMatUniform(bodies.saturn.saturnMat, 'uAlbedo', CONFIG.planetAlbedo);
                setMatUniform(bodies.saturn.ringMat, 'uAlbedo', CONFIG.planetAlbedo);
                setMatUniform(bodies.saturn.ringMat, 'uRingTranslucency', CONFIG.ringTranslucency);
                setMatUniform(bodies.saturn.titanMat, 'uAlbedo', CONFIG.planetAlbedo);
            }
            rockyMaterials.forEach(m => setMatUniform(m, 'uAlbedo', CONFIG.planetAlbedo));

            const wantOrbitVis = CONFIG.showOrbits && !state.eclipseHideSceneGuides;
            if (state.cinemaMode && state.pureView === 'macro' && state._pureOrbitSaved) {
                state._savedOrbitVis = wantOrbitVis;
                state._savedCometOrbitVis = wantOrbitVis;
                orbitLinesGroup.visible = false;
                if (cometOrbitLine) cometOrbitLine.visible = false;
            } else {
                orbitLinesGroup.visible = wantOrbitVis;
                if (cometOrbitLine) cometOrbitLine.visible = wantOrbitVis;
            }
            cosmicDust.visible = CONFIG.showDust;
            document.getElementById('labels-layer').style.display = CONFIG.showLabels ? 'block' : 'none';

            applyScaleMode(CONFIG.scaleMode, silentScale);

            const setS = (id, val, fmt) => {
                const el = document.getElementById('cfg-' + id);
                const lb = document.getElementById('val-' + id);
                if (el) el.value = val;
                if (lb) lb.textContent = fmt;
            };
            setS('orbitSpeed', CONFIG.orbitSpeed, `${CONFIG.orbitSpeed.toFixed(2)}×`);
            setS('fov', CONFIG.fov, `${Math.round(CONFIG.fov)}°`);
            setS('exposure', CONFIG.exposure, CONFIG.exposure.toFixed(2));
            setS('acesContrast', CONFIG.acesContrast, CONFIG.acesContrast.toFixed(2));
            setS('bloomThreshold', CONFIG.bloomThreshold, CONFIG.bloomThreshold.toFixed(2));
            setS('bloomStrength', CONFIG.bloomStrength, CONFIG.bloomStrength.toFixed(2));
            setS('bloomRadius', CONFIG.bloomRadius, CONFIG.bloomRadius.toFixed(2));
            setS('flareStrength', CONFIG.flareStrength, CONFIG.flareStrength.toFixed(2));
            setS('chromaticAberration', CONFIG.chromaticAberration, CONFIG.chromaticAberration.toFixed(2));
            setS('vignette', CONFIG.vignette, CONFIG.vignette.toFixed(2));
            setS('filmGrain', CONFIG.filmGrain, CONFIG.filmGrain.toFixed(2));
            setS('sunBrightness', CONFIG.sunBrightness, CONFIG.sunBrightness.toFixed(2));
            setS('coronaIntensity', CONFIG.coronaIntensity, CONFIG.coronaIntensity.toFixed(2));
            setS('coronaScale', CONFIG.coronaScale, CONFIG.coronaScale.toFixed(2));
            setS('coronaFlowSpeed', CONFIG.coronaFlowSpeed, CONFIG.coronaFlowSpeed.toFixed(2));
            setS('godRaysIntensity', CONFIG.godRaysIntensity, CONFIG.godRaysIntensity.toFixed(2));
            setS('anamorphicIntensity', CONFIG.anamorphicIntensity, CONFIG.anamorphicIntensity.toFixed(2));
            setS('ghostingIntensity', CONFIG.ghostingIntensity, CONFIG.ghostingIntensity.toFixed(2));
            setS('planetAlbedo', CONFIG.planetAlbedo, CONFIG.planetAlbedo.toFixed(2));
            setS('ringTranslucency', CONFIG.ringTranslucency, CONFIG.ringTranslucency.toFixed(2));

            document.getElementById('cfg-autoExposure').classList.toggle('active', CONFIG.autoExposure);
            document.getElementById('ae-tag').textContent = CONFIG.autoExposure ? 'ON' : 'OFF';
            document.getElementById('cfg-dither').classList.toggle('active', CONFIG.dither);
            document.getElementById('dither-tag').textContent = CONFIG.dither ? 'ON' : 'OFF';
            document.getElementById('toggle-orbits').classList.toggle('active', CONFIG.showOrbits);
            document.getElementById('toggle-labels').classList.toggle('active', CONFIG.showLabels);
            document.getElementById('toggle-dust').classList.toggle('active', CONFIG.showDust);
            document.getElementById('toggle-drift').classList.toggle('active', CONFIG.gentleDrift);
            document.getElementById('drift-tag').textContent = CONFIG.gentleDrift ? 'ON' : 'OFF';
            const pb = document.getElementById('btn-pause-toggle');
            pb.textContent = CONFIG.paused ? '▶ 继续 (Space)' : '⏸ 暂停 (Space)';
            pb.classList.toggle('active', CONFIG.paused);
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.syncControls === 'function' && window.__SOLAR_APP_API__) {
                window.SOLAR_EDU_UI.syncControls(window.__SOLAR_APP_API__);
            }
        }

        function flyTo(pos, tgt, lockId, dur) {
            state.lockedId = lockId || null;
            updateCameraLimitsForTarget(state.lockedId);
            const d = PLANET_DATA.find(p => p.id === lockId);
            const pm = PROBE_META[lockId];
            const eduDict = window.SOLAR_EDU_DATA || {};
            const mEdu = MOON_PARENT_DEF[lockId] && eduDict[lockId];
            document.getElementById('tel-name').textContent = pm ? `${pm.label} (${pm.en})` : (mEdu ? `${mEdu.name} (${mEdu.en})` : (lockId === 'comet' ? '哈雷彗星 (1P/Halley)' : lockId === 'iss' ? '国际空间站 (ISS · LEO)' : lockId === 'moon' ? '月球 (Moon)' : (d ? `${d.name} (${d.en})` : 'IMAX 锚点全景')));
            document.getElementById('tel-dist').textContent = pm ? pm.dist : (mEdu ? `${Number(mEdu.distanceAU || 0).toFixed(3)} AU` : ((lockId === 'moon' || lockId === 'iss') ? '1.000 AU' : (d ? (d.au === 0 ? '0.000 AU' : `${d.au.toFixed(3)} AU`) : '0.39-30 AU')));
            if (dur <= 0.05) { setCameraInstant(pos, tgt); state.camTransition = null; return; }
            if (!isFiniteCameraVector(pos) || !isFiniteCameraVector(tgt) || !isFiniteCameraVector(camera.position) || !isFiniteCameraVector(orbit.target)) {
                state.camTransition = null;
                return;
            }
            state.camTransition = {
                startOffset: camera.position.clone().sub(tgt),
                endOffset: pos.clone().sub(tgt),
                startTgt: orbit.target.clone(), endTgt: tgt.clone(),
                startedAt: performance.now(), dur: 0.9
            };
        }


        // ====================================================================
        // 8B. 纯 Web Audio API 深空史诗氛围音效引擎（零外部依赖，默认关闭）
        // ====================================================================
        const DeepSpaceAudio = (function () {
            let ctx = null, masterGain = null, droneFilter = null, padFilter = null, pingTimer = null, active = false;

            function buildGraph() {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) throw new Error('浏览器不支持 Web Audio API');
                ctx = new AC();
                masterGain = ctx.createGain();
                masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
                masterGain.connect(ctx.destination);

                // 1. 亚低音宇宙嗡鸣 (D1 36.7Hz + A1 55Hz + D2 73.4Hz 微失谐)
                droneFilter = ctx.createBiquadFilter();
                droneFilter.type = 'lowpass';
                droneFilter.frequency.setValueAtTime(165, ctx.currentTime);
                droneFilter.Q.setValueAtTime(1.4, ctx.currentTime);
                const droneGain = ctx.createGain();
                droneGain.gain.setValueAtTime(0.32, ctx.currentTime);
                droneFilter.connect(droneGain);
                droneGain.connect(masterGain);

                [
                    { freq: 36.71, type: 'sine',     g: 0.55 },
                    { freq: 36.95, type: 'triangle', g: 0.22 },
                    { freq: 55.00, type: 'sine',     g: 0.30 },
                    { freq: 73.42, type: 'sawtooth', g: 0.10 }
                ].forEach(o => {
                    const osc = ctx.createOscillator();
                    const g = ctx.createGain();
                    osc.type = o.type;
                    osc.frequency.setValueAtTime(o.freq, ctx.currentTime);
                    g.gain.setValueAtTime(o.g, ctx.currentTime);
                    osc.connect(g); g.connect(droneFilter);
                    osc.start();
                });

                // 慢速呼吸 LFO 调制低通滤波器（类似《星际穿越》管风琴深空呼吸感）
                const lfo = ctx.createOscillator();
                const lfoGain = ctx.createGain();
                lfo.frequency.setValueAtTime(0.065, ctx.currentTime);
                lfoGain.gain.setValueAtTime(52, ctx.currentTime);
                lfo.connect(lfoGain); lfoGain.connect(droneFilter.frequency);
                lfo.start();

                // 2. 空灵太空五度/九度泛音和弦垫音 (A2, D3, E3, A3)
                padFilter = ctx.createBiquadFilter();
                padFilter.type = 'lowpass';
                padFilter.frequency.setValueAtTime(420, ctx.currentTime);
                const padGain = ctx.createGain();
                padGain.gain.setValueAtTime(0.11, ctx.currentTime);
                padFilter.connect(padGain); padGain.connect(masterGain);

                [110.0, 146.83, 164.81, 220.0].forEach((f, i) => {
                    const osc = ctx.createOscillator();
                    osc.type = i % 2 === 0 ? 'sine' : 'triangle';
                    osc.frequency.setValueAtTime(f + (i - 1.5) * 0.18, ctx.currentTime);
                    const g = ctx.createGain();
                    g.gain.setValueAtTime(0.24 / (1 + i * 0.25), ctx.currentTime);
                    osc.connect(g); g.connect(padFilter);
                    osc.start();
                });

                // 3. 过滤太阳风粉红噪声
                const bufLen = ctx.sampleRate * 4;
                const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
                const ch = noiseBuf.getChannelData(0);
                let b0 = 0, b1 = 0, b2 = 0;
                for (let i = 0; i < bufLen; i++) {
                    const w = Math.random() * 2 - 1;
                    b0 = 0.997 * b0 + w * 0.029;
                    b1 = 0.985 * b1 + w * 0.032;
                    b2 = 0.950 * b2 + w * 0.048;
                    ch[i] = (b0 + b1 + b2 + w * 0.018) * 0.35;
                }
                const noiseSrc = ctx.createBufferSource();
                noiseSrc.buffer = noiseBuf; noiseSrc.loop = true;
                const windFilter = ctx.createBiquadFilter();
                windFilter.type = 'bandpass';
                windFilter.frequency.setValueAtTime(280, ctx.currentTime);
                windFilter.Q.setValueAtTime(1.8, ctx.currentTime);
                const windGain = ctx.createGain();
                windGain.gain.setValueAtTime(0.09, ctx.currentTime);
                noiseSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(masterGain);
                noiseSrc.start();

                const windLfo = ctx.createOscillator();
                const windLfoG = ctx.createGain();
                windLfo.frequency.setValueAtTime(0.04, ctx.currentTime);
                windLfoG.gain.setValueAtTime(140, ctx.currentTime);
                windLfo.connect(windLfoG); windLfoG.connect(windFilter.frequency);
                windLfo.start();
            }

            // 4. 微弱深空遥测脉冲回声（每隔 5~9 秒触发一次清澈低音量空间脉冲）
            function schedulePulse() {
                if (!active || !ctx) return;
                const now = ctx.currentTime;
                const notes = [440, 587.33, 659.25, 880, 329.63];
                const freq = notes[Math.floor(Math.random() * notes.length)];

                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                const delay = ctx.createDelay(1.0);
                const fb = ctx.createGain();
                delay.delayTime.setValueAtTime(0.42, now);
                fb.gain.setValueAtTime(0.38, now);

                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now);
                g.gain.setValueAtTime(0.0001, now);
                g.gain.exponentialRampToValueAtTime(0.028, now + 0.08);
                g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

                osc.connect(g);
                g.connect(masterGain);
                g.connect(delay);
                delay.connect(fb); fb.connect(delay);
                delay.connect(masterGain);

                osc.start(now);
                osc.stop(now + 3.2);
                pingTimer = setTimeout(schedulePulse, 4800 + Math.random() * 4200);
            }

            return {
                toggle() {
                    try {
                        if (!ctx) buildGraph();
                        if (ctx.state === 'suspended') ctx.resume();
                        active = !active;
                        const now = ctx.currentTime;
                        masterGain.gain.cancelScheduledValues(now);
                        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
                        if (active) {
                            masterGain.gain.exponentialRampToValueAtTime(0.55, now + 1.6);
                            clearTimeout(pingTimer);
                            pingTimer = setTimeout(schedulePulse, 1800);
                        } else {
                            masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
                            clearTimeout(pingTimer);
                        }
                        return active;
                    } catch (e) {
                        showToast('音频初始化失败：' + e.message);
                        return false;
                    }
                },
                updateProximity(distToSun) {
                    if (!active || !ctx || !padFilter) return;
                    // 靠近太阳时音色更温暖明亮，远离进入深空时更冷峻空灵
                    const warmth = Math.max(0, Math.min(1, 1.0 - distToSun / 95.0));
                    padFilter.frequency.setTargetAtTime(280 + warmth * 380, ctx.currentTime, 0.35);
                },
                setCrossfadeLevel(alpha) {
                    if (!active || !ctx || !masterGain) return;
                    const a = Math.max(0, Math.min(1, Number(alpha) || 0));
                    const now = ctx.currentTime;
                    const target = Math.max(0.0001, 0.55 * a);
                    masterGain.gain.cancelScheduledValues(now);
                    masterGain.gain.setTargetAtTime(target, now, 0.14);
                }
            };
        })();

        // ====================================================================
        // 8C. 电影级导演自动巡航引擎（6 组 12 秒推轨/侧滑/微滚转分镜 + 无缝衔接）
        // ====================================================================
        const DIRECTOR_SHOT_DURATION = 12.0;
        const DIRECTOR_SHOTS = [
            {
                id: 'saturn_rings',
                title: '镜次 1/6 · 土星逆光环面低空掠过',
                sub: 'CASSINI LOW-PASS · BACKLIT RING-SHINE',
                lockId: 'saturn',
                evalPose(u) {
                    const b = bodies.saturn, p = b.group.position, r = b.radius;
                    const away = p.clone().normalize();
                    const right = new THREE.Vector3(-away.z, 0, away.x).normalize();
                    const up = new THREE.Vector3(0, 1, 0);
                    // 从背光低角掠过冰环平面并缓慢攀升侧滑
                    const ang = -0.35 + u * 0.72;
                    const dist = r * (4.45 - u * 0.75);
                    const elev = r * (0.28 + u * 1.15);
                    const pos = p.clone()
                        .addScaledVector(away, Math.cos(ang) * dist)
                        .addScaledVector(right, Math.sin(ang) * dist)
                        .addScaledVector(up, elev);
                    const tgt = p.clone().addScaledVector(right, r * (0.35 - u * 0.55));
                    const roll = -0.14 + u * 0.22;
                    return { pos, tgt, roll };
                }
            },
            {
                id: 'earth_sunrise',
                title: '镜次 2/6 · 地球夜面转日出晨昏线',
                sub: 'ISS ORBITAL DAWN · AURORA TO SUNRISE',
                lockId: 'earth',
                evalPose(u) {
                    const b = bodies.earth, p = b.group.position, r = b.radius;
                    const toSun = p.clone().negate().normalize();
                    const right = new THREE.Vector3(-toSun.z, 0, toSun.x).normalize();
                    const up = new THREE.Vector3(0, 1, 0);
                    // 从黑夜侧城市星点/极光出发，顺时针滑入蔚蓝晨昏线与海面日辉
                    const az = -2.35 + u * 1.48;
                    const dist = r * (2.65 + Math.sin(u * Math.PI) * 0.35);
                    const elev = r * (0.95 - u * 0.72);
                    const pos = p.clone()
                        .addScaledVector(toSun, Math.cos(az) * dist)
                        .addScaledVector(right, Math.sin(az) * dist)
                        .addScaledVector(up, elev);
                    const tgt = p.clone().addScaledVector(toSun, r * (u * 0.25 - 0.10));
                    const roll = 0.16 - u * 0.24;
                    return { pos, tgt, roll };
                }
            },
            {
                id: 'jupiter_transit',
                title: '镜次 3/6 · 木星大红斑与伽利略卫星凌日',
                sub: 'JUNO FLYBY · GALILEAN MOON TRANSIT',
                lockId: 'jupiter',
                evalPose(u) {
                    const b = bodies.jupiter, p = b.group.position, r = b.radius;
                    const toSun = p.clone().negate().normalize();
                    const right = new THREE.Vector3(-toSun.z, 0, toSun.x).normalize();
                    const up = new THREE.Vector3(0, 1, 0);
                    const az = -0.35 + u * 0.78;
                    const dist = r * (3.75 - u * 0.85);
                    const pos = p.clone()
                        .addScaledVector(toSun, Math.cos(az) * dist)
                        .addScaledVector(right, Math.sin(az) * dist)
                        .addScaledVector(up, r * (-0.32 + u * 0.62));
                    const tgt = p.clone().addScaledVector(up, -r * 0.12);
                    const roll = -0.10 + u * 0.14;
                    return { pos, tgt, roll };
                }
            },
            {
                id: 'eclipse_diamond',
                title: '镜次 4/6 · 日食边缘钻石环爆发',
                sub: 'SOLAR ECLIPSE · DIAMOND RING FLARE',
                lockId: 'earth',
                evalPose(u) {
                    const b = bodies.earth, p = b.group.position, r = b.radius;
                    const away = p.clone().normalize();
                    const right = new THREE.Vector3(-away.z, 0.08, away.x).normalize();
                    const up = new THREE.Vector3(0, 1, 0);
                    // 从完全掩食（0%）缓慢侧滑至太阳边缘探头（钻石环峰值！）再拉微景
                    const lateral = r * (0.04 + u * 0.34);
                    const dist = r * (3.25 - u * 0.35);
                    const pos = p.clone()
                        .addScaledVector(away, dist)
                        .addScaledVector(right, lateral)
                        .addScaledVector(up, r * (0.04 - u * 0.10));
                    const tgt = p.clone().addScaledVector(right, r * 0.08);
                    const roll = -0.06 + u * 0.12;
                    return { pos, tgt, roll };
                }
            },
            {
                id: 'comet_flyby',
                title: '镜次 5/6 · 哈雷彗星高速飞掠',
                sub: 'COMET INTERCEPT · ION & CURVED DUST TAIL',
                lockId: 'comet',
                evalPose(u) {
                    const p = getCometWorldPos(new THREE.Vector3()), anti = p.clone().normalize();
                    const side = new THREE.Vector3(-p.z, 0, p.x).normalize();
                    const up = new THREE.Vector3(0, 1, 0);
                    // 从彗核前方侧翼向后顺滑掠过双尾粒子流
                    const pos = p.clone()
                        .addScaledVector(side, 7.6 - u * 2.2)
                        .addScaledVector(anti, -1.2 + u * 7.8)
                        .addScaledVector(up, 2.6 - u * 1.4);
                    const tgt = p.clone().addScaledVector(anti, 1.2 + u * 2.6);
                    const roll = 0.12 - u * 0.22;
                    return { pos, tgt, roll };
                }
            },
            {
                id: 'probe_panorama',
                title: '镜次 6/6 · 卡西尼深空探测器前景全景',
                sub: 'DEEP SPACE TELEMETRY · IMAX WIDE PANORAMA',
                lockId: null,
                evalPose(u) {
                    // 围绕前景探测器缓慢升轨拉远，框住整个太阳系与壮阔银河
                    const pos = new THREE.Vector3(
                        -0.95 + u * 2.15,
                        1.10 + u * 1.35,
                        59.4 + u * 3.4
                    );
                    const tgt = new THREE.Vector3(
                        -1.6 + u * 1.2,
                        0.45 - u * 0.15,
                        0.0
                    );
                    const roll = -0.08 + u * 0.12;
                    return { pos, tgt, roll };
                }
            }
        ];

        function updateDirectorBanner(shot, progress) {
            const banner = document.getElementById('director-banner');
            if (!state.directorMode) {
                banner.classList.remove('visible');
                return;
            }
            banner.classList.add('visible');
            document.getElementById('director-shot-title').textContent = shot.title;
            document.getElementById('director-shot-sub').textContent = shot.sub;
            document.getElementById('director-progress-fill').style.width = `${Math.min(100, progress * 100).toFixed(1)}%`;
        }

        function startDirectorMode() {
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.clearDemo === 'function') {
                window.SOLAR_EDU_UI.clearDemo();
            }
            state.directorMode = true;
            state.directorShotIdx = 0;
            state.directorShotTime = 0;
            state.camTransition = null;
            state.directorBlendFrom = { pos: camera.position.clone(), tgt: orbit.target.clone(), up: camera.up.clone() };
            document.getElementById('btn-director').classList.add('active');
            document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
            showToast('🎥 导演巡航已开启（6 组 12 秒电影分镜循环 · 拖拽随时接管）');
        }

        function stopDirectorMode(silent) {
            if (!state.directorMode) return;
            state.directorMode = false;
            state.directorBlendFrom = null;
            document.getElementById('btn-director').classList.remove('active');
            document.getElementById('director-banner').classList.remove('visible');
            // 同步当前相机位置回轨道控制器并优雅归正滚转角
            camera.up.set(0, 1, 0);
            setCameraInstant(camera.position.clone(), orbit.target.clone());
            if (!silent) showToast('🖐 已切换至自由手动控制');
        }

        function updateDirectorCamera(dt) {
            state.directorShotTime += dt;
            if (state.directorShotTime >= DIRECTOR_SHOT_DURATION) {
                state.directorShotTime = 0;
                state.directorShotIdx = (state.directorShotIdx + 1) % DIRECTOR_SHOTS.length;
                state.directorBlendFrom = {
                    pos: camera.position.clone(),
                    tgt: orbit.target.clone(),
                    up: camera.up.clone()
                };
            }

            const shot = DIRECTOR_SHOTS[state.directorShotIdx];
            const rawU = state.directorShotTime / DIRECTOR_SHOT_DURATION;
            // 平滑 S 型缓入缓出进度
            const u = rawU * rawU * (3.0 - 2.0 * rawU);
            const pose = shot.evalPose(u);

            // 前 1.8 秒与上一个分镜平滑过渡衔接
            const blendDur = 1.8;
            let finalPos = pose.pos;
            let finalTgt = pose.tgt;
            if (state.directorBlendFrom && state.directorShotTime < blendDur) {
                const bt = state.directorShotTime / blendDur;
                const be = bt < 0.5 ? 4 * bt * bt * bt : 1 - Math.pow(-2 * bt + 2, 3) / 2;
                finalPos = state.directorBlendFrom.pos.clone().lerp(pose.pos, be);
                finalTgt = state.directorBlendFrom.tgt.clone().lerp(pose.tgt, be);
            }

            // 应用电影微滚转角 (Dutch Roll)
            const fwd = finalTgt.clone().sub(finalPos).normalize();
            const baseUp = new THREE.Vector3(0, 1, 0);
            const rolledUp = baseUp.clone().applyAxisAngle(fwd, pose.roll).normalize();
            camera.up.lerp(rolledUp, 1.0 - Math.exp(-dt * 4.5)).normalize();

            orbit.target.copy(finalTgt);
            orbit.targetPan.copy(finalTgt);
            camera.position.copy(finalPos);
            camera.lookAt(finalTgt);

            // 更新遥测目标名与进度条
            document.getElementById('tel-name').textContent = shot.title.split('·')[1].trim();
            updateDirectorBanner(shot, rawU);
        }

        // ====================================================================
        // 电影级深空开场运镜 (Opening Cinematic)：7.2s 广角俯瞰 → 弧线飞入地球侧光黄金位
        // ====================================================================
        const OPENING_DURATION = 7.2;
        const _opStartPos = new THREE.Vector3();
        const _opCtrlPos = new THREE.Vector3();
        const _opEndPos = new THREE.Vector3();
        const _opEndTgt = new THREE.Vector3();
        const _opCurPos = new THREE.Vector3();
        const _opCurTgt = new THREE.Vector3();
        const _opToSun = new THREE.Vector3();
        const _opSide = new THREE.Vector3();
        const _opUp = new THREE.Vector3(0, 1, 0);
        const _opBaseFovRef = { value: 45 };

        function computeOpeningEarthPose(outPos, outTgt) {
            const b = bodies.earth;
            if (!b || !b.group) return false;
            outTgt.copy(b.group.position);
            _opToSun.copy(outTgt).negate();
            if (_opToSun.lengthSq() < 1e-6) _opToSun.set(0, 0, -1);
            _opToSun.normalize();
            _opSide.crossVectors(_opUp, _opToSun);
            if (_opSide.lengthSq() < 1e-6) _opSide.set(1, 0, 0);
            _opSide.normalize();
            outPos.copy(outTgt)
                .addScaledVector(_opSide, b.radius * 2.68)
                .addScaledVector(_opToSun, b.radius * 1.04)
                .addScaledVector(_opUp, b.radius * 0.72);
            return true;
        }

        function setOpeningOverlayOpacity(val) {
            const ov = document.getElementById('opening-overlay');
            if (!ov) return;
            ov.style.opacity = val.toFixed(3);
            ov.classList.toggle('is-visible', val > 0.005);
        }

        function stopOpeningCinematic(skip) {
            if (!state.openingActive) return;
            state.openingActive = false;
            state.openingHudShown = true;
            document.body.classList.remove('opening-active');
            setOpeningOverlayOpacity(0);
            camera.fov = _opBaseFovRef.value;
            camera.updateProjectionMatrix();
            if (skip) {
                orbit.targetPan.copy(orbit.target);
                orbit.spherical.setFromVector3(camera.position.clone().sub(orbit.target));
                orbit.targetSpherical.copy(orbit.spherical);
                updateCameraLimitsForTarget(state.lockedId);
            } else {
                if (computeOpeningEarthPose(_opEndPos, _opEndTgt)) {
                    state.lockedId = 'earth';
                    orbit.target.copy(_opEndTgt);
                    orbit.targetPan.copy(_opEndTgt);
                    orbit.spherical.setFromVector3(_opEndPos.clone().sub(_opEndTgt));
                    orbit.targetSpherical.copy(orbit.spherical);
                    camera.position.copy(_opEndPos);
                    camera.lookAt(_opEndTgt);
                    updateCameraLimitsForTarget('earth');
                    const telName = document.getElementById('tel-name');
                    if (telName) telName.textContent = '地球 (Earth)';
                }
            }
        }

        let openingSkipRender = false, openingCameraTakeover = false, openingTimeLocked = false, _opSavedTime = null;
        const _opHudSel = '.ui-layer, #labels-layer, #edu-time-bar, #edu-seasons-bar';
        const _opTmpPos = new THREE.Vector3();
        const _opTmpTgt = new THREE.Vector3();
        const _opLookMat = new THREE.Matrix4();
        const _opTargetQuat = new THREE.Quaternion();
        let _opDampInitialized = false;

        function startOpeningCinematic() {
            if (window.SOLAR_OPENING_POWERS && typeof window.SOLAR_OPENING_POWERS.start === 'function' && window.SOLAR_OPENING_BRIDGE) {
                window.SOLAR_OPENING_POWERS.start(window.SOLAR_OPENING_BRIDGE, { manual: false });
            }
        }

        function updateOpeningCinematic() { return; }

        window.SOLAR_OPENING_BRIDGE = {
            prepareCleanScene() {
                if (window.__SOLAR_PURE_API__) {
                    if (typeof window.__SOLAR_PURE_API__.toggleCinema === 'function') window.__SOLAR_PURE_API__.toggleCinema(false);
                    if (typeof window.__SOLAR_PURE_API__.restorePurePlanetScalesSync === 'function') window.__SOLAR_PURE_API__.restorePurePlanetScalesSync();
                }
                if (state.directorMode) stopDirectorMode(true);
                if (typeof Galactic !== 'undefined' && CONFIG.viewMode !== 'standard') Galactic.setMode('standard');
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.clearDemo === 'function') window.SOLAR_EDU_UI.clearDemo();
                if (effects && typeof effects.setSeasonsVisible === 'function') effects.setSeasonsVisible(false);
                state.eclipseAlign = false; state.eclipseHideSceneGuides = false;
                state.camTransition = null; state.issChaseAuto = false; state.lockedId = null;
                state.openingActive = false;
                openingCameraTakeover = false;
                if (orbit) { orbit.isDrag = false; orbit.isRight = false; orbit.pinch = 0; }
                _opDampInitialized = false;
                if (!state._openingBaseFovCaptured && camera) { _opBaseFovRef.value = camera.fov || 45; state._openingBaseFovCaptured = true; }
                const ex = document.getElementById('btn-exit-cinema');
                if (ex) { ex.classList.add('hidden'); ex.classList.remove('flex'); }
                document.body.classList.add('opening-active');
                setOpeningOverlayOpacity(0);
                this.setHudOpacity(0);
            },
            lockTime() {
                if (!openingTimeLocked) {
                    _opSavedTime = { paused: CONFIG.paused, orbitSpeed: CONFIG.orbitSpeed };
                    openingTimeLocked = true;
                }
            },
            restoreTime() {
                if (openingTimeLocked && _opSavedTime) {
                    CONFIG.paused = _opSavedTime.paused;
                    CONFIG.orbitSpeed = _opSavedTime.orbitSpeed;
                }
                openingTimeLocked = false;
                _opSavedTime = null;
            },
            resetExposureForTakeover() {
                state.currentAutoExp = 0.80;
                state._openingExpClamp = 1.0;
                state._eclipsePhotoMode = 0.0;
                state._eclipseBlend = 0.0;
                state._totalityBlend = 0.0;
                state._diamondBlend = 0.0;
                state._beadsBlend = 0.0;
                state._anamorphicStreakVis = 0.0;
                if (compositeMat && compositeMat.uniforms) {
                    if (compositeMat.uniforms.uAutoExp) compositeMat.uniforms.uAutoExp.value = 0.80;
                    if (compositeMat.uniforms.uExposure) compositeMat.uniforms.uExposure.value = Math.min(CONFIG.exposure, 0.96);
                    if (compositeMat.uniforms.uEclipseTotality) compositeMat.uniforms.uEclipseTotality.value = 0.0;
                    if (compositeMat.uniforms.uEclipseDiamond) compositeMat.uniforms.uEclipseDiamond.value = 0.0;
                    if (compositeMat.uniforms.uEclipseBeads) compositeMat.uniforms.uEclipseBeads.value = 0.0;
                }
                if (renderer && typeof renderer.toneMappingExposure === 'number') {
                    renderer.toneMappingExposure = 1.0;
                }
                if (bodies.sun && bodies.sun.anamorphicStreak) {
                    bodies.sun.anamorphicStreak.visible = false;
                }
            },
            setTakeoverElementsFade(alpha) {
                const a = Math.max(0, Math.min(1, Number(alpha) || 0));
                state.openingElementsFade = a;
                state.openingTakeoverActive = a < 0.999;

                // 轨道线（保留每条轨道线原始 opacity，仅在 4.0s–5.5s 阶段柔和淡入）
                const showOrbits = !!CONFIG.showOrbits && !state.eclipseHideSceneGuides && a > 0.01;
                if (orbitLinesGroup) {
                    orbitLinesGroup.visible = showOrbits;
                    orbitLinesGroup.children.forEach(line => {
                        if (line && line.material && typeof line.material.opacity === 'number') {
                            if (typeof line.userData._opBaseOpacity !== 'number') {
                                line.userData._opBaseOpacity = line.material.opacity;
                            }
                            line.material.transparent = true;
                            line.material.opacity = line.userData._opBaseOpacity * a;
                        }
                    });
                }
                if (cometOrbitLine) {
                    cometOrbitLine.visible = showOrbits;
                    if (cometOrbitLine.material && typeof cometOrbitLine.material.opacity === 'number') {
                        if (typeof cometOrbitLine.userData._opBaseOpacity !== 'number') {
                            cometOrbitLine.userData._opBaseOpacity = cometOrbitLine.material.opacity;
                        }
                        cometOrbitLine.material.transparent = true;
                        cometOrbitLine.material.opacity = cometOrbitLine.userData._opBaseOpacity * a;
                    }
                }

                // 粒子带（主小行星带、柯伊伯带、黄道尘埃盘：统一平滑 opacity 控制，仅 < 0.005 时隐藏）
                const beltA = state.eclipseHideSceneGuides ? 0.0 : a;
                if (mainBeltMatRef && mainBeltMatRef.uniforms && mainBeltMatRef.uniforms.uOpacity) {
                    mainBeltMatRef.uniforms.uOpacity.value = beltA;
                    mainBeltMatRef.depthWrite = beltA >= 0.98;
                }
                if (kuiperBeltMatRef && kuiperBeltMatRef.uniforms && kuiperBeltMatRef.uniforms.uOpacity) {
                    kuiperBeltMatRef.uniforms.uOpacity.value = beltA;
                    kuiperBeltMatRef.depthWrite = beltA >= 0.98;
                }
                if (asteroidBelt) asteroidBelt.visible = beltA >= 0.005;
                if (asteroidDustRing) asteroidDustRing.visible = beltA >= 0.005;
                if (asteroidDustMat && asteroidDustMat.uniforms && asteroidDustMat.uniforms.uAlphaScale) {
                    asteroidDustMat.uniforms.uAlphaScale.value = beltA;
                }
                if (kuiperBelt) kuiperBelt.visible = beltA >= 0.005;
                if (cosmicDust) cosmicDust.visible = CONFIG.showDust && !state.eclipseHideSceneGuides && a > 0.01;
                if (cosmicDustMat && cosmicDustMat.uniforms && cosmicDustMat.uniforms.uAlphaScale) {
                    cosmicDustMat.uniforms.uAlphaScale.value = a * 0.22;
                }

                // 前景探测器、深空探测器与低轨 ISS 实体（非聚焦阶段临时隐藏，确保首屏如电影实拍）
                if (anchorGroup && a <= 0.01) anchorGroup.visible = false;
                PROBE_IDS.forEach(pid => {
                    const pObj = deepSpaceProbes[pid];
                    if (pObj) pObj.visible = a > 0.01;
                });
                if (bodies.earth && bodies.earth.orbiters && bodies.earth.orbiters.iss) {
                    bodies.earth.orbiters.iss.visible = a > 0.01;
                }

                // 行星标签层
                const ll = document.getElementById('labels-layer');
                if (ll) {
                    ll.style.opacity = a.toFixed(3);
                    ll.style.pointerEvents = a > 0.15 ? '' : 'none';
                    ll.style.display = (a > 0.01 && CONFIG.showLabels && !state.cinemaMode) ? '' : 'none';
                }
            },
            set3DVisible(active) {
                openingSkipRender = !active;
                if (active) {
                    this.resetExposureForTakeover();
                }
                if (active && renderer && scene && camera) {
                    projVec.set(0, 0, 0).project(camera);
                    const su = new THREE.Vector2(projVec.x * 0.5 + 0.5, projVec.y * 0.5 + 0.5);
                    if (!Galactic.macroOnly) renderSolarOptics(su, projVec.z < 1.0, clock ? clock.elapsedTime : 0);
                    Galactic.drawMacro();
                }
            },
            setCameraTakeover(active) {
                openingCameraTakeover = !!active;
                if (!active) _opDampInitialized = false;
            },
            getEarthPose() {
                const e = bodies.earth;
                if (!e || !e.group) return null;
                const mesh = e.mesh || e.group;
                mesh.updateWorldMatrix(true, false);
                e.group.updateWorldMatrix(true, false);
                mesh.getWorldPosition(_tmpWorldPos);
                let rVisual = 0;
                if (e.mesh && e.mesh.geometry) {
                    if (!e.mesh.geometry.boundingSphere) e.mesh.geometry.computeBoundingSphere();
                    const ws = new THREE.Vector3();
                    e.mesh.getWorldScale(ws);
                    rVisual = (e.mesh.geometry.boundingSphere.radius || e.radius || 1) * Math.max(ws.x, ws.y, ws.z);
                }
                if (!(rVisual > 0)) {
                    const box = new THREE.Box3().setFromObject(mesh);
                    const sz = new THREE.Vector3();
                    box.getSize(sz);
                    rVisual = Math.max(sz.x, sz.y, sz.z) * 0.5 || (e.radius || 1);
                }
                let rAtmo = rVisual * 1.06;
                const atmoObj = e.atmosphereMesh || e.atmosphere || e.atmo || e.atmoMesh;
                if (atmoObj) {
                    atmoObj.updateWorldMatrix(true, false);
                    const aBox = new THREE.Box3().setFromObject(atmoObj);
                    const aSz = new THREE.Vector3();
                    aBox.getSize(aSz);
                    const ar = Math.max(aSz.x, aSz.y, aSz.z) * 0.5;
                    if (ar > rVisual) rAtmo = ar;
                }
                const sunPos = new THREE.Vector3(0, 0, 0);
                if (bodies.sun && bodies.sun.group) bodies.sun.group.getWorldPosition(sunPos);
                const sunRadius = (bodies.sun && typeof bodies.sun.radius === 'number') ? bodies.sun.radius : 4.5;
                const sunDirVec = sunPos.clone().sub(_tmpWorldPos);
                if (sunDirVec.lengthSq() < 1e-8) sunDirVec.set(-1, 0, 0);
                sunDirVec.normalize();
                const pos = { x: _tmpWorldPos.x, y: _tmpWorldPos.y, z: _tmpWorldPos.z };
                return {
                    x: pos.x, y: pos.y, z: pos.z, pos,
                    rVisual, rAtmo,
                    sunRadius,
                    sunPos: { x: sunPos.x, y: sunPos.y, z: sunPos.z },
                    sunDir: { x: sunDirVec.x, y: sunDirVec.y, z: sunDirVec.z }
                };
            },
            getOverviewPose() {
                return { pos: { x: 0.4, y: 1.85, z: 61.2 }, target: { x: -1.5, y: 0.5, z: 0 }, fov: _opBaseFovRef.value || 45 };
            },
            applyCameraPose(pos, target, fov) {
                if (!camera) return;
                if (pos) camera.position.set(Number(pos.x) || 0, Number(pos.y) || 0, Number(pos.z) || 0);
                camera.up.set(0, 1, 0);
                if (target) camera.lookAt(Number(target.x) || 0, Number(target.y) || 0, Number(target.z) || 0);
                if (typeof fov === 'number' && isFinite(fov)) { camera.fov = fov; camera.updateProjectionMatrix(); }
                _opDampInitialized = true;
            },
            applyCameraPoseDamped(pos, target, fov, dt) {
                if (!camera || !pos || !target) return;
                const safeDt = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
                const posAlpha = _opDampInitialized ? (1.0 - Math.exp(-safeDt * 8.5)) : 1.0;
                const rotAlpha = _opDampInitialized ? (1.0 - Math.exp(-safeDt * 7.5)) : 1.0;
                const fovAlpha = _opDampInitialized ? (1.0 - Math.exp(-safeDt * 6.5)) : 1.0;

                _opTmpPos.set(Number(pos.x) || 0, Number(pos.y) || 0, Number(pos.z) || 0);
                _opTmpTgt.set(Number(target.x) || 0, Number(target.y) || 0, Number(target.z) || 0);

                camera.position.lerp(_opTmpPos, posAlpha);
                _opLookMat.lookAt(camera.position, _opTmpTgt, _opUp);
                _opTargetQuat.setFromRotationMatrix(_opLookMat);
                camera.quaternion.slerp(_opTargetQuat, rotAlpha);
                camera.up.set(0, 1, 0);

                if (typeof fov === 'number' && isFinite(fov)) {
                    const nextFov = camera.fov + (fov - camera.fov) * fovAlpha;
                    if (Math.abs(nextFov - camera.fov) > 0.001) {
                        camera.fov = nextFov;
                        camera.updateProjectionMatrix();
                    }
                }
                _opDampInitialized = true;
            },
            setHudOpacity(alpha) {
                const a = Math.max(0, Math.min(1, Number(alpha) || 0));
                if (a > 0.01) document.body.classList.remove('opening-active');
                document.querySelectorAll(_opHudSel).forEach(el => {
                    el.style.transition = 'none';
                    el.style.opacity = a.toFixed(3);
                    el.style.pointerEvents = a > 0.15 ? '' : 'none';
                });
            },
            setMainAmbientCrossfade(alpha) {
                const oa = window.SOLAR_OPENING_AUDIO;
                const oaState = (oa && typeof oa.getAudioState === 'function') ? oa.getAudioState() : null;
                const bgmOrCustomActive = oaState && (oaState.mode === 'custom' || (oaState.mode === 'bgm' && !oaState.fallback));
                if (bgmOrCustomActive) {
                    if (DeepSpaceAudio && typeof DeepSpaceAudio.setCrossfadeLevel === 'function') {
                        DeepSpaceAudio.setCrossfadeLevel(0);
                    }
                    return;
                }
                if (state.audioOn && DeepSpaceAudio && typeof DeepSpaceAudio.setCrossfadeLevel === 'function') {
                    DeepSpaceAudio.setCrossfadeLevel(alpha);
                }
            },
            syncAudioToggleUi(on) {
                const enabled = !!on;
                state.audioOn = enabled;
                const btn = document.getElementById('btn-audio');
                if (btn) {
                    btn.classList.toggle('active', enabled);
                    btn.innerHTML = enabled ? '🔊 <span class="hide-sm">深空音效</span>' : '🔇 <span class="hide-sm">深空音效</span>';
                }
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.syncAudioPanel === 'function') {
                    window.SOLAR_EDU_UI.syncAudioPanel();
                }
            },
            restoreDefaultHud() {
                document.body.classList.remove('opening-active');
                document.querySelectorAll(_opHudSel).forEach(el => {
                    el.style.transition = '';
                    el.style.opacity = '';
                    el.style.pointerEvents = '';
                });
                const ll = document.getElementById('labels-layer');
                if (ll) ll.style.display = (CONFIG.showLabels && !state.cinemaMode) ? '' : 'none';
            },
            finishSyncOrbit(pose, preserveCurrentPos) {
                const p = pose && pose.pos ? pose.pos : null;
                const t = pose && pose.target ? pose.target : { x: -1.5, y: 0.5, z: 0 };
                state.lockedId = null; state.camTransition = null; state.issChaseAuto = false;
                const prevDamping = (orbit && typeof orbit.enableDamping === 'boolean') ? orbit.enableDamping : null;
                if (prevDamping !== null) orbit.enableDamping = false;
                orbit.target.set(t.x, t.y, t.z);
                orbit.targetPan.copy(orbit.target);
                if (!preserveCurrentPos && p) camera.position.set(p.x, p.y, p.z);
                orbit.spherical.setFromVector3(camera.position.clone().sub(orbit.target));
                orbit.targetSpherical.copy(orbit.spherical);
                orbit.isDrag = false; orbit.isRight = false; orbit.pinch = 0;
                if (!preserveCurrentPos && pose && typeof pose.fov === 'number' && isFinite(pose.fov)) camera.fov = pose.fov;
                camera.up.set(0, 1, 0);
                camera.lookAt(orbit.target);
                camera.updateProjectionMatrix();
                if (typeof orbit.update === 'function') orbit.update();
                if (prevDamping !== null) orbit.enableDamping = prevDamping;
                camera.updateMatrixWorld(true);
                state.lastUserInteract = clock ? clock.elapsedTime : 0;
                updateCameraLimitsForTarget(null);
                openingCameraTakeover = false;
                openingSkipRender = false;
                state.openingTakeoverActive = false;
                state.openingElementsFade = 1.0;
                this.setTakeoverElementsFade(1.0);
                state.openingTakeoverActive = false;
                _opDampInitialized = false;
            }
        };

        function applyPreset(name, instant) {
            if (state.openingActive) stopOpeningCinematic(true);
            if (typeof name === 'string' && name.indexOf('demo_') === 0 && window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.activateDemo === 'function') {
                window.SOLAR_EDU_UI.activateDemo(name.slice(5));
                return;
            }
            if (state.directorMode) stopDirectorMode(true);
            if (!state._insideDemo && window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.clearDemo === 'function') {
                window.SOLAR_EDU_UI.clearDemo();
            }
            if (name !== 'demo_seasons' && bodies.earth && bodies.earth.seasonsOverlayGroup) {
                effects.setSeasonsVisible(false);
            }
            if (typeof Galactic !== 'undefined' && CONFIG.viewMode !== 'standard') {
                Galactic.setMode('standard');
            }
            state.issChaseAuto = false;
            camera.up.set(0, 1, 0);
            CONFIG.camPreset = name;
            document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === name));
            const dur = instant ? 0.01 : 1.35;
            if (name === 'imax') {
                anchorGroup.position.set(0, 1.45, 57.0);
                flyTo(new THREE.Vector3(0.4, 1.85, 61.2), new THREE.Vector3(-1.5, 0.5, 0), null, dur);
            } else if (name === 'probe') {
                anchorGroup.position.set(0, 1.45, 57.0);
                const probeWorld = new THREE.Vector3(-0.88, 0.93, 58.05);
                flyTo(new THREE.Vector3(0.42, 1.38, 59.55), probeWorld, null, dur);
                showToast('🛰️ 卡西尼深空探测器：金色多层隔热箔与遥测信标');
            } else if (name === 'eclipse') {
                const b = bodies.earth, p = b.group.position.clone();
                const away = p.clone().normalize();
                const side = new THREE.Vector3(-away.z, 0.08, away.x).normalize();
                const camPos = p.clone().add(away.multiplyScalar(b.radius * 3.15)).add(side.multiplyScalar(b.radius * 0.27));
                flyTo(camPos, p, 'earth', dur);
                showToast('💍 日蚀钻石环：行星边缘切出太阳，触发钻石环与自动曝光');
            } else if (name === 'sun') {
                const r = bodies.sun.radius;
                flyTo(new THREE.Vector3(0, r * 0.55, r * 3.8), new THREE.Vector3(0, 0, 0), 'sun', dur);
            } else if (name === 'earth') {
                const b = bodies.earth, p = b.group.position.clone();
                const toSun = p.clone().negate().normalize();
                const side = new THREE.Vector3(-toSun.z, 0.42, toSun.x).normalize();
                flyTo(p.clone().add(side.multiplyScalar(b.radius * 2.85)).add(toSun.multiplyScalar(-b.radius * 0.45)), p, 'earth', dur);
            } else if (name === 'iss') {
                const b = bodies.earth;
                b.group.updateMatrixWorld(true);
                const issWorld = new THREE.Vector3();
                const camPos = new THREE.Vector3();
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.computeIssChasePose === 'function' && window.SOLAR_EDU_UI.computeIssChasePose(camPos, issWorld)) {
                    state.issChaseAuto = true;
                    flyTo(camPos, issWorld, 'iss', dur);
                    if (state.camTransition) state.camTransition.dynamicTarget = window.SOLAR_EDU_UI.computeIssChasePose;
                } else {
                    b.orbiters.iss.getWorldPosition(issWorld);
                    const outward = issWorld.clone().sub(b.group.position).normalize();
                    const side = new THREE.Vector3(-outward.z, 0.35, outward.x).normalize();
                    camPos.copy(issWorld).addScaledVector(outward, b.radius * 0.14).addScaledVector(side, b.radius * 0.18);
                    flyTo(camPos, issWorld, 'iss', dur);
                }
                showToast('🛸 国际空间站 (ISS) 近地轨道实景俯瞰地球大气层');
            } else if (name === 'jupiter') {
                const b = bodies.jupiter, p = b.group.position.clone();
                const toSun = p.clone().negate().normalize();
                const side = new THREE.Vector3(-toSun.z, -0.06, toSun.x).normalize();
                flyTo(p.clone().add(toSun.multiplyScalar(b.radius * 3.15)).add(side.multiplyScalar(b.radius * 1.38)), p, 'jupiter', dur);
            } else if (name === 'saturn') {
                const b = bodies.saturn, p = b.group.position.clone();
                const away = p.clone().normalize();
                const side = new THREE.Vector3(-away.z, 0.42, away.x).normalize();
                flyTo(p.clone().add(away.multiplyScalar(b.radius * 4.2)).add(side.multiplyScalar(b.radius * 2.1)), p, 'saturn', dur);
            } else if (name === 'comet') {
                const cometRoot = cometObj.group, cometHead = cometObj.nucleus;
                cometRoot.updateMatrixWorld(true);
                const p = cometHead.getWorldPosition(new THREE.Vector3());
                const sunWorldPos = bodies.sun.group.getWorldPosition(new THREE.Vector3());
                const tailDir = p.clone().sub(sunWorldPos).normalize();
                const up = new THREE.Vector3(0, 1, 0);
                const side = new THREE.Vector3().crossVectors(up, tailDir);
                if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
                side.normalize();
                up.crossVectors(tailDir, side).normalize();
                const rComet = Math.max(0.05, getBodyVisualRadius('comet'));
                const dist = 11 * rComet;
                const camPos = p.clone().addScaledVector(side, dist * 0.86)
                    .addScaledVector(tailDir, dist * 0.40).addScaledVector(up, dist * 0.31);
                flyTo(camPos, p, 'comet', dur);
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.openEduCard === 'function') {
                    window.SOLAR_EDU_UI.openEduCard('comet');
                }
            } else if (name === 'uranus') {
                const b = bodies.uranus, p = b.group.position.clone();
                const toSun = p.clone().negate().normalize();
                const side = new THREE.Vector3(-toSun.z, 0.22, toSun.x).normalize();
                flyTo(p.clone().add(toSun.multiplyScalar(b.radius * 3.6)).add(side.multiplyScalar(b.radius * 2.2)), p, 'uranus', dur);
            }
        }

        function showToast(msg) {
            const t = document.getElementById('toast');
            t.textContent = msg; t.style.opacity = '1';
            clearTimeout(t._t); t._t = setTimeout(() => { t.style.opacity = '0'; }, 2600);
        }

        // Independent galactic visualization. Local orbital coordinates remain unchanged.
        let effects = null, Galactic = null;

        function bindControls() {
            const dom = renderer.domElement;
            const onUserControl = () => {
                state.camTransition = null;
                state.issChaseAuto = false;
                state.lastUserInteract = clock.getElapsedTime();
                if (state.directorMode) stopDirectorMode(false);
            };
            dom.addEventListener('pointerdown', () => {
                onUserControl();
            }, { passive: true });
            dom.addEventListener('mousedown', e => {
                onUserControl();
                if (e.button === 0) orbit.isDrag = true;
                if (e.button === 2) orbit.isRight = true;
                orbit.px = e.clientX; orbit.py = e.clientY;
            });
            window.addEventListener('mousemove', e => {
                if (!orbit.isDrag && !orbit.isRight) return;
                const dx = e.clientX - orbit.px, dy = e.clientY - orbit.py;
                orbit.px = e.clientX; orbit.py = e.clientY;
                if (orbit.isDrag) {
                    orbit.targetSpherical.theta -= dx * 0.0055;
                    orbit.targetSpherical.phi = Math.max(0.06, Math.min(Math.PI - 0.06, orbit.targetSpherical.phi - dy * 0.0055));
                } else {
                    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
                    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
                    const s = orbit.targetSpherical.radius * 0.0012;
                    orbit.targetPan.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
                }
            });
            window.addEventListener('mouseup', () => { orbit.isDrag = false; orbit.isRight = false; });
            dom.addEventListener('contextmenu', e => e.preventDefault());
            dom.addEventListener('wheel', e => {
                e.preventDefault(); onUserControl();
                const minRadius = (orbit && typeof orbit.minDistance === 'number') ? orbit.minDistance : DEFAULT_MIN_DISTANCE;
                const maxRadius = CONFIG.scaleMode === 'true' ? 16000 : 4000;
                orbit.targetSpherical.radius = Math.max(minRadius, Math.min(maxRadius, orbit.targetSpherical.radius * (1 + e.deltaY * 0.001)));
            }, { passive: false });

            dom.addEventListener('touchstart', e => {
                onUserControl();
                if (e.touches.length === 1) { orbit.isDrag = true; orbit.px = e.touches[0].clientX; orbit.py = e.touches[0].clientY; }
                else if (e.touches.length === 2) {
                    orbit.isDrag = false;
                    orbit.pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                }
            }, { passive: true });
            dom.addEventListener('touchmove', e => {
                if (e.touches.length === 1 && orbit.isDrag) {
                    const dx = e.touches[0].clientX - orbit.px, dy = e.touches[0].clientY - orbit.py;
                    orbit.px = e.touches[0].clientX; orbit.py = e.touches[0].clientY;
                    orbit.targetSpherical.theta -= dx * 0.007;
                    orbit.targetSpherical.phi = Math.max(0.06, Math.min(Math.PI - 0.06, orbit.targetSpherical.phi - dy * 0.007));
                } else if (e.touches.length === 2) {
                    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                    const minRadius = (orbit && typeof orbit.minDistance === 'number') ? orbit.minDistance : DEFAULT_MIN_DISTANCE;
                    const maxRadius = CONFIG.scaleMode === 'true' ? 16000 : 4000;
                    orbit.targetSpherical.radius = Math.max(minRadius, Math.min(maxRadius, orbit.targetSpherical.radius * (orbit.pinch / Math.max(1, d))));
                    orbit.pinch = d;
                }
            }, { passive: true });
            dom.addEventListener('touchend', () => { orbit.isDrag = false; });
        }

        const labelEls = {};
        // 统一音乐控制（电影原声 / 本地音乐 / 深空环境音，杜绝双层叠播）
        const setDeepSpaceCrossfade = (alpha) => {
            if (DeepSpaceAudio && typeof DeepSpaceAudio.setCrossfadeLevel === 'function') {
                DeepSpaceAudio.setCrossfadeLevel(alpha);
            }
        };
        const setAudioEnabled = (enabled) => {
            const on = !!enabled;
            const openingRunning = !!(window.SOLAR_OPENING_POWERS && typeof window.SOLAR_OPENING_POWERS.isActive === 'function' && window.SOLAR_OPENING_POWERS.isActive());
            const oa = window.SOLAR_OPENING_AUDIO;
            const oaState = (oa && typeof oa.getAudioState === 'function') ? oa.getAudioState() : null;
            const useUnifiedStream = oaState && (oaState.mode === 'custom' || (oaState.mode === 'bgm' && !oaState.fallback));

            state.audioOn = on;
            if (oa && typeof oa.setEnabled === 'function') {
                oa.setEnabled(on);
            } else if (oa && typeof oa.setMuted === 'function') {
                oa.setMuted(!on);
            }

            if (useUnifiedStream || openingRunning) {
                setDeepSpaceCrossfade(0);
            } else {
                setDeepSpaceCrossfade(on ? 1 : 0);
            }

            const btn = document.getElementById('btn-audio');
            if (btn) {
                btn.classList.toggle('active', on);
                btn.innerHTML = on ? '🔊 <span class="hide-sm">深空音效</span>' : '🔇 <span class="hide-sm">深空音效</span>';
            }
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.syncAudioPanel === 'function') {
                window.SOLAR_EDU_UI.syncAudioPanel();
            }
            return on;
        };

        function bindUI() {
            const labelsLayer = document.getElementById('labels-layer');
            PLANET_DATA.forEach(d => {
                const el = document.createElement('div');
                el.className = 'planet-label';
                el.innerHTML = `<span class="dot"></span><span>${d.name}</span>`;
                el.addEventListener('click', () => {
                    if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.focusBody === 'function') {
                        window.SOLAR_EDU_UI.focusBody(d.id, window.__SOLAR_APP_API__);
                    } else {
                        const b = bodies[d.id], p = b.group.position.clone();
                        flyTo(p.clone().add(new THREE.Vector3(b.radius * 2.45, b.radius * 0.85, b.radius * 2.45)), p, d.id, 1.2);
                    }
                });
                labelsLayer.appendChild(el);
                labelEls[d.id] = el;
            });

            // 月球与国际空间站 3D 屏幕标签
            const mEl = document.createElement('div');
            mEl.className = 'planet-label';
            mEl.innerHTML = `<span class="dot" style="background:#cbd5e1;box-shadow:0 0 6px #cbd5e1"></span><span>月球</span>`;
            mEl.addEventListener('click', () => {
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.focusBody === 'function') {
                    window.SOLAR_EDU_UI.focusBody('moon', window.__SOLAR_APP_API__);
                }
            });
            labelsLayer.appendChild(mEl);
            labelEls.moon = mEl;

            const iEl = document.createElement('div');
            iEl.className = 'planet-label';
            iEl.innerHTML = `<span class="dot" style="background:#38bdf8;box-shadow:0 0 6px #38bdf8"></span><span>ISS</span>`;
            iEl.addEventListener('click', () => {
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.focusBody === 'function') {
                    window.SOLAR_EDU_UI.focusBody('iss', window.__SOLAR_APP_API__);
                }
            });
            labelsLayer.appendChild(iEl);
            labelEls.iss = iEl;

            // 彗星 3D 屏幕标签
            const cEl = document.createElement('div');
            cEl.className = 'planet-label';
            cEl.innerHTML = `<span class="dot" style="background:#7dd3fc;box-shadow:0 0 6px #7dd3fc"></span><span>哈雷彗星 (1P/Halley)</span>`;
            cEl.addEventListener('click', () => applyPreset('comet'));
            labelsLayer.appendChild(cEl);
            labelEls.comet = cEl;

            // 火卫一、火卫二、土卫六 3D 屏幕标签（仅靠近或聚焦对应母星时显现）
            const minorMoonDefs = [
                { id: 'phobos', label: '火卫一', color: '#a89a8e', focus: 'mars' },
                { id: 'deimos', label: '火卫二', color: '#b5a79b', focus: 'mars' },
                { id: 'titan',  label: '土卫六', color: '#f59e0b', focus: 'saturn' }
            ];
            minorMoonDefs.forEach(md => {
                const el = document.createElement('div');
                el.className = 'planet-label';
                el.style.display = 'none';
                el.innerHTML = `<span class="dot" style="background:${md.color};box-shadow:0 0 6px ${md.color}"></span><span>${md.label}</span>`;
                el.addEventListener('click', () => {
                    if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.focusBody === 'function') {
                        window.SOLAR_EDU_UI.focusBody(md.id, window.__SOLAR_APP_API__);
                    } else {
                        applyPreset(md.focus);
                    }
                });
                labelsLayer.appendChild(el);
                labelEls[md.id] = el;
            });

            // 5 颗人造探测器 3D 屏幕标签
            PROBE_IDS.forEach(pid => {
                const pm = PROBE_META[pid];
                const pEl = document.createElement('div');
                pEl.className = 'planet-label';
                pEl.innerHTML = `<span class="dot" style="background:${pm.color};box-shadow:0 0 6px ${pm.color}"></span><span>${pm.label}</span>`;
                pEl.style.display = 'none';
                pEl.addEventListener('click', () => {
                    if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.focusProbe === 'function') {
                        window.SOLAR_EDU_UI.focusProbe(pid, window.__SOLAR_APP_API__);
                    } else {
                        focusProbe(pid);
                    }
                });
                labelsLayer.appendChild(pEl);
                labelEls[pid] = pEl;
            });

            document.querySelectorAll('.preset-btn').forEach(b => b.addEventListener('click', () => applyPreset(b.dataset.preset)));
            document.querySelectorAll('.vpreset-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.dataset.vpreset;
                    Object.assign(CONFIG, id === 'reset' ? DEFAULT_CONFIG : VISUAL_PRESETS[id]);
                    document.querySelectorAll('.vpreset-btn').forEach(b => b.classList.toggle('active', b === btn && id !== 'reset'));
                    applyConfig(true);
                    showToast(id === 'reset' ? '↺ 已恢复默认电影级参数' : `🎨 视觉预设：${btn.textContent}`);
                });
            });

            document.getElementById('btn-scale-compressed').addEventListener('click', () => applyScaleMode('compressed'));
            document.getElementById('btn-scale-true').addEventListener('click', () => applyScaleMode('true'));
            document.getElementById('btn-pause-toggle').addEventListener('click', () => { CONFIG.paused = !CONFIG.paused; applyConfig(true); });

            ['orbitSpeed','fov','exposure','acesContrast','bloomThreshold','bloomStrength','bloomRadius','flareStrength','chromaticAberration','vignette','filmGrain','sunBrightness','coronaIntensity','coronaScale','coronaFlowSpeed','godRaysIntensity','anamorphicIntensity','ghostingIntensity','planetAlbedo','ringTranslucency'].forEach(k => {
                const el = document.getElementById('cfg-' + k);
                if (el) el.addEventListener('input', e => { CONFIG[k] = parseFloat(e.target.value); updateLiveConfigValue(k); });
            });
            document.getElementById('cfg-autoExposure').addEventListener('click', () => { CONFIG.autoExposure = !CONFIG.autoExposure; applyConfig(true); });
            document.getElementById('cfg-dither').addEventListener('click', () => { CONFIG.dither = !CONFIG.dither; applyConfig(true); });

            document.getElementById('toggle-anchor').addEventListener('click', e => {
                state.showAnchor = !state.showAnchor; anchorGroup.visible = state.showAnchor;
                e.currentTarget.classList.toggle('active', state.showAnchor);
            });
            document.getElementById('toggle-orbits').addEventListener('click', () => { CONFIG.showOrbits = !CONFIG.showOrbits; applyConfig(true); });
            document.getElementById('toggle-labels').addEventListener('click', () => { CONFIG.showLabels = !CONFIG.showLabels; applyConfig(true); });
            document.getElementById('toggle-dust').addEventListener('click', () => { CONFIG.showDust = !CONFIG.showDust; applyConfig(true); });
            document.getElementById('toggle-drift').addEventListener('click', () => {
                CONFIG.gentleDrift = !CONFIG.gentleDrift;
                applyConfig(true);
                showToast(CONFIG.gentleDrift ? '🎥 镜头缓动漂移已开启' : '镜头缓动漂移已关闭');
            });

            // 导演巡航开关
            document.getElementById('btn-director').addEventListener('click', () => {
                if (state.directorMode) stopDirectorMode(false);
                else startDirectorMode();
            });
            // 重播开场运镜入口与随时无痛跳过监听
            const replayOpBtn = document.getElementById('btn-replay-opening');
            if (replayOpBtn) {
                replayOpBtn.addEventListener('click', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    const menu = document.getElementById('more-shots-menu');
                    if (menu) menu.classList.add('hidden');
                    // 立即终止当前补间与拖拽状态，防止重播开场时甩镜头或残留交互锁
                    state.camTransition = null; state.issChaseAuto = false; state.lockedId = null;
                    if (orbit) { orbit.isDrag = false; orbit.isRight = false; orbit.pinch = 0; }
                    if (window.SOLAR_OPENING_POWERS && typeof window.SOLAR_OPENING_POWERS.start === 'function' && window.SOLAR_OPENING_BRIDGE) {
                        window.SOLAR_OPENING_POWERS.start(window.SOLAR_OPENING_BRIDGE, { manual: true });
                    }
                });
            }
            const trySkipOpening = e => {
                if (!state.openingActive) return;
                if (performance.now() < (state.openingSkipAfter || 0)) return;
                if (e && e.target && e.target.closest && e.target.closest('#btn-replay-opening')) return;
                stopOpeningCinematic(true);
            };
            renderer.domElement.addEventListener('pointerdown', trySkipOpening);
            renderer.domElement.addEventListener('wheel', trySkipOpening, { passive: true });
            window.addEventListener('keydown', e => {
                if (window.SOLAR_OPENING_POWERS && typeof window.SOLAR_OPENING_POWERS.isActive === 'function' && window.SOLAR_OPENING_POWERS.isActive() && (e.code === 'Space' || e.key === 'Escape')) {
                    e.preventDefault();
                    window.SOLAR_OPENING_POWERS.finishOpening(true);
                    return;
                }
                if (state.openingActive && (e.code === 'Space' || e.key === 'Escape')) {
                    trySkipOpening(e);
                }
            });

            const toggleAudio = () => {
                const on = setAudioEnabled(!state.audioOn);
                showToast(on ? '🔊 音乐与深空音效已开启' : '🔇 音乐与深空音效已关停');
            };
            document.getElementById('btn-audio').addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.toggleAudioPanel === 'function') {
                    window.SOLAR_EDU_UI.toggleAudioPanel();
                } else {
                    toggleAudio();
                }
            });
            document.getElementById('toggle-letterbox').addEventListener('click', e => {
                state.letterbox = !state.letterbox; document.body.classList.toggle('letterbox-on', state.letterbox);
                e.currentTarget.classList.toggle('active', state.letterbox);
            });

            document.getElementById('btn-copy-link').addEventListener('click', () => {
                const params = new URLSearchParams();
                Object.keys(DEFAULT_CONFIG).forEach(k => {
                    const v = CONFIG[k];
                    params.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : typeof v === 'number' ? Number(v.toFixed(3)) : v);
                });
                const p = camera.position, t = orbit.target;
                params.set('camPos', `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`);
                params.set('camTarget', `${t.x.toFixed(3)},${t.y.toFixed(3)},${t.z.toFixed(3)}`);
                params.set('simTime', state.simDays.toFixed(3));
                const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
                const fallbackCopy = () => {
                    const ta = document.createElement('textarea');
                    ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
                    document.body.appendChild(ta); ta.select();
                    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
                    document.body.removeChild(ta);
                    showToast(ok ? '✅ 已复制固定机位对比链接！' : '复制失败，请手动复制地址栏链接');
                };
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).then(() => showToast('✅ 已复制固定机位对比链接！')).catch(fallbackCopy);
                } else fallbackCopy();
            });
            document.getElementById('btn-reset-cam').addEventListener('click', () => {
                if (bodies.earth && bodies.earth.seasonsOverlayGroup) {
                    effects.setSeasonsVisible(false);
                }
                if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.resetView === 'function') {
                    window.SOLAR_EDU_UI.resetView();
                } else if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.activateDemo === 'function') {
                    window.SOLAR_EDU_UI.activateDemo('overview');
                } else {
                    applyPreset('imax', false);
                }
            });

            const panel = document.getElementById('right-panel');
            const toggleBtn = document.getElementById('btn-toggle-panel');
            const togglePanel = () => {
                const col = panel.classList.toggle('right-collapsed');
                toggleBtn.classList.toggle('active', !col);
            };
            toggleBtn.addEventListener('click', togglePanel);

            // 默认保持科普模式：右侧 CONFIG 调试面板初始收起，点击右上角「画质与开发者设置」展开
            panel.classList.add('right-collapsed');
            toggleBtn.classList.remove('active');

            const PURE_PLANET_IDS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
            let _pureWatermarkTimer = null;
            let _pureWatermarkLastMove = 0;

            const isPureCloseupContext = () => {
                if (state.eclipseAlign) return true;
                if (state.activeDemo === 'eclipse' || state.activeDemo === 'transit' || state.activeDemo === 'iss') return true;
                if (state.lockedId) return true;
                return false;
            };

            const isAnyModalOpen = () => {
                if (panel && !panel.classList.contains('right-collapsed')) return true;
                const modalSel = '#credits-modal, #settings-modal, #copyright-modal, [role="dialog"]';
                const modals = document.querySelectorAll(modalSel);
                for (let i = 0; i < modals.length; i++) {
                    const m = modals[i];
                    if (m.id === 'mobilePureCapsule') continue;
                    if (!m.classList.contains('hidden') && m.style.display !== 'none' && m.offsetParent !== null) {
                        return true;
                    }
                }
                return false;
            };

            const cachePurePlanetScales = () => {
                if (state._pureScaleCache) return;
                const cache = {};
                for (let i = 0; i < PURE_PLANET_IDS.length; i++) {
                    const pid = PURE_PLANET_IDS[i];
                    const b = bodies[pid];
                    if (!b || !b.group) continue;
                    cache[pid] = {
                        sx: b.group.scale.x,
                        sy: b.group.scale.y,
                        sz: b.group.scale.z,
                        saturnRad: (pid === 'saturn' && b.saturnMat) ? b.saturnMat.uniforms.uPlanetRadius.value : null,
                        saturnRingRad: (pid === 'saturn' && b.ringMat) ? b.ringMat.uniforms.uPlanetRadius.value : null,
                        uranusRingRad: (pid === 'uranus' && b.uRingMat) ? b.uRingMat.uniforms.uPlanetRadius.value : null
                    };
                }
                state._pureScaleCache = cache;
            };

            const restorePurePlanetScalesSync = () => {
                const cache = state._pureScaleCache;
                state._pureMacroBlend = 0;
                if (!cache) return;
                for (let i = 0; i < PURE_PLANET_IDS.length; i++) {
                    const pid = PURE_PLANET_IDS[i];
                    const b = bodies[pid];
                    const c = cache[pid];
                    if (!b || !b.group || !c) continue;
                    b.group.scale.set(c.sx, c.sy, c.sz);
                    if (pid === 'saturn') {
                        if (b.saturnMat && c.saturnRad !== null) b.saturnMat.uniforms.uPlanetRadius.value = c.saturnRad;
                        if (b.ringMat && c.saturnRingRad !== null) b.ringMat.uniforms.uPlanetRadius.value = c.saturnRingRad;
                    }
                    if (pid === 'uranus' && b.uRingMat && c.uranusRingRad !== null) {
                        b.uRingMat.uniforms.uPlanetRadius.value = c.uranusRingRad;
                    }
                    b.group.updateMatrixWorld(true);
                }
                state._pureScaleCache = null;
            };

            const cacheAndHideOrbits = () => {
                if (!state._pureOrbitSaved) {
                    state._savedOrbitVis = orbitLinesGroup ? !!orbitLinesGroup.visible : false;
                    state._savedCometOrbitVis = cometOrbitLine ? !!cometOrbitLine.visible : false;
                    state._pureOrbitSaved = true;
                }
                if (orbitLinesGroup) orbitLinesGroup.visible = false;
                if (cometOrbitLine) cometOrbitLine.visible = false;
            };

            const restoreOrbitsFromCache = () => {
                if (!state._pureOrbitSaved) return;
                if (orbitLinesGroup) orbitLinesGroup.visible = state._savedOrbitVis;
                if (cometOrbitLine) cometOrbitLine.visible = state._savedCometOrbitVis;
                state._pureOrbitSaved = false;
            };

            const syncPureCapsuleLabel = () => {
                const sw = document.getElementById('mobile-pure-switch-view');
                if (sw) {
                    sw.textContent = (state.pureView === 'macro') ? '切近景壁纸' : '切全景壁纸';
                }
            };

            let _exitCinemaIdleTimer = null;
            const showExitCinemaBtn = () => {
                const ex = document.getElementById('btn-exit-cinema');
                if (!ex || !state.cinemaMode) return;
                ex.classList.remove('is-idle-hidden');
                if (_exitCinemaIdleTimer) clearTimeout(_exitCinemaIdleTimer);
                _exitCinemaIdleTimer = setTimeout(() => {
                    const btn = document.getElementById('btn-exit-cinema');
                    if (btn && state.cinemaMode) btn.classList.add('is-idle-hidden');
                }, 2000);
            };
            const resetExitCinemaBtn = () => {
                if (_exitCinemaIdleTimer) {
                    clearTimeout(_exitCinemaIdleTimer);
                    _exitCinemaIdleTimer = null;
                }
                const ex = document.getElementById('btn-exit-cinema');
                if (ex) ex.classList.remove('is-idle-hidden');
            };

            const showPureWatermark = () => {
                const wm = document.getElementById('pure-watermark');
                if (wm) {
                    wm.style.opacity = '0.82';
                    if (_pureWatermarkTimer) clearTimeout(_pureWatermarkTimer);
                    _pureWatermarkTimer = setTimeout(() => {
                        if (wm) wm.style.opacity = '0';
                    }, 3500);
                }
                showExitCinemaBtn();
            };

            const hidePureWatermark = () => {
                if (_pureWatermarkTimer) {
                    clearTimeout(_pureWatermarkTimer);
                    _pureWatermarkTimer = null;
                }
                const wm = document.getElementById('pure-watermark');
                if (wm) wm.style.opacity = '0';
                resetExitCinemaBtn();
            };

            const togglePureView = (forceView) => {
                if (!state.cinemaMode) return;
                const nextView = (forceView === 'closeup' || forceView === 'macro')
                    ? forceView
                    : (state.pureView === 'macro' ? 'closeup' : 'macro');
                state.pureView = nextView;
                if (nextView === 'macro') {
                    if (!isPureCloseupContext()) {
                        cachePurePlanetScales();
                    }
                    cacheAndHideOrbits();
                    if (effects && typeof effects.setPureTrailsVisible === 'function') {
                        effects.setPureTrailsVisible(true);
                    }
                } else {
                    restorePurePlanetScalesSync();
                    restoreOrbitsFromCache();
                    if (effects && typeof effects.setPureTrailsVisible === 'function') {
                        effects.setPureTrailsVisible(false);
                    }
                }
                syncPureCapsuleLabel();
                showPureWatermark();
            };

            const toggleCinema = (force) => {
                const next = force !== undefined ? !!force : !state.cinemaMode;
                if (next === state.cinemaMode && force !== undefined) {
                    if (next) showPureWatermark();
                    return;
                }
                state.cinemaMode = next;
                document.body.classList.toggle('cinema-mode', state.cinemaMode);
                const ex = document.getElementById('btn-exit-cinema');
                ex.classList.toggle('hidden', !state.cinemaMode);
                ex.classList.toggle('flex', state.cinemaMode);

                if (state.cinemaMode) {
                    // 进入纯净模式时初始化双态：有锁定/日食/凌日/探测器特写则 closeup，否则 macro
                    state.pureView = isPureCloseupContext() ? 'closeup' : 'macro';
                    if (state.pureView === 'macro') {
                        cachePurePlanetScales();
                        cacheAndHideOrbits();
                        if (effects && typeof effects.setPureTrailsVisible === 'function') {
                            effects.setPureTrailsVisible(true);
                        }
                    } else {
                        restorePurePlanetScalesSync();
                        restoreOrbitsFromCache();
                        if (effects && typeof effects.setPureTrailsVisible === 'function') {
                            effects.setPureTrailsVisible(false);
                        }
                    }
                    syncPureCapsuleLabel();
                    showPureWatermark();
                } else {
                    // 退出纯净模式：同步精确还原行星 scale 与世界矩阵，并按缓存还原轨道线 visible
                    restorePurePlanetScalesSync();
                    restoreOrbitsFromCache();
                    if (effects && typeof effects.setPureTrailsVisible === 'function') {
                        effects.setPureTrailsVisible(false);
                    }
                    hidePureWatermark();
                }
            };
            window.__SOLAR_PURE_API__ = { toggleCinema, togglePureView, cachePurePlanetScales, restorePurePlanetScalesSync, restoreOrbitsFromCache, isPureCloseupContext };

            window.addEventListener('mousemove', () => {
                if (!state.cinemaMode) return;
                const now = performance.now();
                if (now - _pureWatermarkLastMove < 250) return;
                _pureWatermarkLastMove = now;
                showPureWatermark();
            }, { passive: true });

            document.getElementById('btn-cinema-mode').addEventListener('click', () => toggleCinema(true));
            document.getElementById('btn-exit-cinema').addEventListener('click', () => toggleCinema(false));

            window.addEventListener('keydown', e => {
                if (e.target.tagName === 'INPUT') return;
                if (e.key === 'Tab') {
                    if (state.cinemaMode && !isAnyModalOpen()) {
                        if (e.repeat) return;
                        e.preventDefault();
                        togglePureView();
                    }
                    return;
                }
                if (e.key === 'd' || e.key === 'D') togglePanel();
                else if (e.key === 'h' || e.key === 'H') toggleCinema();
                else if (e.key === ' ') { e.preventDefault(); CONFIG.paused = !CONFIG.paused; applyConfig(true); }
                else if (e.key === 'm' || e.key === 'M') toggleAudio();
                else if (e.key === 'c' || e.key === 'C') { if (state.directorMode) stopDirectorMode(false); else startDirectorMode(); }
                else if (e.key === 'Escape' && state.cinemaMode) {
                    // 若设置/版权弹窗打开，放行给弹窗关闭，不双重触发退出纯净模式
                    if (isAnyModalOpen()) return;
                    toggleCinema(false);
                }
            });

            if (urlMeta.hasOverrides) document.getElementById('url-override-badge').classList.remove('hidden');
            if (urlMeta.hideUI) toggleCinema(true);
        }

        // ====================================================================
        // 9. 主渲染循环（含 4 级金字塔 Bloom）
        // ====================================================================
        let frames = 0, lastFps = performance.now();
        let projVec;
        // Reused label-occlusion helpers (must exist before the first animation frame).
        let labelRaycaster, labelDirection;
        const labelWorldPosition = new THREE.Vector3();
        const labelOccluders = [];
        const _tmpIssCamPos = new THREE.Vector3();
        const _tmpIssCamTgt = new THREE.Vector3();
        const _tmpIssDesiredOff = new THREE.Vector3();
        const _tmpIssDesiredSph = new THREE.Spherical();
        const _tmpIssX = new THREE.Vector3();
        const _tmpIssY = new THREE.Vector3();
        const _tmpIssZ = new THREE.Vector3();
        const _tmpIssBasis = new THREE.Matrix4();
        const _tmpIssWorldPos = new THREE.Vector3();
        const _tmpIssSunLocal = new THREE.Vector3();
        const _tmpIssInvQ = new THREE.Quaternion();
        const _tmpUpVec = new THREE.Vector3(0, 1, 0);
        const _tmpLockCurrPos = new THREE.Vector3();
        const _tmpLockDeltaPos = new THREE.Vector3();
        const _prevLockPos = new THREE.Vector3();
        let _prevLockId = null;
        let _hasPrevLockPos = false;

        function getCometWorldPos(out) {
            const cometRoot = cometObj.group, cometHead = cometObj.nucleus;
            cometRoot.updateMatrixWorld(true);
            return cometHead.getWorldPosition(out);
        }

        function focusProbe(id) {
            const pm = PROBE_META[id];
            const probeObj = deepSpaceProbes[id];
            if (!pm || !probeObj) return;
            if (state.openingActive) stopOpeningCinematic(true);
            if (state.directorMode) stopDirectorMode(true);
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.clearDemo === 'function') {
                window.SOLAR_EDU_UI.clearDemo();
            }
            if (bodies.earth && bodies.earth.seasonsOverlayGroup) {
                effects.setSeasonsVisible(false);
            }
            if (typeof Galactic !== 'undefined' && CONFIG.viewMode !== 'standard') {
                Galactic.setMode('standard');
            }
            state.issChaseAuto = false;
            state.eclipseAlign = false;
            state.eclipsePhaseAuto = false;
            state.eclipseHideSceneGuides = false;
            camera.up.set(0, 1, 0);
            CONFIG.camPreset = 'probe_' + id;
            document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));

            probeSystem.update(state.simDays, camera, id);
            const probePos = new THREE.Vector3();
            probeObj.getWorldPosition(probePos);
            const sunPos = new THREE.Vector3();
            bodies.sun.group.getWorldPosition(sunPos);
            const toSun = sunPos.sub(probePos).normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const side = new THREE.Vector3().crossVectors(up, toSun);
            if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
            side.normalize();
            // 若有非太阳母天体，选背向母天体一侧作为相机偏航方向，使背景自然带出母天体
            if (pm.parent && pm.parent !== 'sun') {
                const parentPos = new THREE.Vector3();
                let hasParent = false;
                if (pm.parent === 'moon' && bodies.earth && bodies.earth.moon) {
                    bodies.earth.moon.getWorldPosition(parentPos);
                    hasParent = true;
                } else if (bodies[pm.parent] && bodies[pm.parent].group) {
                    bodies[pm.parent].group.getWorldPosition(parentPos);
                    hasParent = true;
                }
                if (hasParent) {
                    const toParent = parentPos.sub(probePos);
                    if (side.dot(toParent) > 0) side.negate();
                }
            }
            // 斜侧 3/4 电影构图：相对太阳方向偏转 45°-65° 侧光角 + 20°-30° 俯仰角
            const camAngles = {
                parker: { azim: 108, elev: 22 },
                jwst: { azim: 56, elev: 28 },
                queqiao2: { azim: 52, elev: 24 },
                tianwen1: { azim: 54, elev: 22 },
                juno: { azim: 58, elev: 28 }
            };
            const ca = camAngles[id] || { azim: 55, elev: 25 };
            const az = THREE.MathUtils.degToRad(ca.azim);
            const el = THREE.MathUtils.degToRad(ca.elev);
            const cosEl = Math.cos(el);
            const camDir = new THREE.Vector3()
                .addScaledVector(toSun, cosEl * Math.cos(az))
                .addScaledVector(side, cosEl * Math.sin(az))
                .addScaledVector(up, Math.sin(el))
                .normalize();
            const camPos = probePos.clone().addScaledVector(camDir, pm.radius * 3.1);
            flyTo(camPos, probePos, id, 1.15);
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.openCard === 'function') {
                window.SOLAR_EDU_UI.openCard(id);
            }
        }

        function getLockedBodyPos(lockId, out) {
            if (!lockId) return false;
            if (deepSpaceProbes[lockId]) {
                deepSpaceProbes[lockId].getWorldPosition(out);
                return true;
            }
            if (lockId === 'comet' && cometObj) { getCometWorldPos(out); return true; }
            if (lockId === 'iss' && bodies.earth && bodies.earth.orbiters && bodies.earth.orbiters.iss) {
                bodies.earth.group.updateMatrixWorld(true);
                bodies.earth.orbiters.iss.getWorldPosition(out);
                return true;
            }
            const mDef = MOON_PARENT_DEF[lockId];
            if (mDef) {
                const pb = bodies[mDef.parent];
                const mObj = pb && mDef.getObj(pb);
                if (pb && pb.group && mObj) {
                    pb.group.updateMatrixWorld(true);
                    mObj.getWorldPosition(out);
                    return true;
                }
            }
            if (bodies[lockId] && bodies[lockId].group) {
                bodies[lockId].group.getWorldPosition(out);
                return true;
            }
            return false;
        }

        function animate() {
            requestAnimationFrame(animate);
            const dt = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.getElapsedTime();

            if (typeof state.scaleBlend !== 'number') {
                state.scaleBlend = CONFIG.scaleMode === 'true' ? 1.0 : 0.0;
                state.targetScaleBlend = state.scaleBlend;
            }
            const scaleDiff = state.targetScaleBlend - state.scaleBlend;
            if (Math.abs(scaleDiff) > 0.0005) {
                state.scaleBlend += scaleDiff * (1.0 - Math.exp(-dt * 4.5));
                if (Math.abs(state.targetScaleBlend - state.scaleBlend) <= 0.0005) {
                    state.scaleBlend = state.targetScaleBlend;
                }
                applyScaleBlend(state.scaleBlend);
            }

            if (!CONFIG.paused && !openingTimeLocked) state.simDays += dt * CONFIG.orbitSpeed;
            document.getElementById('tel-epoch').textContent = `Day ${state.simDays.toFixed(1)}`;

            PLANET_DATA.forEach(d => {
                const b = bodies[d.id];
                if (d.id !== 'sun') b.group.position.copy(getOrbitPos(d, state.simDays, state.scaleBlend));
                if (d.rotHours !== 0 && !CONFIG.paused && !openingTimeLocked) {
                    const rotationStep = dt * (24 / d.rotHours) * 0.25 * CONFIG.orbitSpeed;
                    b.mesh.rotation.y += rotationStep;
                    if (d.id === 'earth' && b.cloudMesh) b.cloudMesh.rotation.y += rotationStep * 1.06;
                }
            });

            bodies.venus.mat.uniforms.uTime.value = elapsed;
            if (bodies.venus.cloudMesh && !CONFIG.paused) {
                bodies.venus.cloudMesh.rotation.y -= dt * 0.045 * CONFIG.orbitSpeed;
            }
            bodies.jupiter.mat.uniforms.uTime.value = elapsed;
            bodies.neptune.mat.uniforms.uTime.value = elapsed;
            if (bodies.sun && bodies.sun.mat && bodies.sun.mat.uniforms.uSunTime) {
                bodies.sun.mat.uniforms.uSunTime.value = elapsed;
            }
            if (bodies.sun && bodies.sun.coronaHalo) {
                bodies.sun.coronaHalo.quaternion.copy(camera.quaternion);
            }
            if (bodies.sun && bodies.sun.anamorphicStreak) {
                bodies.sun.anamorphicStreak.quaternion.copy(camera.quaternion);
            }

            if (!CONFIG.paused) {
            }
            if (state.eclipseAlign) {
                const ep = bodies.earth.group.position;
                const earthDist = ep.length() || 1;
                bodies.earth.moon.position.set((-ep.x / earthDist) * 2.45, (-ep.y / earthDist) * 2.45, (-ep.z / earthDist) * 2.45);
                if (state.eclipsePhaseAuto && !state.camTransition) {
                    if (orbit.isDrag || orbit.isRight) {
                        state.eclipsePhaseAuto = false;
                    } else if (state.eclipseBaseAway && state.eclipseBaseSide && state.eclipseBaseCamDist) {
                        state.eclipsePhaseTime = (state.eclipsePhaseTime || 0) + dt;
                        // 约 22s 周期往返扫过：初亏 → 食既(钻石环/贝利珠) → 食甚(全食日冕) → 生光(贝利珠/钻石环) → 复圆
                        const omega = (Math.PI * 2) / 22.0;
                        const lin = Math.sin(state.eclipsePhaseTime * omega - 0.26);
                        const eased = lin * (0.42 + 0.58 * lin * lin);
                        const moonWorld = bodies.earth.moon.getWorldPosition(_tmpWorldPos);
                        const sunRad = bodies.sun.radius;
                        const dCam = state.eclipseBaseCamDist;
                        const thetaS = Math.asin(Math.min(0.999, sunRad / (moonWorld.length() + dCam)));
                        const alpha = eased * thetaS * 1.12;
                        const sideOff = dCam * Math.tan(alpha);
                        camera.position.copy(moonWorld)
                            .addScaledVector(state.eclipseBaseAway, dCam)
                            .addScaledVector(state.eclipseBaseSide, sideOff);
                        orbit.target.copy(moonWorld);
                        orbit.targetPan.copy(moonWorld);
                        orbit.spherical.setFromVector3(camera.position.clone().sub(moonWorld));
                        orbit.targetSpherical.copy(orbit.spherical);
                        camera.lookAt(moonWorld);
                    }
                }
            } else {
                const ma = state.simDays * 0.23;
                bodies.earth.moon.position.set(Math.cos(ma) * 2.1, Math.sin(ma) * 0.18, Math.sin(ma) * 2.1);
            }
            bodies.earth.moonMat.uniforms.uEarthWorldPos.value.copy(bodies.earth.group.position);
            bodies.sun.group.getWorldPosition(bodies.earth.moonMat.uniforms.uSunWorldPos.value);
            bodies.sun.mesh.getWorldPosition(bodies.earth.mat.uniforms.uSunWorldPos.value);
            if (bodies.earth.cloudMesh && bodies.earth.mat.uniforms.uCloudRotOffset) {
                bodies.earth.mat.uniforms.uCloudRotOffset.value = (bodies.earth.cloudMesh.rotation.y - bodies.earth.mesh.rotation.y) / (Math.PI * 2);
            }

            probeSystem.updateISS(state, elapsed, camera);

            effects.updateSeasons();
            const eo = bodies.earth.orbiters;
            // 帆板缓慢平滑追日（绕 X 轴 SARJ 偏转），暂停时同步静止
            if (eo.issSolarPivots && eo.issSolarPivots.length) {
                if (!CONFIG.paused) {
                    _tmpIssWorldPos.setFromMatrixPosition(eo.iss.matrixWorld);
                    eo.iss.getWorldQuaternion(_tmpIssInvQ).invert();
                    _tmpIssSunLocal.copy(bodies.earth.moonMat.uniforms.uSunWorldPos.value).sub(_tmpIssWorldPos).normalize().applyQuaternion(_tmpIssInvQ);
                    if (_tmpIssSunLocal.y * _tmpIssSunLocal.y + _tmpIssSunLocal.z * _tmpIssSunLocal.z > 1e-4) {
                        const targetSolarAng = Math.atan2(_tmpIssSunLocal.z, _tmpIssSunLocal.y);
                        let dAng = targetSolarAng - (eo.issSolarAngle || 0);
                        while (dAng > Math.PI) dAng -= Math.PI * 2;
                        while (dAng < -Math.PI) dAng += Math.PI * 2;
                        eo.issSolarAngle = (eo.issSolarAngle || 0) + dAng * (1.0 - Math.exp(-dt * 1.4));
                    }
                    eo.issNavPhase = (eo.issNavPhase || 0) + dt;
                }
                for (let pi = 0; pi < eo.issSolarPivots.length; pi++) {
                    eo.issSolarPivots[pi].rotation.x = eo.issSolarAngle || 0;
                }
            }
            const np = eo.issNavPhase || 0;
            const ledP = 0.18 + 0.48 * Math.pow(Math.max(0, Math.sin(np * 2.6)), 3.0);
            eo.issLedR.material.opacity = ledP;
            eo.issLedG.material.opacity = 0.18 + 0.48 * Math.pow(Math.max(0, Math.sin(np * 2.6 + 1.1)), 3.0);
            if (eo.issLedW) eo.issLedW.material.opacity = 0.08 + 0.56 * Math.pow(Math.max(0, Math.sin(np * 3.8 + 0.4)), 10.0);
            if (eo.issLedF) eo.issLedF.material.opacity = 0.10 + 0.34 * Math.pow(Math.max(0, Math.sin(np * 2.0 + 2.2)), 6.0);

            const jup = bodies.jupiter;
            jup.group.updateMatrixWorld(true);
            bodies.sun.group.getWorldPosition(jup.mat.uniforms.uSunWorldPos.value);
            if (jup.faintRingMat) {
                jup.faintRingMat.uniforms.uPlanetCenter.value.copy(jup.group.position);
            }
            jup.galileanMoons.forEach((gm, idx) => {
                const ang = gm.def.phase + state.simDays * gm.def.speed * 0.14;
                gm.mesh.position.set(Math.cos(ang) * gm.def.dist, 0, Math.sin(ang) * gm.def.dist);
                gm.mesh.updateMatrixWorld(true);
                gm.mesh.getWorldPosition(jup.moonPosArr[idx]);
                jup.moonRadArr[idx] = gm.def.rad * jup.radius;
            });

            const mars = bodies.mars;
            if (mars && mars.phobos && mars.deimos) {
                const phAng = 0.6 + state.simDays * 2.35;
                mars.phobos.position.set(Math.cos(phAng) * 1.52, Math.sin(phAng * 1.0) * 0.04, Math.sin(phAng) * 1.52);
                mars.phobos.rotation.y = -phAng;
                const deAng = 2.4 + state.simDays * 0.72;
                mars.deimos.position.set(Math.cos(deAng) * 2.28, Math.sin(deAng * 1.0) * 0.07, Math.sin(deAng) * 2.28);
                mars.deimos.rotation.y = -deAng;
            }

            const sat = bodies.saturn;
            sat.saturnMat.uniforms.uPlanetCenter.value.copy(sat.group.position);
            sat.ringMat.uniforms.uPlanetCenter.value.copy(sat.group.position);
            sat.saturnMat.uniforms.uRingNormal.value.set(0, 1, 0).applyQuaternion(sat.tiltGroup.quaternion).normalize();
            const ta = 0.8 + state.simDays * 0.12;
            sat.titanGroup.position.set(Math.cos(ta) * 3.1, 0, Math.sin(ta) * 3.1);

            bodies.uranus.uRingMat.uniforms.uPlanetCenter.value.copy(bodies.uranus.group.position);

            effects.updateComet(state.simDays, elapsed);
            probeSystem.update(state.simDays, camera, state.lockedId);

            // 双态纯净壁纸模式：宏观态仅视觉缩星（0.58x，太阳保持 1.0）+ 真实开普勒渐变拖尾轨道
            if (window.__SOLAR_PURE_API__) {
                const pureMacroActive = !!(state.cinemaMode && state.pureView === 'macro' && !window.__SOLAR_PURE_API__.isPureCloseupContext());
                const targetPureBlend = pureMacroActive ? 1.0 : 0.0;
                const prevPureBlend = state._pureMacroBlend || 0;
                if (pureMacroActive) {
                    window.__SOLAR_PURE_API__.cachePurePlanetScales();
                    state._pureMacroBlend = prevPureBlend + (targetPureBlend - prevPureBlend) * (1.0 - Math.exp(-dt * 4.5));
                    const cache = state._pureScaleCache;
                    if (cache) {
                        const shrinkFactor = THREE.MathUtils.lerp(1.0, 0.58, state._pureMacroBlend);
                        const pids = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
                        for (let pi = 0; pi < pids.length; pi++) {
                            const pid = pids[pi];
                            const b = bodies[pid];
                            const c = cache[pid];
                            if (!b || !b.group || !c) continue;
                            b.group.scale.set(c.sx * shrinkFactor, c.sy * shrinkFactor, c.sz * shrinkFactor);
                            if (pid === 'saturn') {
                                if (b.saturnMat && c.saturnRad !== null) b.saturnMat.uniforms.uPlanetRadius.value = c.saturnRad * shrinkFactor;
                                if (b.ringMat && c.saturnRingRad !== null) b.ringMat.uniforms.uPlanetRadius.value = c.saturnRingRad * shrinkFactor;
                            }
                            if (pid === 'uranus' && b.uRingMat && c.uranusRingRad !== null) {
                                b.uRingMat.uniforms.uPlanetRadius.value = c.uranusRingRad * shrinkFactor;
                            }
                        }
                    }
                    if (effects && typeof effects.updatePureTrails === 'function') {
                        effects.updatePureTrails(state.simDays, state.scaleBlend || 0, true, state._pureMacroBlend);
                    }
                } else {
                    if (state._pureScaleCache) {
                        window.__SOLAR_PURE_API__.restorePurePlanetScalesSync();
                    }
                    if (effects && typeof effects.updatePureTrails === 'function') {
                        effects.updatePureTrails(state.simDays, state.scaleBlend || 0, false, 0);
                    }
                }
            }

            // 小行星带、柯伊伯带缓慢公转 + 星空微光闪烁
            if (!CONFIG.paused) {
                asteroidBelt.rotation.y += dt * 0.0045 * CONFIG.orbitSpeed;
                if (kuiperBelt) kuiperBelt.rotation.y += dt * 0.0012 * CONFIG.orbitSpeed;
            }
            galaxyObjects.forEach(obj => {
                if (obj.userData && obj.userData.starMat) obj.userData.starMat.uniforms.uTime.value = elapsed;
            });

            // 前景探测器自然浮游入画（仅在全景/探测器特写/导演第6镜呈现，避免穿帮遮挡其他行星）
            const opFade = state.openingTakeoverActive ? Math.max(0, Math.min(1, state.openingElementsFade || 0)) : 1.0;
            const showProbeContext = opFade > 0.01 && state.showAnchor && (
                (state.directorMode && DIRECTOR_SHOTS[state.directorShotIdx].id === 'probe_panorama') ||
                (!state.directorMode && (CONFIG.camPreset === 'imax' || CONFIG.camPreset === 'probe') && !state.lockedId)
            );
            anchorGroup.visible = showProbeContext;
            if (showProbeContext && probeRig) {
                // 柔和失重浮游与微姿态呼吸
                probeRig.position.set(
                    -0.88 + Math.sin(elapsed * 0.32) * 0.045,
                    -0.52 + Math.cos(elapsed * 0.41) * 0.035,
                    1.05 + Math.sin(elapsed * 0.25) * 0.03
                );
                probeRig.rotation.set(
                    -0.92 + Math.sin(elapsed * 0.27) * 0.035,
                    0.48 + Math.cos(elapsed * 0.19) * 0.045,
                    -0.28 + Math.sin(elapsed * 0.31) * 0.025
                );
                // 闪烁红绿遥测导航灯脉冲
                probeNavLights.forEach(nl => {
                    const ph = ((elapsed + nl.def.offset) % nl.def.period) / nl.def.period;
                    const pulse = Math.pow(Math.max(0, Math.sin(Math.min(1, ph * 3.8) * Math.PI)), 2.0);
                    const bright = 0.18 + 0.82 * pulse;
                    nl.halo.material.opacity = bright * 0.92;
                    const sc = nl.def.size * (0.65 + 0.55 * pulse);
                    nl.halo.scale.set(sc, sc, 1);
                });
            }

            // 相机更新：导演巡航 > 过渡动画 > 手动轨道（锁定目标先累加本帧 deltaPos 同步跟拍，移除滞后 lerp）
            let hasLockDelta = false;
            _tmpLockDeltaPos.set(0, 0, 0);
            if (state.lockedId && getLockedBodyPos(state.lockedId, _tmpLockCurrPos)) {
                if (_hasPrevLockPos && _prevLockId === state.lockedId) {
                    _tmpLockDeltaPos.subVectors(_tmpLockCurrPos, _prevLockPos);
                    hasLockDelta = true;
                }
                _prevLockPos.copy(_tmpLockCurrPos);
                _prevLockId = state.lockedId;
                _hasPrevLockPos = true;
            } else {
                _prevLockId = null;
                _hasPrevLockPos = false;
            }

            if (openingCameraTakeover) {
                // 新开场运镜完全接管相机姿态，跳过常规 orbit 步进与覆写
            } else if (state.openingActive) {
                updateOpeningCinematic(dt);
            } else if (state.directorMode) {
                updateDirectorCamera(dt);
            } else if (state.camTransition) {
                const tr = state.camTransition;
                const t = Math.min(1, Math.max(0, (performance.now() - tr.startedAt) / (1000 * tr.dur)));
                const ease = t * t * (3 - 2 * t);
                let hasDyn = false;
                if (typeof tr.dynamicTarget === 'function' && tr.dynamicTarget(_tmpIssCamPos, _tmpIssCamTgt)) {
                    hasDyn = true;
                    _tmpIssDesiredOff.copy(_tmpIssCamPos).sub(_tmpIssCamTgt);
                    const offset = tr.startOffset.clone().lerp(_tmpIssDesiredOff, ease);
                    setCameraInstant(_tmpIssCamTgt.clone().add(offset), tr.startTgt.clone().lerp(_tmpIssCamTgt, ease));
                } else {
                    const currTargetPos = state.lockedId && isFiniteCameraVector(_tmpLockCurrPos)
                        ? _tmpLockCurrPos : tr.endTgt;
                    if (isFiniteCameraVector(currTargetPos)) {
                        const offset = tr.startOffset.clone().lerp(tr.endOffset, ease);
                        setCameraInstant(currTargetPos.clone().add(offset), tr.startTgt.clone().lerp(currTargetPos, ease));
                    } else {
                        state.camTransition = null;
                    }
                }
                if (t >= 1) {
                    if (hasDyn) {
                        orbit.target.copy(_tmpIssCamTgt);
                        orbit.targetPan.copy(_tmpIssCamTgt);
                        orbit.spherical.setFromVector3(_tmpIssDesiredOff);
                        orbit.targetSpherical.copy(orbit.spherical);
                    }
                    state.camTransition = null;
                }
            } else {
                if (hasLockDelta) {
                    orbit.target.add(_tmpLockDeltaPos);
                    orbit.targetPan.add(_tmpLockDeltaPos);
                    camera.position.add(_tmpLockDeltaPos);
                }

                if (state.issChaseAuto && state.lockedId === 'iss' && window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.computeIssChasePose === 'function') {
                    window.SOLAR_EDU_UI.computeIssChasePose(_tmpIssCamPos, _tmpIssCamTgt);
                    const followAlpha = 1.0 - Math.exp(-dt * 8.5);
                    camera.up.lerp(_tmpUpVec, 1.0 - Math.exp(-dt * 4.0)).normalize();
                    orbit.targetPan.copy(_tmpIssCamTgt);
                    orbit.target.copy(_tmpIssCamTgt);
                    _tmpIssDesiredOff.copy(_tmpIssCamPos).sub(_tmpIssCamTgt);
                    _tmpIssDesiredSph.setFromVector3(_tmpIssDesiredOff);
                    orbit.targetSpherical.radius += (_tmpIssDesiredSph.radius - orbit.targetSpherical.radius) * followAlpha;
                    let dTheta = _tmpIssDesiredSph.theta - orbit.targetSpherical.theta;
                    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
                    while (dTheta < -Math.PI) dTheta += Math.PI * 2;
                    orbit.targetSpherical.theta += dTheta * followAlpha;
                    orbit.targetSpherical.phi += (_tmpIssDesiredSph.phi - orbit.targetSpherical.phi) * followAlpha;
                    orbit.spherical.copy(orbit.targetSpherical);
                    camera.position.setFromSpherical(orbit.spherical).add(orbit.target);
                    camera.lookAt(orbit.target);
                } else {
                    // 温和的默认镜头缓动漂移（用户停止操作 1.2 秒后柔和介入，消除画面僵死感）
                    if (CONFIG.gentleDrift && !state.eclipseAlign && !orbit.isDrag && !orbit.isRight && (elapsed - state.lastUserInteract > 1.2)) {
                        const driftSpeed = state.lockedId ? 0.032 : 0.014;
                        orbit.targetSpherical.theta += dt * driftSpeed;
                        orbit.targetSpherical.phi = Math.max(0.18, Math.min(Math.PI - 0.18, orbit.targetSpherical.phi + Math.sin(elapsed * 0.22) * dt * 0.006));
                    }

                    camera.up.lerp(_tmpUpVec, 1.0 - Math.exp(-dt * 4.0)).normalize();
                    if (state.lockedId) {
                        orbit.target.copy(orbit.targetPan);
                    } else {
                        orbit.target.lerp(orbit.targetPan, 0.1);
                    }
                    orbit.spherical.radius += (orbit.targetSpherical.radius - orbit.spherical.radius) * 0.1;
                    orbit.spherical.theta += (orbit.targetSpherical.theta - orbit.spherical.theta) * 0.1;
                    orbit.spherical.phi += (orbit.targetSpherical.phi - orbit.spherical.phi) * 0.1;
                    camera.position.setFromSpherical(orbit.spherical).add(orbit.target);
                    camera.lookAt(orbit.target);
                }
            }

            const sunViewDistance = camera.position.distanceTo(bodies.sun.group.position);
            const orbitSunFade = THREE.MathUtils.smoothstep(sunViewDistance, bodies.sun.radius * 2.4, bodies.sun.radius * 8.0);
            const overviewInnerTrim = THREE.MathUtils.lerp(1.0, 0.68, THREE.MathUtils.smoothstep(sunViewDistance, 90.0, 220.0));
            const showOrbitsFrame = !!CONFIG.showOrbits && !state.eclipseHideSceneGuides && opFade > 0.01;
            orbitLinesGroup.visible = showOrbitsFrame;
            orbitLinesGroup.children.forEach(line => {
                const innerOrbit = ['mercury', 'venus', 'earth', 'mars'].includes(line.userData.planetId);
                line.material.opacity = (innerOrbit ? (0.11 * orbitSunFade * overviewInnerTrim) : 0.17) * opFade;
            });
            if (cometOrbitLine) {
                cometOrbitLine.visible = showOrbitsFrame;
                if (cometOrbitLine.material && typeof cometOrbitLine.material.opacity === 'number') {
                    if (typeof cometOrbitLine.userData._opBaseOpacity !== 'number') {
                        cometOrbitLine.userData._opBaseOpacity = cometOrbitLine.material.opacity;
                    }
                    cometOrbitLine.material.opacity = cometOrbitLine.userData._opBaseOpacity * opFade;
                }
            }

            // 近景自动降载：贴近行星时平滑压低轨道线、背景杂星、微尘、小行星尘埃环与 Bloom 强度，并收紧 camera.far 控制 far/near
            let targetNearLoad = 0.0;
            if (state.lockedId !== 'sun') {
                const planetIds = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
                for (let pi = 0; pi < planetIds.length; pi++) {
                    const b = bodies[planetIds[pi]];
                    if (!b) continue;
                    const dist = camera.position.distanceTo(b.group.position);
                    const ratio = dist / Math.max(0.05, b.radius);
                    const close = 1.0 - THREE.MathUtils.smoothstep(ratio, 1.8, 5.5);
                    if (close > targetNearLoad) targetNearLoad = close;
                }
            }
            if (typeof state._nearLoadFactor !== 'number') state._nearLoadFactor = 0.0;
            state._nearLoadFactor += (targetNearLoad - state._nearLoadFactor) * (1.0 - Math.exp(-dt * 4.0));
            const nf = state._nearLoadFactor;

            // 近景特写时平滑淡出穿过镜头前后的行星轨道线（保留 depthTest 被星球遮挡）
            const closeOrbitFade = 1.0 - THREE.MathUtils.smoothstep(nf, 0.08, 0.72);
            orbitLinesGroup.children.forEach(line => {
                line.material.opacity *= closeOrbitFade;
            });

            if (compositeMat) {
                const eclipseBloomScale = state.eclipseAlign ? THREE.MathUtils.lerp(1.0, 0.50, state._eclipsePhotoMode || 0) : 1.0;
                compositeMat.uniforms.uBloomStr.value = CONFIG.bloomStrength * THREE.MathUtils.lerp(1.0, 0.38, nf) * eclipseBloomScale;
            }
            if (starFieldPointsRef && starFieldPointsRef.userData.starMat) {
                const sm = starFieldPointsRef.userData.starMat.uniforms;
                sm.uSizeScale.value = THREE.MathUtils.lerp(1.0, 0.48, nf);
                sm.uAlphaScale.value = THREE.MathUtils.lerp(1.0, 0.18, nf);
            }
            const isCraftFocus = !!(state.lockedId && (PROBE_IDS.includes(state.lockedId) || state.lockedId === 'iss'));
            const dustAlphaFade = (isCraftFocus || state.eclipseHideSceneGuides || opFade <= 0.005) ? 0.0 : (1.0 - THREE.MathUtils.smoothstep(nf, 0.04, 0.45)) * opFade;
            const targetBeltAlpha = (opFade > 0.005 && !isCraftFocus && !state.eclipseHideSceneGuides)
                ? opFade * (1.0 - THREE.MathUtils.smoothstep(nf, 0.14, 0.62))
                : 0.0;
            if (typeof state._asteroidBeltFade !== 'number') state._asteroidBeltFade = targetBeltAlpha;
            state._asteroidBeltFade += (targetBeltAlpha - state._asteroidBeltFade) * (1.0 - Math.exp(-dt * 4.5));
            const beltAlpha = state._asteroidBeltFade;
            if (mainBeltMatRef && mainBeltMatRef.uniforms && mainBeltMatRef.uniforms.uOpacity) {
                mainBeltMatRef.uniforms.uOpacity.value = beltAlpha;
                mainBeltMatRef.depthWrite = beltAlpha >= 0.98;
            }
            if (asteroidBelt) asteroidBelt.visible = beltAlpha >= 0.005;
            const finalDustAlpha = Math.min(beltAlpha, dustAlphaFade);
            if (asteroidDustMat) {
                asteroidDustMat.uniforms.uAlphaScale.value = finalDustAlpha;
            }
            if (asteroidDustRing) asteroidDustRing.visible = finalDustAlpha >= 0.005;
            const isInnerLock = state.lockedId && ['mercury','venus','earth','moon','iss','mars','parker','jwst','queqiao2','tianwen1'].includes(state.lockedId);
            const targetKuiperAlpha = (opFade > 0.005 && !isCraftFocus && !state.eclipseHideSceneGuides && !(isInnerLock && nf > 0.55))
                ? opFade * (1.0 - THREE.MathUtils.smoothstep(nf, 0.18, 0.68))
                : 0.0;
            if (typeof state._kuiperBeltFade !== 'number') state._kuiperBeltFade = targetKuiperAlpha;
            state._kuiperBeltFade += (targetKuiperAlpha - state._kuiperBeltFade) * (1.0 - Math.exp(-dt * 4.5));
            const kuiperAlpha = state._kuiperBeltFade;
            if (kuiperBeltMatRef && kuiperBeltMatRef.uniforms && kuiperBeltMatRef.uniforms.uOpacity) {
                kuiperBeltMatRef.uniforms.uOpacity.value = kuiperAlpha;
                kuiperBeltMatRef.depthWrite = kuiperAlpha >= 0.98;
            }
            if (kuiperBelt) kuiperBelt.visible = kuiperAlpha >= 0.005;
            if (state.lockedId && !state.camTransition) {
                const desiredFar = computeTightCameraFar(camera.near);
                if (Math.abs(camera.far - desiredFar) > 250) {
                    camera.far = desiredFar;
                    camera.updateProjectionMatrix();
                }
            }

            // 更新镜头环绕阳光微尘视差（探测器/ISS/行星/卫星/彗星特写与近景彻底隐藏，杜绝“暴风雪”白点）
            if (cosmicDustMat) {
                cosmicDustMat.uniforms.uCamPos.value.copy(camera.position);
                cosmicDustMat.uniforms.uTime.value = elapsed;
                cosmicDustMat.uniforms.uSizeScale.value = isCraftFocus ? 0.0 : THREE.MathUtils.lerp(0.62, 0.0, THREE.MathUtils.smoothstep(nf, 0.04, 0.45));
                cosmicDustMat.uniforms.uAlphaScale.value = dustAlphaFade * 0.22;
                if (cosmicDust) cosmicDust.visible = opFade > 0.01 && !isCraftFocus && !state.eclipseHideSceneGuides && CONFIG.showDust && dustAlphaFade > 0.03;
            }
            if (state.audioOn) {
                DeepSpaceAudio.updateProximity(camera.position.length());
            }

            if (CONFIG.showLabels && !state.cinemaMode && opFade > 0.01) {
                const labelRay = labelRaycaster;
                const labelDir = labelDirection;
                const labelWorld = labelWorldPosition;
                const labelOrigin = camera.position;
                const labelBlockers = labelOccluders;
                const visibleLabels = [];
                const useLabelAvoid = window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.resolveLabelCollisions === 'function';
                const projectLabel = (el, objectOrVector, ownerId) => {
                    if (!el) return;
                    if (state.lockedId && ownerId && ownerId !== state.lockedId &&
                        !(state.lockedId === 'saturn' && ownerId === 'titan') &&
                        !(state.lockedId === 'titan' && ownerId === 'saturn') &&
                        !(state.lockedId === 'mars' && (ownerId === 'phobos' || ownerId === 'deimos')) &&
                        !((state.lockedId === 'phobos' || state.lockedId === 'deimos') && ownerId === 'mars') &&
                        !(state.lockedId === 'earth' && (ownerId === 'moon' || ownerId === 'iss')) &&
                        !(state.lockedId === 'moon' && ownerId === 'earth') &&
                        !(state.lockedId === 'iss' && ownerId === 'earth') &&
                        !(state.lockedId === 'jupiter' && ['io','europa','ganymede','callisto'].includes(ownerId)) &&
                        !(['io','europa','ganymede','callisto'].includes(state.lockedId) && ownerId === 'jupiter')) { el.style.display = 'none'; return; }
                    if (objectOrVector && objectOrVector.isObject3D) objectOrVector.getWorldPosition(labelWorld);
                    else labelWorld.copy(objectOrVector);
                    projVec.copy(labelWorld).project(camera);
                    let visible = projVec.z < 1.0 && Math.abs(projVec.x) < 1.05 && Math.abs(projVec.y) < 1.05;
                    let targetDistance = 0;
                    if (visible) {
                        labelDir.copy(labelWorld).sub(labelOrigin);
                        targetDistance = labelDir.length();
                        labelDir.normalize(); labelRay.set(labelOrigin, labelDir);
                        labelRay.far = Math.max(0, targetDistance - 0.03);
                        labelBlockers.length = 0;
                        PLANET_DATA.forEach(d => { if (d.id !== ownerId && bodies[d.id] && bodies[d.id].mesh) labelBlockers.push(bodies[d.id].mesh); });
                        if (ownerId !== 'sun' && bodies.sun && bodies.sun.mesh) labelBlockers.push(bodies.sun.mesh);
                        const hits = labelRay.intersectObjects(labelBlockers, false);
                        if (hits.length) visible = false;
                    }
                    if (visible) {
                        let alpha = 1;
                        if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.computeLabelOpacity === 'function') {
                            alpha = window.SOLAR_EDU_UI.computeLabelOpacity(targetDistance, ownerId, state.lockedId);
                        }
                        if (alpha <= 0.03) {
                            el.style.display = 'none';
                        } else {
                            const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
                            const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
                            let focusFade = 1;
                            const labelBody = ownerId === 'moon'
                                ? { radius: bodies.earth.radius * 0.26 }
                                : (ownerId === 'iss' ? { radius: bodies.earth.radius * 0.06 } : bodies[ownerId]);
                            if (state.lockedId === ownerId && ownerId && labelBody) {
                                if (ownerId === 'iss' && state.issChaseAuto) {
                                    focusFade = 0;
                                } else {
                                    const projectedRadius = (labelBody.radius / Math.max(targetDistance, 0.001)) * window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
                                    focusFade = 1.0 - THREE.MathUtils.smoothstep(projectedRadius, ownerId === 'iss' ? 18 : 28, ownerId === 'iss' ? 52 : 72);
                                }
                            }
                            const labelOpacity = alpha * focusFade;
                            if (labelOpacity <= 0.02) { el.style.display = 'none'; return; }
                            el.style.display = 'flex';
                            el.style.opacity = labelOpacity.toFixed(2);
                            el.style.transition = 'opacity 180ms ease';
                            el.style.pointerEvents = labelOpacity > 0.25 ? 'auto' : 'none';
                            if (useLabelAvoid) {
                                visibleLabels.push({ id: ownerId, el, x: sx, y: sy });
                            } else {
                                el.style.left = `${sx}px`;
                                el.style.top = `${sy}px`;
                            }
                        }
                    } else el.style.display = 'none';
                };
                PLANET_DATA.forEach(d => projectLabel(labelEls[d.id], bodies[d.id].group, d.id));
                if (bodies.earth && bodies.earth.moon) projectLabel(labelEls.moon, bodies.earth.moon, 'moon');
                if (bodies.earth && bodies.earth.orbiters && bodies.earth.orbiters.iss) projectLabel(labelEls.iss, bodies.earth.orbiters.iss, 'iss');
                const marsCamDist = bodies.mars ? camera.position.distanceTo(bodies.mars.group.position) : 999;
                if (bodies.mars && (state.lockedId === 'mars' || marsCamDist < 9.5)) {
                    if (bodies.mars.phobos) projectLabel(labelEls.phobos, bodies.mars.phobos, 'phobos');
                    if (bodies.mars.deimos) projectLabel(labelEls.deimos, bodies.mars.deimos, 'deimos');
                } else {
                    if (labelEls.phobos) labelEls.phobos.style.display = 'none';
                    if (labelEls.deimos) labelEls.deimos.style.display = 'none';
                }
                const saturnCamDist = bodies.saturn ? camera.position.distanceTo(bodies.saturn.group.position) : 999;
                if (bodies.saturn && bodies.saturn.titanGroup && (state.lockedId === 'saturn' || saturnCamDist < 22)) {
                    projectLabel(labelEls.titan, bodies.saturn.titanGroup, 'titan');
                } else if (labelEls.titan) {
                    labelEls.titan.style.display = 'none';
                }
                projectLabel(labelEls.comet, getCometWorldPos(new THREE.Vector3()), 'comet');
                const isOverviewFar = sunViewDistance > 165 || state.activeDemo === 'overview';
                PROBE_IDS.forEach(pid => {
                    const pEl = labelEls[pid];
                    const pObj = deepSpaceProbes[pid];
                    if (!pEl || !pObj) return;
                    if (isOverviewFar && state.lockedId !== pid) {
                        pEl.style.display = 'none';
                        return;
                    }
                    if (state.lockedId === pid) {
                        const pw = pObj.getWorldPosition(labelWorldPosition);
                        const dCam = camera.position.distanceTo(pw);
                        if (dCam < PROBE_META[pid].radius * 5.0) {
                            pEl.style.display = 'none';
                            return;
                        }
                    }
                    const pm = PROBE_META[pid];
                    const parentDist = (pm.parent === 'sun' ? camera.position.distanceTo(bodies.sun.group.position)
                        : (pm.parent === 'earth' ? camera.position.distanceTo(bodies.earth.group.position)
                        : (pm.parent === 'moon' && bodies.earth.moon ? camera.position.distanceTo(bodies.earth.moon.getWorldPosition(labelWorldPosition))
                        : (bodies[pm.parent] ? camera.position.distanceTo(bodies[pm.parent].group.position) : 999))));
                    const showDist = pm.parent === 'sun' ? 42 : (pm.parent === 'jupiter' ? 32 : 18);
                    if (state.lockedId !== pid && parentDist > showDist) {
                        pEl.style.display = 'none';
                        return;
                    }
                    projectLabel(pEl, pObj, pid);
                });
                if (useLabelAvoid) {
                    window.SOLAR_EDU_UI.resolveLabelCollisions(visibleLabels, state.lockedId, dt);
                }
            }

            projVec.set(0, 0, 0).project(camera);
            const sunUV = new THREE.Vector2(projVec.x * 0.5 + 0.5, projVec.y * 0.5 + 0.5);
            computeSolarOcclusionAndAutoExposure(dt, sunUV, projVec.z < 1.0);

            Galactic.update(dt);
            if (!openingSkipRender) {
                if (!Galactic.macroOnly) renderSolarOptics(sunUV, projVec.z < 1.0, elapsed);
                Galactic.drawMacro();
            }

            frames++;
            const now = performance.now();
            if (now - lastFps >= 600) {
                document.getElementById('fps-readout').textContent = `${Math.round(frames * 1000 / (now - lastFps))} FPS`;
                frames = 0; lastFps = now;
            }
        }

        try {
            initRenderer();
            effects = (window.SOLAR_EFFECTS && typeof window.SOLAR_EFFECTS.init === 'function')
                ? window.SOLAR_EFFECTS.init({ THREE, scene, renderer, orthoCam, quadGeo, CONFIG, state, bodies, camera, document, window, PLANET_DATA, GLSL_NOISE, _tmpWorldPos, flyTo, stopDirectorMode, renderSolarMask, getOrbitPos, createSculptedAsteroidGeometry, createRockyAsteroidMaterial, createLogDepthShaderMaterial, rockyMaterials, getRockyMaterials: () => rockyMaterials })
                : { createSeasonsOverlay: () => null, setSeasonsVisible: () => {}, updateSeasons: () => {}, createComet: () => ({ cometObj: null, cometOrbitLine: null }), updateComet: () => {}, galactic: { init: () => {}, update: () => {}, drawMacro: () => {}, setMode: () => {}, macroOnly: false } };
            Galactic = effects.galactic;
            projVec = new THREE.Vector3();
            labelRaycaster = new THREE.Raycaster();
            labelDirection = new THREE.Vector3();
            labelOccluders.length = 0;
            PLANET_DATA.forEach(d => { if (bodies[d.id] && bodies[d.id].mesh) labelOccluders.push(bodies[d.id].mesh); });
            if (bodies.sun && bodies.sun.mesh) labelOccluders.push(bodies.sun.mesh);
            createStarfield();
            createPlanets();
            createExtras();
            probeSystem = (window.SOLAR_PROBES && typeof window.SOLAR_PROBES.init === 'function')
                ? window.SOLAR_PROBES.init({ THREE, scene, bodies, deepSpaceProbes, probeMap: PROBE_META })
                : { update: () => {} };
            bindControls();
            bindUI();
            applyConfig(true);

            PLANET_DATA.forEach(d => {
                bodies[d.id].group.position.copy(getOrbitPos(d, state.simDays, CONFIG.scaleMode));
            });
            effects.updateComet(state.simDays, 0);
            probeSystem.update(state.simDays);

            if (urlMeta.camPos && urlMeta.camTarget) {
                setCameraInstant(
                    new THREE.Vector3(urlMeta.camPos.x, urlMeta.camPos.y, urlMeta.camPos.z),
                    new THREE.Vector3(urlMeta.camTarget.x, urlMeta.camTarget.y, urlMeta.camTarget.z)
                );
            } else {
                applyPreset(CONFIG.camPreset || 'imax', true);
            }
            if (Galactic && typeof Galactic.init === 'function') Galactic.init();
            window.__SOLAR_APP_API__ = {
                bodies,
                camera,
                renderer,
                scene,
                orbit,
                orbitLinesGroup,
                cometOrbitLine,
                asteroidBelt,
                kuiperBelt,
                flyTo,
                setCameraInstant,
                resetCameraLimits,
                updateCameraLimitsForTarget,
                stopDirectorMode,
                setGalacticMode: (mode) => Galactic.setMode(mode),
                getOrbitPos,
                applyPreset,
                focusProbe,
                applyScaleMode,
                updateLiveConfigValue,
                state,
                CONFIG,
                PLANET_DATA,
                applyConfig,
                labelEls,
                togglePureView: (v) => window.__SOLAR_PURE_API__ && window.__SOLAR_PURE_API__.togglePureView(v),
                toggleCinema: (f) => window.__SOLAR_PURE_API__ && window.__SOLAR_PURE_API__.toggleCinema(f),
                setAudioEnabled,
                setDeepSpaceCrossfade,
                showToast
            };
            if (window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.init === 'function') {
                window.SOLAR_EDU_UI.init(window.__SOLAR_APP_API__);
            }
            if (!urlMeta.camPos && !urlMeta.hideUI) {
                const _opDeadline = performance.now() + 1500;
                const _tryAutoOpening = () => {
                    if (bodies.earth && bodies.earth.group && camera && orbit && window.SOLAR_OPENING_BRIDGE && window.SOLAR_OPENING_POWERS && typeof window.SOLAR_OPENING_POWERS.start === 'function') {
                        startOpeningCinematic();
                    } else if (performance.now() < _opDeadline) {
                        setTimeout(_tryAutoOpening, 32);
                    }
                };
                _tryAutoOpening();
            }
            animate();
        } catch (e) {
            console.error(e);
            showToast('WebGL 初始化失败：' + e.message);
        }
    };

    if (window.__THREE_READY__) {
        window.__START_SOLAR_APP__();
    }
