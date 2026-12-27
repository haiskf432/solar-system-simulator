# 太阳系电影级实时物理模拟器 (Solar System Cinematic Simulator)

基于 **Three.js r128** 构建的零构建步骤、纯静态部署太阳系实时 3D 物理模拟器。融合 HDR 自动曝光、4 级金字塔 Bloom、太阳日冕与大气散射着色器、电影级垂直升空无缝 3D 接管开场、多机位天文演示、折叠式天然卫星科普百科与可交互音频控制面板，全面支持 Web 在线体验、Windows 桌面端（`.exe`）与 Android（`.apk`）三端分发。

---

## 核心特性

- **Three.js r128 太阳系实时物理模拟**：自研 GLSL 着色器与后处理管线（HDR 自动曝光、4 级金字塔 Bloom、色散与电影暗角），呈现太阳日冕、地球昼夜灯光与云层、土星光环透光、小行星带、哈雷彗星核、国际空间站（ISS）及多款深空探测器（帕克、韦布、鹊桥二号、天问一号、朱诺号），并支持标准日心 / 银河螺旋航行 / 猎户臂宏观俯瞰切换。
- **垂直升空无缝 3D 接管开场**：进入页面全屏播放开场短片（`./assets/opening/intro.mp4`），尾帧与 3D 地球大气弧线叠化衔接，平滑交接给实时交互视角；支持 `Space` / `Esc` 或点击跳过，资源加载失败或受限时自动静默降级。
- **日全食 / 空间站多机位预设**：底部集成「日全食与贝利珠」「四季与黄赤交角」「空间站低轨巡航」「太阳系全景俯瞰」等一键演示，「更多镜头」内含 6 组自动循环**导演巡航**分镜与天体/探测器特写机位。
- **含 8 颗潮汐锁定天然卫星的折叠式科普百科**：点击 3D 天体或标签即可展开交互式百科卡片，内置可折叠的 8 颗潮汐锁定天然卫星快速导航、表面重力体重换算与趣味问答；底部时间栏支持正/倒流时间倍率及「教学示意 / 相对真实」比例尺平滑切换。
- **全程无缝续播与本地换歌面板**：右上角毛玻璃音频面板支持一键开启/关停、0%–100% 音量调节、「电影原声 / 深空环境音」双模式无缝切换、直接导入本地音频替换当前 BGM，以及一键恢复默认原声。
- **跨端与手机横屏适配**：全站静态资源统一为 `./` 相对路径，移动端像素比限制为 `Math.min(window.devicePixelRatio, 1.5)`，并针对手机横屏（如 `844×390`、`740×360`）提供紧凑避让 HUD 与安全区适配。

---

## 目录结构

```text
.
├── index.html                        # 主入口与 HUD 结构
├── css/style.css                     # 全局界面、科普卡片与开场播放器样式
├── js/                               # 场景渲染、着色器、百科、开场与音频脚本
├── libs/                             # 本地化 Three.js r128 与 GLTFLoader
├── assets/
│   ├── opening/                      # 开场视频 (intro.mp4) 与默认原声 (intro-bgm.mp3)
│   ├── models/                       # 航天器、火卫与彗星核 GLB 模型及 manifest.json
│   ├── textures/                     # 太阳、地球与八大行星纹理
│   └── probes/                       # 探测器图鉴配图
├── scripts/                          # dist/ 资源整理与图标生成脚本
├── src-tauri/                        # Tauri v2 Windows 桌面端打包配置
├── capacitor.config.json             # Capacitor Android 打包配置
├── .github/workflows/                # Pages / Windows / Android 自动化工作流
├── LICENSE                           # MIT 源代码开源协议
├── THIRD_PARTY_NOTICES.md            # 第三方库与多媒体素材合规清单
└── 启动大阳系.bat                    # Windows 一键启动本地静态服务脚本
```

---

## 运行与获取方式

### 1. 本地运行方式

> 请通过本地 HTTP 服务器访问，**不要直接双击 `index.html`（`file://` 协议）**，否则浏览器安全策略会阻止 GLB 模型、贴图和音频解码。

