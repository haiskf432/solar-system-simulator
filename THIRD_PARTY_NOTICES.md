# 第三方库与多媒体素材合规清单 (Third-Party Notices)

本仓库采用**「代码协议」与「媒体/第三方资产许可」分离声明**原则：

- 根目录 [LICENSE](./LICENSE)（**MIT License**，`Copyright (c) 2026 无名`）仅适用于本仓库的**原创源代码与配置脚本**（如 `index.html`、`css/`、`js/`、`scripts/`、`src-tauri/`）。
- `libs/` 中的第三方开源库继续遵循其各自的原始开源许可证。
- `assets/` 中的天文贴图、3D 模型、探测器配图及 `assets/opening/` 中的开场视听素材，**不随原创源代码按 MIT 协议自由再授权**，使用、二次分发或商用时请遵循以下对应条款。

---

## 一、第三方代码库（`libs/`）

| 文件 | 名称与版本 | 许可证 | 说明 |
| :--- | :--- | :--- | :--- |
| `libs/three.min.js` | [Three.js](https://threejs.org/) r128 | MIT License | WebGL 3D 渲染引擎 |
| `libs/GLTFLoader.js` | Three.js `GLTFLoader` (r128 配套) | MIT License | glTF / GLB 模型加载器 |

### Three.js MIT License 声明

```text
The MIT License

Copyright © 2010-2021 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## 二、天文贴图（`assets/textures/`）

项目在 `index.html`、`js/planets-data.js` 及原 `README.md` 中声明纹理参考 **NASA Visible Earth** 与 **Solar System Scope**。

| 文件 | 用途 | 标注来源与许可 |
| :--- | :--- | :--- |
| `01_day.webp` | 地球日间地表 (Blue Marble) | **NASA Visible Earth**（通常属 Public Domain，建议致谢署名 *NASA Visible Earth*） |
| `02_night.webp` | 地球夜间城市灯光 (Black Marble) | **NASA Visible Earth**（通常属 Public Domain，建议致谢署名 *NASA Visible Earth*） |
| `03_clouds.webp` | 地球云层透明度贴图 | **NASA Visible Earth**（通常属 Public Domain，建议致谢署名 *NASA Visible Earth*） |
| `04_specular.webp` | 地球海陆高光/粗糙度掩膜 | **NASA Visible Earth** 衍生/参考（建议致谢署名 *NASA Visible Earth*） |
| `sun_2k.jpg` | 太阳表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 — *如使用 Solar System Scope 原图，须保留 CC BY 4.0 署名并注明修改情况* |
| `mercury_2k.jpg` | 水星表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `mars_2k.jpg` | 火星表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `jupiter_2k.jpg` | 木星云带贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `saturn_2k.jpg` | 土星表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `uranus_2k.jpg` | 天王星表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `neptune_2k.jpg` | 海王星表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |
| `moon_2k.jpg` | 月球表面贴图 | **Solar System Scope**（**CC BY 4.0**）或 NASA 参考 |

> **CC BY 4.0 署名要求说明**：凡源自 [Solar System Scope Textures](https://www.solarsystemscope.com/textures/) 的贴图，依据 Creative Commons Attribution 4.0 International (CC BY 4.0) 协议，在公开分发与衍生作品中须保留来源署名（*Solar System Scope*）、协议链接（https://creativecommons.org/licenses/by/4.0/），并在做过裁剪、调色或压缩等处理时注明已修改。

---

## 三、3D 模型（`assets/models/`）

各模型具体来源见 `./assets/models/manifest.json`：

| 文件 | 名称 | 来源 | 许可与署名 |
| :--- | :--- | :--- | :--- |
| `iss.glb` | 国际空间站 (ISS) | [NASA-3D-Resources](https://github.com/nasa/NASA-3D-Resources) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA*，不得暗示 NASA 背书） |
| `jwst.glb` | 詹姆斯·韦布空间望远镜 | [NASA-3D-Resources](https://github.com/nasa/NASA-3D-Resources) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA*） |
| `juno.glb` | 朱诺号探测器 | [NASA-3D-Resources](https://github.com/nasa/NASA-3D-Resources) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA*） |
| `parker.glb` | 帕克太阳探测器 | [NASA-3D-Resources](https://github.com/nasa/NASA-3D-Resources) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA*） |
| `phobos.glb` | 火卫一 (Phobos) | [NASA Science (`24878_Phobos_1_1000.glb`)](https://assets.science.nasa.gov/content/dam/science/psd/mars/resources/gltf_files/24878_Phobos_1_1000.glb) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA/JPL*） |
| `deimos.glb` | 火卫二 (Deimos) | [NASA Science (`24879_Deimos_1_1000.glb`)](https://assets.science.nasa.gov/content/dam/science/psd/mars/resources/gltf_files/24879_Deimos_1_1000.glb) | **Public Domain / NASA Media Guidelines**（致谢署名 *NASA/JPL*） |
| `halley_nucleus.glb` | 彗星核参考模型 (67P) | [Physicslibrary/Threejs-WebXR-67P](https://github.com/Physicslibrary/Threejs-WebXR-67P) (`examples/models/67P.glb`) | **待人工核对原仓库许可证**（建议发布前确认上游仓库 `LICENSE` 及原始数据来源如 ESA/Rosetta） |

---

## 四、探测器图鉴配图（`assets/probes/`）

| 文件 | 用途 | 许可状态 |
| :--- | :--- | :--- |
| `parker.jpg` | 帕克太阳探测器配图 | **待人工核对具体来源与署名**（若取自 NASA 官网请按 NASA Media Guidelines 署名） |
| `jwst.jpg` | 韦布空间望远镜配图 | **待人工核对具体来源与署名**（若取自 NASA/ESA/CSA 请按对应说明署名） |
| `juno.jpg` | 朱诺号探测器配图 | **待人工核对具体来源与署名**（若取自 NASA/JPL-Caltech 请按对应说明署名） |
| `tianwen1.jpg` | 天问一号探测器配图 | **待人工核对具体来源与授权**（注意区分公有领域与媒体/机构版权图片） |
| `queqiao2.svg` | 鹊桥二号矢量示意图 | 本项目/矢量示意资源（如属第三方绘制请补充署名） |

---

## 五、开场视听素材（`assets/opening/`）

| 文件 | 大小 | 性质与再授权限制 |
| :--- | :--- | :--- |
| `intro.mp4` | ~21.66 MB | **AI 辅助生成与剪辑的展示用视频资产** |
| `intro-bgm.mp3` | ~4.12 MB | **AI 辅助生成与剪辑的展示用音频资产** |

**重要声明**：
- `assets/opening/intro.mp4` 与 `assets/opening/intro-bgm.mp3` **不随本仓库源代码按 MIT License 自由再授权**。
- 二次分发、修改或用于商业用途前，请先确认并遵循原生成平台的服务条款与版权政策，或直接替换为自有版权/已获正式授权的音视频素材。
- 如移除或替换 `intro-bgm.mp3`，程序会自动静默回退至内置程序化深空环境音，不影响核心功能运行。
