        const planetTextureCache = new Map();
        function loadPlanetTexture(name) {
            if (!planetTextureCache.has(name)) {
                const tex = new THREE.TextureLoader().load('./assets/textures/' + name + '_2k.jpg');
                tex.encoding = THREE.sRGBEncoding;
                tex.anisotropy = 8;
                planetTextureCache.set(name, tex);
            }
            return planetTextureCache.get(name);
        }
        function makePlanetMaterial(name, rocky, legacy) {
            const tex = loadPlanetTexture(name);
            const material = new THREE.MeshStandardMaterial({
                color: 0xffffff, map: tex, roughness: rocky ? 1.0 : 0.88,
                metalness: 0, envMapIntensity: 0,
                bumpMap: rocky ? tex : null, bumpScale: rocky ? 0.002 : 0
            });
            material.uniforms = legacy.uniforms;
            return material;
        }
        const surfaceTextureCache = new Map();

        function getSurfaceTexture(kind, linear = false, renderer, createGoldFoilTextureFn) {
            const key = kind + (linear ? ':linear' : ':color');
            if (surfaceTextureCache.has(key)) return surfaceTextureCache.get(key);
            let tex;
            if (kind === 'foilBump') {
                tex = createGoldFoilTextureFn();
            } else {
                const size = 256;
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = size;
                const ctx = canvas.getContext('2d');
                const palettes = {
                    solarBlue: [27, 59, 119], solarCopper: [145, 85, 39],
                    module: [213, 220, 225], truss: [157, 165, 171],
                    foil: [210, 158, 57], dish: [208, 216, 221],
                    titanium: [73, 82, 90], rtg: [37, 43, 49]
                };
                const base = palettes[kind];
                if (!base) throw new Error('Unknown surface texture: ' + kind);
                const image = ctx.createImageData(size, size);
                const pixels = image.data;
                for (let y = 0; y < size; y++) {
                    for (let x = 0; x < size; x++) {
                        let hash = Math.imul(x + 17, 374761393) ^ Math.imul(y + 43, 668265263);
                        hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
                        const grain = ((hash ^ (hash >>> 16)) >>> 0) / 4294967295 - 0.5;
                        let light = 1.0 + grain * 0.065;
                        if (kind === 'foil') {
                            light += 0.18 * Math.sin(x * 0.19 + 2 * Math.cos(y * 0.12))
                                   + 0.12 * Math.cos(y * 0.29 - 2 * Math.sin(x * 0.17));
                        } else if (kind === 'truss' || kind === 'titanium') {
                            light += 0.08 * Math.sin(y * 1.7) + 0.035 * Math.cos(y * 0.19 + x * 0.03);
                            if (kind === 'titanium') light += 0.07 * Math.sin(x * 0.09) * Math.cos(y * 0.11);
                        }
                        const i = (y * size + x) * 4;
                        for (let c = 0; c < 3; c++) pixels[i + c] = Math.max(0, Math.min(255, base[c] * light));
                        pixels[i + 3] = 255;
                    }
                }
                ctx.putImageData(image, 0, 0);
                function line(x1, y1, x2, y2, color, width = 1) {
                    ctx.strokeStyle = color; ctx.lineWidth = width;
                    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
                }
                if (kind === 'solarBlue' || kind === 'solarCopper') {
                    for (let x = 0; x < size; x += 32) {
                        line(x + 0.5, 0, x + 0.5, size, 'rgba(10,16,25,0.85)', 3);
                        line(x + 2.5, 0, x + 2.5, size, 'rgba(200,211,220,0.75)');
                        for (let k = 8; k < 32; k += 8)
                            line(x + k + 0.5, 0, x + k + 0.5, size, 'rgba(185,199,213,0.34)');
                    }
                    for (let y = 0; y < size; y += 16)
                        line(0, y + 0.5, size, y + 0.5, 'rgba(170,188,205,0.62)', 1);
                } else if (kind === 'module') {
                    for (let y = 0; y < size; y += 64) {
                        for (let x = 0; x < size; x += 64) {
                            ctx.fillStyle = ((x + y) / 64) % 2 ? 'rgba(146,159,169,0.22)' : 'rgba(237,240,241,0.20)';
                            ctx.fillRect(x + 2, y + 2, 60, 60);
                            ctx.fillStyle = 'rgba(80,89,96,0.55)';
                            for (const dx of [5, 59]) for (const dy of [5, 59]) ctx.fillRect(x + dx, y + dy, 2, 2);
                        }
                        line(0, y + 0.5, size, y + 0.5, 'rgba(84,95,106,0.55)');
                        line(y + 0.5, 0, y + 0.5, size, 'rgba(84,95,106,0.55)');
                    }
                } else if (kind === 'truss' || kind === 'titanium') {
                    for (let y = 0; y < size; y += 12)
                        line(0, y + 0.5, size, y + 0.5, 'rgba(22,29,35,0.20)');
                } else if (kind === 'dish') {
                    // Lathe UV: horizontal lines become rings, vertical lines become ribs.
                    for (let y = 0; y < size; y += 16)
                        line(0, y + 0.5, size, y + 0.5, 'rgba(76,88,98,0.50)');
                    for (let x = 0; x < size; x += 8)
                        line(x + 0.5, 0, x + 0.5, size, 'rgba(90,102,112,0.42)');
                } else if (kind === 'rtg') {
                    for (let x = 0; x < size; x += 12) {
                        line(x + 0.5, 0, x + 0.5, size, 'rgba(6,10,14,0.85)', 3);
                        line(x + 3.5, 0, x + 3.5, size, 'rgba(99,109,118,0.45)');
                    }
                }
                if (linear) {
                    const gray = ctx.getImageData(0, 0, size, size);
                    for (let i = 0; i < gray.data.length; i += 4) {
                        const v = gray.data[i] * 0.2126 + gray.data[i + 1] * 0.7152 + gray.data[i + 2] * 0.0722;
                        gray.data[i] = gray.data[i + 1] = gray.data[i + 2] = v;
                    }
                    ctx.putImageData(gray, 0, 0);
                }
                tex = new THREE.CanvasTexture(canvas);
            }
            tex.encoding = linear ? THREE.LinearEncoding : THREE.sRGBEncoding;
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            if (kind === 'solarBlue' || kind === 'solarCopper') tex.repeat.set(1, 2.5);
            const maxAniso = renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 8;
            tex.anisotropy = Math.min(8, maxAniso);
            surfaceTextureCache.set(key, tex);
            return tex;
        }
window.SOLAR_TEXTURES = { loadPlanetTexture, makePlanetMaterial, getSurfaceTexture };
