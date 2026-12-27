/**
 * ============================================================================
 * 太阳系天体、卫星、光环、空间站与全局渲染参数配置表 (planets-data.js)
 * ============================================================================
 * 本文件集中存放所有可二次创作的物理/轨道参数、贴图路径及预留科普字段。
 * 修改这里的数值即可直接改变星系布局，或在网页右侧面板中通过
 * 「导出/导入星系配置 (JSON)」实时热重载。
 */
(function (global) {
    'use strict';

    // ========================================================================
    // 1. 贴图资源路径（均为相对 index.html 的路径，支持直接替换为 8K 本地贴图）
    // ========================================================================
    const TEXTURE_PATHS = {
        earth: {
            day:      './assets/textures/01_day.webp',         // NASA Blue Marble 日间地表 (sRGB)
            night:    './assets/textures/02_night.webp',       // NASA Black Marble 夜间城市灯光 (sRGB)
            clouds:   './assets/textures/03_clouds.webp',      // 全球云层透明度贴图 (Linear)
            specular: './assets/textures/04_specular.webp'     // 海陆高光与粗糙度掩膜 (Linear)
        },
        // 预留可选外部贴图（留空时自动使用高精程序化 GLSL 着色器）
        moon: ''
    };

    // ========================================================================
    // 2. 太阳与八大行星主数据表
    //    字段说明：
    //    - id          : 唯一标识符（与场景天体、标签、预设机位对应）
    //    - name / en   : 中文名 / 英文名
    //    - au          : 半长轴（天文单位 AU，用于真实天文比例与遥测显示）
    //    - periodDays  : 公转周期（地球日）
    //    - rotHours    : 自转周期（小时；负值表示逆向自转，如金星、天王星）
    //    - ecc         : 轨道离心率 (0 = 正圆)
    //    - incDeg      : 轨道倾角（度）
    //    - tiltDeg     : 自转轴倾角（度）
    //    - cinDist     : 电影压缩比例下的轨道距离（场景单位）
    //    - cinRad      : 电影压缩比例下的视觉半径（场景单位）
    //    - trueRad     : 真实天文比例下的半径（场景单位）
    //    - initialPhase: 初始公转相位角（弧度）
    //    - rings       : 可选光环几何参数（innerRadius / outerRadius 为相对行星半径倍数）
    //    - science     : 预留科普卡片字段，便于二创扩展详情弹窗或语音解说
    // ========================================================================
    const PLANET_DATA = [
        {
            id: 'sun',
            name: '太阳',
            en: 'Sun',
            au: 0,
            periodDays: 1,
            rotHours: 609.1,
            ecc: 0,
            incDeg: 0,
            tiltDeg: 7.25,
            cinDist: 0,
            cinRad: 4.5,
            trueRad: 3.2,
            initialPhase: 0,
            science: {
                category: 'G2V 型主序黄矮星',
                diameterKm: 1392700,
                massEarth: 332946,
                surfaceTempC: '5,500 °C (光球层) / >1,000,000 °C (日冕)',
                summary: '太阳占据了太阳系总质量的 99.86%，通过核心氢核聚变持续释放光热并驱动整个太阳风日球层。'
            }
        },
        {
            id: 'mercury',
            name: '水星',
            en: 'Mercury',
            au: 0.387,
            periodDays: 87.97,
            rotHours: 1407.6,
            ecc: 0.2056,
            incDeg: 7.00,
            tiltDeg: 0.03,
            cinDist: 10.5,
            cinRad: 0.38,
            trueRad: 0.06,
            initialPhase: 1.15,
            science: {
                category: '类地岩质行星',
                diameterKm: 4879,
                massEarth: 0.055,
                surfaceTempC: '-180 °C ~ 430 °C',
                summary: '距离太阳最近且最小的行星，几乎没有大气层，表面布满撞击盆地与卡洛里盆地等古老环形山。'
            }
        },
        {
            id: 'venus',
            name: '金星',
            en: 'Venus',
            au: 0.723,
            periodDays: 224.70,
            rotHours: -5832.5,
            ecc: 0.0067,
            incDeg: 3.39,
            tiltDeg: 177.4,
            cinDist: 14.8,
            cinRad: 0.68,
            trueRad: 0.14,
            initialPhase: 2.48,
            science: {
                category: '类地岩质行星',
                diameterKm: 12104,
                massEarth: 0.815,
                surfaceTempC: '约 465 °C',
                summary: '被浓密二氧化碳与硫酸云层包裹，失控温室效应使其成为太阳系最炽热的行星，且呈逆向缓慢自转。'
            }
        },
        {
            id: 'earth',
            name: '地球',
            en: 'Earth',
            au: 1.000,
            periodDays: 365.25,
            rotHours: 23.93,
            ecc: 0.0167,
            incDeg: 0.00,
            tiltDeg: 23.44,
            cinDist: 20.5,
            cinRad: 0.80,
            trueRad: 0.15,
            initialPhase: 1.92,
            textures: TEXTURE_PATHS.earth,
            science: {
                category: '类地岩质行星',
                diameterKm: 12742,
                massEarth: 1.000,
                surfaceTempC: '平均 15 °C',
                summary: '目前已知唯一孕育生命的蓝色星球，拥有液态水海洋、富氮氧大气层、强磁场与两极极光。'
            }
        },
        {
            id: 'mars',
            name: '火星',
            en: 'Mars',
            au: 1.524,
            periodDays: 686.98,
            rotHours: 24.62,
            ecc: 0.0934,
            incDeg: 1.85,
            tiltDeg: 25.19,
            cinDist: 26.8,
            cinRad: 0.52,
            trueRad: 0.09,
            initialPhase: 0.82,
            science: {
                category: '类地岩质行星',
                diameterKm: 6779,
                massEarth: 0.107,
                surfaceTempC: '平均 -63 °C',
                summary: '氧化铁沙尘赋予其红褐色外观，拥有太阳系最高的奥林匹斯山盾状火山与纵贯数千公里的水手谷。'
            }
        },
        {
            id: 'jupiter',
            name: '木星',
            en: 'Jupiter',
            au: 5.204,
            periodDays: 4332.59,
            rotHours: 9.93,
            ecc: 0.0489,
            incDeg: 1.30,
            tiltDeg: 3.13,
            cinDist: 39.5,
            cinRad: 2.38,
            trueRad: 0.85,
            initialPhase: 2.26,
            science: {
                category: '气态巨行星',
                diameterKm: 139820,
                massEarth: 317.8,
                surfaceTempC: '云顶约 -110 °C',
                summary: '太阳系体积与质量最大的行星，以高速自转驱动的纬向云带、大红斑反气旋及四颗伽利略卫星著称；拥有由微米级尘埃构成的暗淡环系（1979 年旅行者 1 号发现，可见光下极暗难辨，画面中为教学轻微增强示意）。'
            }
        },
        {
            id: 'saturn',
            name: '土星',
            en: 'Saturn',
            au: 9.582,
            periodDays: 10759.2,
            rotHours: 10.70,
            ecc: 0.0565,
            incDeg: 2.49,
            tiltDeg: 26.73,
            cinDist: 56.0,
            cinRad: 2.00,
            trueRad: 0.72,
            initialPhase: 0.54,
            rings: {
                innerRadius: 1.16,  // 内环半径倍数 (C环内缘)
                outerRadius: 2.38,  // 外环半径倍数 (A/F环外缘)
                segments: 180
            },
            science: {
                category: '气态巨行星',
                diameterKm: 116460,
                massEarth: 95.2,
                surfaceTempC: '云顶约 -140 °C',
                summary: '以壮丽宽广的冰晶光环系（含卡西尼缝与恩克缝）、北极六边形急流和土卫六泰坦闻名太阳系。'
            }
        },
        {
            id: 'uranus',
            name: '天王星',
            en: 'Uranus',
            au: 19.201,
            periodDays: 30688.5,
            rotHours: -17.24,
            ecc: 0.0457,
            incDeg: 0.77,
            tiltDeg: 97.77,
            cinDist: 72.0,
            cinRad: 1.18,
            trueRad: 0.34,
            initialPhase: 2.95,
            rings: {
                innerRadius: 1.52,
                outerRadius: 2.12,
                segments: 144
            },
            science: {
                category: '冰巨星',
                diameterKm: 50724,
                massEarth: 14.5,
                surfaceTempC: '云顶约 -195 °C',
                summary: '自转轴倾角高达 97.77°，几乎“侧躺”在公转轨道面上运行，大气甲烷吸收红光呈现冰青色。'
            }
        },
        {
            id: 'neptune',
            name: '海王星',
            en: 'Neptune',
            au: 30.047,
            periodDays: 60182.0,
            rotHours: 16.11,
            ecc: 0.0113,
            incDeg: 1.77,
            tiltDeg: 28.32,
            cinDist: 86.0,
            cinRad: 1.14,
            trueRad: 0.33,
            initialPhase: 0.28,
            science: {
                category: '冰巨星',
                diameterKm: 49244,
                massEarth: 17.1,
                surfaceTempC: '云顶约 -200 °C',
                summary: '太阳系最外侧的深蓝冰巨星，拥有太阳系最强烈的超音速风暴（风速超过 2,100 km/h）与高空甲烷卷云。'
            }
        }
    ];

    // 兼容旧引用：按行星 id 映射的初始相位角表
    const INITIAL_PHASES = {};
    PLANET_DATA.forEach(p => {
        if (p.id !== 'sun') INITIAL_PHASES[p.id] = p.initialPhase;
    });

    // ========================================================================
    // 3. 卫星、空间站 (ISS) 与近地轨道航天器参数
    // ========================================================================
    const MOON_DATA = {
        id: 'moon',
        name: '月球',
        en: 'Moon',
        parent: 'earth',
        orbitRadius: 2.1,          // 相对地球视觉半径的轨道距离
        orbitTiltAmp: 0.18,        // 轨道垂直振幅（模拟约 5.1° 白道倾角）
        orbitSpeed: 0.23,          // 角速度系数（rad / simDay）
        radiusRatio: 0.26,         // 相对地球半径比例
        textureUrl: TEXTURE_PATHS.moon,
        science: {
            diameterKm: 3474,
            summary: '地球唯一的天然卫星，潮汐锁定使我们始终面对同一面，暗月海与高地环形山记录了太阳系早期重轰炸史。'
        }
    };

    // 国际空间站 (ISS) 与近地卫星群参数（坐标基于地球局部半径 = 1.0）
    const EARTH_ORBITERS_DATA = {
        iss: {
            id: 'iss',
            name: '国际空间站',
            en: 'ISS',
            orbitRadius: 1.18,     // 近地轨道半径（相对地球半径）
            incDeg: 51.6,          // 真实国际空间站轨道倾角 51.6°
            nodeRad: 0.65,         // 升交点黄经
            initialPhase: 0.85,
            speed: 0.95,
            science: {
                altitudeKm: 408,
                speedKms: 7.66,
                summary: '人类在近地轨道建造的最大空间实验平台，约每 92 分钟绕地球飞行一圈，日出日落每日 16 次。'
            }
        },
        satellites: [
            { name: 'Hubble', label: '哈勃望远镜', dist: 1.29, incDeg: 28.5, node: 1.8, speed: 0.62, phase: 1.25, style: 'hubble' },
            { name: 'SatA',   label: '极轨通信星', dist: 1.46, incDeg: 64.0, node: 3.4, speed: 0.42, phase: 3.80, style: 'comms'  },
            { name: 'SatB',   label: '导航中继星', dist: 1.62, incDeg: 18.0, node: 5.1, speed: 0.30, phase: 5.20, style: 'comms'  }
        ]
    };

    // 木星四颗伽利略卫星参数（phaseOffset 相对于木星背日/向日夹角）
    const GALILEAN_MOONS_DATA = [
        { name: 'Io',       zh: '木卫一 · 艾奥',     type: 0, dist: 1.72, rad: 0.072, speed: 1.60, phaseOffset: -0.10 },
        { name: 'Europa',   zh: '木卫二 · 欧罗巴',   type: 1, dist: 2.28, rad: 0.062, speed: 0.95, phaseOffset:  0.42 },
        { name: 'Ganymede', zh: '木卫三 · 盖尼米德', type: 2, dist: 3.05, rad: 0.095, speed: 0.55, phaseOffset:  2.15 },
        { name: 'Callisto', zh: '木卫四 · 卡利斯托', type: 3, dist: 3.92, rad: 0.086, speed: 0.30, phaseOffset: -1.85 }
    ];

    // 土卫六（泰坦）参数
    const TITAN_DATA = {
        id: 'titan',
        name: '土卫六 · 泰坦',
        en: 'Titan',
        orbitRadius: 3.1,
        radiusRatio: 0.145,
        hazeRadiusRatio: 0.165,
        initialPhase: 0.8,
        speed: 0.12,
        science: {
            diameterKm: 5150,
            summary: '太阳系唯一拥有浓厚氮气与甲烷大气层、且表面存在液态烃湖泊的卫星。'
        }
    };

    // 哈雷彗星 (1P/Halley) 参数
    const COMET_DATA = {
        id: 'comet',
        name: '哈雷彗星',
        en: '1P/Halley',
        semiMajorAxis: 28.5,
        trueScaleFactor: 185.0 / 28.5,
        ecc: 0.68,
        incDeg: 21.0,
        science: {
            summary: '回归周期约 75–76 年，高偏心率逆行椭圆轨道冰质彗星，靠近太阳时拖出青蓝色离子尾与暖白色弯曲尘埃尾。'
        }
    };

    // ========================================================================
    // 4. 默认全局渲染与后期参数 (CONFIG) 及 4 套电影级视觉预设
    // ========================================================================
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
        exposure: 1.10,
        autoExposure: true,
        bloomThreshold: 0.98,
        bloomStrength: 0.68,
        bloomRadius: 1.15,
        flareStrength: 0.90,
        acesContrast: 1.06,
        chromaticAberration: 0.30,
        filmGrain: 0.20,
        vignette: 0.36,
        dither: true,
        sunBrightness: 4.50,
        coronaIntensity: 1.20,
        coronaScale: 8.0,
        coronaFlowSpeed: 0.18,
        godRaysIntensity: 0.65,
        anamorphicIntensity: 0.45,
        ghostingIntensity: 0.35,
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
            exposure: 1.00, autoExposure: true, bloomThreshold: 1.65, bloomStrength: 0.32, bloomRadius: 0.80,
            flareStrength: 0.25, acesContrast: 1.20, chromaticAberration: 0.12, filmGrain: 0.15, vignette: 0.28,
            sunBrightness: 3.80, coronaIntensity: 0.65, planetAlbedo: 1.08, ringTranslucency: 1.55
        },
        corona: {
            exposure: 1.25, autoExposure: false, bloomThreshold: 0.60, bloomStrength: 1.45, bloomRadius: 1.75,
            flareStrength: 1.65, acesContrast: 1.10, chromaticAberration: 0.55, filmGrain: 0.25, vignette: 0.45,
            sunBrightness: 6.80, coronaIntensity: 2.30, planetAlbedo: 0.95, ringTranslucency: 1.35
        },
        deepspace: {
            exposure: 1.80, autoExposure: false, bloomThreshold: 0.90, bloomStrength: 0.85, bloomRadius: 1.30,
            flareStrength: 0.65, acesContrast: 1.02, chromaticAberration: 0.25, filmGrain: 0.30, vignette: 0.30,
            sunBrightness: 4.20, coronaIntensity: 1.35, planetAlbedo: 1.12, ringTranslucency: 1.40
        }
    };

    // ========================================================================
    // 5. 太阳、八大行星、月球与国际空间站中文科普数据表 (SOLAR_EDU_DATA)
    // ========================================================================
    const SOLAR_EDU_DATA = {
        sun: {
            id: 'sun',
            name: '太阳',
            en: 'Sun',
            type: 'G2V 型主序黄矮星',
            diameter: '1,392,700 km',
            mass: '1.989 × 10³⁰ kg（约为地球的 332,946 倍）',
            rotationPeriod: '约 25.05 地球日（赤道）/ 约 34.4 地球日（两极，较差自转）',
            orbitalPeriod: '约 2.3 亿年（绕银河系中心公转一周）',
            surfaceTemp: '有效温度约 5,772 K（光球层，约 5,500 °C）/ 日冕超过 1,000,000 °C',
            age: '约 46 亿年',
            textureNote: '注：表面纹理采用 NASA 太阳观测伪彩增强以展现对流与活跃区细节；太空中肉眼可见光呈极亮纯白色。',
            distanceAU: 0,
            lightMinutes: 0,
            distanceFromSun: '0 AU（0 光分，位于太阳系中心）',
            gravityG: 27.94,
            intro: '太阳是太阳系唯一能够自身发光发热的恒星，占据了整个太阳系总质量的 99.86%。它依靠核心每时每刻进行的氢核聚变释放出巨大的能量，维系着行星轨道与地球上的生命生态。太阳也是研究恒星物理和空间天气最理想、距离最近的天然实验室。',
            quiz: [
                {
                    question: '太阳约占整个太阳系总质量的多少？',
                    options: ['约 50%', '约 75%', '约 90%', '约 99.86%'],
                    answerIndex: 3,
                    explanation: '太阳的质量极其庞大，八大行星、卫星和小天体加起来只占不到 0.14%。'
                },
                {
                    question: '太阳不同纬度的自转速度并不一样，这种现象叫什么？',
                    options: ['同步自转', '较差自转', '潮汐锁定', '进动自转'],
                    answerIndex: 1,
                    explanation: '因为太阳是高温等离子体而非刚体，赤道区域自转比两极更快。'
                }
            ]
        },
        mercury: {
            id: 'mercury',
            name: '水星',
            en: 'Mercury',
            type: '类地岩质行星',
            diameter: '4,879 km',
            mass: '3.301 × 10²³ kg（约为地球的 0.055 倍）',
            rotationPeriod: '58.65 地球日',
            orbitalPeriod: '87.97 地球日',
            surfaceTemp: '-180 °C ~ 430 °C（昼夜温差极大）',
            distanceAU: 0.387,
            lightMinutes: 3.22,
            distanceFromSun: '0.387 AU（约 3.22 光分）',
            gravityG: 0.38,
            intro: '水星是距离太阳最近、体积和质量也最小的八大行星，表面布满了古老的撞击坑，外观与月球十分相似。由于几乎没有大气层来保温和散热，水星向阳面炙热如炉，背阳面却严寒刺骨。此外，水星拥有一颗相对体积异常庞大的铁质核心。',
            quiz: [
                {
                    question: '以下哪颗行星是太阳系中公转速度最快的？',
                    options: ['水星', '金星', '地球', '火星'],
                    answerIndex: 0,
                    explanation: '水星距离太阳最近，受太阳引力最强，平均公转速度高达约 47.4 km/s，88 天即可绕日一周。'
                },
                {
                    question: '水星虽然离太阳最近，但为什么昼夜温差依然巨大？',
                    options: ['因为水星表面全是冰', '因为水星几乎没有大气层', '因为水星自转速度最快', '因为水星拥有巨大光环'],
                    answerIndex: 1,
                    explanation: '缺乏浓厚大气层的保温和热量输送，导致白昼极热而黑夜极冷。'
                }
            ]
        },
        venus: {
            id: 'venus',
            name: '金星',
            en: 'Venus',
            type: '类地岩质行星',
            diameter: '12,104 km',
            mass: '4.867 × 10²⁴ kg（约为地球的 0.815 倍）',
            rotationPeriod: '243.02 地球日（逆向自转）',
            orbitalPeriod: '224.70 地球日',
            surfaceTemp: '约 465 °C（全太阳系行星表面最高）',
            distanceAU: 0.723,
            lightMinutes: 6.01,
            distanceFromSun: '0.723 AU（约 6.01 光分）',
            gravityG: 0.90,
            intro: '金星的大小和质量与地球非常接近，常被称为地球的“姊妹星”，但它的环境却宛如炼狱。本模型展示其可见光下浓厚的二氧化碳大气与柔和奶油白硫酸云顶外观（不同于雷达探测的暗橙地表），云层造成失控温室效应使表面温度高于水星。更奇特的是，金星自东向西逆向自转，因此太阳从西边升起。',
            quiz: [
                {
                    question: '在金星表面，太阳会从哪个方向升起？',
                    options: ['东边', '西边', '南边', '北边'],
                    answerIndex: 1,
                    explanation: '金星呈逆向自转（轴倾角约 177.4°），与地球自转方向相反，所以太阳西升东落。'
                },
                {
                    question: '金星成为太阳系表面最热行星的主要原因是什么？',
                    options: ['距离太阳最近', '核心持续喷发核聚变', '失控的二氧化碳温室效应', '自转速度极快摩擦生热'],
                    answerIndex: 2,
                    explanation: '极浓密的二氧化碳大气层牢牢锁住了太阳热量，使地表常年维持在约 465 °C。'
                }
            ]
        },
        earth: {
            id: 'earth',
            name: '地球',
            en: 'Earth',
            type: '类地岩质行星',
            diameter: '12,742 km',
            mass: '5.972 × 10²⁴ kg（1.000 地球质量）',
            rotationPeriod: '23 小时 56 分 4 秒（恒星日）',
            orbitalPeriod: '365.25 地球日',
            surfaceTemp: '平均约 15 °C',
            distanceAU: 1.0,
            lightMinutes: 8.32,
            distanceFromSun: '1.000 AU（约 8.32 光分）',
            gravityG: 1.00,
            intro: '地球是目前人类已知唯一孕育生命的星球，它恰好处在太阳的宜居带内，表面约 71% 被液态水海洋覆盖。富含氮气和氧气的大气层与全球性磁场共同抵御了宇宙射线和太阳风的侵袭，为生命繁衍提供了温和而稳定的家园。',
            quiz: [
                {
                    question: '太阳光从太阳表面发出后，大约需要多久才能到达地球？',
                    options: ['约 8 秒', '约 8 分 20 秒', '约 1 小时', '约 1 天'],
                    answerIndex: 1,
                    explanation: '日地平均距离为 1 AU（约 1.496 亿公里），光速飞行大约需要 8.32 分钟。'
                },
                {
                    question: '地球上形成春夏秋冬四季更替的根本原因是什么？',
                    options: ['地球公转轨道是椭圆的', '太阳亮度周期性变化', '地轴约 23.44° 的倾斜与公转', '月球引力的潮汐作用'],
                    answerIndex: 2,
                    explanation: '地轴倾角导致地球公转过程中南北半球受太阳直射的角度和昼长不断变化。'
                }
            ]
        },
        mars: {
            id: 'mars',
            name: '火星',
            en: 'Mars',
            type: '类地岩质行星',
            diameter: '6,779 km',
            mass: '6.417 × 10²³ kg（约为地球的 0.107 倍）',
            rotationPeriod: '24 小时 37 分',
            orbitalPeriod: '686.98 地球日',
            surfaceTemp: '平均约 -63 °C（约 -140 °C ~ 20 °C）',
            distanceAU: 1.524,
            lightMinutes: 12.67,
            distanceFromSun: '1.524 AU（约 12.67 光分）',
            gravityG: 0.38,
            intro: '火星因地表沙尘富含氧化铁而呈现标志性的锈红色，被称为“红色星球”。它拥有太阳系最高的火山——高约 21.9 公里的奥林匹斯山，以及纵贯数千公里的水手号峡谷。由于火星的一天长度和轴倾角都与地球极为相似，它是人类深空探测最受关注的目标。',
            quiz: [
                {
                    question: '太阳系中已知最高的火山位于哪颗行星上？',
                    options: ['金星', '地球', '火星', '水星'],
                    answerIndex: 2,
                    explanation: '火星上的奥林匹斯山是一座巨大的盾状火山，高度约 21.9 km，几乎是珠穆朗玛峰的 2.5 倍。'
                },
                {
                    question: '火星表面呈现橘红色的主要原因是什么？',
                    options: ['大气中甲烷吸收蓝光', '表面沙尘富含氧化铁（铁锈）', '地表覆盖岩浆海', '太阳光在低空强烈色散'],
                    answerIndex: 1,
                    explanation: '火星表土和粉尘中含有大量氧化铁，使整颗星球在望远镜中泛着红色光泽。'
                }
            ]
        },
        jupiter: {
            id: 'jupiter',
            name: '木星',
            en: 'Jupiter',
            type: '气态巨行星',
            diameter: '139,820 km',
            mass: '1.898 × 10²⁷ kg（约为地球的 317.8 倍）',
            rotationPeriod: '约 9 小时 55 分（八大行星中最快）',
            orbitalPeriod: '11.86 地球年（4,332.59 地球日）',
            surfaceTemp: '云顶平均约 -110 °C',
            distanceAU: 5.204,
            lightMinutes: 43.28,
            distanceFromSun: '5.204 AU（约 43.28 光分）',
            gravityG: 2.53,
            intro: '木星是太阳系体积和质量最大的行星，它的质量甚至超过了其他七大行星质量总和的 2.5 倍。极快的自转速度将大气拉成绚丽多彩的纬向云带，并孕育出持续了数百年的巨型反气旋风暴“大红斑”。木星还拥有庞大的卫星家族，其中木卫一至木卫四被称为伽利略卫星。此外，木星拥有由微米级尘埃构成的暗淡环系（1979 年旅行者 1 号发现，可见光下极暗难辨，画面中为教学轻微增强示意）。',
            quiz: [
                {
                    question: '木星著名的“大红斑”本质上是什么？',
                    options: ['巨大的液态铁湖', '持续数百年的反气旋风暴', '露出的岩石高山', '太阳风灼烧的伤疤'],
                    answerIndex: 1,
                    explanation: '大红斑是一个比地球还大的高压反气旋风暴，已在木星南半球盘旋了至少 300 年。'
                },
                {
                    question: '八大行星中，哪一颗的自转周期最短（一天最短）？',
                    options: ['水星', '地球', '木星', '海王星'],
                    answerIndex: 2,
                    explanation: '木星虽然体积庞大，但自转一周只需约 9 小时 55 分钟，是太阳系自转最快的行星。'
                }
            ]
        },
        saturn: {
            id: 'saturn',
            name: '土星',
            en: 'Saturn',
            type: '气态巨行星',
            diameter: '116,460 km',
            mass: '5.683 × 10²⁶ kg（约为地球的 95.2 倍）',
            rotationPeriod: '约 10 小时 42 分',
            orbitalPeriod: '29.46 地球年（10,759.2 地球日）',
            axialTilt: '26.73°',
            surfaceTemp: '云顶平均约 -140 °C',
            distanceAU: 9.582,
            lightMinutes: 79.69,
            distanceFromSun: '9.582 AU（约 79.69 光分）',
            gravityG: 1.07,
            intro: '土星以宏伟而明亮的光环系统闻名于世，这些光环由无数大小不一的水冰与岩石碎块组成，厚度却往往只有几十米，自内向外主要分为半透明 C 环、明亮致密的 B 环、卡西尼缝与含恩克缝的 A 环，并因约 26.73° 轴倾角呈现四季变化的环影。土星也是八大行星中平均密度唯一小于液态水的行星，北极地区还盘旋着神秘的六边形喷射气流。',
            quiz: [
                {
                    question: '土星那壮丽的光环主要是由什么物质构成的？',
                    options: ['连续的固态金属板', '无数水冰与岩石颗粒', '炽热的等离子体', '浓厚的氨气云层'],
                    answerIndex: 1,
                    explanation: '土星环并非一整块固体，而是由数十亿颗反射阳光的冰块与碎石围绕土星高速运转组成。'
                },
                {
                    question: '关于土星的平均密度，以下说法正确的是？',
                    options: ['比铁还重', '与地球差不多', '比液态水还小', '是太阳系行星中最大的'],
                    answerIndex: 2,
                    explanation: '土星平均密度仅约 0.687 g/cm³，是八大行星中唯一平均密度小于水的行星。'
                }
            ]
        },
        uranus: {
            id: 'uranus',
            name: '天王星',
            en: 'Uranus',
            type: '冰巨星',
            diameter: '50,724 km',
            mass: '8.681 × 10²⁵ kg（约为地球的 14.5 倍）',
            rotationPeriod: '约 17 小时 14 分（逆向自转）',
            orbitalPeriod: '84.02 地球年（30,688.5 地球日）',
            surfaceTemp: '云顶平均约 -195 °C',
            distanceAU: 19.201,
            lightMinutes: 159.69,
            distanceFromSun: '19.201 AU（约 159.69 光分）',
            gravityG: 0.89,
            intro: '天王星是一颗淡青色的冰巨星，高层大气中的甲烷吸收了太阳光中的红光，赋予它清冷柔和的色调。它最奇特之处在于自转轴倾角高达 97.77°，几乎是“侧躺在”轨道面上滚动公转。因此，天王星的每一极都会经历长达 42 年的连续白昼与 42 年的漫长黑夜。',
            quiz: [
                {
                    question: '为什么天王星看起来几乎是“躺着”绕太阳公转？',
                    options: ['因为它的自转轴倾角高达约 97.77°', '因为它的公转轨道垂直于黄道面', '因为太阳风把它吹歪了', '因为它是完全静止不自转的'],
                    answerIndex: 0,
                    explanation: '科学家推测天王星在早期可能遭受过天体巨撞，导致其自转轴倾角达到 97.77°。'
                },
                {
                    question: '天王星呈现柔和冰青色主要归功于大气中的哪种气体？',
                    options: ['氧气', '甲烷', '二氧化碳', '霓虹气体'],
                    answerIndex: 1,
                    explanation: '甲烷气体会吸收红光并反射蓝绿光，使天王星呈现出迷人的淡青色外观。'
                }
            ]
        },
        neptune: {
            id: 'neptune',
            name: '海王星',
            en: 'Neptune',
            type: '冰巨星',
            diameter: '49,244 km',
            mass: '1.024 × 10²⁶ kg（约为地球的 17.1 倍）',
            rotationPeriod: '约 16 小时 6 分',
            orbitalPeriod: '164.79 地球年（60,182.0 地球日）',
            surfaceTemp: '云顶平均约 -200 °C',
            distanceAU: 30.047,
            lightMinutes: 249.89,
            distanceFromSun: '30.047 AU（约 249.89 光分）',
            gravityG: 1.14,
            intro: '海王星是太阳系距离太阳最远的已知行星，也是人类历史上第一颗通过万有引力计算预言位置、再由望远镜确认发现的行星。它真实可见光下呈清透的淡天蓝/浅钴蓝色冰巨星外观（早期深蓝科普图多经色彩增强），并拥有太阳系中最猛烈的超音速风暴，最大风速可超过每小时 2,100 公里。',
            quiz: [
                {
                    question: '海王星最先是如何被人类发现的？',
                    options: ['航天器近距离飞掠', '肉眼在夜空直接看到', '通过数学计算天王星轨道摄动', '接收到了无线电信号'],
                    answerIndex: 2,
                    explanation: '天文学家根据天王星轨道的微小偏差推算出外部存在引力源，随后在预测位置成功观测到海王星。'
                },
                {
                    question: '海王星大气中最显著的极端天气特征是什么？',
                    options: ['酸雨持续数千年', '时速超 2,100 公里的超音速狂风', '频繁的森林大火', '表面温度高达 500 °C'],
                    answerIndex: 1,
                    explanation: '海王星内部热量驱动了强烈的对流，产生了太阳系八大行星中速度最快的风暴系统。'
                }
            ]
        },
        moon: {
            id: 'moon',
            name: '月球',
            en: 'Moon',
            type: '地球天然卫星',
            parentId: 'earth',
            parentPlanet: '地球 (Earth)',
            orbitRadius: '约 384,400 km（平均地月距离）',
            diameter: '3,474 km',
            mass: '7.342 × 10²² kg（约为地球的 0.0123 倍）',
            rotationPeriod: '27.32 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '27.32 地球日（绕地球恒星月周期）',
            surfaceTemp: '-173 °C ~ 127 °C',
            distanceAU: 1.0,
            lightMinutes: 8.32,
            distanceFromSun: '约 1.000 AU（约 8.32 光分，距地球平均约 38.4 万 km）',
            gravityG: 0.165,
            highlights: '唯一有人类踏足的地外天体；潮汐锁定导致正背面地貌迥异；暗色“月海”为远古玄武岩熔岩平原，两极永久阴影坑证实存在水冰。',
            explorationHistory: '1959 年苏联月球 2 号首次撞击月面、月球 3 号拍下首张月背照；1969 年 NASA 阿波罗 11 号实现首次载人登月；中国嫦娥五号（2020）和嫦娥六号（2024）先后完成月面正面与月背南极-艾特肯盆地采样返回。',
            aliases: ['moon', 'Moon', '月球', '月亮', 'luna', 'Luna', 'earth.moon'],
            intro: '月球是地球唯一的天然卫星，也是人类迄今唯一亲自踏足过的地外天体。由于受到地球潮汐锁定的影响，月球的自转周期与绕地公转周期完全相同，因此我们从地球上始终只能看到它大致相同的一面。月球表面的暗色“月海”其实是远古玄武岩熔岩平原，而非真正的海洋。自 1969 年阿波罗 11 号载人登月以来，以及近年来嫦娥五号与嫦娥六号的月正、月背采样返回，人类对月球的认知不断深化。',
            quiz: [
                {
                    question: '为什么在地球上我们始终只能看到月球的同一面？',
                    options: ['月球根本不会自转', '月球被地球潮汐锁定，自转与公转同步', '地球大气挡住了另一面', '月球背面不反射太阳光'],
                    answerIndex: 1,
                    explanation: '月球自转一周和绕地球公转一周的时间都是约 27.32 天，因此它始终以同一面朝向地球。'
                },
                {
                    question: '月球表面颜色较暗的“月海”实际上是什么？',
                    options: ['液态水海洋', '远古玄武岩熔岩平原', '厚厚的冰川层', '黑色甲烷湖泊'],
                    answerIndex: 1,
                    explanation: '月海是数十亿年前大型撞击后涌出并凝固的暗色玄武岩熔岩地貌，里面并没有液态水。'
                }
            ]
        },
        phobos: {
            id: 'phobos',
            name: '火卫一',
            en: 'Phobos',
            type: '火星天然卫星',
            parentId: 'mars',
            parentPlanet: '火星 (Mars)',
            orbitRadius: '约 9,376 km（距火面仅约 6,000 km）',
            diameter: '约 27 × 22 × 18 km（平均约 22.5 km，不规则土豆状）',
            mass: '1.066 × 10¹⁶ kg',
            rotationPeriod: '7 小时 39 分（与公转同步，潮汐锁定）',
            orbitalPeriod: '7 小时 39 分（快于火星自转，呈西升东落）',
            surfaceTemp: '约 -40 °C（向阳面）/ -112 °C（背阳面）',
            distanceAU: 1.524,
            lightMinutes: 12.67,
            distanceFromSun: '约 1.524 AU（约 12.67 光分，环绕火星内轨）',
            gravityG: 0.00058,
            highlights: '太阳系中距母行星最近的天然卫星；轨道低于火星同步轨道，公转快于火星自转，在火星表面看呈“西升东落”；表面遍布由潮汐力撕扯形成的平行沟槽与巨大的斯蒂克尼（Stickney）撞击坑；轨道正以每世纪约 1.8 米的速度衰减。',
            explorationHistory: '1877 年由阿萨夫·霍尔发现；1971 年水手 9 号首次近距离拍摄，随后海盗 1 号、火星快车号及火星勘测轨道飞行器（MRO）多次飞掠测绘；日本火星卫星探测任务（MMX）计划对其实施采样返回。',
            aliases: ['phobos', 'Phobos', '火卫一', '福波斯', 'phobosMesh', 'mars.phobos'],
            intro: '火卫一（Phobos）是火星两颗天然卫星中较大且距母行星更近的一颗，呈不规则暗色岩石土豆状。它的公转周期仅 7 小时 39 分，比火星自转一天还短，因此在火星天空中会“西升东落”。火卫一已被火星潮汐锁定，表面最醒目的特征是宽约 9 公里的斯蒂克尼撞击坑以及受潮汐应力拉伸形成的沟槽。由于轨道不断衰减，科学家预计它在数千万年后可能撞击火星或解体形成火星环。',
            quiz: [
                {
                    question: '站在火星表面观察，火卫一会从哪个方向升起？',
                    options: ['东边', '西边', '南边', '永远静止不动'],
                    answerIndex: 1,
                    explanation: '火卫一绕火星公转一周只需 7 小时 39 分，快于火星约 24.6 小时的自转周期，因此它在火星天空中表现为西升东落。'
                },
                {
                    question: '火卫一表面最显著的大型撞击坑叫什么名字？',
                    options: ['第谷坑', '斯蒂克尼坑', '卡洛里盆地', '希腊盆地'],
                    answerIndex: 1,
                    explanation: '斯蒂克尼撞击坑（Stickney）直径约 9 km，几乎占了火卫一长度的三分之一。'
                }
            ]
        },
        deimos: {
            id: 'deimos',
            name: '火卫二',
            en: 'Deimos',
            type: '火星天然卫星',
            parentId: 'mars',
            parentPlanet: '火星 (Mars)',
            orbitRadius: '约 23,463 km',
            diameter: '约 15 × 12 × 11 km（平均约 12.4 km，不规则岩体）',
            mass: '1.476 × 10¹⁵ kg',
            rotationPeriod: '30 小时 18 分（与公转同步，潮汐锁定）',
            orbitalPeriod: '30 小时 18 分（略慢于火星自转）',
            surfaceTemp: '约 -40 °C（平均估算）',
            distanceAU: 1.524,
            lightMinutes: 12.67,
            distanceFromSun: '约 1.524 AU（约 12.67 光分，环绕火星外轨）',
            gravityG: 0.0003,
            highlights: '太阳系中最小的已知天然卫星之一；表面被厚达数十米的松散表岩屑（风化层）覆盖，撞击坑边缘普遍比火卫一更平滑；逃逸速度仅约 5.6 m/s，人若用力起跳几乎能挣脱其引力。',
            explorationHistory: '1877 年由阿萨夫·霍尔发现；海盗 2 号、火星全球探勘者号、火星勘测轨道飞行器（MRO）以及阿联酋“希望号”火星探测器（2023 年距其仅约 100 km 飞掠）获取了高分辨率影像与红外光谱数据。',
            aliases: ['deimos', 'Deimos', '火卫二', '得摩斯', 'deimosMesh', 'mars.deimos'],
            intro: '火卫二（Deimos）是火星较小、轨道更靠外的天然卫星，外观像一颗布满灰尘的暗褐色小土豆。它被火星潮汐锁定，公转周期约 30 小时 18 分，略慢于火星自转，在火星天空中每隔约 2.7 个火星日才会东升西落一次。与火卫一相比，火卫二表面覆盖着更厚的细碎风化层，因此地形显得更加柔和圆润。',
            quiz: [
                {
                    question: '与火卫一相比，火卫二表面地形显得更加平滑的主要原因是什么？',
                    options: ['表面有浓密大气层风化', '被较厚的松散细碎风化层覆盖', '表面覆盖着液态甲烷', '它是一颗完全光滑的铁球'],
                    answerIndex: 1,
                    explanation: '火卫二微弱的引力仍保留了大量撞击产生的细尘碎屑，这些风化层填平了许多小型撞击坑。'
                },
                {
                    question: '火卫二的逃逸速度大约是多少？',
                    options: ['约 5.6 m/s', '约 1.2 km/s', '约 11.2 km/s', '约 50 km/s'],
                    answerIndex: 0,
                    explanation: '火卫二质量极小，逃逸速度仅约 5.6 m/s（约 20 km/h），几乎相当于人类骑自行车的速度。'
                }
            ]
        },
        io: {
            id: 'io',
            name: '木卫一 · 艾奥',
            en: 'Io',
            type: '木星伽利略卫星',
            parentId: 'jupiter',
            parentPlanet: '木星 (Jupiter)',
            orbitRadius: '约 421,700 km（四颗伽利略卫星中最内侧）',
            diameter: '3,643 km',
            mass: '8.932 × 10²² kg（略大于月球）',
            rotationPeriod: '1.77 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '1.77 地球日（约 42.5 小时）',
            surfaceTemp: '平均约 -143 °C / 熔岩喷口可达 >1,600 °C',
            distanceAU: 5.204,
            lightMinutes: 43.28,
            distanceFromSun: '约 5.204 AU（约 43.28 光分，木星内侧轨道）',
            gravityG: 0.183,
            highlights: '太阳系地质与火山活动最剧烈的天体，已知拥有超过 400 座活火山；在木星巨大引力与木卫二、木卫三的 1:2:4 轨道共振潮汐加热下，内部岩石被揉搓熔融；富含硫化物与二氧化硫霜，呈现标志性的明黄、橙红与暗黑破火山口地貌；喷发物质形成环绕木星的等离子体环面。',
            explorationHistory: '1610 年由伽利略首次发现；1979 年旅行者 1 号首次直接拍到艾奥上高耸的火山喷发羽流，证实地外活火山的存在；此后伽利略号、新视野号及朱诺号（2023–2024 年多次低空飞掠）持续传回极高分辨率的火山熔岩湖与羽流影像。',
            aliases: ['io', 'Io', '木卫一', '艾奥', '木卫一 · 艾奥', 'jupiter.io'],
            intro: '木卫一（艾奥，Io）是木星四颗伽利略卫星中最靠近木星的一颗，也是太阳系火山活动最为狂暴的天体。木星强大的引力加上与木卫二、木卫三之间的拉普拉斯轨道共振，不断对其内部产生剧烈的潮汐加热，驱动了超过 400 座活火山喷发。喷出的硫磺与二氧化硫霜染黄了它的地表，使它宛如一颗斑斓的“硫磺披萨”。',
            quiz: [
                {
                    question: '是什么能量机制驱动了木卫一如此剧烈的火山活动？',
                    options: ['核聚变反应', '木星与邻近卫星轨道共振引起的潮汐加热', '太阳光暴晒熔化岩石', '表面可燃气体燃烧'],
                    answerIndex: 1,
                    explanation: '木卫一在偏心轨道上受木星强大潮汐力周期性拉伸与压缩，摩擦生热使内部维持高温熔融状态。'
                },
                {
                    question: '人类哪艘探测器在 1979 年首次发现了木卫一上的地外活火山喷发？',
                    options: ['阿波罗 11 号', '旅行者 1 号', '卡西尼号', '新视野号'],
                    answerIndex: 1,
                    explanation: '旅行者 1 号飞掠木星系统时，在影像边缘意外捕捉到了高达数百公里的火山喷发羽流。'
                }
            ]
        },
        europa: {
            id: 'europa',
            name: '木卫二 · 欧罗巴',
            en: 'Europa',
            type: '木星伽利略卫星',
            parentId: 'jupiter',
            parentPlanet: '木星 (Jupiter)',
            orbitRadius: '约 670,900 km',
            diameter: '3,122 km',
            mass: '4.800 × 10²² kg（约为地球的 0.008 倍）',
            rotationPeriod: '3.55 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '3.55 地球日（约 85.2 小时）',
            surfaceTemp: '赤道约 -160 °C / 两极约 -220 °C',
            distanceAU: 5.204,
            lightMinutes: 43.28,
            distanceFromSun: '约 5.204 AU（约 43.28 光分，木星伽利略轨道）',
            gravityG: 0.134,
            highlights: '太阳系最光滑的固态天体之一，表面覆盖厚约 15–25 km 的明亮水冰壳与纵横交错的红褐色盐渍裂纹（Lineae）；冰壳之下极可能隐藏着深达 60–150 km 的全球性咸水海洋，总水量约为地球海洋的 2 倍；是寻找地外生命的头号候选天体之一。',
            explorationHistory: '1610 年由伽利略发现；旅行者 1/2 号揭示其异常年轻平坦的冰壳；1995–2003 年伽利略号通过磁场感应证实冰下存在咸水导电层；2024 年 NASA 发射“欧罗巴快船”（Europa Clipper）专项探测器，欧洲航天局“木星冰月探测器”（JUICE）亦将于 2030 年代到访。',
            aliases: ['europa', 'Europa', '木卫二', '欧罗巴', '木卫二 · 欧罗巴', 'jupiter.europa'],
            intro: '木卫二（欧罗巴，Europa）是太阳系中最具神秘魅力的冰封海洋世界之一。它表面被厚实而光滑的水冰外壳覆盖，很少有大型撞击坑，却布满蛛网般交错的红褐色裂纹。受木星潮汐加热影响，冰壳下方极可能蕴藏着一片深达上百公里的全球性液态咸水海洋，其水量远超地球。正因如此，欧罗巴成为现代天体生物学寻找地外生命的关键目标。',
            quiz: [
                {
                    question: '科学家普遍认为木卫二冰壳下方可能隐藏着什么？',
                    options: ['液态甲烷湖', '全球性液态咸水海洋', '熔融的黄金核心', '真空洞穴'],
                    answerIndex: 1,
                    explanation: '磁场观测、冰壳裂纹特征与潮汐加热模型均强烈支持木卫二拥有一座巨大的冰下咸水海洋。'
                },
                {
                    question: '为什么木卫二表面的大型撞击坑非常稀少？',
                    options: ['木星挡住了所有陨石', '表面冰层在地质上很年轻且不断通过构造运动更新', '它没有引力吸引陨石', '陨石全部被大气烧毁了'],
                    answerIndex: 1,
                    explanation: '冰下海洋与暖冰对流不断重塑木卫二冰壳，使其表面地质年龄估计仅约几千万年。'
                }
            ]
        },
        ganymede: {
            id: 'ganymede',
            name: '木卫三 · 盖尼米德',
            en: 'Ganymede',
            type: '木星伽利略卫星',
            parentId: 'jupiter',
            parentPlanet: '木星 (Jupiter)',
            orbitRadius: '约 1,070,400 km',
            diameter: '5,268 km（太阳系最大卫星，大于水星）',
            mass: '1.482 × 10²³ kg（约为月球的 2.02 倍）',
            rotationPeriod: '7.15 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '7.15 地球日（与木卫一、二成 4:2:1 共振）',
            surfaceTemp: '约 -113 °C ~ -203 °C',
            distanceAU: 5.204,
            lightMinutes: 43.28,
            distanceFromSun: '约 5.204 AU（约 43.28 光分，木星伽利略轨道）',
            gravityG: 0.146,
            highlights: '太阳系体积最大的天然卫星，直径甚至超过水星；也是太阳系中目前已知唯一自身拥有全球性内禀磁层的卫星，两极能产生由木星磁场互动形成的极光带；表面由深色古老撞击区与浅色年轻冰沟槽地貌交织构成，内部很可能分层存在咸水海洋。',
            explorationHistory: '1610 年由伽利略发现；旅行者号精确测定其为太阳系最大卫星；伽利略号于 1996 年首次探测到其独立磁场；2021 年朱诺号近距飞掠并采集其冰壳与磁层数据；ESA 的“木星冰月探测器”（JUICE）未来将专门进入木卫三轨道进行深度环绕探测。',
            aliases: ['ganymede', 'Ganymede', '木卫三', '盖尼米德', '木卫三 · 盖尼米德', 'jupiter.ganymede'],
            intro: '木卫三（盖尼米德，Ganymede）是太阳系中最大的天然卫星，直径达 5,268 公里，甚至比行星水星还要大上一圈。它最独一无二的特征是拥有自己独立产生的全球性磁场，因此在两极高空也会像地球一样闪耀极光。木卫三表面兼具深色古老的高密度撞击区域与浅色年轻的冰岩沟槽地貌，冰壳深处同样可能夹存着多层咸水海洋。',
            quiz: [
                {
                    question: '关于木卫三（盖尼米德），以下哪项特征是它在太阳系所有卫星中独有的？',
                    options: ['拥有浓密二氧化碳大气', '自身拥有全球性内禀磁场', '表面有液态铁海洋', '逆向绕木星公转'],
                    answerIndex: 1,
                    explanation: '木卫三内部液态铁核心的对流使其成为目前已知唯一拥有自身全球性磁层的天然卫星。'
                },
                {
                    question: '木卫三的直径与八大行星中的哪一颗相比更大？',
                    options: ['水星', '金星', '地球', '火星'],
                    answerIndex: 0,
                    explanation: '木卫三直径约 5,268 km，比水星的 4,879 km 还要大，但因含大量冰质，其质量不到水星的一半。'
                }
            ]
        },
        callisto: {
            id: 'callisto',
            name: '木卫四 · 卡利斯托',
            en: 'Callisto',
            type: '木星伽利略卫星',
            parentId: 'jupiter',
            parentPlanet: '木星 (Jupiter)',
            orbitRadius: '约 1,882,700 km（四颗伽利略卫星中最外侧）',
            diameter: '4,821 km（太阳系第三大卫星，接近水星）',
            mass: '1.076 × 10²³ kg（约为月球的 1.46 倍）',
            rotationPeriod: '16.69 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '16.69 地球日',
            surfaceTemp: '约 -108 °C ~ -193 °C',
            distanceAU: 5.204,
            lightMinutes: 43.28,
            distanceFromSun: '约 5.204 AU（约 43.28 光分，木星外侧辐射较低区）',
            gravityG: 0.126,
            highlights: '太阳系表面最古老、撞击坑最密集的天体之一，几乎没有剧烈的内生板块或火山活动；深炭色冰岩外壳上点缀着大量暴露新鲜亮冰的撞击坑，其中多环巨型盆地瓦尔哈拉（Valhalla）直径约 3,800 km；位于木星主强辐射带之外，被视作未来人类建设木星系前进基地的理想候选地。',
            explorationHistory: '1610 年由伽利略发现；1979 年旅行者 1/2 号测绘了其超过一半的表面；1990 年代末伽利略号通过重力与磁场探测暗示其深处也可能存在微弱的地下咸水层，并证实其仅具备极其稀薄的二氧化碳外逸层。',
            aliases: ['callisto', 'Callisto', '木卫四', '卡利斯托', '木卫四 · 卡利斯托', 'jupiter.callisto'],
            intro: '木卫四（卡利斯托，Callisto）是四颗伽利略卫星中最靠外、也是地质最为安静古老的一颗。它的深暗色表面布满了数十亿年来累积的撞击坑，明亮的冰岩撞击放射纹如星点般点缀在黑色表层之上，尤以直径约 3,800 公里的瓦尔哈拉多环盆地最为壮观。由于地处木星最强辐射带之外，辐射剂量远低于其他三颗伽利略卫星，木卫四被视为未来深空探索设立木星基地的理想站点。',
            quiz: [
                {
                    question: '为什么木卫四被认为比木卫一、二、三更适合未来建立木星系载人基地？',
                    options: ['它距离太阳最近最暖和', '它位于木星主强辐射带之外，辐射较低且地质稳定', '它拥有可供呼吸的氧气大气', '它表面全是液态淡水'],
                    answerIndex: 1,
                    explanation: '木卫四轨道距木星约 188 万公里，避开了木星最致命的赤道辐射带，环境相对安全且稳定。'
                },
                {
                    question: '木卫四暗黑表面上随处可见的明亮白色星点通常是什么？',
                    options: ['活跃的火山熔岩口', '陨石撞击翻出的新鲜水冰', '城市灯光', '甲烷云朵'],
                    answerIndex: 1,
                    explanation: '撞击事件击穿表层暗色尘埃岩屑后，露出底下反照率很高的明亮冰层，形成鲜明的星点撞击坑。'
                }
            ]
        },
        titan: {
            id: 'titan',
            name: '土卫六 · 泰坦',
            en: 'Titan',
            type: '土星最大天然卫星',
            parentId: 'saturn',
            parentPlanet: '土星 (Saturn)',
            orbitRadius: '约 1,221,870 km',
            diameter: '5,150 km（太阳系第二大卫星，大于水星）',
            mass: '1.345 × 10²³ kg（约为月球的 1.83 倍）',
            rotationPeriod: '15.95 地球日（与公转同步，潮汐锁定）',
            orbitalPeriod: '15.95 地球日',
            surfaceTemp: '约 -179.5 °C（93.7 K）',
            distanceAU: 9.582,
            lightMinutes: 79.69,
            distanceFromSun: '约 9.582 AU（约 79.69 光分，环绕土星）',
            gravityG: 0.138,
            highlights: '太阳系唯一拥有浓厚大气层的卫星（以氮气为主占约 95%，含约 5% 甲烷，地表气压约为地球的 1.45 倍）；也是地球以外已知唯一表面存在稳定液态湖泊、河流与降雨循环的天体，不过其“水”是由液态甲烷和乙烷构成的低温烃类海洋；橘黄色有机气溶胶雾霾屏蔽了地表，化学环境酷似早期地球。',
            explorationHistory: '1655 年由荷兰天文学家惠更斯发现；1980 年旅行者 1 号近距飞掠证实其浓密氮气大气；2004–2017 年卡西尼号多次用雷达穿透雾霾测绘出北极巨大甲烷海（如克拉肯海）；2005 年 1 月 14 日欧洲航天局“惠更斯号”（Huygens）成功着陆泰坦表面，创下人类航天器在外太阳系天体软着陆的历史纪录；NASA 计划发射“蜻蜓号”（Dragonfly）旋翼探测器飞跃探索其沙丘与有机分子。',
            aliases: ['titan', 'Titan', '土卫六', '泰坦', '土卫六 · 泰坦', 'titanGroup', 'saturn.titan'],
            intro: '土卫六（泰坦，Titan）是土星最大的卫星，也是太阳系第二大卫星。它是太阳系唯一拥有浓厚大气层的卫星，大气以氮气为主并富含甲烷，表面气压高达地球的 1.45 倍，高层悬浮的橙金色有机雾霾将其严密包裹。2005 年“惠更斯号”探测器成功着陆泰坦表面，配合卡西尼号的雷达测绘，人类证实这颗极寒星球上流淌着液态甲烷与乙烷组成的河流和湖泊，宛如冻结在低温下的“另一个地球”。',
            quiz: [
                {
                    question: '土卫六表面稳定存在的湖泊与河流是由什么液体构成的？',
                    options: ['液态水', '液态甲烷和乙烷', '液态二氧化碳', '液态硫酸'],
                    answerIndex: 1,
                    explanation: '在约 -180 °C 的极寒环境中，水冰坚硬如岩石，而甲烷与乙烷则能以液态形式循环形成降雨、河流与湖海。'
                },
                {
                    question: '哪艘探测器于 2005 年成功在外太阳系的土卫六表面实现了历史性软着陆？',
                    options: ['毅力号', '惠更斯号（Huygens）', '旅行者 2 号', '朱诺号'],
                    answerIndex: 1,
                    explanation: '由卡西尼号携带的欧洲航天局惠更斯号着陆器在浓厚氮气大气中乘降落伞缓缓降落于泰坦表面，传回了珍贵的一手影像与大气数据。'
                }
            ]
        },
        iss: {
            id: 'iss',
            name: '国际空间站',
            en: 'ISS',
            type: '近地轨道载人空间站',
            diameter: '约 109 m（桁架总展宽）',
            mass: '约 450 吨（4.5 × 10⁵ kg，约地球质量的 7.5 × 10⁻²⁰ 倍）',
            rotationPeriod: '约 92.7 分钟（对地定向姿态，始终以同一面朝向地球）',
            orbitalPeriod: '约 92.7 分钟（绕地球一周，平均轨道高度约 408 km）',
            surfaceTemp: '舱外 -157 °C ~ 121 °C / 舱内约 22 °C',
            distanceAU: 1.0,
            lightMinutes: 8.32,
            distanceFromSun: '约 1.000 AU（约 8.32 光分，距地表平均约 408 km）',
            gravityG: 0,
            gravityNote: '轨道微重力（失重环境，约 10⁻⁶ g；该高度地球引力仍约为地表 89%）',
            intro: '国际空间站是人类在近地轨道上建造的最大规模永久性载人空间实验平台，由多国联合运营。它以每秒约 7.66 公里的速度绕地球高速飞行，每天可以让航天员欣赏到大约 16 次日出和日落。舱内的微重力环境并非因为没有地球引力，而是空间站始终在绕地球进行自由落体运动。',
            quiz: [
                {
                    question: '国际空间站上的航天员每天大约能看到多少次日出？',
                    options: ['1 次', '4 次', '约 16 次', '约 50 次'],
                    answerIndex: 2,
                    explanation: '空间站约每 92.7 分钟绕地球一圈，24 小时内大约会经历 15.5~16 次昼夜交替。'
                },
                {
                    question: '国际空间站里的人和物体处于失重状态，主要原因是什么？',
                    options: ['高度已完全脱离地球引力', '舱内安装了反重力装置', '空间站与航天员一起绕地球高速自由落体', '真空环境没有重量'],
                    answerIndex: 2,
                    explanation: '在 408 km 高空地球引力仍有地表的约 89%，失重感来自高速轨道飞行产生的持续自由落体状态。'
                }
            ]
        },
        parker: {
            id: 'parker',
            name: '帕克太阳探测器',
            en: 'Parker Solar Probe',
            isProbe: true,
            image: './assets/probes/parker.jpg',
            type: 'NASA / JHUAPL · 2018 · 日冕近日点高椭圆轨',
            diameter: '约 3 m（碳复合材料隔热罩直径 2.3 m）',
            mass: '约 685 kg（发射质量）',
            rotationPeriod: '三轴稳定定向（隔热罩始终正对太阳）',
            orbitalPeriod: '约 88 天（多次借力金星持续压低近日点）',
            surfaceTemp: '隔热罩向阳面可达约 1,370 °C / 背面仪器区约 30 °C',
            distanceAU: 0.046,
            lightMinutes: 0.38,
            distanceFromSun: '最近约 610 万 km（深入太阳外层日冕大气）',
            gravityG: 0,
            gravityNote: '深空自由飞行微重力环境',
            intro: '帕克太阳探测器由 NASA 于 2018 年发射，是人类历史上距离太阳最近、飞行速度最快的人造航天器。它依托 11.4 厘米厚的碳-碳复合隔热罩直入日冕层，通过七次金星引力弹弓不断压低轨道近日点，揭示太阳风加速机制与日冕反常高温之谜。',
            quiz: [
                {
                    question: '帕克太阳探测器如何在极近太阳的环境中保护精密仪器？',
                    options: ['用液氮不断泼洒降温', '依靠厚重的碳复合材料隔热罩始终遮挡太阳', '只在日全食期间飞行', '用铝箔反射全部可见光即可'],
                    answerIndex: 1,
                    explanation: '探测器前端约 11.4 cm 厚的碳-碳复合隔热罩能承受上千摄氏度高温，使背面仪器区保持在约 30 °C 的舒适温度。'
                },
                {
                    question: '帕克太阳探测器借助哪颗行星的引力弹弓不断靠近太阳？',
                    options: ['水星', '金星', '火星', '木星'],
                    answerIndex: 1,
                    explanation: '探测器通过多次飞掠金星借力减速，逐步缩小轨道近日点，最终深入太阳日冕层。'
                }
            ]
        },
        jwst: {
            id: 'jwst',
            name: '詹姆斯·韦布太空望远镜',
            en: 'James Webb Space Telescope',
            isProbe: true,
            image: './assets/probes/jwst.jpg',
            type: 'NASA / ESA / CSA · 2021 · 日地 L2 晕轮轨',
            diameter: '主镜口径 6.5 m（18 块镀金铍金属六边形子镜）',
            mass: '约 6.16 吨（发射质量）',
            rotationPeriod: '三轴精密指向稳定',
            orbitalPeriod: '与地球同步绕日（约 365.25 天），绕 L2 点晕轮周期约 180 天',
            surfaceTemp: '遮阳罩向阳面约 85 °C / 冷面仪器低至约 -233 °C',
            distanceAU: 1.01,
            lightMinutes: 8.4,
            distanceFromSun: '距地球约 150 万 km（日地拉格朗日 L2 点外侧）',
            gravityG: 0,
            gravityNote: '日地 L2 点晕轮轨道微重力环境',
            intro: '詹姆斯·韦布太空望远镜由 NASA、ESA 与 CSA 联合研制，于 2021 年发射并驻留日地 L2 点。它配备网球场大小的五层隔热遮阳罩和 6.5 米镀金主镜，专攻红外波段观测，能够穿透星际尘埃回望宇宙第一代星系，并分析系外行星大气光谱。',
            quiz: [
                {
                    question: '韦布望远镜为什么选择驻留在日地 L2 点？',
                    options: ['离太阳最近能获更多光照', '便于遮阳罩同时挡住太阳、地球和月球的热辐射', '可以随时用火箭加注燃料', '那里空气阻力更小'],
                    answerIndex: 1,
                    explanation: '在日地 L2 点，太阳、地球和月球基本位于同一方向，五层遮阳罩可同时屏蔽三者的热量，保持红外望远镜极低温。'
                },
                {
                    question: '韦布望远镜的主镜由多少块镀金六边形子镜拼接而成？',
                    options: ['6 块', '12 块', '18 块', '36 块'],
                    answerIndex: 2,
                    explanation: '主镜由 18 块超轻镀金铍镜拼接而成，折叠装入火箭发射后再在太空中精密展开对齐。'
                }
            ]
        },
        queqiao2: {
            id: 'queqiao2',
            name: '鹊桥二号中继星',
            en: 'Queqiao-2 Relay Satellite',
            isProbe: true,
            image: './assets/probes/queqiao2.svg',
            type: 'CNSA · 2024 · 环月大椭圆冻结轨',
            diameter: '伞状抛物面中继天线口径 4.2 m',
            mass: '约 1.2 吨（发射质量）',
            rotationPeriod: '三轴稳定定向（天线对月/对地双链路切换）',
            orbitalPeriod: '约 24 小时（24 小时环月大椭圆冻结轨道）',
            surfaceTemp: '舱外 -150 °C ~ 120 °C（随月食与光照变化）',
            distanceAU: 1.0,
            lightMinutes: 8.32,
            distanceFromSun: '约 1.000 AU（距月球近月点约 200–300 km、远月点约 1.6 万 km）',
            gravityG: 0,
            gravityNote: '环月大椭圆冻结轨道微重力环境',
            intro: '鹊桥二号是中国国家航天局（CNSA）于 2024 年发射的新一代月球中继通信卫星，运行于 24 小时环月大椭圆冻结轨道。它凭借 4.2 米口径星载伞状天线，稳定打通月球背面南极区域与地球之间的通信链路，为嫦娥六号等月背采样与探月任务提供关键中继支持。',
            quiz: [
                {
                    question: '为什么月球背面探测任务需要“鹊桥二号”这样的中继星？',
                    options: ['月球背面没有阳光', '月球自身遮挡了月背与地球之间的直线无线电信号', '地球大气无法接收月背信号', '月背重力会偏转无线电波'],
                    answerIndex: 1,
                    explanation: '由于潮汐锁定，月球背面始终背对地球，无线电波无法穿透月球岩石，必须经由中继卫星转发。'
                },
                {
                    question: '鹊桥二号采用的“环月大椭圆冻结轨”最大的优势是什么？',
                    options: ['耗费极少推进剂即可长期稳定并延长对月背南极覆盖时间', '可以随时在月面降落充电', '速度比光速还快', '能同时看到太阳和火星'],
                    answerIndex: 0,
                    explanation: '冻结轨道在月球非球形引力与地球摄动下仍能保持近月点参数稳定，并让卫星大部分时间悬停于月球南极上空提供通信覆盖。'
                }
            ]
        },
        tianwen1: {
            id: 'tianwen1',
            name: '天问一号',
            en: 'Tianwen-1 Mars Mission',
            isProbe: true,
            image: './assets/probes/tianwen1.jpg',
            type: 'CNSA · 2020 · 环火大椭圆极轨',
            diameter: '太阳翼展开跨度约 12 m（高分辨率相机口径 0.38 m）',
            mass: '约 5 吨（发射总质量，含环绕器与着陆巡视组合体）',
            rotationPeriod: '三轴稳定定向（对火遥感与对地通信切换）',
            orbitalPeriod: '约 7.8 小时（遥感使命大椭圆极轨）',
            surfaceTemp: '火星轨道外冷端约 -130 °C',
            distanceAU: 1.52,
            lightMinutes: 12.67,
            distanceFromSun: '约 1.524 AU（环绕火星运行，近火点约 265 km）',
            gravityG: 0,
            gravityNote: '环火轨道微重力环境（火星表面重力约 0.38 g）',
            intro: '天问一号是中国首次自主火星探测任务，由 CNSA 于 2020 年发射，一次性成功实现火星“绕、着、巡”三大目标。环绕器在环火极轨持续开展全球遥感探测，祝融号火星车则在乌托邦平原完成了表面巡视与地下雷达探测，获取了珍贵的火星地质与水冰线索。',
            quiz: [
                {
                    question: '天问一号在单次任务中同时完成了哪三大里程碑？',
                    options: ['飞掠、撞击、采样返回', '环绕、着陆、巡视（绕、着、巡）', '载人登火、建站、返航', '发射、对接、空间站维修'],
                    answerIndex: 1,
                    explanation: '天问一号是世界上首次通过一次发射同时实现火星环绕、着陆与火星车巡视探测的任务。'
                },
                {
                    question: '天问一号搭载的“祝融号”火星车着陆在火星的哪个区域？',
                    options: ['奥林匹斯山顶', '乌托邦平原南部', '水手谷底部', '北极冰盖'],
                    answerIndex: 1,
                    explanation: '祝融号安全着陆于火星北半球地势相对平坦的乌托邦平原南部，这一区域曾被认为可能存在古海洋沉积。'
                }
            ]
        },
        juno: {
            id: 'juno',
            name: '朱诺号木星探测器',
            en: 'Juno Jupiter Orbiter',
            isProbe: true,
            image: './assets/probes/juno.jpg',
            type: 'NASA / JPL · 2011 · 木星极轨大椭圆轨',
            diameter: '三翼太阳能帆板总展宽约 20 m',
            mass: '约 3.62 吨（发射质量）',
            rotationPeriod: '自旋稳定（约 2 转/分钟，稳定扫描木星磁场）',
            orbitalPeriod: '早期约 53 天，后缩短至约 33 天',
            surfaceTemp: '远离太阳，深空面板工作温度约 -100 °C 以下',
            distanceAU: 5.2,
            lightMinutes: 43.2,
            distanceFromSun: '约 5.20 AU（环绕太阳系最大行星木星）',
            gravityG: 0,
            gravityNote: '木星极轨微重力环境（强辐射与极强磁场区）',
            intro: '朱诺号由 NASA 于 2011 年发射、2016 年进入木星极轨，是人类首颗在外太阳系主要依靠巨型太阳能帆板供电的探测器。它以高偏心极轨一次次掠过木星云顶与强辐射带，近距离探测木星极光、大红斑深层结构、内部引力场及多颗伽利略卫星。',
            quiz: [
                {
                    question: '朱诺号在远离太阳的木星轨道上使用什么作为主要能源？',
                    options: ['核电池（RTG）', '三片超长太阳能帆板', '氢氧燃料电池', '风力发电机'],
                    answerIndex: 1,
                    explanation: '朱诺号是首颗在木星距离依靠太阳能供电的探测器，三片约 9 米长的高效帆板使其展开总宽约 20 米。'
                },
                {
                    question: '朱诺号为什么采取极地大椭圆轨道飞掠木星？',
                    options: ['为了更接近太阳充电', '避开木星赤道附近最致命的强辐射带，并完整观测两极极光', '方便每天回到地球维修', '避免碰到土星环'],
                    answerIndex: 1,
                    explanation: '木星赤道辐射带极强，大椭圆极轨既能让探测器每次快速穿过危险区，又可对木星南北两极和全球磁场进行全面测绘。'
                }
            ]
        },
        comet: {
            id: 'comet',
            name: '哈雷彗星 (1P/Halley)',
            en: '1P/Halley',
            type: '短周期冰质大彗星（水冰 / 干冰 / 硅酸盐尘埃）',
            diameter: '约 15 × 8 km 不规则花生状暗黑岩冰核（反照率仅约 0.04，是太阳系最暗天体之一）',
            mass: '约 2.2 × 10^14 kg',
            rotationPeriod: '约 2.2–7.4 天（不规则冰核翻滚）',
            orbitalPeriod: '约 75–76 年（最近一次 1986 年，下一次 2061 年）',
            surfaceTemp: '远日点低至 -200 °C 以下 / 近日点升华剧烈喷发',
            distanceAU: 0.59,
            lightMinutes: 4.9,
            distanceFromSun: '高偏心率逆行椭圆轨道（e ≈ 0.967，近日点 0.59 AU，远日点 35.1 AU）',
            gravityG: 0.0001,
            gravityNote: '彗核微弱引力（极易产生气体喷流与尘埃逃逸）',
            intro: '哈雷彗星 (1P/Halley) 是人类历史上最早确认的短周期彗星，回归周期约 75–76 年（最近一次 1986 年，下一次 2061 年）。其彗核为约 15 × 8 km 的不规则花生状暗黑岩冰核，反照率仅约 0.04，是太阳系最暗天体之一。沿高偏心率逆行椭圆轨道（e ≈ 0.967，近日点 0.59 AU，远日点 35.1 AU）逼近太阳时，冰层受热升华形成彗发并拖出双尾：由太阳风推动的青蓝色电离气体离子尾（严格背离太阳），以及受阳光辐射压推开的暖白色尘埃尾（沿轨道微弯）。',
            quiz: [
                {
                    question: '彗星的青蓝色离子尾始终指向什么方向？',
                    options: ['严格沿着彗星飞行的反方向', '始终严格背离太阳方向', '始终指向地球', '垂直于太阳系黄道面'],
                    answerIndex: 1,
                    explanation: '高速太阳风会将电离气体直接向外吹散，因此离子尾在轨道上无论彗星逼近还是远离太阳，都严格背离太阳。'
                },
                {
                    question: '为什么彗星的尘埃尾通常会呈现柔和的弯曲弧线？',
                    options: ['太阳光压作用较弱且尘埃颗粒保持惯性沿轨道拖曳', '受到月球引力牵引', '彗星表面刮台风', '地球磁场偏转所致'],
                    answerIndex: 0,
                    explanation: '质量较大的尘埃颗粒受太阳辐射压加速度较小，会一边向外扩散一边滞后于彗星轨道，从而形成弯曲的暖白色尘埃尾。'
                }
            ]
        }
    };

    // 统一 ID 与中英文别名映射（支持 3D 对象名、规范 ID、英文名及中文展示名精确检索）
    const SOLAR_EDU_ALIASES = {};
    Object.keys(SOLAR_EDU_DATA).forEach(key => {
        const entry = SOLAR_EDU_DATA[key];
        const registerAlias = alias => {
            if (!alias) return;
            const raw = String(alias).trim();
            if (!raw) return;
            SOLAR_EDU_ALIASES[raw] = key;
            SOLAR_EDU_ALIASES[raw.toLowerCase()] = key;
        };
        registerAlias(key);
        if (entry) {
            registerAlias(entry.id);
            registerAlias(entry.name);
            registerAlias(entry.en);
            if (Array.isArray(entry.aliases)) {
                entry.aliases.forEach(registerAlias);
            }
        }
    });

    function resolveEduId(keyOrAlias) {
        if (keyOrAlias == null) return null;
        const raw = String(keyOrAlias).trim();
        if (!raw) return null;
        if (Object.prototype.hasOwnProperty.call(SOLAR_EDU_DATA, raw)) return raw;
        const lower = raw.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(SOLAR_EDU_DATA, lower)) return lower;
        if (Object.prototype.hasOwnProperty.call(SOLAR_EDU_ALIASES, raw)) return SOLAR_EDU_ALIASES[raw];
        if (Object.prototype.hasOwnProperty.call(SOLAR_EDU_ALIASES, lower)) return SOLAR_EDU_ALIASES[lower];
        return null;
    }

    // 挂载到全局命名空间供 js/main.js 与科普面板读取
    global.SOLAR_EDU_DATA = SOLAR_EDU_DATA;
    global.SOLAR_EDU_ALIASES = SOLAR_EDU_ALIASES;
    global.resolveSolarEduId = resolveEduId;
    global.SOLAR_DATA = {
        TEXTURE_PATHS,
        PLANET_DATA,
        INITIAL_PHASES,
        MOON_DATA,
        EARTH_ORBITERS_DATA,
        GALILEAN_MOONS_DATA,
        TITAN_DATA,
        COMET_DATA,
        DEFAULT_CONFIG,
        VISUAL_PRESETS,
        SOLAR_EDU_DATA,
        SOLAR_EDU_ALIASES,
        resolveEduId
    };
})(window);
