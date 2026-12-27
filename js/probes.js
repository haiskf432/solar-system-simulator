(function () {
    // 通用安全 GLB 模型加载器：先保留程序化网格兜底，加载成功后居中归一化并禁用 envMap 防止 HDR 爆白/金属死黑
    function attachGlbModel(THREE, targetGroup, url, targetRadius, orientAdjust) {
        if (!targetGroup || !url || typeof THREE === 'undefined' || typeof THREE.GLTFLoader !== 'function') {
            return;
        }
        let loader;
        try {
            loader = new THREE.GLTFLoader();
        } catch (e) {
            return;
        }
        loader.load(
            url,
            function onLoad(gltf) {
                if (!gltf || !gltf.scene) return;
                const model = gltf.scene;

                // Three.js r128 PBR 防黑/防炸白处理
                model.traverse(function (child) {
                    if (child.isMesh && child.material) {
                        const mats = Array.isArray(child.material) ? child.material : [child.material];
                        mats.forEach(function (mat) {
                            if (!mat) return;
                            mat.envMap = null;
                            if ('envMapIntensity' in mat) mat.envMapIntensity = 0;
                            if (typeof mat.metalness === 'number' && mat.metalness > 0.45) {
                                mat.metalness = Math.min(mat.metalness, 0.42);
                                mat.roughness = Math.max(mat.roughness || 0.5, 0.32);
                            }
                            mat.needsUpdate = true;
                        });
                    }
                });

                // 计算包围盒并居中、按最大边长缩放到 targetRadius
                model.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(model);
                const size = new THREE.Vector3();
                const center = new THREE.Vector3();
                box.getSize(size);
                box.getCenter(center);
                const maxDim = Math.max(size.x, size.y, size.z);
                if (!isFinite(maxDim) || maxDim <= 0) return;

                const holder = new THREE.Group();
                holder.name = 'glb_model_holder';
                model.position.sub(center);
                holder.add(model);

                const scaleFactor = (typeof targetRadius === 'number' && targetRadius > 0)
                    ? (targetRadius / maxDim)
                    : 1.0;
                holder.scale.setScalar(scaleFactor);

                if (typeof orientAdjust === 'function') {
                    orientAdjust(holder, model);
                } else if (orientAdjust && typeof orientAdjust === 'object') {
                    holder.rotation.set(orientAdjust.x || 0, orientAdjust.y || 0, orientAdjust.z || 0);
                }

                // 隐藏原程序化子网格，保留航行灯 Sprite / 特效锚点
                const prevChildren = targetGroup.children.slice();
                prevChildren.forEach(function (obj) {
                    if (obj.isSprite || (obj.userData && obj.userData.keepOnGlb)) return;
                    if (obj.isMesh) {
                        obj.visible = false;
                    } else if (typeof obj.traverse === 'function') {
                        obj.traverse(function (sub) {
                            if (sub.isMesh && !(sub.userData && sub.userData.keepOnGlb)) {
                                sub.visible = false;
                            }
                        });
                    }
                });

                targetGroup.add(holder);
                targetGroup.userData.glbLoaded = true;
            },
            undefined,
            function onError() {
                // 静默保留原程序化模型，绝不报错黑屏
            }
        );
    }

    window.SOLAR_PROBES = {
        createEarthOrbiters(ctx) {
            const { THREE, scene, renderer, getSurfaceTexture, createNavLightSprite } = ctx;
        function createEarthOrbiters() {
            const root = new THREE.Group();

            // 通用航天器 PBR 材质（供哈勃/通信卫星复用）
            const moduleWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('module'), roughness: 0.42, metalness: 0.45 });
            const trussMetal  = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('truss'), roughness: 0.50, metalness: 0.78 });
            const solarCopper = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('solarCopper'), roughness: 0.24, metalness: 0.85, emissive: 0x261204, emissiveIntensity: 0.28, side: THREE.DoubleSide });
            const solarBlue   = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('solarBlue'), roughness: 0.22, metalness: 0.82, emissive: 0x08163a, emissiveIntensity: 0.30, side: THREE.DoubleSide });
            const goldFoil    = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: scene.environment, envMapIntensity: 0, map: getSurfaceTexture('foil'), bumpMap: getSurfaceTexture('foilBump', true), bumpScale: 0.02, roughness: 0.32, metalness: 0.90 });

            // ISS 专属程序化高精度纹理（光伏阵细格纹 + 粗糙度/凹凸 + 热控百叶板）
            const maxAniso = Math.min(8, renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 4);
            const createIssSolarMaps = () => {
                const sz = 512;
                const cMap = document.createElement('canvas'); cMap.width = cMap.height = sz;
                const ctx = cMap.getContext('2d');
                const cRough = document.createElement('canvas'); cRough.width = cRough.height = sz;
                const rCtx = cRough.getContext('2d');
                ctx.fillStyle = '#1b130d'; ctx.fillRect(0, 0, sz, sz);
                rCtx.fillStyle = '#5c5c5c'; rCtx.fillRect(0, 0, sz, sz);
                const cols = 16, rows = 32;
                const cw = sz / cols, ch = sz / rows;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        let h = Math.imul(c + 11, 374761393) ^ Math.imul(r + 29, 668265263);
                        h = Math.imul(h ^ (h >>> 13), 1274126177);
                        const v = ((h ^ (h >>> 16)) >>> 0) / 4294967295;
                        const isDark = (c % 2 === 1 && v > 0.58);
                        const rr = isDark ? (24 + v * 14) : (112 + v * 36);
                        const gg = isDark ? (30 + v * 16) : (68 + v * 22);
                        const bb = isDark ? (46 + v * 22) : (34 + v * 14);
                        ctx.fillStyle = `rgb(${rr | 0},${gg | 0},${bb | 0})`;
                        ctx.fillRect(c * cw + 1.5, r * ch + 1.5, cw - 3, ch - 3);
                        ctx.strokeStyle = 'rgba(204,194,174,0.34)';
                        ctx.lineWidth = 0.8;
                        ctx.beginPath();
                        ctx.moveTo(c * cw + cw * 0.5, r * ch + 1.5);
                        ctx.lineTo(c * cw + cw * 0.5, r * ch + ch - 1.5);
                        ctx.stroke();
                        const rv = isDark ? 88 : (98 + ((v * 26) | 0));
                        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
                        rCtx.fillRect(c * cw + 1.5, r * ch + 1.5, cw - 3, ch - 3);
                    }
                }
                for (let x = 0; x <= sz; x += 64) {
                    ctx.fillStyle = 'rgba(12,15,20,0.92)'; ctx.fillRect(x - 1.5, 0, 3, sz);
                    ctx.fillStyle = 'rgba(195,180,152,0.48)'; ctx.fillRect(x + 2, 0, 1, sz);
                    rCtx.fillStyle = '#cfcfcf'; rCtx.fillRect(x - 1.5, 0, 3, sz);
                }
                for (let y = 0; y <= sz; y += 64) {
                    ctx.fillStyle = 'rgba(18,16,14,0.72)'; ctx.fillRect(0, y - 1, sz, 2);
                    rCtx.fillStyle = '#b8b8b8'; rCtx.fillRect(0, y - 1, sz, 2);
                }
                const map = new THREE.CanvasTexture(cMap);
                map.encoding = THREE.sRGBEncoding;
                map.wrapS = map.wrapT = THREE.RepeatWrapping;
                map.repeat.set(1, 2);
                map.anisotropy = maxAniso;
                const roughMap = new THREE.CanvasTexture(cRough);
                roughMap.encoding = THREE.LinearEncoding;
                roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
                roughMap.repeat.set(1, 2);
                roughMap.anisotropy = maxAniso;
                return { map, roughMap };
            };
            const createIssRadiatorTex = () => {
                const sz = 256;
                const c = document.createElement('canvas'); c.width = c.height = sz;
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#b8c0c8'; ctx.fillRect(0, 0, sz, sz);
                for (let y = 0; y < sz; y += 16) {
                    ctx.fillStyle = 'rgba(110,120,132,0.34)'; ctx.fillRect(0, y, sz, 2);
                    ctx.fillStyle = 'rgba(220,226,232,0.22)'; ctx.fillRect(0, y + 2, sz, 1);
                }
                ctx.strokeStyle = 'rgba(72,82,92,0.45)'; ctx.lineWidth = 2;
                ctx.strokeRect(1, 1, sz - 2, sz - 2);
                const t = new THREE.CanvasTexture(c);
                t.encoding = THREE.sRGBEncoding;
                t.anisotropy = maxAniso;
                return t;
            };

            const issSolarMaps = createIssSolarMaps();
            const issModuleMat = new THREE.MeshStandardMaterial({
                color: 0x8c949e, envMap: null, envMapIntensity: 0,
                map: getSurfaceTexture('module'), bumpMap: getSurfaceTexture('module', true), bumpScale: 0.0008,
                roughness: 0.72, metalness: 0.15
            });
            const issTrussMat = new THREE.MeshStandardMaterial({
                color: 0x4d5560, envMap: null, envMapIntensity: 0,
                map: getSurfaceTexture('truss'), bumpMap: getSurfaceTexture('truss', true), bumpScale: 0.0012,
                roughness: 0.55, metalness: 0.35
            });
            const issRadiatorMat = new THREE.MeshStandardMaterial({
                color: 0x8c949e, envMap: null, envMapIntensity: 0,
                map: createIssRadiatorTex(), roughness: 0.80, metalness: 0.12
            });
            const issFoilMat = new THREE.MeshStandardMaterial({
                color: 0x73603c, envMap: null, envMapIntensity: 0,
                map: getSurfaceTexture('foil'), bumpMap: getSurfaceTexture('foilBump', true), bumpScale: 0.0015,
                roughness: 0.58, metalness: 0.28
            });
            const issSolarMat = new THREE.MeshStandardMaterial({
                color: 0x7d7469, envMap: null, envMapIntensity: 0,
                map: issSolarMaps.map, roughnessMap: issSolarMaps.roughMap, bumpMap: issSolarMaps.roughMap, bumpScale: 0.0004,
                roughness: 0.45, metalness: 0.25, emissive: 0x000000, emissiveIntensity: 0.0, side: THREE.DoubleSide
            });
            const cupolaGlassMat = new THREE.MeshStandardMaterial({
                color: 0x16202e, envMap: null, envMapIntensity: 0,
                emissive: 0xffb86b, emissiveIntensity: 0.22, roughness: 0.35, metalness: 0.25
            });

            // 1. 国际空间站 (ISS) 精密微缩模型（按真实 51.6° 倾角近地轨道运行，+Y天顶/-Y对地/+Z前向/X桁架）
            const issOrbit = new THREE.Group();
            issOrbit.rotation.z = THREE.MathUtils.degToRad(51.6);
            issOrbit.rotation.y = 0.65;
            const iss = new THREE.Group();

            // 主集成桁架 (Integrated Truss Backbone, 沿 X 轴)
            const backbone = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.0052, 0.0052), issTrussMat);
            iss.add(backbone);
            // 桁架节点暗环强化结构对比
            [-0.040, -0.022, 0.0, 0.022, 0.040].forEach(tx => {
                const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.0066, 0.0066), issTrussMat);
                clamp.position.set(tx, 0, 0);
                iss.add(clamp);
            });

            // 中央加压舱段群（命运号/和谐号/星辰号/哥伦布号/希望号，沿 Z 轴正交拼装）
            const coreHull = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.0054, 0.056, 16), issModuleMat);
            coreHull.rotation.x = Math.PI / 2;
            iss.add(coreHull);
            [-0.020, -0.006, 0.008, 0.021].forEach(cz => {
                const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0058, 0.0018, 16), issTrussMat);
                ring.rotation.x = Math.PI / 2;
                ring.position.set(0, 0, cz);
                iss.add(ring);
            });

            const nodeCross = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.028, 14), issModuleMat);
            nodeCross.rotation.z = Math.PI / 2;
            nodeCross.position.set(0, 0, 0.012);
            iss.add(nodeCross);

            const fwdAdapter = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0046, 0.007, 14), issModuleMat);
            fwdAdapter.rotation.x = Math.PI / 2;
            fwdAdapter.position.set(0, 0, 0.0305);
            iss.add(fwdAdapter);

            const dockRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0049, 0.0085, 14), issFoilMat);
            dockRing.rotation.x = Math.PI / 2;
            dockRing.position.set(0, 0, -0.032);
            iss.add(dockRing);

            // 穹顶舱 (Cupola) 位于对地腹面 (-Y)，带金属框架与暖 amber 微光舷窗
            const cupolaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0035, 0.0024, 8), issTrussMat);
            cupolaBase.position.set(0, -0.0056, 0.005);
            const cupolaGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0026, 0.0016, 8), cupolaGlassMat);
            cupolaGlass.position.set(0, -0.0071, 0.005);
            iss.add(cupolaBase, cupolaGlass);

            // 4 对大型铜金/深蓝黑光伏电池翼（包裹在 SARJ 旋转枢轴内，支持缓慢追日）
            const wingXs = [-0.048, -0.033, 0.033, 0.048];
            const issSolarPivots = [];
            wingXs.forEach(wx => {
                const pivot = new THREE.Group();
                pivot.position.set(wx, 0, 0);
                const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.006, 10), issFoilMat);
                canister.rotation.z = Math.PI / 2;
                pivot.add(canister);
                const mast = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.0018, 0.068), issTrussMat);
                pivot.add(mast);
                const pTop = new THREE.Mesh(new THREE.BoxGeometry(0.0105, 0.0008, 0.028), issSolarMat);
                pTop.position.set(0, 0, 0.021);
                const pBot = new THREE.Mesh(new THREE.BoxGeometry(0.0105, 0.0008, 0.028), issSolarMat);
                pBot.position.set(0, 0, -0.021);
                pivot.add(pTop, pBot);
                iss.add(pivot);
                issSolarPivots.push(pivot);
            });

            // 哑光白热控散热器板 (Thermal Radiators)
            [-0.016, 0.016].forEach(rx => {
                const radStrut = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.0016, 0.007), issTrussMat);
                radStrut.position.set(rx, 0.0018, -0.005);
                const rad = new THREE.Mesh(new THREE.BoxGeometry(0.0066, 0.0008, 0.018), issRadiatorMat);
                rad.position.set(rx, 0.0036, -0.013);
                iss.add(radStrut, rad);
            });

            // 空间站克制微弱红/绿/白航行频闪指示灯
            const issLedR = createNavLightSprite(0xff3b30); issLedR.scale.set(0.0105, 0.0105, 1); issLedR.position.set(-0.058, 0.0038, 0);
            const issLedG = createNavLightSprite(0x22c55e); issLedG.scale.set(0.0105, 0.0105, 1); issLedG.position.set( 0.058, 0.0038, 0);
            const issLedW = createNavLightSprite(0xf1f5f9); issLedW.scale.set(0.009, 0.009, 1);   issLedW.position.set(0, 0.0068, -0.032);
            const issLedF = createNavLightSprite(0xe2e8f0); issLedF.scale.set(0.0075, 0.0075, 1); issLedF.position.set(0, 0.0052, 0.031);
            iss.add(issLedR, issLedG, issLedW, issLedF);

            iss.traverse(child => {
                if (child.isMesh && child.material && 'envMapIntensity' in child.material) {
                    child.material.envMap = null;
                    child.material.envMapIntensity = 0;
                    child.material.needsUpdate = true;
                }
            });
            attachGlbModel(THREE, iss, './assets/models/iss.glb', 0.116, null);
            issOrbit.add(iss);
            root.add(issOrbit);

            // 2. 哈勃风格空间望远镜 + 2 颗通信/导航卫星（不同倾角轨道）
            const satellites = [];
            const satDefs = [
                { name: 'Hubble', dist: 1.29, incDeg: 28.5, node: 1.8, speed: 0.62, phase: 1.25, style: 'hubble' },
                { name: 'SatA',   dist: 1.46, incDeg: 64.0, node: 3.4, speed: 0.42, phase: 3.80, style: 'comms'  },
                { name: 'SatB',   dist: 1.62, incDeg: 18.0, node: 5.1, speed: 0.30, phase: 5.20, style: 'comms'  }
            ];

            satDefs.forEach(sd => {
                const orb = new THREE.Group();
                orb.rotation.y = sd.node;
                orb.rotation.z = THREE.MathUtils.degToRad(sd.incDeg);
                const sat = new THREE.Group();

                if (sd.style === 'hubble') {
                    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0056, 0.024, 12), trussMetal);
                    tube.rotation.z = Math.PI / 2;
                    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.0054, 0.004, 12), moduleWhite);
                    cap.rotation.z = Math.PI / 2; cap.position.set(0.013, 0, 0);
                    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.0008, 0.022), solarBlue);
                    w1.position.set(-0.002, 0, 0.017);
                    const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.0008, 0.022), solarBlue);
                    w2.position.set(-0.002, 0, -0.017);
                    sat.add(tube, cap, w1, w2);
                } else {
                    const box = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 0.009), goldFoil);
                    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.0025, 12, 1, true), moduleWhite);
                    dish.position.set(0, -0.006, 0);
                    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.0008, 0.007), solarBlue);
                    w1.position.set(0.018, 0, 0);
                    const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.0008, 0.007), solarBlue);
                    w2.position.set(-0.018, 0, 0);
                    sat.add(box, dish, w1, w2);
                }

                const led = createNavLightSprite(0x7dd3fc);
                led.scale.set(0.011, 0.011, 1);
                led.position.set(0, 0.007, 0);
                sat.add(led);

                orb.add(sat);
                root.add(orb);
                satellites.push({ orb, sat, led, def: sd });
            });

            return { root, issOrbit, iss, issLedR, issLedG, issLedW, issLedF, issSolarPivots, issSolarAngle: 0, issNavPhase: 0, cupolaGlassMat, satellites };
        }
            return createEarthOrbiters();
        },
        init(ctx) {
            const { THREE, scene, bodies, deepSpaceProbes, probeMap, renderer } = ctx;
            const _tmpIssY = new THREE.Vector3();
            const _tmpIssZ = new THREE.Vector3();
            const _tmpIssX = new THREE.Vector3();
            const _tmpIssBasis = new THREE.Matrix4();
            const probeAniso = (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function')
                ? Math.min(8, renderer.capabilities.getMaxAnisotropy())
                : 4;

        function makeProbeMat(opts) {
            return new THREE.MeshStandardMaterial(Object.assign({
                roughness: 0.56,
                metalness: 0.30,
                emissive: 0x000000,
                emissiveIntensity: 0.0
            }, opts, { envMap: null, envMapIntensity: 0 }));
        }

        // 程序化机械 PBR 贴图缓存 (256x256, 漫反射 sRGB, 凹凸线性)
        const _probeTexCache = {};
        function finalizeProbeTex(canvas, isSRGB, repeatX, repeatY) {
            const tex = new THREE.CanvasTexture(canvas);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            if (repeatX || repeatY) tex.repeat.set(repeatX || 1, repeatY || 1);
            tex.generateMipmaps = true;
            tex.anisotropy = probeAniso;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            if (isSRGB) tex.encoding = THREE.sRGBEncoding;
            tex.needsUpdate = true;
            return tex;
        }

        function createProbeMatSet() {
            if (_probeTexCache.mats) return _probeTexCache.mats;
            const S = 256;
            const rand = (seed) => {
                let s = seed >>> 0;
                return () => {
                    s = (s * 1664525 + 1013904223) >>> 0;
                    return s / 4294967296;
                };
            };

            // 1. 皱纹金箔 MLI (diffuse + bump)
            const gmC = document.createElement('canvas');
            gmC.width = gmC.height = S;
            const gmCtx = gmC.getContext('2d');
            const gmBC = document.createElement('canvas');
            gmBC.width = gmBC.height = S;
            const gmBCtx = gmBC.getContext('2d');
            gmCtx.fillStyle = '#9e7628';
            gmCtx.fillRect(0, 0, S, S);
            gmBCtx.fillStyle = '#808080';
            gmBCtx.fillRect(0, 0, S, S);
            const r1 = rand(1013);
            for (let i = 0; i < 160; i++) {
                const cx = r1() * S, cy = r1() * S;
                const rad = 10 + r1() * 24;
                const sides = 3 + Math.floor(r1() * 3);
                const rot = r1() * Math.PI * 2;
                const shade = r1();
                const rCol = Math.round(0x8c + (0xb8 - 0x8c) * shade);
                const gCol = Math.round(0x66 + (0x8b - 0x66) * shade);
                const bCol = Math.round(0x22 + (0x35 - 0x22) * shade);
                const bVal = Math.round(70 + shade * 145);
                [gmCtx, gmBCtx].forEach((c, idx) => {
                    c.beginPath();
                    for (let k = 0; k < sides; k++) {
                        const a = rot + (k / sides) * Math.PI * 2 + (r1() - 0.5) * 0.45;
                        const rr = rad * (0.65 + r1() * 0.55);
                        const px = cx + Math.cos(a) * rr;
                        const py = cy + Math.sin(a) * rr;
                        if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
                    }
                    c.closePath();
                    if (idx === 0) {
                        c.fillStyle = 'rgb(' + rCol + ',' + gCol + ',' + bCol + ')';
                        c.fill();
                        c.strokeStyle = 'rgba(92,62,18,0.45)';
                        c.lineWidth = 1;
                        c.stroke();
                    } else {
                        c.fillStyle = 'rgb(' + bVal + ',' + bVal + ',' + bVal + ')';
                        c.fill();
                        c.strokeStyle = 'rgba(30,30,30,0.65)';
                        c.lineWidth = 1.2;
                        c.stroke();
                    }
                });
            }
            const goldMap = finalizeProbeTex(gmC, true, 1, 1);
            const goldBump = finalizeProbeTex(gmBC, false, 1, 1);

            // 2. 深藏青光伏阵 (diffuse + bump)
            const scC = document.createElement('canvas');
            scC.width = scC.height = S;
            const scCtx = scC.getContext('2d');
            const scBC = document.createElement('canvas');
            scBC.width = scBC.height = S;
            const scBCtx = scBC.getContext('2d');
            scCtx.fillStyle = '#101d36';
            scCtx.fillRect(0, 0, S, S);
            scBCtx.fillStyle = '#909090';
            scBCtx.fillRect(0, 0, S, S);
            const cols = 8, rows = 4;
            const cw = S / cols, ch = S / rows;
            const r2 = rand(2027);
            for (let gy = 0; gy < rows; gy++) {
                for (let gx = 0; gx < cols; gx++) {
                    const x0 = gx * cw, y0 = gy * ch;
                    const tint = Math.round((r2() - 0.5) * 14);
                    scCtx.fillStyle = 'rgb(' + Math.max(10, 16 + tint) + ',' + Math.max(22, 29 + tint) + ',' + Math.max(40, 54 + tint) + ')';
                    scCtx.fillRect(x0 + 2, y0 + 2, cw - 4, ch - 4);
                    // 细密暗银汇流条
                    scCtx.fillStyle = 'rgba(130,145,168,0.34)';
                    for (let f = 1; f < 4; f++) {
                        scCtx.fillRect(x0 + 2, y0 + (ch * f) / 4, cw - 4, 0.8);
                    }
                    scCtx.fillStyle = 'rgba(155,168,186,0.48)';
                    scCtx.fillRect(x0 + cw * 0.5 - 0.7, y0 + 2, 1.4, ch - 4);
                    // 硅片倒角沟槽
                    scCtx.strokeStyle = '#363c46';
                    scCtx.lineWidth = 2;
                    scCtx.strokeRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
                    scBCtx.strokeStyle = '#303030';
                    scBCtx.lineWidth = 2;
                    scBCtx.strokeRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
                }
            }
            // 深灰铝外框
            scCtx.strokeStyle = '#484e58';
            scCtx.lineWidth = 6;
            scCtx.strokeRect(3, 3, S - 6, S - 6);
            scBCtx.strokeStyle = '#e0e0e0';
            scBCtx.lineWidth = 5;
            scBCtx.strokeRect(2.5, 2.5, S - 5, S - 5);
            const solarMap = finalizeProbeTex(scC, true, 1, 1);
            const solarBump = finalizeProbeTex(scBC, false, 1, 1);

            // 3. 隔热瓦缝暖灰白 (明度压在 #9e9b93 以下 + 六边形瓦缝)
            const hsC = document.createElement('canvas');
            hsC.width = hsC.height = S;
            const hsCtx = hsC.getContext('2d');
            const hsBC = document.createElement('canvas');
            hsBC.width = hsBC.height = S;
            const hsBCtx = hsBC.getContext('2d');
            hsCtx.fillStyle = '#928f87';
            hsCtx.fillRect(0, 0, S, S);
            hsBCtx.fillStyle = '#a0a0a0';
            hsBCtx.fillRect(0, 0, S, S);
            const r3 = rand(3037);
            const hr = 18;
            const hdx = hr * 1.5;
            const hdy = hr * Math.sqrt(3);
            for (let row = -1; row < S / hdy + 2; row++) {
                for (let col = -1; col < S / hdx + 2; col++) {
                    const cx = col * hdx;
                    const cy = row * hdy + (col % 2 ? hdy * 0.5 : 0);
                    const v = Math.round(136 + r3() * 18); // <= 154 (< #9e9b93)
                    [hsCtx, hsBCtx].forEach((c, idx) => {
                        c.beginPath();
                        for (let k = 0; k < 6; k++) {
                            const a = (k * Math.PI) / 3;
                            const px = cx + Math.cos(a) * hr;
                            const py = cy + Math.sin(a) * hr;
                            if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
                        }
                        c.closePath();
                        if (idx === 0) {
                            c.fillStyle = 'rgb(' + v + ',' + (v - 3) + ',' + (v - 10) + ')';
                            c.fill();
                            c.strokeStyle = 'rgba(72,70,66,0.55)';
                            c.lineWidth = 1.2;
                            c.stroke();
                        } else {
                            const bv = Math.round(150 + r3() * 35);
                            c.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
                            c.fill();
                            c.strokeStyle = '#383838';
                            c.lineWidth = 1.4;
                            c.stroke();
                        }
                    });
                }
            }
            const heatMap = finalizeProbeTex(hsC, true, 1, 1);
            const heatBump = finalizeProbeTex(hsBC, false, 1, 1);

            // 4. 深炭黑碳复合 (#282b30)
            const cbC = document.createElement('canvas');
            cbC.width = cbC.height = S;
            const cbCtx = cbC.getContext('2d');
            cbCtx.fillStyle = '#282b30';
            cbCtx.fillRect(0, 0, S, S);
            for (let y = 0; y < S; y += 8) {
                for (let x = 0; x < S; x += 8) {
                    const alt = ((x + y) / 8) % 2 === 0;
                    cbCtx.fillStyle = alt ? '#2e3238' : '#23262b';
                    cbCtx.fillRect(x, y, 8, 8);
                }
            }
            const carbonMap = finalizeProbeTex(cbC, true, 2, 2);

            // 5. 拉丝钛灰金属板 + 拼接缝
            const tiC = document.createElement('canvas');
            tiC.width = tiC.height = S;
            const tiCtx = tiC.getContext('2d');
            const tiBC = document.createElement('canvas');
            tiBC.width = tiBC.height = S;
            const tiBCtx = tiBC.getContext('2d');
            tiCtx.fillStyle = '#6f757f';
            tiCtx.fillRect(0, 0, S, S);
            tiBCtx.fillStyle = '#909090';
            tiBCtx.fillRect(0, 0, S, S);
            const r4 = rand(4049);
            for (let y = 0; y < S; y += 2) {
                const d = Math.round((r4() - 0.5) * 18);
                tiCtx.fillStyle = 'rgb(' + (111 + d) + ',' + (117 + d) + ',' + (127 + d) + ')';
                tiCtx.fillRect(0, y, S, 2);
                const bd = Math.round(138 + d);
                tiBCtx.fillStyle = 'rgb(' + bd + ',' + bd + ',' + bd + ')';
                tiBCtx.fillRect(0, y, S, 2);
            }
            tiCtx.strokeStyle = 'rgba(42,46,54,0.75)';
            tiCtx.lineWidth = 2;
            tiBCtx.strokeStyle = '#363636';
            tiBCtx.lineWidth = 2;
            [64, 128, 192].forEach(p => {
                tiCtx.beginPath(); tiCtx.moveTo(0, p); tiCtx.lineTo(S, p); tiCtx.stroke();
                tiCtx.beginPath(); tiCtx.moveTo(p, 0); tiCtx.lineTo(p, S); tiCtx.stroke();
                tiBCtx.beginPath(); tiBCtx.moveTo(0, p); tiBCtx.lineTo(S, p); tiBCtx.stroke();
                tiBCtx.beginPath(); tiBCtx.moveTo(p, 0); tiBCtx.lineTo(p, S); tiBCtx.stroke();
            });
            const tiMap = finalizeProbeTex(tiC, true, 1, 1);
            const tiBump = finalizeProbeTex(tiBC, false, 1, 1);

            const mats = {
                goldMli: makeProbeMat({
                    map: goldMap,
                    bumpMap: goldBump,
                    bumpScale: 0.0032,
                    color: 0xffffff,
                    roughness: 0.48,
                    metalness: 0.38,
                    side: THREE.DoubleSide
                }),
                solarCell: makeProbeMat({
                    map: solarMap,
                    bumpMap: solarBump,
                    bumpScale: 0.0022,
                    color: 0xffffff,
                    roughness: 0.44,
                    metalness: 0.28,
                    side: THREE.DoubleSide
                }),
                heatShield: makeProbeMat({
                    map: heatMap,
                    bumpMap: heatBump,
                    bumpScale: 0.0025,
                    color: 0xffffff,
                    roughness: 0.78,
                    metalness: 0.08,
                    side: THREE.DoubleSide
                }),
                carbonDark: makeProbeMat({
                    map: carbonMap,
                    color: 0xffffff,
                    roughness: 0.80,
                    metalness: 0.14
                }),
                titaniumHull: makeProbeMat({
                    map: tiMap,
                    bumpMap: tiBump,
                    bumpScale: 0.0020,
                    color: 0xffffff,
                    roughness: 0.54,
                    metalness: 0.40
                })
            };
            _probeTexCache.mats = mats;
            return mats;
        }

        function enforceProbeNoEnv(root) {
            root.traverse(ch => {
                if (ch.isMesh && ch.material) {
                    const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
                    mats.forEach(m => {
                        m.envMap = null;
                        if ('envMapIntensity' in m) m.envMapIntensity = 0;
                        if (m.emissive) m.emissive.setHex(0x000000);
                        if ('emissiveIntensity' in m) m.emissiveIntensity = 0;
                    });
                }
            });
        }

        function createDeepSpaceProbes() {
            const PROBE_MATS = createProbeMatSet();
            const goldFoil = PROBE_MATS.goldMli;
            const panelBlue = PROBE_MATS.solarCell;
            const dishWhite = PROBE_MATS.heatShield;
            const darkCarbon = PROBE_MATS.carbonDark;
            const titanium = PROBE_MATS.titaniumHull;

            // 1. 帕克太阳探测器 (parker): +Z 方向为防热罩朝向太阳
            const parker = new THREE.Group();
            const parkerStrutMat = makeProbeMat({ color: 0x737b87, roughness: 0.48, metalness: 0.55 });
            const parkerWireMat = makeProbeMat({ color: 0x6a717d, roughness: 0.42, metalness: 0.65 });
            const parkerRadMat = makeProbeMat({ color: 0x59606c, roughness: 0.68, metalness: 0.25 });
            const parkerWingBackMat = makeProbeMat({ color: 0x585f6b, roughness: 0.64, metalness: 0.28 });
            const parkerWingMats = [darkCarbon, darkCarbon, darkCarbon, darkCarbon, panelBlue, parkerWingBackMat];

            // 双层厚夹心六边形防热罩：前层隔热瓦 + 厚碳复合侧壁 + 背板金属环（严格齐平无重叠撕裂）
            const pShieldFront = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.0545, 0.0055, 6), PROBE_MATS.heatShield);
            pShieldFront.rotation.x = Math.PI * 0.5;
            pShieldFront.position.z = 0.0505;
            const pShieldCore = new THREE.Mesh(new THREE.CylinderGeometry(0.0575, 0.0555, 0.0125, 6), darkCarbon);
            pShieldCore.rotation.x = Math.PI * 0.5;
            pShieldCore.position.z = 0.0415;
            const pShieldBack = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.0032, 6), titanium);
            pShieldBack.rotation.x = Math.PI * 0.5;
            pShieldBack.position.z = 0.03365;

            // 后置深灰钛合金支撑桁架（核心承力筒 + 6 根清晰斜撑 + 中间六边形桁架环）
            const pCoreCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0175, 0.014, 6), parkerStrutMat);
            pCoreCollar.rotation.x = Math.PI * 0.5;
            pCoreCollar.position.z = 0.0252;
            parker.add(pCoreCollar);
            const pTrussRing = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.0022, 6, 1, true), parkerStrutMat);
            pTrussRing.rotation.x = Math.PI * 0.5;
            pTrussRing.position.z = 0.0255;
            parker.add(pTrussRing);
            const _pUp = new THREE.Vector3(0, 1, 0);
            for (let si = 0; si < 6; si++) {
                const ang = (si * Math.PI) / 3 + Math.PI / 6;
                const a = new THREE.Vector3(Math.cos(ang) * 0.038, Math.sin(ang) * 0.038, 0.0335);
                const b = new THREE.Vector3(Math.cos(ang) * 0.0225, Math.sin(ang) * 0.0225, 0.0175);
                const dir = new THREE.Vector3().subVectors(b, a);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0017, dir.length(), 6), parkerStrutMat);
                strut.position.copy(a).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_pUp, dir.normalize());
                parker.add(strut);
            }

            // 后方完整连贯的金箔六棱柱机身 + 前后结构环
            const pBus = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.044, 6), goldFoil);
            pBus.rotation.x = Math.PI * 0.5;
            pBus.position.z = -0.0065;
            const pBusFwdRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0245, 0.0245, 0.0036, 6), parkerStrutMat);
            pBusFwdRing.rotation.x = Math.PI * 0.5;
            pBusFwdRing.position.z = 0.0172;
            const pBusAftRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.0040, 6), darkCarbon);
            pBusAftRing.rotation.x = Math.PI * 0.5;
            pBusAftRing.position.z = -0.0305;

            // 上下规整暗灰散热板（位于防热罩阴影区两侧）
            [-1, 1].forEach(sy => {
                const radBracket = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.005, 0.008), parkerStrutMat);
                radBracket.position.set(0, sy * 0.0235, 0.002);
                const radPanel = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0020, 0.032), parkerRadMat);
                radPanel.position.set(0, sy * 0.0268, -0.004);
                parker.add(radBracket, radPanel);
            });

            // 冷却太阳能翼（清晰深藏青电池面薄平板 + 暗灰背面 + 细边框）
            [-1, 1].forEach(sx => {
                const wingGroup = new THREE.Group();
                wingGroup.position.set(sx * 0.023, 0, -0.008);
                wingGroup.rotation.set(0.20, sx * -0.28, 0);
                const wingArm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0030, 0.0036), parkerStrutMat);
                wingArm.position.set(sx * 0.007, 0, 0);
                const wingFrame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0165, 0.0016), darkCarbon);
                wingFrame.position.set(sx * 0.031, 0, -0.0006);
                const wingCells = new THREE.Mesh(new THREE.BoxGeometry(0.0355, 0.0142, 0.0014), parkerWingMats);
                wingCells.position.set(sx * 0.031, 0, 0.0006);
                wingGroup.add(wingArm, wingFrame, wingCells);
                parker.add(wingGroup);
            });

            // 4 根极细暗银金属杆（收细 >=65%，规整向后/斜后方伸出，不抢防热罩主体）
            for (let wi = 0; wi < 4; wi++) {
                const ang = wi * Math.PI * 0.5 + Math.PI * 0.25;
                const a = new THREE.Vector3(Math.cos(ang) * 0.020, Math.sin(ang) * 0.020, -0.018);
                const b = new THREE.Vector3(Math.cos(ang) * 0.044, Math.sin(ang) * 0.044, -0.072);
                const dir = new THREE.Vector3().subVectors(b, a);
                const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.00038, 0.00052, dir.length(), 5), parkerWireMat);
                whip.position.copy(a).addScaledVector(dir, 0.5);
                whip.quaternion.setFromUnitVectors(_pUp, dir.normalize());
                parker.add(whip);
            }

            // 后置极细磁强计长臂与天线杆
            const pMagBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.00095, 0.00135, 0.088, 6), parkerWireMat);
            pMagBoom.rotation.x = Math.PI * 0.5;
            pMagBoom.position.z = -0.074;
            const pBoomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0030, 0.0030, 0.0055, 6), darkCarbon);
            pBoomCap.rotation.x = Math.PI * 0.5;
            pBoomCap.position.z = -0.118;
            const pRearMast = new THREE.Mesh(new THREE.CylinderGeometry(0.00075, 0.00095, 0.028, 6), parkerWireMat);
            pRearMast.position.set(0.012, 0.016, -0.036);
            pRearMast.rotation.z = -0.32;
            pRearMast.rotation.x = -0.28;

            parker.add(pShieldFront, pShieldCore, pShieldBack, pBus, pBusFwdRing, pBusAftRing, pMagBoom, pBoomCap, pRearMast);
            enforceProbeNoEnv(parker);
            attachGlbModel(THREE, parker, './assets/models/parker.glb', 0.174, null);
            scene.add(parker);
            deepSpaceProbes.parker = parker;

            // 2. 韦布望远镜 (jwst): -Y 底面朝向太阳（遮阳罩挡光），+Y 朝向深空主镜
            const jwst = new THREE.Group();
            // 5 层菱形遮阳罩：平铺位于主镜底部垂直下方，拉开清晰层间细缝，四角配张紧支撑杆
            const shieldColors = [0x9a92ad, 0x827d96, 0x6b6880, 0x57566b, 0x454657];
            const shieldBaseY = -0.032;
            const shieldGapY = 0.0062;
            for (let li = 0; li < 5; li++) {
                const sc = 1.0 - li * 0.048;
                const shieldGeo = new THREE.Shape();
                shieldGeo.moveTo(0, 0.118 * sc);
                shieldGeo.lineTo(0.080 * sc, 0);
                shieldGeo.lineTo(0, -0.118 * sc);
                shieldGeo.lineTo(-0.080 * sc, 0);
                shieldGeo.closePath();
                const layerMat = PROBE_MATS.titaniumHull.clone();
                layerMat.color.setHex(shieldColors[li]);
                layerMat.roughness = 0.62 - li * 0.03;
                layerMat.metalness = 0.30;
                layerMat.side = THREE.DoubleSide;
                layerMat.envMap = null;
                layerMat.envMapIntensity = 0;
                const layer = new THREE.Mesh(new THREE.ShapeGeometry(shieldGeo), layerMat);
                layer.rotation.x = -Math.PI * 0.5;
                layer.position.y = shieldBaseY + li * shieldGapY;
                jwst.add(layer);
            }
            // 遮阳罩四角张紧立柱与后置中轴展开塔柱（连接至主镜背板核心）
            const towerH = 0.090;
            const jTower = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0052, towerH, 8), darkCarbon);
            jTower.position.set(0, 0.013, -0.026);
            jwst.add(jTower);
            [
                [0, 0.106], [0, -0.106], [0.072, 0], [-0.072, 0]
            ].forEach(([sx, sz]) => {
                const spreader = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, shieldGapY * 4.4, 5), darkCarbon);
                spreader.position.set(sx, shieldBaseY + shieldGapY * 2.0, sz);
                jwst.add(spreader);
            });

            // 独立平滑镀金铍镜材质（无 bumpMap，无 emissive）
            const mirrorMat = makeProbeMat({
                color: 0xd4a437,
                roughness: 0.18,
                metalness: 0.72,
                side: THREE.DoubleSide
            });
            // 18 片六边形光学金镜（立于遮阳罩垂直上方，保留清晰黑色镜间缝隙）
            const mirrorGroup = new THREE.Group();
            mirrorGroup.position.set(0, 0.058, -0.012);
            const hexR = 0.0108;
            const hexPitch = hexR * 1.80;
            const hexCoords = [
                [0, 1], [0, -1], [0, 2], [0, -2],
                [1, 0.5], [1, -0.5], [1, 1.5], [1, -1.5],
                [-1, 0.5], [-1, -0.5], [-1, 1.5], [-1, -1.5],
                [2, 0], [2, 1], [2, -1], [-2, 0], [-2, 1], [-2, -1]
            ];
            hexCoords.forEach(([q, r]) => {
                const seg = new THREE.Mesh(new THREE.CylinderGeometry(hexR * 0.855, hexR * 0.855, 0.0034, 6), mirrorMat);
                seg.rotation.x = Math.PI * 0.5;
                seg.position.set(q * hexPitch * 0.87, r * hexPitch, 0);
                mirrorGroup.add(seg);
            });
            // 主镜深炭黑背板（居中严密贴合在 18 片主镜背面）与后置支撑桁架
            const backplane = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.050, 0.0055, 6), darkCarbon);
            backplane.rotation.x = Math.PI * 0.5;
            backplane.position.z = -0.00445;
            mirrorGroup.add(backplane);
            const bpCore = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.034, 0.016), darkCarbon);
            bpCore.position.set(0, 0, -0.015);
            mirrorGroup.add(bpCore);
            const _jUpW = new THREE.Vector3(0, 1, 0);
            [
                [0.034, 0.022], [-0.034, 0.022], [0.034, -0.022], [-0.034, -0.022]
            ].forEach(([tx, ty]) => {
                const a = new THREE.Vector3(tx, ty, -0.006);
                const b = new THREE.Vector3(tx * 0.42, ty * 0.42, -0.022);
                const dir = new THREE.Vector3().subVectors(b, a);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, dir.length(), 5), darkCarbon);
                strut.position.copy(a).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_jUpW, dir.normalize());
                mirrorGroup.add(strut);
            });
            const bpSpine = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.054, 0.008), titanium);
            bpSpine.position.set(0, -0.024, -0.014);
            mirrorGroup.add(bpSpine);

            // 三脚架次镜：精确从主镜背板边缘三点汇聚到正前方中央的黑色/暗金次镜
            const secPos = new THREE.Vector3(0, 0.0, 0.068);
            const secTarget = new THREE.Vector3(0, 0.0, 0.0695);
            const strutAnchors = [
                new THREE.Vector3(0, 0.048, -0.0018),
                new THREE.Vector3(-0.020, -0.0375, -0.0018),
                new THREE.Vector3(0.020, -0.0375, -0.0018)
            ];
            strutAnchors.forEach(a => {
                const dir = new THREE.Vector3().subVectors(secTarget, a);
                const len = dir.length();
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, len, 5), darkCarbon);
                strut.position.copy(a).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_jUpW, dir.normalize());
                mirrorGroup.add(strut);
            });
            const secHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.0096, 0.0088, 0.0038, 12), darkCarbon);
            secHousing.rotation.x = Math.PI * 0.5;
            secHousing.position.set(0, 0, 0.0702);
            mirrorGroup.add(secHousing);
            const secMirror = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.0024, 12), mirrorMat);
            secMirror.rotation.x = Math.PI * 0.5;
            secMirror.position.copy(secPos);
            mirrorGroup.add(secMirror);

            // 下方深灰航天器总线（组合 darkCarbon 主舱、titanium 仪控侧板与尾向小光伏板）
            const jBus = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.050), darkCarbon);
            jBus.position.y = -0.046;
            const jBusCap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.005, 0.044), titanium);
            jBusCap.position.y = -0.036;
            const jBusFlange = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.008, 0.018), titanium);
            jBusFlange.position.set(0, -0.048, 0.010);
            const jAftSolar = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0022, 0.032), panelBlue);
            jAftSolar.position.set(0, -0.046, -0.042);
            const jSolarArm = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.012), darkCarbon);
            jSolarArm.position.set(0, -0.046, -0.028);
            jwst.add(mirrorGroup, jBus, jBusCap, jBusFlange, jSolarArm, jAftSolar);
            enforceProbeNoEnv(jwst);
            attachGlbModel(THREE, jwst, './assets/models/jwst.glb', 0.236, null);
            scene.add(jwst);
            deepSpaceProbes.jwst = jwst;

            // 3. 鹊桥二号 (queqiao2): +Z 为 4.2m 淡金网状伞形抛物面天线朝向月球/地球
            const queqiao2 = new THREE.Group();
            // 组合 goldMli 主体舱 + titaniumHull 前置仪控舱 + 后部推力器环与角肋
            const qBus = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.024), goldFoil);
            qBus.position.z = -0.002;
            const qDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0175, 0.009, 8), titanium);
            qDeck.rotation.x = Math.PI * 0.5;
            qDeck.position.z = 0.0125;
            const qAftNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.008, 0.007, 10), darkCarbon);
            qAftNozzle.rotation.x = Math.PI * 0.5;
            qAftNozzle.position.z = -0.017;
            [-1, 1].forEach(sx => {
                [-1, 1].forEach(sy => {
                    const qRib = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0026, 0.025), darkCarbon);
                    qRib.position.set(sx * 0.012, sy * 0.011, -0.002);
                    queqiao2.add(qRib);
                });
            });

            // 淡金网状伞面 + 辐射金属筋条 + 背面支撑环 + 同心骨架环 + 中央三脚架馈源
            const qDishMat = PROBE_MATS.goldMli.clone();
            qDishMat.color.setHex(0xdfd0a0);
            qDishMat.roughness = 0.52;
            qDishMat.metalness = 0.34;
            qDishMat.transparent = true;
            qDishMat.opacity = 0.84;
            qDishMat.envMap = null;
            qDishMat.envMapIntensity = 0;
            const qDishPts = [];
            for (let di = 0; di <= 8; di++) {
                const t = di / 8;
                qDishPts.push(new THREE.Vector2(t * 0.039, t * t * 0.016));
            }
            const qDish = new THREE.Mesh(new THREE.LatheGeometry(qDishPts, 24), qDishMat);
            qDish.rotation.x = Math.PI * 0.5;
            qDish.position.z = 0.0185;
            const qDishRing = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.0012, 6, 24), titanium);
            qDishRing.position.z = 0.0345;
            const qMidRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0009, 6, 20), titanium);
            qMidRing.position.z = 0.0256;
            const qInnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0008, 6, 16), titanium);
            qInnerRing.position.z = 0.0203;
            const qBackRing = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0016, 6, 16), darkCarbon);
            qBackRing.position.z = 0.018;
            const _qUp = new THREE.Vector3(0, 1, 0);
            for (let ri = 0; ri < 12; ri++) {
                const ang = (ri * Math.PI * 2) / 12;
                const p0 = new THREE.Vector3(Math.cos(ang) * 0.005, Math.sin(ang) * 0.005, 0.0188);
                const p1 = new THREE.Vector3(Math.cos(ang) * 0.039, Math.sin(ang) * 0.039, 0.0345);
                const dir = new THREE.Vector3().subVectors(p1, p0);
                const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.00085, 0.00085, dir.length(), 4), titanium);
                rib.position.copy(p0).addScaledVector(dir, 0.5);
                rib.quaternion.setFromUnitVectors(_qUp, dir.normalize());
                queqiao2.add(rib);
            }
            const qFeedTip = new THREE.Vector3(0, 0, 0.047);
            for (let ti = 0; ti < 3; ti++) {
                const ang = ti * (Math.PI * 2 / 3);
                const anchor = new THREE.Vector3(Math.cos(ang) * 0.028, Math.sin(ang) * 0.028, 0.027);
                const dir = new THREE.Vector3().subVectors(qFeedTip, anchor);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0010, 0.0010, dir.length(), 5), darkCarbon);
                strut.position.copy(anchor).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_qUp, dir.normalize());
                queqiao2.add(strut);
            }
            const qFeedCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0040, 0.0055, 10), dishWhite);
            qFeedCap.rotation.x = Math.PI * 0.5;
            qFeedCap.position.z = 0.0475;

            // 双翼光伏板 + 独立金属铰链臂与外框
            [-1, 1].forEach(sx => {
                const qHinge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0042, 0.007), darkCarbon);
                qHinge.position.set(sx * 0.017, 0, -0.002);
                const qFrame = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.0026, 0.0215), darkCarbon);
                qFrame.position.set(sx * 0.056, 0, -0.002);
                const qCells = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.0030, 0.018), panelBlue);
                qCells.position.set(sx * 0.056, 0, -0.002);
                queqiao2.add(qHinge, qFrame, qCells);
            });
            queqiao2.add(qBus, qDeck, qAftNozzle, qDish, qDishRing, qMidRing, qInnerRing, qBackRing, qFeedCap);
            enforceProbeNoEnv(queqiao2);
            scene.add(queqiao2);
            deepSpaceProbes.queqiao2 = queqiao2;

            // 4. 天问一号 (tianwen1): 金箔/钛合金组合八边形环绕器 + 抛物面高增益天线 + 双翼铰链光伏板
            const tianwen1 = new THREE.Group();
            const tBus = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.023, 0.020, 8), goldFoil);
            tBus.position.y = -0.002;
            const tDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0245, 0.011, 8), PROBE_MATS.titaniumHull);
            tDeck.position.y = 0.012;
            const tCapPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.0195, 0.0205, 0.0018, 8), PROBE_MATS.titaniumHull);
            tCapPlate.position.y = 0.0182;
            const tCapSeamRing = new THREE.Mesh(new THREE.TorusGeometry(0.0135, 0.00055, 6, 16), darkCarbon);
            tCapSeamRing.rotation.x = Math.PI * 0.5;
            tCapSeamRing.position.y = 0.0192;
            const tCapHub = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0058, 0.0020, 8), PROBE_MATS.titaniumHull);
            tCapHub.position.y = 0.0198;
            tianwen1.add(tCapPlate, tCapSeamRing, tCapHub);
            for (let si = 0; si < 4; si++) {
                const seamBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.0008, 0.0008), darkCarbon);
                seamBar.position.y = 0.0192;
                seamBar.rotation.y = si * (Math.PI / 4);
                tianwen1.add(seamBar);
            }
            const tMidRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0256, 0.0256, 0.003, 8), darkCarbon);
            tMidRing.position.y = 0.007;
            const tNozzleRing = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.0045, 8), darkCarbon);
            tNozzleRing.position.y = -0.0135;
            const tNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0105, 0.012, 12), darkCarbon);
            tNozzle.position.y = -0.021;

            // 沿垂直于帆板展开轴(X)的 90° 侧向(+Z)独立支臂抛物面高增益天线，与两翼帆板留出清晰安全间距
            const tDishGroup = new THREE.Group();
            tDishGroup.position.set(0.0, 0.016, 0.036);
            tDishGroup.rotation.x = Math.PI * 0.5;
            const tDishPts = [];
            for (let di = 0; di <= 8; di++) {
                const t = di / 8;
                tDishPts.push(new THREE.Vector2(t * 0.023, t * t * 0.0082));
            }
            const tDish = new THREE.Mesh(new THREE.LatheGeometry(tDishPts, 20), dishWhite);
            const tDishRing = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0012, 6, 20), PROBE_MATS.titaniumHull);
            tDishRing.rotation.x = Math.PI * 0.5;
            tDishRing.position.y = 0.0082;
            const tBackRing = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0016, 6, 16), darkCarbon);
            tBackRing.rotation.x = Math.PI * 0.5;
            tBackRing.position.y = -0.0015;
            const tDishMount = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0040, 0.016, 6), darkCarbon);
            tDishMount.position.y = -0.0085;
            const _tUp = new THREE.Vector3(0, 1, 0);
            for (let ri = 0; ri < 8; ri++) {
                const ang = (ri * Math.PI * 2) / 8;
                const p0 = new THREE.Vector3(Math.cos(ang) * 0.004, 0.0005, Math.sin(ang) * 0.004);
                const p1 = new THREE.Vector3(Math.cos(ang) * 0.023, 0.0082, Math.sin(ang) * 0.023);
                const dir = new THREE.Vector3().subVectors(p1, p0);
                const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, dir.length(), 4), PROBE_MATS.titaniumHull);
                rib.position.copy(p0).addScaledVector(dir, 0.5);
                rib.quaternion.setFromUnitVectors(_tUp, dir.normalize());
                tDishGroup.add(rib);
            }
            const tFeedTip = new THREE.Vector3(0, 0.0185, 0);
            for (let ti = 0; ti < 3; ti++) {
                const ang = ti * (Math.PI * 2 / 3);
                const anchor = new THREE.Vector3(Math.cos(ang) * 0.0175, 0.0048, Math.sin(ang) * 0.0175);
                const dir = new THREE.Vector3().subVectors(tFeedTip, anchor);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.00095, 0.00095, dir.length(), 5), darkCarbon);
                strut.position.copy(anchor).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_tUp, dir.normalize());
                tDishGroup.add(strut);
            }
            const tFeedCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0028, 0.0042, 8), darkCarbon);
            tFeedCap.position.y = 0.019;
            tDishGroup.add(tDish, tDishRing, tBackRing, tDishMount, tFeedCap);

            // 双翼光伏板 + 独立金属铰链臂与外框
            [-1, 1].forEach(sx => {
                const tHinge = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0044, 0.008), darkCarbon);
                tHinge.position.set(sx * 0.028, -0.004, 0);
                const tHingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.012, 6), titanium);
                tHingePin.rotation.x = Math.PI * 0.5;
                tHingePin.position.set(sx * 0.035, -0.004, 0);
                const tFrame = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.0028, 0.024), darkCarbon);
                tFrame.position.set(sx * 0.071, -0.004, 0);
                const tCells = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.0032, 0.0205), panelBlue);
                tCells.position.set(sx * 0.071, -0.004, 0);
                const tDiv = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0036, 0.024), titanium);
                tDiv.position.set(sx * 0.071, -0.004, 0);
                tianwen1.add(tHinge, tHingePin, tFrame, tCells, tDiv);
            });
            tianwen1.add(tBus, tDeck, tMidRing, tNozzleRing, tNozzle, tDishGroup);
            enforceProbeNoEnv(tianwen1);
            scene.add(tianwen1);
            deepSpaceProbes.tianwen1 = tianwen1;

            // 5. 朱诺号 (juno): 120° 三叶巨型风车太阳能翼 + 金箔/钛合金组合六边形舱 + 光滑浅碟抛物面天线
            const juno = new THREE.Group();
            const junoDishMat = makeProbeMat({
                color: 0xcfd4dc,
                roughness: 0.45,
                metalness: 0.15,
                side: THREE.DoubleSide
            });
            const junoDeckMat = PROBE_MATS.titaniumHull.clone();
            junoDeckMat.color.setHex(0xa8b0bc);
            junoDeckMat.roughness = 0.56;
            junoDeckMat.metalness = 0.40;
            junoDeckMat.envMap = null;
            junoDeckMat.envMapIntensity = 0;
            const junoWingBackMat = makeProbeMat({
                color: 0x565d68,
                roughness: 0.68,
                metalness: 0.25
            });
            const junoWingMats = [darkCarbon, darkCarbon, panelBlue, junoWingBackMat, darkCarbon, darkCarbon];

            const junoBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.0265, 0.022, 6), goldFoil);
            junoBody.position.y = -0.002;
            const junoTopDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.0295, 0.009, 6), junoDeckMat);
            junoTopDeck.position.y = 0.0115;
            const junoBaseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.0255, 0.005, 6), darkCarbon);
            junoBaseRing.position.y = -0.0145;
            for (let ri = 0; ri < 6; ri++) {
                const ang = (ri * Math.PI) / 3;
                const rib = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.023, 0.0032), darkCarbon);
                rib.position.set(Math.cos(ang) * 0.0272, -0.001, Math.sin(ang) * 0.0272);
                rib.rotation.y = -ang;
                juno.add(rib);
            }

            // 顶置光滑浅抛物面高增益天线（无 bumpMap） + 极细辐射筋条 + 中央细三脚架馈源杆
            const junoDishPts = [];
            for (let di = 0; di <= 8; di++) {
                const t = di / 8;
                junoDishPts.push(new THREE.Vector2(t * 0.026, t * t * 0.0085));
            }
            const junoDish = new THREE.Mesh(new THREE.LatheGeometry(junoDishPts, 24), junoDishMat);
            junoDish.position.y = 0.0165;
            const junoDishRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0010, 6, 24), junoDeckMat);
            junoDishRing.rotation.x = Math.PI * 0.5;
            junoDishRing.position.y = 0.025;
            const _jUp = new THREE.Vector3(0, 1, 0);
            for (let rj = 0; rj < 6; rj++) {
                const ang = (rj * Math.PI * 2) / 6;
                const p0 = new THREE.Vector3(Math.cos(ang) * 0.0045, 0.0170, Math.sin(ang) * 0.0045);
                const p1 = new THREE.Vector3(Math.cos(ang) * 0.0258, 0.0249, Math.sin(ang) * 0.0258);
                const dir = new THREE.Vector3().subVectors(p1, p0);
                const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.00042, 0.00042, dir.length(), 4), junoDeckMat);
                rib.position.copy(p0).addScaledVector(dir, 0.5);
                rib.quaternion.setFromUnitVectors(_jUp, dir.normalize());
                juno.add(rib);
            }
            const junoFeedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.0040, 0.0050, 0.0045, 8), darkCarbon);
            junoFeedBase.position.y = 0.0185;
            const junoFeed = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0022, 0.0075, 8), junoDeckMat);
            junoFeed.position.y = 0.0345;
            const junoFeedCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0022, 0.0024, 8), darkCarbon);
            junoFeedCap.position.y = 0.0385;
            const jFeedTip = new THREE.Vector3(0, 0.034, 0);
            for (let ti = 0; ti < 3; ti++) {
                const ang = ti * (Math.PI * 2 / 3);
                const anchor = new THREE.Vector3(Math.cos(ang) * 0.021, 0.0225, Math.sin(ang) * 0.021);
                const dir = new THREE.Vector3().subVectors(jFeedTip, anchor);
                const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.00075, 0.00075, dir.length(), 5), darkCarbon);
                strut.position.copy(anchor).addScaledVector(dir, 0.5);
                strut.quaternion.setFromUnitVectors(_jUp, dir.normalize());
                juno.add(strut);
            }

            // 3 片 120° 帆板 + 独立深灰金属铰链连接臂 + 分段边框（正面深藏青光伏格，背面暗银灰）
            const segCount = 3;
            const segLen = 0.035;
            const segGap = 0.0032;
            const wingWidth = 0.028;
            const innerStart = 0.039;
            for (let wi = 0; wi < 3; wi++) {
                const armPivot = new THREE.Group();
                armPivot.rotation.y = wi * (Math.PI * 2 / 3);

                // 机身侧独立深灰金属铰链座 + 双分叉连接臂
                const mountHub = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.0075, 0.016), darkCarbon);
                mountHub.position.set(0.027, 0.001, 0);
                armPivot.add(mountHub);
                [-1, 1].forEach(sz => {
                    const forkArm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0032, 0.0034), darkCarbon);
                    forkArm.position.set(0.034, 0.001, sz * 0.0078);
                    armPivot.add(forkArm);
                });
                const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.022, 6), junoDeckMat);
                hingePin.rotation.x = Math.PI * 0.5;
                hingePin.position.set(0.0385, 0.001, 0);
                armPivot.add(hingePin);

                // 分段光伏帆板与外框
                for (let si = 0; si < segCount; si++) {
                    const cx = innerStart + si * (segLen + segGap) + segLen * 0.5;
                    const cellPanel = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.0026, wingWidth - 0.004), junoWingMats);
                    cellPanel.position.set(cx, 0.001, 0);
                    armPivot.add(cellPanel);

                    // 前后两侧金属纵梁边框
                    [-1, 1].forEach(sz => {
                        const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.0016, 0.0038, 0.0024), darkCarbon);
                        rail.position.set(cx, 0.001, sz * (wingWidth * 0.5 - 0.001));
                        armPivot.add(rail);
                    });

                    // 分段横梁边框与段间铰链节
                    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.0038, wingWidth), darkCarbon);
                    leftBar.position.set(cx - segLen * 0.5, 0.001, 0);
                    const rightBar = leftBar.clone();
                    rightBar.position.x = cx + segLen * 0.5;
                    armPivot.add(leftBar, rightBar);

                    if (si < segCount - 1) {
                        const gapX = cx + segLen * 0.5 + segGap * 0.5;
                        [-0.009, 0.009].forEach(kz => {
                            const knuckle = new THREE.Mesh(new THREE.BoxGeometry(segGap + 0.001, 0.0042, 0.0036), junoDeckMat);
                            knuckle.position.set(gapX, 0.001, kz);
                            armPivot.add(knuckle);
                        });
                    }
                }
                juno.add(armPivot);
            }
            juno.add(junoBody, junoTopDeck, junoBaseRing, junoDish, junoDishRing, junoFeedBase, junoFeed, junoFeedCap);
            enforceProbeNoEnv(juno);
            attachGlbModel(THREE, juno, './assets/models/juno.glb', 0.300, null);
            scene.add(juno);
            deepSpaceProbes.juno = juno;
        }

        const _tmpProbeSunPos = new THREE.Vector3();
        const _tmpProbeEarthPos = new THREE.Vector3();
        const _tmpProbeMoonPos = new THREE.Vector3();
        const _tmpProbeDir = new THREE.Vector3();
        const PROBE_BASE_SPANS = {
            parker: 0.174,
            jwst: 0.236,
            queqiao2: 0.180,
            tianwen1: 0.214,
            juno: 0.300
        };
        const MAX_PARENT_RADIUS_RATIO = 0.12;

        function applyProbeScaleAndVis(id, probe, parentRadius, camera, lockedId, visFactor) {
            if (!probe || !(parentRadius > 0)) return;
            const baseSpan = PROBE_BASE_SPANS[id] || 0.20;
            const maxAllowedWorld = parentRadius * MAX_PARENT_RADIUS_RATIO;
            const s = maxAllowedWorld / baseSpan;
            probe.scale.setScalar(s);

            if (lockedId === id) {
                probe.visible = true;
                return;
            }
            if (!camera || !camera.position) {
                probe.visible = false;
                return;
            }
            const dist = camera.position.distanceTo(probe.position);
            probe.visible = dist <= parentRadius * (visFactor || 4.8);
        }

        function updateDeepSpaceProbes(simDays, camera, lockedId) {
            if (!deepSpaceProbes.parker || !bodies.sun || !bodies.earth) return;
            bodies.sun.group.getWorldPosition(_tmpProbeSunPos);
            bodies.earth.group.getWorldPosition(_tmpProbeEarthPos);

            // 1. 帕克：太阳外围大偏心率近日点轨道，防热罩 (+Z) 朝向太阳中心
            const pAng = 0.55 + simDays * 0.16;
            const pA = bodies.sun.radius * 3.1;
            const pE = 0.44;
            const pR = (pA * (1 - pE * pE)) / (1 + pE * Math.cos(pAng));
            deepSpaceProbes.parker.position.set(
                _tmpProbeSunPos.x + Math.cos(pAng) * pR,
                _tmpProbeSunPos.y + Math.sin(pAng) * pR * 0.12,
                _tmpProbeSunPos.z + Math.sin(pAng) * pR
            );
            deepSpaceProbes.parker.lookAt(_tmpProbeSunPos);
            applyProbeScaleAndVis('parker', deepSpaceProbes.parker, bodies.sun.radius, camera, lockedId, 3.6);
            deepSpaceProbes.parker.updateMatrixWorld(true);

            // 2. 韦布：日地 L2 点（地球背向太阳一侧外延处），遮阳罩底面 (-Y) 朝向太阳
            _tmpProbeDir.copy(_tmpProbeEarthPos).sub(_tmpProbeSunPos).normalize();
            const l2Dist = bodies.earth.radius * 4.4;
            const haloAng = simDays * 0.08;
            const l2Side = new THREE.Vector3(-_tmpProbeDir.z, 0, _tmpProbeDir.x).normalize();
            deepSpaceProbes.jwst.position.copy(_tmpProbeEarthPos)
                .addScaledVector(_tmpProbeDir, l2Dist)
                .addScaledVector(l2Side, Math.cos(haloAng) * bodies.earth.radius * 0.35);
            deepSpaceProbes.jwst.position.y += Math.sin(haloAng) * bodies.earth.radius * 0.25;
            // 使局部 -Y 指向太阳
            deepSpaceProbes.jwst.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _tmpProbeDir);
            applyProbeScaleAndVis('jwst', deepSpaceProbes.jwst, bodies.earth.radius, camera, lockedId, 4.5);
            deepSpaceProbes.jwst.updateMatrixWorld(true);

            // 3. 鹊桥二号：月球高倾角大椭圆冻结轨，大抛物面天线 (+Z) 朝向地球方向
            if (bodies.earth.moon) {
                bodies.earth.moon.getWorldPosition(_tmpProbeMoonPos);
                const moonRad = bodies.earth.radius * 0.26;
                const qAng = 1.1 + simDays * 0.42;
                const qA = moonRad * 2.85;
                const qE = 0.38;
                const qR = (qA * (1 - qE * qE)) / (1 + qE * Math.cos(qAng));
                const incl = THREE.MathUtils.degToRad(68);
                deepSpaceProbes.queqiao2.position.set(
                    _tmpProbeMoonPos.x + Math.cos(qAng) * qR,
                    _tmpProbeMoonPos.y + Math.sin(qAng) * qR * Math.sin(incl),
                    _tmpProbeMoonPos.z + Math.sin(qAng) * qR * Math.cos(incl)
                );
                deepSpaceProbes.queqiao2.lookAt(_tmpProbeEarthPos);
                applyProbeScaleAndVis('queqiao2', deepSpaceProbes.queqiao2, moonRad, camera, lockedId, 5.5);
                deepSpaceProbes.queqiao2.updateMatrixWorld(true);
            }

            // 4. 天问一号：火星近火极地椭圆轨道
            if (bodies.mars) {
                const mp = bodies.mars.group.position;
                const tAng = 0.8 + simDays * 0.35;
                const tA = bodies.mars.radius * 2.05;
                const tE = 0.28;
                const tR = (tA * (1 - tE * tE)) / (1 + tE * Math.cos(tAng));
                deepSpaceProbes.tianwen1.position.set(
                    mp.x + Math.cos(tAng) * tR * 0.16,
                    mp.y + Math.sin(tAng) * tR,
                    mp.z + Math.cos(tAng) * tR * 0.98
                );
                deepSpaceProbes.tianwen1.lookAt(mp);
                applyProbeScaleAndVis('tianwen1', deepSpaceProbes.tianwen1, bodies.mars.radius, camera, lockedId, 4.8);
                deepSpaceProbes.tianwen1.updateMatrixWorld(true);
            }

            // 5. 朱诺号：木星高倾角极地大椭圆轨道
            if (bodies.jupiter) {
                const jp = bodies.jupiter.group.position;
                const jAng = 0.35 + simDays * 0.18;
                const jA = bodies.jupiter.radius * 2.5;
                const jE = 0.42;
                const jR = (jA * (1 - jE * jE)) / (1 + jE * Math.cos(jAng));
                deepSpaceProbes.juno.position.set(
                    jp.x + Math.cos(jAng) * jR * 0.22,
                    jp.y + Math.sin(jAng) * jR,
                    jp.z + Math.cos(jAng) * jR * 0.97
                );
                deepSpaceProbes.juno.lookAt(jp);
                deepSpaceProbes.juno.rotateX(Math.PI * 0.5);
                applyProbeScaleAndVis('juno', deepSpaceProbes.juno, bodies.jupiter.radius, camera, lockedId, 4.8);
                deepSpaceProbes.juno.updateMatrixWorld(true);
            }
        }
            createDeepSpaceProbes();
            function updateISS(state, elapsed, camera) {
// 更新国际空间站 (ISS) 与近地卫星群：51.6° 轨道 + 对地姿态(Nadir Pointing) + 帆板缓慢追日 + 暂停同步静止
            const eo = bodies.earth.orbiters;
            const issAng = 0.85 + state.simDays * 0.95 + (state.issAngleOffset || 0);
            const issCos = Math.cos(issAng), issSin = Math.sin(issAng);
            eo.iss.position.set(issCos * 1.18, 0, issSin * 1.18);
            // LVLH 局部正交基：+Y 天顶(背向地心)，-Y 对地(穹顶舱朝向地心)，+Z 速度前向，+X 桁架(垂直轨道面)
            _tmpIssY.set(issCos, 0, issSin);
            _tmpIssZ.set(-issSin, 0, issCos);
            _tmpIssX.crossVectors(_tmpIssY, _tmpIssZ);
            _tmpIssBasis.makeBasis(_tmpIssX, _tmpIssY, _tmpIssZ);
            eo.iss.quaternion.setFromRotationMatrix(_tmpIssBasis);

            // 距离分级显示：中远景隐藏 ISS 与近地小卫星，避免杂乱白块与天线干扰
            const nearEarth = !!(state.lockedId === 'iss' || (camera && camera.position && camera.position.distanceTo(bodies.earth.group.position) <= bodies.earth.radius * 4.2));
            eo.iss.visible = nearEarth;

            eo.satellites.forEach(s => {
                const a = s.def.phase + state.simDays * s.def.speed;
                s.sat.position.set(Math.cos(a) * s.def.dist, 0, Math.sin(a) * s.def.dist);
                s.sat.lookAt(bodies.earth.group.position);
                s.led.material.opacity = 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(elapsed * 2.4 + s.def.phase)), 2.0);
                s.sat.visible = nearEarth && state.lockedId !== 'iss';
            });

            // 先同步刷新地球与 ISS/卫星世界矩阵，彻底消除近景跟随抖动与深度滞后
            bodies.earth.group.updateMatrixWorld(true);
            }
            return {
                iss: bodies.earth.orbiters.iss,
                probes: deepSpaceProbes,
                probeMap,
                update(simDays, camera, lockedId) { updateDeepSpaceProbes(simDays, camera, lockedId); },
                updateISS
            };
        }
    };
})();