- **Windows 快捷启动**：双击根目录下的 [启动大阳系.bat](./启动大阳系.bat)，自动启动静态服务并打开 `http://localhost:8000`。
- **Python 3**：
  ```bash
  python -m http.server 8000
  ```
  浏览器访问 `http://localhost:8000`。
- **Node.js**：
  ```bash
  npx serve -l 8000
  ```
  浏览器访问 `http://localhost:8000`。

### 2. 常用快捷键

| 按键 | 功能 |
| :--- | :--- |
| `Space` / `Esc`（开场期间） | 跳过开场动画并直接切入 3D 交互场景 |
| `Space`（正常运行） | 暂停 / 恢复公转模拟 |
| `H` | 进入 / 退出纯净壁纸模式 |
| `Tab`（纯净模式下） | 切换近景 / 全景壁纸视角 |
| `M` | 快速开启 / 关闭音频 |
| `D` | 展开 / 收起右侧画质与开发者调试面板 |
| `C` | 开启 / 退出导演巡航分镜 |
| `Esc` | 依次关闭音频面板 /「更多镜头」菜单 / 百科卡片，或退出纯净模式 |

### 3. 自定义音乐方式

- **临时切换与本地换歌（无需改文件）**：点击右上角「深空音效」按钮展开音频面板，可**一键开启/关停音乐**、调节音量、在 **「电影原声 / 深空环境音」** 间切换、点击 **「📁 更换本地音乐」** 导入浏览器支持的本地音频（仅在当前会话内存中播放，不上传服务器），或点击 **「恢复默认」** 切回默认原声。
- **永久替换默认配乐**：将自定义音频（推荐 MP3）重命名为 `intro-bgm.mp3`，覆盖替换 `./assets/opening/intro-bgm.mp3` 即可生效。若该文件被移除或解码失败，播放器会自动静默回退至内置程序化深空环境音。

### 4. 在线体验与安装包获取（GitHub Pages / Actions）

- **GitHub Pages 在线体验**：推送至 `main`/`master` 或手动触发 **Actions → Deploy GitHub Pages**（[deploy-pages.yml](./.github/workflows/deploy-pages.yml)），自动执行 `npm run prepare:web` 并将 `dist/` 发布到 GitHub Pages，支持任意子路径访问。
- **Windows 桌面端（`.exe`）**：前往仓库 **Actions → Build Windows Desktop App (Tauri v2)**（[build-windows.yml](./.github/workflows/build-windows.yml)），运行完成后下载 Artifact **`solar-system-simulator-windows-exe`**，内含 **NSIS 安装包（`.exe`）** 与 **绿色免安装主程序 `solar-system-simulator.exe`**。
- **Android 客户端（`.apk`）**：前往仓库 **Actions → Build Android APK (Capacitor)**（[build-android.yml](./.github/workflows/build-android.yml)），运行完成后下载 Artifact **`solar-system-simulator-android-apk`** 即可直接安装体验（默认横屏、硬件加速，已完整打入开场视频与配乐）。

---

## 致谢与合规声明

本仓库严格区分**源代码开源协议**与**第三方/媒体素材许可**：

- **渲染引擎**：[Three.js](https://threejs.org/) **r128**（含 `GLTFLoader`），遵循 MIT License。
- **天文纹理与 3D 模型**：行星与地球纹理参考 **NASA Visible Earth**（Public Domain）与 **Solar System Scope**（CC BY 4.0，公开分发时须保留署名）；航天器、火卫与彗星核 GLB 模型来源详见 [manifest.json](./assets/models/manifest.json)（含 NASA 3D Resources / NASA Science 与公开 WebXR 模型）。
- **开场视听素材**：`./assets/opening/intro.mp4` 与 `./assets/opening/intro-bgm.mp3` 为项目原创/AI 辅助生成与剪辑的展示用媒体资产，**不随源代码按 MIT 自由再授权**；二次分发或商用需遵循原生成平台条款或自行替换为自有版权素材。
- **开源协议与作者署名**：作者 **无名**，原创源代码采用 **[MIT License](./LICENSE)**（`Copyright (c) 2026 无名`）；完整第三方库与多媒体资产合规清单详见 **[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)**。
