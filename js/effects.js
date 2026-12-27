(function () {
    window.SOLAR_EFFECTS = {
        init(ctx) {
            const { THREE, scene, renderer, orthoCam, quadGeo, CONFIG, state, bodies, camera, document, window, PLANET_DATA, GLSL_NOISE, _tmpWorldPos,
                flyTo, stopDirectorMode, renderSolarMask, getOrbitPos,
                createSculptedAsteroidGeometry, createRockyAsteroidMaterial,
                createLogDepthShaderMaterial, rockyMaterials, getRockyMaterials } = ctx;
            let cometObj = null, cometOrbitLine = null;

            // 纯净宏观壁纸模式：基于真实开普勒/倾角/偏心率函数采样的渐变拖尾轨道（压低在 Bloom 阈值以下）
            const PURE_TRAIL_PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
            const PURE_TRAIL_SEGMENTS = 96;
            let pureTrailGroup = null;
            const pureTrailEntries = [];

            function ensurePureTrails() {
                if (pureTrailGroup) return pureTrailGroup;
                pureTrailGroup = new THREE.Group();
                pureTrailGroup.name = 'pureTrailOrbits';
                pureTrailGroup.visible = false;

                PURE_TRAIL_PLANETS.forEach((pid, idx) => {
                    const d = PLANET_DATA.find(p => p.id === pid);
                    if (!d) return;
                    const isInner = ['mercury', 'venus', 'earth', 'mars'].includes(pid);
                    // 历史相位跨度严格落在 240°–290°
                    const spanDeg = 240 + (idx % 3) * 25;
                    const positions = new Float32Array((PURE_TRAIL_SEGMENTS + 1) * 3);
                    const colors = new Float32Array((PURE_TRAIL_SEGMENTS + 1) * 3);
                    // 头部微亮淡金白 / 淡冰蓝，压低在 Bloom 阈值以下；尾部平滑归零
                    const headR = isInner ? 0.42 : 0.24;
                    const headG = isInner ? 0.34 : 0.35;
                    const headB = isInner ? 0.23 : 0.44;
                    for (let i = 0; i <= PURE_TRAIL_SEGMENTS; i++) {
                        const t = i / PURE_TRAIL_SEGMENTS;
                        const fade = Math.pow(t, 2.2);
                        colors[i * 3] = headR * fade;
                        colors[i * 3 + 1] = headG * fade;
                        colors[i * 3 + 2] = headB * fade;
                    }
                    const geo = new THREE.BufferGeometry();
                    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
                    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
                    const mat = new THREE.LineBasicMaterial({
                        vertexColors: true,
                        transparent: true,
                        opacity: 0.0,
                        blending: THREE.AdditiveBlending,
                        depthWrite: false,
                        depthTest: true,
                        toneMapped: true
                    });
                    const line = new THREE.Line(geo, mat);
                    line.frustumCulled = false;
                    line.renderOrder = 0;
                    pureTrailGroup.add(line);
                    pureTrailEntries.push({ d, spanDeg, positions, geo, mat, line });
                });

                scene.add(pureTrailGroup);
                return pureTrailGroup;
            }

            function setPureTrailsVisible(visible) {
                if (!pureTrailGroup) {
                    if (!visible) return;
                    ensurePureTrails();
                }
                pureTrailGroup.visible = !!visible;
                if (!visible) {
                    for (let i = 0; i < pureTrailEntries.length; i++) {
                        pureTrailEntries[i].mat.opacity = 0.0;
                    }
                }
            }

            function updatePureTrails(simDays, scaleBlend, visible, opacity) {
                if (!visible || typeof getOrbitPos !== 'function') {
                    if (pureTrailGroup && pureTrailGroup.visible) setPureTrailsVisible(false);
                    return;
                }
                ensurePureTrails();
                pureTrailGroup.visible = true;
                const alpha = THREE.MathUtils.clamp(opacity !== undefined ? opacity : 1.0, 0.0, 1.0);
                for (let eIdx = 0; eIdx < pureTrailEntries.length; eIdx++) {
                    const entry = pureTrailEntries[eIdx];
                    const d = entry.d;
                    const spanDays = (entry.spanDeg / 360.0) * d.periodDays;
                    const posArr = entry.positions;
                    for (let i = 0; i <= PURE_TRAIL_SEGMENTS; i++) {
                        const t = i / PURE_TRAIL_SEGMENTS;
                        const sampleDays = simDays - spanDays * (1.0 - t);
                        const p = getOrbitPos(d, sampleDays, scaleBlend);
                        posArr[i * 3] = p.x;
                        posArr[i * 3 + 1] = p.y;
                        posArr[i * 3 + 2] = p.z;
                    }
                    entry.geo.attributes.position.needsUpdate = true;
                    entry.mat.opacity = alpha;
                }
            }
        function createSeasonsOverlay(tiltDeg) {
            const root = new THREE.Group();
            root.name = 'seasonsOverlayGroup';
            root.visible = false;

            const tiltRad = THREE.MathUtils.degToRad(tiltDeg !== undefined ? tiltDeg : 23.44);
            const eqTiltGroup = new THREE.Group();
            eqTiltGroup.rotation.z = tiltRad;
            root.add(eqTiltGroup);

            // 1. 地轴线（穿过南北极，匹配 23.44° 倾角，微光克制不触发 Bloom）
            const axisGeom = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, -1.68, 0),
                new THREE.Vector3(0, 1.68, 0)
            ]);
            const axisMat = new THREE.LineBasicMaterial({
                color: 0x9ad8ff, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: true
            });
            const axisLine = new THREE.Line(axisGeom, axisMat);
            axisLine.renderOrder = 2;
            eqTiltGroup.add(axisLine);

            // 辅助圆环生成
            function makeRefRing(radius, segments, color, opacity) {
                const pts = [];
                for (let i = 0; i < segments; i++) {
                    const a = (i / segments) * Math.PI * 2;
                    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
                }
                const g = new THREE.BufferGeometry().setFromPoints(pts);
                const m = new THREE.LineBasicMaterial({
                    color, transparent: true, opacity, depthWrite: false, toneMapped: true
                });
                const loop = new THREE.LineLoop(g, m);
                loop.renderOrder = 1;
                return loop;
            }

            // 2. 双参考圆环：赤道面（淡青蓝）与黄道面（淡暖金）
            const ringRadius = 1.36;
            const equatorialRing = makeRefRing(ringRadius, 128, 0x7fd4f0, 0.42);
            eqTiltGroup.add(equatorialRing);

            const eclipticRing = makeRefRing(ringRadius, 128, 0xe6c87a, 0.42);
            root.add(eclipticRing);

            // 3. 两平面间的 23.44° 夹角小弧线
            const arcPts = [];
            const arcSegs = 28;
            const arcR = ringRadius;
            for (let i = 0; i <= arcSegs; i++) {
                const t = (i / arcSegs) * tiltRad;
                arcPts.push(new THREE.Vector3(Math.cos(t) * arcR, Math.sin(t) * arcR, 0));
            }
            const arcGeom = new THREE.BufferGeometry().setFromPoints(arcPts);
            const arcMat = new THREE.LineBasicMaterial({
                color: 0xd8f1ff, transparent: true, opacity: 0.78, depthWrite: false, toneMapped: true
            });
            const obliquityArc = new THREE.Line(arcGeom, arcMat);
            obliquityArc.renderOrder = 2;
            root.add(obliquityArc);

            // 4. 太阳直射光线与直射点（暖金色微光，随历元在南北回归线间移动）
            const rayGeom = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(2.45, 0, 0),
                new THREE.Vector3(1.006, 0, 0)
            ]);
            const rayMat = new THREE.LineBasicMaterial({
                color: 0xf0c975, transparent: true, opacity: 0.68, depthWrite: false, toneMapped: true
            });
            const subsolarLine = new THREE.Line(rayGeom, rayMat);
            subsolarLine.renderOrder = 3;
            root.add(subsolarLine);

            const dotGeom = new THREE.SphereGeometry(0.028, 16, 16);
            const dotMat = new THREE.MeshBasicMaterial({
                color: 0xf4cf76, transparent: true, opacity: 0.88, depthWrite: false, toneMapped: true
            });
            const subsolarDot = new THREE.Mesh(dotGeom, dotMat);
            subsolarDot.renderOrder = 4;
            root.add(subsolarDot);

            const sunLocal = new THREE.Vector3();
            function makePoleLabelSprite(text, colorHex) {
                const canvas = document.createElement('canvas');
                canvas.width = 64;
                canvas.height = 64;
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, 64, 64);
                ctx.font = '600 32px ui-monospace, SFMono-Regular, Menlo, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = colorHex;
                ctx.fillText(text, 32, 33);
                const tex = new THREE.CanvasTexture(canvas);
                tex.needsUpdate = true;
                const mat = new THREE.SpriteMaterial({
                    map: tex, transparent: true, opacity: 0.82, depthWrite: false, toneMapped: true
                });
                const sp = new THREE.Sprite(mat);
                sp.scale.set(0.24, 0.24, 1);
                sp.renderOrder = 5;
                return sp;
            }
            const northPoleLabel = makePoleLabelSprite('N', '#b8e4ff');
            northPoleLabel.position.set(0, 1.84, 0);
            eqTiltGroup.add(northPoleLabel);
            const southPoleLabel = makePoleLabelSprite('S', '#9ec5e6');
            southPoleLabel.position.set(0, -1.84, 0);
            eqTiltGroup.add(southPoleLabel);

            function updateSubsolar(sunWorldPos, earthGroup) {
                sunLocal.copy(sunWorldPos);
                earthGroup.worldToLocal(sunLocal);
                const len = sunLocal.length();
                if (len > 1e-5) {
                    sunLocal.divideScalar(len);
                    const posAttr = rayGeom.attributes.position;
                    posAttr.setXYZ(0, sunLocal.x * 2.45, sunLocal.y * 2.45, sunLocal.z * 2.45);
                    posAttr.setXYZ(1, sunLocal.x * 1.006, sunLocal.y * 1.006, sunLocal.z * 1.006);
                    posAttr.needsUpdate = true;
                    subsolarDot.position.set(sunLocal.x * 1.006, sunLocal.y * 1.006, sunLocal.z * 1.006);
                }
            }

            return { root, axisLine, equatorialRing, eclipticRing, obliquityArc, subsolarLine, subsolarDot, northPoleLabel, southPoleLabel, updateSubsolar };
        }
        // 构建国际空间站 (ISS) 与近地卫星群（纯程序化精密拼装，零穿模）
        function createComet() {
            const group = new THREE.Group();

            // 1. 不规则暗岩冰彗核（双瓣 67P 风格高精断裂雕刻 + 真空冰岩微法线材质）
            const nucGeo = createSculptedAsteroidGeometry(909, 3, [1.52, 0.82, 0.86], 10);
            const np = nucGeo.attributes.position;
            for (let i = 0; i < np.count; i++) {
                const vx = np.getX(i), vy = np.getY(i), vz = np.getZ(i);
                const pinch = 1.0 - 0.36 * Math.exp(-vx * vx * 3.8);
                np.setXYZ(i, vx * 0.082, vy * 0.082 * pinch, vz * 0.082 * pinch);
            }
            nucGeo.computeVertexNormals();
            const nucMat = createRockyAsteroidMaterial(false, true);
            nucMat.envMap = null;
            nucMat.envMapIntensity = 0;
            (getRockyMaterials ? getRockyMaterials() : rockyMaterials).push(nucMat);
            const nucleus = new THREE.Mesh(nucGeo, nucMat);
            group.add(nucleus);

            // 异步加载真实双叶彗核 GLB（仅替换彗核本体，严密居中包裹在彗发中心，保留双彗尾与彗发）
            if (typeof THREE.GLTFLoader === 'function') {
                nucGeo.computeBoundingBox();
                const origSize = nucGeo.boundingBox
                    ? nucGeo.boundingBox.getSize(new THREE.Vector3())
                    : new THREE.Vector3(0.25, 0.14, 0.14);
                const targetMaxDim = Math.max(origSize.x, origSize.y, origSize.z) || 0.25;

                const cometLoader = new THREE.GLTFLoader();
                cometLoader.load(
                    './assets/models/halley_nucleus.glb',
                    (gltf) => {
                        const model = gltf && gltf.scene;
                        if (!model) return;
                        const box = new THREE.Box3().setFromObject(model);
                        const size = box.getSize(new THREE.Vector3());
                        const center = box.getCenter(new THREE.Vector3());
                        const maxDim = Math.max(size.x, size.y, size.z) || 1;
                        const scale = targetMaxDim / maxDim;

                        const wrapper = new THREE.Group();
                        model.position.sub(center);
                        wrapper.scale.setScalar(scale);
                        wrapper.add(model);

                        model.traverse((child) => {
                            if (!child.isMesh || !child.material) return;
                            const mats = Array.isArray(child.material) ? child.material : [child.material];
                            mats.forEach((m) => {
                                if (!m) return;
                                if (m.map) {
                                    m.map.encoding = THREE.sRGBEncoding;
                                    m.map.needsUpdate = true;
                                }
                                m.envMap = null;
                                m.envMapIntensity = 0;
                                if ('metalness' in m) m.metalness = 0.0;
                                if ('roughness' in m) m.roughness = 0.92;
                                if (m.color) m.color.set(0x4a4e54);
                                m.needsUpdate = true;
                            });
                        });

                        nucleus.add(wrapper);
                        nucMat.visible = false;
                    },
                    undefined,
                    () => { /* 加载失败静默保留原程序化彗核 */ }
                );
            }

            // 2. 实心体积感淡青白彗发 Billboard（严格压低峰值在 Bloom 阈值以下，避免刺眼白球）
            const comaMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: true,
                uniforms: { uTime: { value: 0 }, uActivity: { value: 0.75 } },
                vertexShader: [
                    'varying vec2 vUv;',
                    'void main(){',
                    '    vUv = uv * 2.0 - 1.0;',
                    '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'precision highp float;',
                    'varying vec2 vUv;',
                    'uniform float uTime;',
                    'uniform float uActivity;',
                    GLSL_NOISE,
                    'void main(){',
                    '    float r = length(vUv);',
                    '    if (r > 1.0) discard;',
                    '    float ang = atan(vUv.y, vUv.x);',
                    '    float core  = exp(-r * 9.5) * 0.62;',
                    '    float inner = exp(-r * 3.8) * 0.34;',
                    '    float halo  = exp(-r * 2.2) * smoothstep(1.0, 0.20, r) * 0.16;',
                    '    float jets  = 0.86 + 0.18 * fbm(vec3(cos(ang) * 2.2, sin(ang) * 2.2, r * 3.0 - uTime * 1.4));',
                    '    vec3 col = vec3(0.86, 0.94, 0.96) * core',
                    '             + vec3(0.56, 0.82, 0.92) * inner * jets',
                    '             + vec3(0.38, 0.66, 0.82) * halo * jets;',
                    '    gl_FragColor = vec4(clamp(col * uActivity, vec3(0.0), vec3(0.76)), 1.0);',
                    '}'
                ].join('\n')
            });
            const comaMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), comaMat);
            group.add(comaMesh);

            // 3. 实心交叉体积羽带 (Crossed 3-Plane Volumetric Plume) — 从任意角度看都是绵密实心彗尾，永不出现空心圆环！
            function makeVolumetricTail(len, baseWidth, tipWidth, colA, colB, curveAmp, isIon) {
                const holder = new THREE.Group();
                const segZ = 34;
                const mat = createLogDepthShaderMaterial({
                    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
                    uniforms: {
                        uTime: { value: 0 }, uIsIon: { value: isIon ? 1.0 : 0.0 },
                        uActivity: { value: 1.0 },
                        uColA: { value: new THREE.Color(colA) }, uColB: { value: new THREE.Color(colB) }
                    },
                    vertexShader: `
                        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
                        void main(){
                            vUv = uv;
                            vN = normalize(mat3(modelMatrix) * normal);
                            vec4 w = modelMatrix * vec4(position, 1.0);
                            vW = w.xyz;
                            gl_Position = projectionMatrix * viewMatrix * w;
                        }
                    `,
                    fragmentShader: `
                        precision highp float;
                        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
                        uniform float uTime; uniform float uIsIon; uniform float uActivity;
                        uniform vec3 uColA; uniform vec3 uColB;
                        ${GLSL_NOISE}
                        void main(){
                            float t = vUv.y;                      // 0 = 彗核处, 1 = 尾梢
                            float across = abs(vUv.x * 2.0 - 1.0); // 0 = 实心中心轴, 1 = 边缘

                            // 高斯实心横截面衰减：中心最亮最实，向两侧柔和羽化消融
                            float coreProfile = exp(-across * across * (uIsIon > 0.5 ? 5.2 : 3.6)) * smoothstep(1.0, 0.55, across);
                            float lenFade = pow(1.0 - t, uIsIon > 0.5 ? 1.45 : 1.75) * smoothstep(0.0, 0.04, t);

                            // 交叉平面视角柔化（当某一片接近侧视时自动渐隐，避免硬切折线）
                            float viewFacing = pow(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.65);

                            float flow;
                            if(uIsIon > 0.5){
                                // 太阳风驱动的高速细丝离子束流
                                float n = fbm(vec3(vUv.x * 6.5, t * 5.0 - uTime * 1.9, 1.4));
                                float strands = 0.55 + 0.65 * pow(n, 1.3);
                                flow = strands;
                            } else {
                                // 柔和绵密的散射暖金尘埃扇面
                                float n = fbm(vec3(vUv.x * 3.8, t * 3.2 - uTime * 0.35, 4.2));
                                flow = 0.68 + 0.42 * n;
                            }

                            vec3 col = mix(uColA, uColB, pow(t, 0.72));
                            float gain = (uIsIon > 0.5 ? 0.92 : 0.62) * uActivity;
                            float filament = 0.62 + 0.38 * sin(vUv.x * (uIsIon > 0.5 ? 118.0 : 74.0) + fbm(vec3(vUv.x * 9.0, t * 7.0, uTime * 0.15)) * 4.0);
                            float alpha = coreProfile * lenFade * flow * (0.28 + 0.72 * viewFacing) * gain * filament;
                            alpha *= (uIsIon > 0.5 ? 0.30 : 0.25);
                            gl_FragColor = vec4(clamp(col * alpha * 0.88, vec3(0.0), vec3(0.62)), clamp(alpha, 0.0, 0.60));
                        }
                    `
                });

                // 在 0° / 60° / 120° 三个角度布置弯曲体积带，保证360°视角完全实心立体
                for (let k = 0; k < 3; k++) {
                    const roll = (k / 3) * Math.PI;
                    const cosR = Math.cos(roll), sinR = Math.sin(roll);
                    const positions = new Float32Array((segZ + 1) * 2 * 3);
                    const uvs = new Float32Array((segZ + 1) * 2 * 2);
                    const indices = [];

                    for (let i = 0; i <= segZ; i++) {
                        const t = i / segZ;
                        const z = t * len;
                        const cx = Math.pow(t, 1.85) * curveAmp;
                        const halfW = (baseWidth + (tipWidth - baseWidth) * Math.pow(t, 0.78)) * 0.5;

                        const idx0 = i * 2, idx1 = i * 2 + 1;
                        positions[idx0 * 3]     = cx - halfW * cosR;
                        positions[idx0 * 3 + 1] = -halfW * sinR;
                        positions[idx0 * 3 + 2] = z;

                        positions[idx1 * 3]     = cx + halfW * cosR;
                        positions[idx1 * 3 + 1] = halfW * sinR;
                        positions[idx1 * 3 + 2] = z;

                        uvs[idx0 * 2] = 0; uvs[idx0 * 2 + 1] = t;
                        uvs[idx1 * 2] = 1; uvs[idx1 * 2 + 1] = t;

                        if (i < segZ) {
                            const a = idx0, b = idx1, c = idx0 + 2, d = idx1 + 2;
                            indices.push(a, b, c, b, d, c);
                        }
                    }
                    const geo = new THREE.BufferGeometry();
                    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
                    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
                    geo.setIndex(indices);
                    geo.computeVertexNormals();
                    const ribbon = new THREE.Mesh(geo, mat);
                    ribbon.frustumCulled = false;
                    holder.add(ribbon);
                }
                return { mesh: holder, mat };
            }

            const ionTail  = makeVolumetricTail(11.8, 0.22, 0.82, 0x8ad4ee, 0x2f6ba8, 0.0,  true);
            const dustTail = makeVolumetricTail(9.2,  0.32, 2.35, 0xeae4d6, 0x9c907f, 2.65, false);
            group.add(ionTail.mesh, dustTail.mesh);

            // 4. 实时喷发的彗星碎冰尘埃尾迹粒子流 (460 颗实心高斯分布后掠星尘，内部更密实)
            const pCount = 460;
            const pPos   = new Float32Array(pCount * 3);
            const pSeed  = new Float32Array(pCount * 3);
            for (let i = 0; i < pCount; i++) {
                pSeed[i * 3]     = Math.random();
                pSeed[i * 3 + 1] = Math.random() * Math.PI * 2.0;
                pSeed[i * 3 + 2] = Math.pow(Math.random(), 1.45); // 向中心轴聚集，填满内核
            }
            const pGeo = new THREE.BufferGeometry();
            pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
            pGeo.setAttribute('aSeed',    new THREE.BufferAttribute(pSeed, 3));
            const pMat = createLogDepthShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
                uniforms: { uTime: { value: 0 }, uActivity: { value: 1.0 }, uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) } },
                vertexShader: `
                    attribute vec3 aSeed;
                    uniform float uTime; uniform float uActivity; uniform float uDpr;
                    varying float vLife; varying float vKind;
                    void main(){
                        float t = fract(aSeed.x + uTime * (0.14 + 0.12 * (1.0 - aSeed.z * 0.5)));
                        vLife = t;
                        vKind = step(0.46, fract(aSeed.y * 3.17));
                        float len = mix(9.2, 11.4, vKind) * uActivity;
                        float spread = mix(0.95, 0.34, vKind) * pow(t, 0.82) * aSeed.z;
                        float curve  = mix(2.65, 0.0, vKind) * pow(t, 1.85);
                        vec3 lp = vec3(
                            cos(aSeed.y) * spread + curve,
                            sin(aSeed.y) * spread,
                            t * len
                        );
                        vec4 mv = modelViewMatrix * vec4(lp, 1.0);
                        gl_Position = projectionMatrix * mv;
                        gl_PointSize = clamp((1.0 - t * 0.65) * 2.8 * uDpr * (16.0 / max(2.0, -mv.z)), 0.8, 4.2);
                    }
                `,
                fragmentShader: `
                    precision highp float; varying float vLife; varying float vKind;
                    void main(){
                        float d = length(gl_PointCoord - 0.5);
                        if(d > 0.5) discard;
                        float a = pow(1.0 - d * 2.0, 2.0) * smoothstep(0.0, 0.06, vLife) * pow(1.0 - vLife, 1.35);
                        vec3 col = mix(vec3(1.0, 0.90, 0.72), vec3(0.56, 0.86, 1.0), vKind);
                        gl_FragColor = vec4(col * a * 0.88, 1.0);
                    }
                `
            });
            const tailParticles = new THREE.Points(pGeo, pMat);
            tailParticles.frustumCulled = false;
            group.add(tailParticles);

            // 5. 彗星高偏心率倾斜椭圆轨道虚线弧（随轨道线开关显示）
            const cPts = [];
            for (let i = 0; i <= 160; i++) {
                const ang = (i / 160) * Math.PI * 2.0;
                const a = 28.5, e = 0.66, inc = THREE.MathUtils.degToRad(21.5);
                const r = a * (1 - e * e) / (1 + e * Math.cos(ang));
                cPts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r * Math.sin(inc), Math.sin(ang) * r * Math.cos(inc)));
            }
            cometOrbitLine = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(cPts),
                new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.24 })
            );
            cometOrbitLine.visible = CONFIG.showOrbits;
            scene.add(cometOrbitLine);

            group.traverse(obj => {
                if (obj.isMesh || obj.isSprite || obj.isPoints) {
                    obj.frustumCulled = false;
                    obj.visible = true;
                }
            });
            scene.add(group);
            cometObj = {
                group, nucleus, comaMesh, comaMat, ionTail, dustTail, tailParticles, tailParticlesMat: pMat,
                pos: new THREE.Vector3(), vel: new THREE.Vector3(),
                meanAnomaly: 0.62
            };
        }

        // 开普勒高偏心率解算：近日点加速冲刺、远日点优雅滑行，肉眼清晰可见彗星动态掠日
        function getCometOrbitPosFromAngle(trueAnom, scaleMode) {
            const blend = typeof scaleMode === 'number' ? scaleMode : (scaleMode === 'true' ? 1.0 : 0.0);
            const a = THREE.MathUtils.lerp(28.5, 185.0, blend);
            const e = 0.66;
            const r = a * (1 - e * e) / (1 + e * Math.cos(trueAnom));
            const inc = THREE.MathUtils.degToRad(21.5);
            return new THREE.Vector3(Math.cos(trueAnom) * r, Math.sin(trueAnom) * r * Math.sin(inc), Math.sin(trueAnom) * r * Math.cos(inc));
        }

        function solveKeplerTrueAnomaly(M, e) {
            let E = M;
            for (let i = 0; i < 4; i++) E = E - (E - e * Math.sin(E) - M) / (1.0 - e * Math.cos(E));
            const sinV = Math.sqrt(1.0 - e * e) * Math.sin(E) / (1.0 - e * Math.cos(E));
            const cosV = (Math.cos(E) - e) / (1.0 - e * Math.cos(E));
            return Math.atan2(sinV, cosV);
        }

        const _cometMat4 = new THREE.Matrix4();
        const _cometX = new THREE.Vector3();
        const _cometY = new THREE.Vector3();
        const _cometZ = new THREE.Vector3();

        function updateComet(days, elapsed) {
            // 清晰可见的掠日周期移动速率（受 orbitSpeed 与 paused 控制）
            const M = cometObj.meanAnomaly + days * 0.038;
            const v0 = solveKeplerTrueAnomaly(M, 0.66);
            const v1 = solveKeplerTrueAnomaly(M + 0.015, 0.66);
            const blend = typeof state.scaleBlend === 'number' ? state.scaleBlend : (CONFIG.scaleMode === 'true' ? 1.0 : 0.0);
            const p0 = getCometOrbitPosFromAngle(v0, blend);
            const p1 = getCometOrbitPosFromAngle(v1, blend);

            cometObj.pos.copy(p0);
            cometObj.vel.copy(p1).sub(p0).normalize();
            cometObj.group.position.copy(p0);
            const animT = CONFIG.paused ? (cometObj._pausedAnimT !== undefined ? cometObj._pausedAnimT : elapsed) : elapsed;
            cometObj._pausedAnimT = animT;
            cometObj.nucleus.rotation.y = animT * 0.42;
            cometObj.nucleus.rotation.x = animT * 0.21;

            // 日心距离平滑调制彗尾活跃度：近日点更清晰、远日点渐暗，峰值严格克制在 Bloom 阈值以下
            const refDist = THREE.MathUtils.lerp(18.0, 95.0, blend);
            const solarDist = p0.length();
            const activity = Math.max(0.32, Math.min(1.05, refDist / Math.max(8.0, solarDist)));
            const tailScale = 0.62 + 0.48 * activity;

            // 构造物理基底：+Z 严格背离太阳 (anti-solar)，+X 指向彗星轨道后方 (-vel)
            _cometZ.copy(p0).normalize();
            _cometX.copy(cometObj.vel).negate();
            _cometX.addScaledVector(_cometZ, -_cometX.dot(_cometZ)).normalize();
            _cometY.crossVectors(_cometZ, _cometX).normalize();
            _cometMat4.makeBasis(_cometX, _cometY, _cometZ);

            cometObj.ionTail.mesh.quaternion.setFromRotationMatrix(_cometMat4);
            cometObj.dustTail.mesh.quaternion.setFromRotationMatrix(_cometMat4);
            cometObj.tailParticles.quaternion.setFromRotationMatrix(_cometMat4);

            cometObj.ionTail.mesh.scale.set(1, 1, tailScale);
            cometObj.dustTail.mesh.scale.set(1, 1, tailScale);
            cometObj.comaMesh.scale.setScalar(0.76 + 0.24 * activity);

            cometObj.comaMesh.lookAt(camera.position);
            cometObj.comaMat.uniforms.uTime.value = animT;
            cometObj.comaMat.uniforms.uActivity.value = activity;
            cometObj.ionTail.mat.uniforms.uTime.value = animT;
            cometObj.ionTail.mat.uniforms.uActivity.value = activity;
            cometObj.dustTail.mat.uniforms.uTime.value = animT;
            cometObj.dustTail.mat.uniforms.uActivity.value = activity;
            cometObj.tailParticlesMat.uniforms.uTime.value = animT;
            cometObj.tailParticlesMat.uniforms.uActivity.value = activity;
        }

        // 生成金色褶皱多层隔热箔 (Gold MLI Foil) 程序化凹凸法线贴图
        const Galactic = (() => {
            const capacity=640, interval=0.10;
            const colors=[0xffdfa0,0xb7c1cf,0xffbd69,0x55caff,0xff7541,0xffad55,0xffdc91,0x83efff,0x537dff];
            const direction=new THREE.Vector3(), side=new THREE.Vector3(), tmp=new THREE.Vector3();
            const root=new THREE.Group(), trails=new THREE.Group(), dustRoot=new THREE.Group();
            const macroScene=new THREE.Scene(), macroCamera=new THREE.PerspectiveCamera(38,1,0.1,500);
            const macroGroup=new THREE.Group();
            let shock, dust, band, macroTarget, overlay, overlayScene, macroMarker, macroArc, macroReady=false;
            const upAxis=new THREE.Vector3(0,1,0), projected=new THREE.Vector3();
            let fade=0, localFade=0, clock=0, accumulator=0, lastTilt=-1, lastSpeed=-1, lastFrameMs=0;
            let initialized=false, trailsData=[], lastMode='standard';
            const ribbonVS=[
                'attribute vec3 aPrev; attribute vec3 aNext; attribute float aSide; attribute float aAge;',
                'uniform float uWidth; varying float vAge; varying float vSide;',
                'void main(){ vec3 pos=(modelMatrix*vec4(position,1.0)).xyz; vec3 t=mat3(modelMatrix)*(aNext-aPrev); float tl=length(t);',
                't=tl>0.00001?t/tl:vec3(1.0,0.0,0.0);',
                'vec3 eye=cameraPosition-pos; float el=length(eye);',
                'eye=el>0.00001?eye/el:vec3(0.0,1.0,0.0);',
                'vec3 w=cross(t,eye); if(dot(w,w)<0.00001){',
                'vec3 up=abs(t.y)<0.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0); w=cross(t,up); }',
                'w=normalize(w); float taper=pow(max(0.0,1.0-aAge),0.75);',
                'vec3 p=pos+w*aSide*uWidth*taper; vAge=aAge; vSide=aSide;',
                'gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }'
            ].join('\n');
            const ribbonFS=[
                'precision highp float; varying float vAge; varying float vSide;',
                'uniform vec3 uColor; uniform float uGlow; uniform float uFade;',
                'void main(){ float edge=1.0-smoothstep(0.2,1.0,abs(vSide));',
                'float life=smoothstep(0.0,0.025,vAge)*pow(max(0.0,1.0-vAge),1.5);',
                'gl_FragColor=vec4(uColor*uGlow,edge*life*uFade); }'
            ].join('\n');
            // 高密度平滑细锐螺旋线（THREE.Line + 顶点渐变衰减，彻底消灭巨型模糊光斑串，严格低于 Bloom 阈值）
            const helixLineVS = [
                '#include <common>',
                '#include <logdepthbuf_pars_vertex>',
                'attribute float aAge;',
                'varying float vAge;',
                'void main() {',
                '    vAge = aAge;',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                '    #include <logdepthbuf_vertex>',
                '}'
            ].join('\n');
            const helixLineFS = [
                'precision highp float;',
                '#include <logdepthbuf_pars_fragment>',
                'varying float vAge;',
                'uniform vec3 uColor;',
                'uniform float uGlow;',
                'uniform float uFade;',
                'void main() {',
                '    float headFade = smoothstep(0.0, 0.015, vAge);',
                '    float tailFade = pow(max(0.0, 1.0 - vAge), 1.65);',
                '    float alpha = headFade * tailFade * uFade;',
                '    vec3 col = clamp(uColor * uGlow * alpha, vec3(0.0), vec3(0.68));',
                '    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));',
                '    #include <logdepthbuf_fragment>',
                '}'
            ].join('\n');
            function helixLine(count, color, solar) {
                const g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
                const ages = new Float32Array(count);
                for (let i = 0; i < count; i++) ages[i] = i / Math.max(1, count - 1);
                g.setAttribute('aAge', new THREE.BufferAttribute(ages, 1));
                const m = new THREE.ShaderMaterial({
                    transparent: true, depthWrite: false, depthTest: true,
                    blending: THREE.AdditiveBlending, toneMapped: true,
                    vertexShader: helixLineVS, fragmentShader: helixLineFS,
                    uniforms: {
                        uColor: { value: new THREE.Color(color) },
                        uGlow: { value: solar ? 0.82 : 0.48 },
                        uFade: { value: 0 }
                    }
                });
                const line = new THREE.Line(g, m);
                line.frustumCulled = false;
                line.userData.solar = solar;
                return line;
            }
            function fillHelixLine(line, ring, head, count, capacityLocal) {
                const g = line.geometry, p = g.attributes.position.array;
                for (let i = 0; i < capacityLocal; i++) {
                    const j = Math.min(i, Math.max(0, count - 1));
                    const idx = (head - j + capacityLocal) % capacityLocal;
                    p[i * 3]     = ring[idx * 3];
                    p[i * 3 + 1] = ring[idx * 3 + 1];
                    p[i * 3 + 2] = ring[idx * 3 + 2];
                }
                g.attributes.position.needsUpdate = true;
                g.setDrawRange(0, Math.max(0, count));
            }
            function ribbon(count,color,solar) {
                const g=new THREE.BufferGeometry(), vertices=count*2;
                for(const key of ['position','aPrev','aNext'])
                    g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(vertices*3),3).setUsage(THREE.DynamicDrawUsage));
                const ages=new Float32Array(vertices), sides=new Float32Array(vertices);
                const indices=new Uint32Array((count-1)*6);
                for(let i=0;i<count;i++){ ages[i*2]=ages[i*2+1]=i/(count-1); sides[i*2]=-1; sides[i*2+1]=1;
                    if(i<count-1){ const n=i*6,v=i*2; indices.set([v,v+1,v+2,v+1,v+3,v+2],n); } }
                g.setAttribute('aAge',new THREE.BufferAttribute(ages,1));
                g.setAttribute('aSide',new THREE.BufferAttribute(sides,1));
                g.setIndex(new THREE.BufferAttribute(indices,1));
                const m=createLogDepthShaderMaterial({
                    transparent:true, depthWrite:false, depthTest:true, side:THREE.DoubleSide,
                    blending:THREE.AdditiveBlending, vertexShader:ribbonVS, fragmentShader:ribbonFS,
                    uniforms:{uColor:{value:new THREE.Color(color)},uWidth:{value:1},
                        uGlow:{value:1},uFade:{value:0}}
                });
                const mesh=new THREE.Mesh(g,m); mesh.frustumCulled=false;
                mesh.userData.solar=solar;
                return mesh;
            }
            function directionUpdate(){
                const a=THREE.MathUtils.degToRad(CONFIG.galacticTiltDeg);
                direction.set(Math.cos(a),Math.sin(a),0);
            }
            function fillGeometry(mesh, ring, head, count, capacityLocal){
                const g=mesh.geometry, p=g.attributes.position.array, a=g.attributes.aPrev.array, b=g.attributes.aNext.array;
                for(let i=0;i<capacityLocal;i++){
                    const j=Math.min(i,Math.max(0,count-1));
                    const idx=(head-j+capacityLocal)%capacityLocal;
                    const prev=(head-Math.min(j+1,count-1)+capacityLocal)%capacityLocal;
                    const next=(head-Math.max(j-1,0)+capacityLocal)%capacityLocal;
                    for(let k=0;k<2;k++) for(let c=0;c<3;c++){
                        const v=(i*2+k)*3+c;
                        p[v]=ring[idx*3+c]; a[v]=ring[prev*3+c]; b[v]=ring[next*3+c];
                    }
                }
                g.attributes.position.needsUpdate=true; g.attributes.aPrev.needsUpdate=true; g.attributes.aNext.needsUpdate=true;
                g.setDrawRange(0,Math.max(0,count-1)*6);
            }
            const helixColors = [0xe8cb8c, 0x9aa6b5, 0xcab998, 0x86c4d8, 0xb89680, 0xc9b492, 0xd4c6a4, 0x90c4ce, 0x82a6ce];
            function reset(){
                directionUpdate(); accumulator=0;
                if(!initialized) return;
                const blend = typeof state.scaleBlend === 'number' ? state.scaleBlend : (CONFIG.scaleMode === 'true' ? 1.0 : 0.0);
                const driftScale = THREE.MathUtils.lerp(1.0, 2.2, blend);
                for(const t of trailsData){
                    t.head=0; t.count=capacity;
                    const current=bodies[t.id].group.position;
                    for(let age=0;age<capacity;age++){
                        const seconds=age*interval;
                        const idx=(capacity-age)%capacity;
                        const d=PLANET_DATA[t.index];
                        const p=t.id==='sun'?tmp.set(0,0,0):
                            tmp.copy(getOrbitPos(d,state.simDays-seconds*CONFIG.orbitSpeed,blend));
                        if(age===0) p.copy(current);
                        p.addScaledVector(direction,-seconds*CONFIG.galacticDriftSpeed*driftScale);
                        t.ring[idx*3]=p.x; t.ring[idx*3+1]=p.y; t.ring[idx*3+2]=p.z;
                    }
                    fillHelixLine(t.mesh,t.ring,t.head,t.count,capacity);
                }
                lastTilt=CONFIG.galacticTiltDeg; lastSpeed=CONFIG.galacticDriftSpeed;
            }
            function createDust(){
                const n=1300, pos=new Float32Array(n*3), seed=new Float32Array(n);
                let rng=31827;
                function random(){rng=(rng*16807)%2147483647; return (rng-1)/2147483646;}
                for(let i=0;i<n;i++){for(let c=0;c<3;c++) pos[i*3+c]=(random()-0.5)*150; seed[i]=random();}
                const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3));
                g.setAttribute('aSeed',new THREE.BufferAttribute(seed,1));
                const m=createLogDepthShaderMaterial({
                    transparent:true,depthWrite:false,depthTest:true,blending:THREE.AdditiveBlending,
                    uniforms:{uFade:{value:0},uDir:{value:direction},uTime:{value:0},uSpeed:{value:1},uWidth:{value:1}},
                    vertexShader:[
                        'attribute float aSeed; uniform vec3 uDir; uniform float uTime; uniform float uSpeed;',
                        'uniform float uWidth; varying float vSide; varying float vSeed;',
                        'void main(){ vec3 p=mod(position-uDir*uTime*uSpeed+75.0,150.0)-75.0;',
                        'vec3 t=uDir; vec3 eye=cameraPosition-p; vec3 w=cross(t,eye);',
                        'if(dot(w,w)<0.00001) w=cross(t,vec3(0.0,1.0,0.0));',
                        'p+=normalize(w)*position.x*0.0; vSide=position.y; vSeed=aSeed;',
                        'gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }'
                    ].join('\n'),
                    fragmentShader:'precision highp float; varying float vSide; varying float vSeed; uniform float uFade; void main(){ gl_FragColor=vec4(mix(vec3(0.28,0.32,0.38),vec3(0.36,0.36,0.38),vSeed),uFade*0.022); }'
                });
                // Each particle is a camera-facing segment with wrapped head coordinates.
                const geo=new THREE.InstancedBufferGeometry();
                geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0],3));
                geo.setIndex([0,1,2,1,3,2]);
                geo.setAttribute('aOrigin',new THREE.InstancedBufferAttribute(pos,3));
                geo.setAttribute('aSeed',new THREE.InstancedBufferAttribute(seed,1)); geo.instanceCount=n;
                m.vertexShader=[
                    '#include <common>','#include <logdepthbuf_pars_vertex>',
                    'attribute vec3 aOrigin; attribute float aSeed; uniform vec3 uDir; uniform float uTime; uniform float uSpeed;',
                    'varying float vSide; varying float vSeed;',
                    'void main(){vec3 p=mod(aOrigin-uDir*uTime*uSpeed+75.0,150.0)-75.0;',
                    'vec3 eye=cameraPosition-p; vec3 w=cross(uDir,eye);',
                    'if(dot(w,w)<0.00001) w=cross(uDir,vec3(0.0,1.0,0.0)); w=normalize(w);',
                    'p+=uDir*position.x*(0.08+0.45*aSeed)*min(uSpeed,3.0)+w*position.y*0.012;',
                    'vSide=position.y; vSeed=aSeed; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);',
                    '#include <logdepthbuf_vertex>','}'
                ].join('\n');
                const mesh=new THREE.Mesh(geo,m); mesh.frustumCulled=false; return mesh;
            }
            function makeShock(){
                const m=createLogDepthShaderMaterial({
                    side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
                    uniforms:{uDir:{value:direction},uTime:{value:0},uFade:{value:0}},
                    vertexShader:'varying vec3 vP; varying vec3 vN; varying vec3 vW; void main(){vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}',
                    fragmentShader:[
                        'precision highp float; varying vec3 vP,vN,vW; uniform vec3 uDir; uniform float uTime,uFade;',
                        'void main(){float f=pow(1.0-abs(dot(normalize(vN),normalize(cameraPosition-vW))),3.0);',
                        'float n=0.5+0.25*sin(dot(vP,vec3(17.0,29.0,13.0))+uTime*0.4)+0.25*sin(dot(vP,vec3(41.0,19.0,31.0))-uTime*0.3);',
                        'gl_FragColor=vec4(0.15,0.65,0.85,f*n*uFade*0.16);}'
                    ].join('\n')
                });
                const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,48,32),m);
                mesh.scale.set(26,19,19); return mesh;
            }
            function init(){
                scene.add(root); root.add(trails,dustRoot);
                directionUpdate();
                PLANET_DATA.forEach((d,i)=>{
                    const mesh=helixLine(capacity,helixColors[i] || colors[i],i===0); trails.add(mesh);
                    trailsData.push({id:d.id,index:i,mesh,ring:new Float64Array(capacity*3),head:0,count:0});
                });
                dust=createDust(); dustRoot.add(dust);
                shock=makeShock(); root.add(shock);
                // 已移除旧版叠加在天空盒外的规则 sin() 波纹蓝色银河带伪球壳（原 band Mesh），
                // 避免覆盖真实 5 层旋转 FBM 银河天球产生斜向蓝色格纹/波点伪影。
                band=null;
                initialized=true; reset();
                bind();
            }
            function ensureMacro(){
                if(macroReady) return;
                macroReady=true; macroScene.add(macroGroup);
                const n=110000, p=new Float32Array(n*3), c=new Float32Array(n*3), sizes=new Float32Array(n);
                let seed=9071;
                function rand(){seed=(seed*16807)%2147483647; return (seed-1)/2147483646;}
                function gaussian(){return Math.sqrt(-2*Math.log(Math.max(rand(),1e-8)))*Math.cos(2*Math.PI*rand());}
                for(let i=0;i<n;i++){
                    let r,ang,y,col;
                    const q=rand();
                    if(q<0.20){r=Math.abs(gaussian())*5.5;ang=rand()*Math.PI*2;y=gaussian()*2.0;col=[1.0,0.72,0.39];}
                    else if(q<0.30){r=10+rand()*37;ang=rand()*Math.PI*2;y=gaussian()*9;col=[0.35,0.48,0.72];}
                    else {
                        r=7+Math.pow(rand(),0.7)*39;
                        const arm=Math.floor(rand()*4);
                        ang=Math.log(r/7)/0.34+arm*Math.PI/2+gaussian()*0.14;
                        y=gaussian()*(0.25+r*0.012);
                        col=rand()<0.035?[1.0,0.26,0.50]:[0.39,0.64,1.0];
                    }
                    p.set([r*Math.cos(ang),y,r*Math.sin(ang)],i*3);
                    const lum=0.16+rand()*0.72;
                    c.set(col.map(v=>v*lum),i*3); sizes[i]=0.8+rand()*2.1;
                }
                const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3));
                g.setAttribute('color',new THREE.BufferAttribute(c,3)); g.setAttribute('aSize',new THREE.BufferAttribute(sizes,1));
                const mat=new THREE.ShaderMaterial({
                    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexColors:true,
                    vertexShader:'attribute float aSize; varying vec3 vC; void main(){vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=aSize*clamp(80.0/-mv.z,0.5,3.0);}',
                    fragmentShader:'precision highp float; varying vec3 vC; void main(){float r=length(gl_PointCoord-0.5); float a=1.0-smoothstep(0.05,0.5,r); gl_FragColor=vec4(vC,a);}'
                });
                macroGroup.add(new THREE.Points(g,mat));
                // A diffuse point population supplies the faint dust disk.
                const dg=new THREE.BufferGeometry(), dp=new Float32Array(12000*3);
                for(let i=0;i<12000;i++){const r=rand()*42,a=rand()*Math.PI*2;
                    dp.set([r*Math.cos(a),gaussian()*0.6,r*Math.sin(a)],i*3);}
                dg.setAttribute('position',new THREE.BufferAttribute(dp,3));
                const dm=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
                    vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(3.0, 1.0, 4.0);}',
                    fragmentShader:'precision highp float; void main(){float r=length(gl_PointCoord-0.5); gl_FragColor=vec4(0.24,0.16,0.10,0.032*(1.0-smoothstep(0.0,0.5,r)));}'});
                macroGroup.add(new THREE.Points(dg,dm));
                macroArc=ribbon(160,0xffd48b,false); macroGroup.add(macroArc);
                const arc=new Float64Array(160*3);
                for(let i=0;i<160;i++){const a=0.7-i/159*1.0;
                    const j=((160-i)%160)*3;
                    arc[j]=26*Math.cos(a);arc[j+1]=0.15;arc[j+2]=26*Math.sin(a);}
                fillGeometry(macroArc,arc,0,160,160);
                macroArc.material.uniforms.uWidth.value=0.09;
                macroArc.material.uniforms.uGlow.value=2.0; macroArc.material.uniforms.uFade.value=1;
                macroMarker=new THREE.Mesh(new THREE.SphereGeometry(0.65,16,12),
                    new THREE.MeshBasicMaterial({color:new THREE.Color(2.5,1.5,0.5)}));
                macroGroup.add(macroMarker);
                overlayScene=new THREE.Scene();
                overlay=new THREE.ShaderMaterial({
                    transparent:true,depthTest:false,depthWrite:false,
                    uniforms:{uMap:{value:null},uFade:{value:0}},
                    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
                    fragmentShader:'precision highp float; varying vec2 vUv; uniform sampler2D uMap; uniform float uFade; void main(){vec3 c=texture2D(uMap,vUv).rgb; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); gl_FragColor=vec4(pow(clamp(c,0.0,1.0),vec3(1.0/2.2)),uFade);}'
                });
                overlayScene.add(new THREE.Mesh(quadGeo,overlay));
                resizeMacro(); window.addEventListener('resize',resizeMacro);
            }
            function resizeMacro(){
                if(macroTarget) macroTarget.dispose();
                const w=Math.max(2,Math.floor(window.innerWidth*0.8)),h=Math.max(2,Math.floor(window.innerHeight*0.8));
                macroTarget=new THREE.WebGLRenderTarget(w,h,{type:state.usePostProcessing?THREE.HalfFloatType:THREE.UnsignedByteType});
                overlay.uniforms.uMap.value=macroTarget.texture;
                macroCamera.aspect=w/h; macroCamera.updateProjectionMatrix();
            }
            function update(dt){
                if(!initialized) return;
                if(lastTilt!==CONFIG.galacticTiltDeg || Math.abs(lastSpeed-CONFIG.galacticDriftSpeed)>0.5) reset();
                const wantLocal=CONFIG.viewMode==='spiral'?1:0, wantMacro=CONFIG.viewMode==='macro'?1:0;
                const now=performance.now();
                const transitionDt=lastFrameMs?Math.min(0.5,(now-lastFrameMs)*0.001):dt;
                lastFrameMs=now;
                const blend=1-Math.exp(-transitionDt*5);
                localFade+=(wantLocal-localFade)*blend; fade+=(wantMacro-fade)*blend;
                if(localFade<0.01) localFade=0; if(fade>0.99) fade=1; if(fade<0.01) fade=0;
                root.visible=localFade>0 && fade<1;
                if(root.visible){
                    directionUpdate();
                    const blendScale = typeof state.scaleBlend === 'number' ? state.scaleBlend : (CONFIG.scaleMode === 'true' ? 1.0 : 0.0);
                    const driftScale = THREE.MathUtils.lerp(1.0, 2.2, blendScale);
                    if(!CONFIG.paused && wantLocal){
                        const step=CONFIG.galacticDriftSpeed*driftScale*dt;
                        for(const t of trailsData){
                            for(let j=0;j<capacity;j++){
                                t.ring[j*3]-=direction.x*step; t.ring[j*3+1]-=direction.y*step; t.ring[j*3+2]-=direction.z*step;
                            }
                        }
                        clock+=dt; accumulator+=dt;
                        if(accumulator>=interval){
                            accumulator%=interval;
                            for(const t of trailsData){
                                t.head=(t.head+1)%capacity;
                                const p=bodies[t.id].group.position;
                                const j=t.head*3; t.ring[j]=p.x;t.ring[j+1]=p.y;t.ring[j+2]=p.z;
                            }
                        }
                    }
                    const count=Math.max(2,Math.floor(capacity*CONFIG.trailLength));
                    for(const t of trailsData){
                        fillHelixLine(t.mesh,t.ring,t.head,count,capacity);
                        const baseGlow = t.id === 'sun' ? 0.78 : 0.44;
                        t.mesh.material.uniforms.uGlow.value = Math.min(0.85, baseGlow * (0.65 + 0.35 * Math.min(CONFIG.trailGlow, 1.4)));
                        t.mesh.material.uniforms.uFade.value = localFade;
                    }
                    dust.visible=CONFIG.showInterstellarDust && wantLocal;
                    if(band){
                        band.visible=CONFIG.showGalacticBand && wantLocal;
                        band.position.copy(camera.position);
                    }
                    dust.material.uniforms.uFade.value=localFade;
                    dust.material.uniforms.uTime.value=clock;
                    dust.material.uniforms.uSpeed.value=CONFIG.galacticDriftSpeed;
                    shock.visible=CONFIG.showBowShock && camera.position.length()>15;
                    shock.position.copy(direction).multiplyScalar(5);
                    shock.quaternion.setFromUnitVectors(tmp.set(1,0,0),direction);
                    shock.material.uniforms.uTime.value=clock; shock.material.uniforms.uFade.value=localFade;
                }
                if(fade>0 || wantMacro){ensureMacro();}
                if(macroReady && (fade>0 || wantMacro)){
                    macroCamera.position.set(0,150,55);
                    macroCamera.position.applyAxisAngle(upAxis,clock*0.002);
                    macroCamera.lookAt(0,0,0);
                    const a=0.7-clock*0.006;
                    macroArc.rotation.y=clock*0.006;
                    macroMarker.position.set(26*Math.cos(a),0.3,26*Math.sin(a));
                    if(wantMacro && !CONFIG.paused) clock+=dt;
                    const label=document.getElementById('galactic-marker');
                    if(label && fade>0.7){
                        projected.copy(macroMarker.position).project(macroCamera);
                        label.style.left=(projected.x*0.5+0.5)*window.innerWidth+'px';
                        label.style.top=(0.5-projected.y*0.5)*window.innerHeight+'px';
                    }
                }
                const badge=document.getElementById('galactic-badge');
                if(badge) badge.style.display=fade>0.7?'block':'none';
                const label=document.getElementById('galactic-marker');
                if(label) label.style.display=fade>0.7?'block':'none';
                lastMode=CONFIG.viewMode;
            }
            function drawMacro(){
                if(!macroReady || fade<=0) return;
                renderer.setRenderTarget(macroTarget); renderer.clear(); renderer.render(macroScene,macroCamera);
                renderer.setRenderTarget(null);
                overlay.uniforms.uFade.value=fade;
                renderer.render(overlayScene,orthoCam);
            }
            function maskSafe(fn){
                const visible=root.visible;
                root.visible=false;
                try { fn(); } finally { root.visible=visible; }
            }
            function setMode(mode){
                if(mode!=='standard' && window.SOLAR_EDU_UI && typeof window.SOLAR_EDU_UI.clearDemo==='function') {
                    window.SOLAR_EDU_UI.clearDemo();
                }
                if(mode!=='spiral'){
                    localFade=0;
                    root.visible=false;
                }
                if(mode!=='macro'){
                    fade=0;
                }
                if(initialized && CONFIG.viewMode!==mode && mode==='spiral') reset();
                CONFIG.viewMode=mode;
                document.querySelectorAll('[data-galactic-mode]').forEach(el=>el.classList.toggle('active',el.dataset.galacticMode===mode));
                if(mode==='macro') ensureMacro();
            }
            function bind(){
                document.querySelectorAll('[data-galactic-mode]').forEach(el=>el.addEventListener('click',()=>setMode(el.dataset.galacticMode)));
                for(const key of ['galacticDriftSpeed','galacticTiltDeg','trailLength','trailWidth','trailGlow']){
                    const el=document.getElementById('cfg-'+key);
                    el.addEventListener('input',()=>{CONFIG[key]=Number(el.value);
                        document.getElementById('val-'+key).textContent=Number(el.value).toFixed(2);
                        if(key==='galacticTiltDeg') reset();});
                }
                for(const key of ['showInterstellarDust','showBowShock','showGalacticBand']){
                    const el=document.getElementById('cfg-'+key);
                    el.checked=CONFIG[key]; el.addEventListener('change',()=>{CONFIG[key]=el.checked;});
                }
                document.getElementById('reset-galactic-trails').addEventListener('click',reset);
                document.getElementById('galactic-side-shot').addEventListener('click',()=>{
                    if(state.directorMode) stopDirectorMode(true);
                    setMode('spiral'); directionUpdate();
                    side.set(-direction.z,0,direction.x).normalize();
                    const blendScale = typeof state.scaleBlend === 'number' ? state.scaleBlend : (CONFIG.scaleMode === 'true' ? 1.0 : 0.0);
                    const distMul = THREE.MathUtils.lerp(1.0, 2.2, blendScale);
                    const camPos = tmp.copy(direction).multiplyScalar(-56 * distMul)
                        .addScaledVector(side, 72 * distMul)
                        .add(new THREE.Vector3(0, 44 * distMul, 0));
                    const targetPos = direction.clone().multiplyScalar(-18 * distMul);
                    flyTo(camPos, targetPos, null, 2.0);
                    const telName = document.getElementById('tel-name');
                    if (telName) telName.textContent = '银河系螺旋航行';
                });
                document.getElementById('galactic-macro-shot').addEventListener('click',()=>{if(state.directorMode) stopDirectorMode(true); setMode('macro');});
                setMode(CONFIG.viewMode);
                if(CONFIG.viewMode==='macro') fade=1;
                if(CONFIG.viewMode==='spiral') localFade=1;
            }
            return {init,update,reset,maskSafe,drawMacro,setMode,get macroOnly(){return fade>=1;}};
        })();
            function setSeasonsVisible(visible) {
                if (bodies.earth && bodies.earth.seasonsOverlayGroup) bodies.earth.seasonsOverlayGroup.visible = visible;
            }
            function updateSeasons() {
            // 更新「四季与黄赤交角」3D 教学参考叠加层显隐、直射光线方向与节气文字
            if (bodies.earth && bodies.earth.seasonsOverlayGroup && bodies.earth.seasonsOverlay) {
                const showSeasons = state.activeDemo === 'seasons' || CONFIG.camPreset === 'demo_seasons' || document.body.classList.contains('seasons-demo-active');
                bodies.earth.seasonsOverlayGroup.visible = showSeasons;
                const termEl = document.getElementById('edu-seasons-term');
                if (showSeasons) {
                    const sunPos = bodies.earth.moonMat.uniforms.uSunWorldPos.value;
                    bodies.earth.seasonsOverlay.updateSubsolar(sunPos, bodies.earth.group);
                    if (termEl) {
                        const eps = THREE.MathUtils.degToRad(bodies.earth.data.tiltDeg || 23.44);
                        const toSun = _tmpWorldPos.copy(sunPos).sub(bodies.earth.group.position).normalize();
                        const sinDec = THREE.MathUtils.clamp(-Math.sin(eps) * toSun.x + Math.cos(eps) * toSun.y, -1, 1);
                        const decDeg = THREE.MathUtils.radToDeg(Math.asin(sinDec));
                        let termName = '春分附近';
                        if (decDeg >= 16) termName = '夏至附近';
                        else if (decDeg <= -16) termName = '冬至附近';
                        else termName = toSun.z >= 0 ? '春分附近' : '秋分附近';
                        const latLabel = decDeg >= 0.1 ? `北纬 ${decDeg.toFixed(1)}°` : (decDeg <= -0.1 ? `南纬 ${Math.abs(decDeg).toFixed(1)}°` : '赤道 0.0°');
                        const dayNum = Math.round(state.simDays);
                        termEl.textContent = `Day ${dayNum} · ${termName} · 直射${latLabel}`;
                    }
                } else if (termEl && termEl.textContent) {
                    termEl.textContent = '';
                }
            }
            }
            return {
                createSeasonsOverlay,
                setSeasonsVisible,
                updateSeasons,
                createComet() { createComet(); return { cometObj, cometOrbitLine }; },
                updateComet,
                updatePureTrails,
                setPureTrailsVisible,
                galactic: Galactic
            };
        }
    };
})();
