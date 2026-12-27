        const GLSL_NOISE = `
            vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
            vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
            vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
            vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
            float snoise(vec3 v){
                const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
                vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
                vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g;
                vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
                vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
                i=mod289(i);
                vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
                float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
                vec4 j=p-49.0*floor(p*ns.z*ns.z);
                vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
                vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
                vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
                vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
                vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
                vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
                vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
                p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
                vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
                return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
            }
            float fbm(vec3 p){
                float v=0.0, a=0.5;
                for(int i=0;i<4;i++){ v+=a*snoise(p); p=p*2.04+vec3(7.1,3.4,5.2); a*=0.5; }
                return v*0.5+0.5;
            }
            float ridgedFbm(vec3 p){
                float v=0.0, a=0.5;
                for(int i=0;i<4;i++){ v+=a*(1.0-abs(snoise(p))); p=p*2.07+vec3(4.3,2.9,6.1); a*=0.5; }
                return v;
            }
            vec3 hash33(vec3 p){
                p=fract(p*vec3(0.1031,0.1030,0.0973));
                p+=dot(p,p.yxz+33.33);
                return fract((p.xxy+p.yxx)*p.zyx);
            }
            float worley(vec3 p){
                vec3 n=floor(p), f=fract(p);
                float md=8.0;
                for(int k=-1;k<=1;k++){
                    for(int j=-1;j<=1;j++){
                        for(int i=-1;i<=1;i++){
                            vec3 g=vec3(float(i),float(j),float(k));
                            vec3 o=hash33(n+g);
                            vec3 r=g+o-f;
                            float d=dot(r,r);
                            if(d<md) md=d;
                        }
                    }
                }
                return sqrt(md);
            }
            // 物理环形山剖面：碗状坑底 + 隆起坑缘 + 外部溅射坡
            float craterProfile(float d, float rad){
                float x = d / rad;
                if(x > 1.45) return 0.0;
                float bowl = smoothstep(0.0, 0.92, x) - 1.0;
                float rim  = exp(-pow((x - 0.96) / 0.16, 2.0)) * 0.36;
                return bowl * 0.65 * (1.0 - smoothstep(0.85, 1.05, x)) + rim;
            }
            // Oren-Nayar 粗糙月壤/岩质漫反射
            float orenNayar(vec3 N, vec3 L, vec3 V, float rough){
                float ndl=max(dot(N,L),0.0);
                float ndv=max(dot(N,V),0.0);
                float s2=rough*rough;
                float A=1.0-0.5*(s2/(s2+0.33));
                float B=0.45*(s2/(s2+0.09));
                vec3 Lp=normalize(L-N*ndl+vec3(1e-5));
                vec3 Vp=normalize(V-N*ndv+vec3(1e-5));
                float cosPhi=max(0.0,dot(Lp,Vp));
                float sinAlpha=sqrt(max(0.0,1.0-min(ndl,ndv)*min(ndl,ndv)));
                float tanBeta=sqrt(max(0.0,1.0-max(ndl,ndv)*max(ndl,ndv)))/max(0.05,max(ndl,ndv));
                return ndl*(A+B*cosPhi*sinAlpha*tanBeta);
            }
            // 6阶高精细分形噪声（消除低频塑料涂抹感）
            float fbm6(vec3 p){
                float v=0.0, a=0.5;
                for(int i=0;i<6;i++){ v+=a*snoise(p); p=p*2.03+vec3(5.7,3.1,4.9); a*=0.5; }
                return v*0.5+0.5;
            }
            // Lommel-Seeliger 月壤/岩质天体光度函数（还原真空岩石高反差，彻底消除塑料球过渡）
            float lommelSeeliger(float ndl, float ndv){
                float nl = max(ndl, 0.0);
                float nv = max(ndv, 0.0);
                return nl / max(0.06, nl + nv * 0.72);
            }
            // Minnaert 气态巨行星大气临边昏暗函数（还原真实厚重大气球体感）
            float minnaert(float ndl, float ndv, float k){
                float nl = max(ndl, 0.0);
                if(nl <= 0.0001) return 0.0;
                float nv = max(ndv, 0.02);
                return pow(nl, k) * pow(nv, max(0.0, k - 1.0));
            }
            // 叠加无网格周期感的多尺度撞击坑高度场
            float multiCraterField(vec3 p){
                float c1 = craterProfile(worley(p * 2.9 + vec3(0.7, 1.3, 2.1)), 0.44) * 0.50;
                float c2 = craterProfile(worley(p * 6.3 + vec3(4.2, -1.7, 3.5)), 0.38) * 0.30;
                float c3 = craterProfile(worley(p * 13.7 + vec3(-2.1, 5.4, 1.8)), 0.35) * 0.16;
                return c1 + c2 + c3;
            }
        `;

        const SOLAR_SHADERS = {
  "quad": ["varying vec2 vUv;", "void main() {", "    vUv=uv;", "    gl_Position=vec4(position.xy,0.0,1.0);", "}"].join("\n") + "\n",
  "volumeVertex": ["varying vec3 vWorld;", "void main() {", "    vec4 w=modelMatrix*vec4(position,1.0);", "    vWorld=w.xyz;", "    gl_Position=projectionMatrix*viewMatrix*w;", "}"].join("\n") + "\n",
  "volume": ["precision highp float;", "varying vec3 vWorld;", "uniform vec3 uCenter;", "uniform vec3 uAxis;", "uniform vec2 uTargetSize;", "uniform vec3 uCameraForward;", "uniform float uRadius;", "uniform float uScale;", "uniform float uIntensity;", "uniform float uTime;", "uniform float uFlowSpeed;", "uniform float uNear;", "uniform float uFar;", "uniform float uLogDepth;", "uniform float uUseDepth;", "uniform sampler2D uDepth;", "", "float hash31(vec3 p) {", "    p = fract(p * 0.1031);", "    p += dot(p, p.yzx + 33.33);", "    return fract((p.x + p.y) * p.z);", "}", "float noise3(vec3 p) {", "    vec3 i = floor(p), f = fract(p);", "    f = f*f*(3.0-2.0*f);", "    return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),", "                   mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),", "               mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),", "                   mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);", "}", "vec2 sphereHit(vec3 ro, vec3 rd, float r) {", "    float b=dot(ro,rd);", "    float h=r*r-dot(cross(ro,rd),cross(ro,rd));", "    if(h<0.0) return vec2(1.0,-1.0);", "    h=sqrt(max(h,0.0));", "    return vec2(-b-h,-b+h);", "}", "float viewDepth(float d) {", "    if(uLogDepth>0.5) return exp2(d*log2(uFar+1.0))-1.0;", "    return (uNear*uFar)/max(uFar-d*(uFar-uNear),0.000001);", "}", "float ign(vec2 p) {", "    return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))));", "}", "float marchPosition(float q,float a,float b,float closest) {", "    if(closest<=a+0.00001) return a+(b-a)*q*q;", "    if(closest>=b-0.00001) return b-(b-a)*(1.0-q)*(1.0-q);", "    if(q<0.5) {", "        float x=1.0-2.0*q;", "        return closest-(closest-a)*x*x;", "    }", "    float x=2.0*q-1.0;", "    return closest+(b-closest)*x*x;", "}", "void main() {", "    vec3 rd=normalize(vWorld-cameraPosition);", "    vec3 ro=(cameraPosition-uCenter)/uRadius;", "    float effectiveScale=min(uScale,3.35);", "    vec2 bounds=sphereHit(ro,rd,effectiveScale);", "    float t0=max(bounds.x,0.0), t1=bounds.y;", "    vec2 sunHit=sphereHit(ro,rd,1.0);", "    if(sunHit.y>0.0) t1=min(t1,max(0.0,sunHit.x));", "    if(uUseDepth>0.5) {", "        float d=texture2D(uDepth,gl_FragCoord.xy/uTargetSize).r;", "        if(d<0.999999) {", "            float rayDistance=viewDepth(d)/max(dot(rd,uCameraForward),0.0001);", "            t1=min(t1,rayDistance/uRadius);", "        }", "    }", "    if(t1<=t0 || uIntensity<=0.0) discard;", "    float closest=clamp(-dot(ro,rd),t0,t1);", "    float jitter=0.25+0.5*ign(gl_FragCoord.xy);", "    vec3 radiance=vec3(0.0);", "    float flow=uTime*uFlowSpeed;", "    float invSpan=1.0/max(effectiveScale-1.0,0.001);", "    for(int i=0;i<24;i++) {", "        float a=marchPosition(float(i)/24.0,t0,t1,closest);", "        float b=marchPosition(float(i+1)/24.0,t0,t1,closest);", "        float dt=b-a;", "        float t=mix(a,b,jitter);", "        vec3 p=ro+rd*t;", "        float r=max(length(p),1.0001);", "        vec3 dir=p/r;", "        float latitude=dot(dir,uAxis);", "        float eq=exp(-abs(latitude)*mix(6.4,2.8,clamp((r-1.0)*0.38,0.0,1.0)));", "        float pole=smoothstep(0.48,0.90,abs(latitude));", "", "        // Pure radial coronal streamers anchored to solar direction (no grey-brown smoke blobs)", "        float sBroad=noise3(dir*7.5+vec3(0.0,flow*0.06,0.0));", "        float sMid=noise3(dir*16.0+vec3(flow*0.08,-flow*0.05,3.7));", "        float sFine=noise3(dir*36.0+vec3(-2.1,flow*0.12,1.4));", "        float rayPulse=0.97+0.03*noise3(dir*5.0+dir*(r*0.55-flow*0.55));", "", "        float helmet=pow(smoothstep(0.38,0.80,sBroad*0.55+sMid*0.45),2.4)*2.0;", "        float finePlume=pow(smoothstep(0.40,0.82,sMid*0.45+sFine*0.55),3.0)*2.3;", "        float polarFan=pow(smoothstep(0.40,0.84,sFine),2.6)*1.35*pole;", "", "        // Steep radial falloff + hard outer boundary convergence to 0.0 at 2.05R-3.30R", "        float normR=clamp((r-1.0)*invSpan,0.0,1.0);", "        float radialFalloff=clamp(1.0-normR,0.0,1.0);", "        float steepDecay=pow(radialFalloff,2.8)*pow(r,-2.5);", "        float outerCut=1.0-smoothstep(2.05,3.30,r);", "", "        float innerShell=(exp(-(r-1.0)*20.0)*2.1+exp(-(r-1.0)*6.2)*0.42)*(1.0-smoothstep(1.35,2.35,r));", "        float streamer=(0.04+eq*helmet*1.18+finePlume*0.92+polarFan*0.85)*rayPulse;", "        float density=(innerShell+streamer*steepDecay*0.78)*outerCut*(1.0-smoothstep(0.62,1.0,normR));", "", "        // Pure warm-white -> slightly cool-white corona palette", "        vec3 tint=mix(vec3(1.0,0.94,0.84),vec3(0.86,0.92,1.0),smoothstep(1.0,2.5,r));", "        radiance+=tint*density*dt;", "    }", "    gl_FragColor=vec4(radiance*uIntensity*0.16,1.0);", "}"].join("\n") + "\n",
  "filter": ["precision highp float;", "varying vec2 vUv;", "uniform sampler2D uSource;", "uniform sampler2D uExtra;", "uniform vec2 uDirection;", "uniform float uThreshold;", "uniform float uMode;", "vec3 bright(vec3 c) {", "    c = vec3(", "        (c.r >= 0.0 && c.r < 65000.0) ? min(c.r, 32.0) : 0.0,", "        (c.g >= 0.0 && c.g < 65000.0) ? min(c.g, 32.0) : 0.0,", "        (c.b >= 0.0 && c.b < 65000.0) ? min(c.b, 32.0) : 0.0", "    );", "    float l=dot(c,vec3(0.2126,0.7152,0.0722));", "    return c*smoothstep(uThreshold,uThreshold+0.55,l);", "}", "void main() {", "    if(uMode<0.5) {", "        gl_FragColor=vec4(bright(texture2D(uSource,vUv).rgb+texture2D(uExtra,vUv).rgb),1.0);", "    } else if(uMode<1.5) {", "        vec3 c=texture2D(uSource,vUv).rgb*0.227027;", "        c+=(texture2D(uSource,vUv+uDirection*1.384615).rgb+", "            texture2D(uSource,vUv-uDirection*1.384615).rgb)*0.316216;", "        c+=(texture2D(uSource,vUv+uDirection*3.230769).rgb+", "            texture2D(uSource,vUv-uDirection*3.230769).rgb)*0.070270;", "        gl_FragColor=vec4(c,1.0);", "    } else {", "        vec3 c=vec3(0.0);", "        float sum=0.0;", "        for(int i=-16;i<=16;i++) {", "            float x=float(i)/16.0;", "            float w=exp(-x*x*3.5);", "            c+=texture2D(uSource,vUv+uDirection*float(i)).rgb*w;", "            sum+=w;", "        }", "        gl_FragColor=vec4(c/sum,1.0);", "    }", "}"].join("\n") + "\n",
  "rays": ["precision highp float;", "varying vec2 vUv;", "uniform sampler2D uMask;", "uniform sampler2D uCorona;", "uniform sampler2D uDepth;", "uniform vec2 uSunScreenPos;", "uniform float uVisibility;", "uniform float uSunViewDepth;", "uniform float uSunRadius;", "uniform float uNear;", "uniform float uFar;", "uniform float uLogDepth;", "float ign(vec2 p) { return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }", "float viewDepth(float d) {", "    if(uLogDepth>0.5) return exp2(d*log2(uFar+1.0))-1.0;", "    return uNear*uFar/max(uFar-d*(uFar-uNear),0.000001);", "}", "void main() {", "    if(uVisibility<0.0001) { gl_FragColor=vec4(0.0); return; }", "    if(dot(texture2D(uMask,vUv).rgb,vec3(0.3333))>1.0) {", "        gl_FragColor=vec4(0.0); return;", "    }", "    float d=texture2D(uDepth,vUv).r;", "    if(d<0.999999 && viewDepth(d)<uSunViewDepth-uSunRadius*1.02) {", "        gl_FragColor=vec4(0.0); return;", "    }", "    vec2 delta=(uSunScreenPos-vUv)*(0.88/56.0);", "    vec2 uv=vUv+delta*ign(gl_FragCoord.xy);", "    vec3 light=vec3(0.0);", "    float decay=1.0, sum=0.0;", "    for(int i=0;i<56;i++) {", "        uv+=delta;", "        if(uv.x>=0.0 && uv.x<=1.0 && uv.y>=0.0 && uv.y<=1.0) {", "            vec3 source=min(texture2D(uMask,uv).rgb*0.25,vec3(1.0));", "            source+=min(texture2D(uCorona,uv).rgb,vec3(1.0))*0.06;", "            light+=source*decay;", "        }", "        sum+=decay;", "        decay*=0.94;", "    }", "    float falloff=exp(-length(vUv-uSunScreenPos)*8.5);", "    gl_FragColor=vec4(light/max(sum,0.001)*uVisibility*falloff*0.12,1.0);", "}"].join("\n") + "\n",
  "composite": ["precision highp float;", "varying vec2 vUv;", "uniform sampler2D uScene, uCorona, uRays, uB1, uB2, uB3, uB4, uBright, uStreak;", "uniform float uExposure, uAutoExp, uAcesContrast, uBloomStr, uFlareStr;", "uniform float uGodRays, uAnamorphic, uGhosting, uAspect, uChroma, uVignette, uGrain, uDither, uTime;", "uniform float uEclipseTotality, uEclipseDiamond, uEclipseBeads, uMoonScreenR;", "uniform vec2 uMoonScreenPos, uContactDir;", "uniform vec2 uCoronaTexel;", "float ign(vec2 p) { return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }", "vec3 ghost(vec2 uv) {", "    if(uv.x<0.0 || uv.x>1.0 || uv.y<0.0 || uv.y>1.0) return vec3(0.0);", "    vec2 radial=uv-0.5;", "    vec2 ca=radial*dot(radial,radial)*uChroma*0.045;", "    return vec3(texture2D(uBright,uv+ca).r,texture2D(uBright,uv).g,texture2D(uBright,uv-ca).b);", "}", "void main() {", "    vec3 corona=texture2D(uCorona,vUv).rgb*0.4;", "    corona+=(texture2D(uCorona,vUv+vec2(uCoronaTexel.x,0.0)).rgb+", "             texture2D(uCorona,vUv-vec2(uCoronaTexel.x,0.0)).rgb+", "             texture2D(uCorona,vUv+vec2(0.0,uCoronaTexel.y)).rgb+", "             texture2D(uCorona,vUv-vec2(0.0,uCoronaTexel.y)).rgb)*0.15;", "    vec3 base=texture2D(uScene,vUv).rgb;", "    vec3 hdr=base+corona;", "    vec3 bloom=texture2D(uB1,vUv).rgb*0.32+texture2D(uB2,vUv).rgb*0.42+", "               texture2D(uB3,vUv).rgb*0.48+texture2D(uB4,vUv).rgb*0.22;", "    vec2 center=vUv-0.5;", "    vec2 opposite=vec2(1.0)-vUv;", "    float weight=exp(-length(center*vec2(uAspect,1.0))*1.8);", "    vec3 ghosts=ghost(opposite)*vec3(0.20,0.34,0.48)*0.10", "               +ghost(0.5+(opposite-0.5)*0.65)*vec3(0.50,0.30,0.12)*0.07", "               +ghost(0.5+(opposite-0.5)*1.45)*vec3(0.16,0.29,0.42)*0.05;", "    vec3 streak=texture2D(uStreak,vUv).rgb*mix(vec3(0.55,0.75,1.0),vec3(1.0,0.78,0.48),0.32);", "    float coreDamping=1.0-0.78*smoothstep(1.0,3.0,dot(base,vec3(0.2126,0.7152,0.0722)));", "    vec3 col=hdr+bloom*uBloomStr*coreDamping+texture2D(uRays,vUv).rgb*uGodRays+", "             (streak*uAnamorphic+ghosts*weight*uGhosting)*uFlareStr;", "    if(uEclipseTotality>0.001 || uEclipseDiamond>0.001 || uEclipseBeads>0.001) {", "        vec2 asp=vec2(uAspect,1.0);", "        vec2 relM=(vUv-uMoonScreenPos)*asp;", "        float rm=length(relM);", "        float mr=max(uMoonScreenR,0.001);", "        float outerMask=smoothstep(mr*0.97,mr*1.006,rm);", "        float mAng=atan(relM.y,relM.x);", "        if(uEclipseTotality>0.001) {", "            float dr=max(rm-mr,0.0)/mr;", "            float eqAng=mAng-0.14;", "            float curve=0.075*sin(dr*1.55)*sign(sin(eqAng*2.0));", "            float angC=eqAng+curve;", "            float dL1=atan(sin(angC-0.08),cos(angC-0.08));", "            float dL2=atan(sin(angC-3.04),cos(angC-3.04));", "            float dL3=atan(sin(angC-2.38),cos(angC-2.38));", "            float dL4=atan(sin(angC+0.58),cos(angC+0.58));", "            float w1=mix(0.46,0.14,clamp(dr*0.45,0.0,1.0));", "            float w2=mix(0.42,0.16,clamp(dr*0.50,0.0,1.0));", "            float w3=mix(0.28,0.12,clamp(dr*0.55,0.0,1.0));", "            float w4=mix(0.24,0.10,clamp(dr*0.60,0.0,1.0));", "            float lobe1=exp(-pow(dL1/w1,2.0))*exp(-dr*1.32)*1.30;", "            float lobe2=exp(-pow(dL2/w2,2.0))*exp(-dr*1.62)*1.08;", "            float lobe3=exp(-pow(dL3/w3,2.0))*exp(-dr*2.25)*0.68;", "            float lobe4=exp(-pow(dL4/w4,2.0))*exp(-dr*2.45)*0.56;", "            float fiber=0.64+0.36*sin(angC*28.0+sin(angC*9.0)*1.8)*(0.68+0.32*cos(angC*51.0-dr*1.5+uTime*0.02));", "            float helmet=(lobe1+lobe2+lobe3+lobe4)*fiber;", "            float poleMask=pow(abs(sin(eqAng)),3.0);", "            float pSplay=eqAng+sin(eqAng*2.0)*dr*0.24;", "            float plume=poleMask*exp(-dr*4.2)*(0.26+0.46*pow(0.5+0.5*sin(pSplay*36.0+uTime*0.015),2.2))*0.42;", "            float innerRim=exp(-dr*21.0)*0.30+exp(-dr*7.5)*0.16;", "            float coronaCut=1.0-smoothstep(1.55,2.75,dr);", "            float coronaFall=(innerRim+helmet+plume)*coronaCut;", "            vec3 coronaWhite=mix(vec3(1.00,0.98,0.94),vec3(0.84,0.90,1.00),smoothstep(0.10,1.35,dr));", "            col+=coronaWhite*coronaFall*outerMask*uEclipseTotality*0.88;", "            float promVis=smoothstep(0.72,0.96,uEclipseTotality);", "            if(promVis>0.001) {", "                float pa1=atan(sin(mAng+0.46),cos(mAng+0.46));", "                float pa2=atan(sin(mAng-1.88),cos(mAng-1.88));", "                float pa3=atan(sin(mAng-2.72),cos(mAng-2.72));", "                float pr1=exp(-pow(pa1/0.052,2.0))*exp(-pow(max(dr-0.010,0.0)/0.042,2.0));", "                float pr2=exp(-pow(pa2/0.038,2.0))*exp(-pow(max(dr-0.008,0.0)/0.032,2.0));", "                float pr3=exp(-pow(pa3/0.044,2.0))*exp(-pow(max(dr-0.009,0.0)/0.036,2.0));", "                float prom=(pr1*0.95+pr2*0.72+pr3*0.80)*(0.78+0.22*sin(mAng*90.0+dr*40.0));", "                col+=vec3(1.00,0.34,0.56)*prom*outerMask*promVis*0.78;", "            }", "            float chromoBand=exp(-pow(dr/0.014,2.0))*0.28;", "            col+=vec3(0.95,0.36,0.50)*chromoBand*outerMask*smoothstep(0.55,0.95,uEclipseTotality);", "        }", "        vec2 cDir=normalize(uContactDir);", "        if(uEclipseDiamond>0.001) {", "            vec2 cPos=cDir*(mr*1.003);", "            vec2 dv=relM-cPos;", "            float dd=length(dv)/mr;", "            float core=exp(-dd*dd*175.0)*1.95;", "            float innerGlow=exp(-dd*14.5)*0.44;", "            float da=atan(dv.y,dv.x);", "            float spike=pow(abs(cos(da*3.0+0.25)),40.0)*exp(-dd*4.8)*0.68", "                       +pow(abs(cos(da*2.0-0.55)),28.0)*exp(-dd*6.2)*0.34;", "            float ringArc=exp(-pow((rm-mr*1.003)/max(mr*0.009,0.0004),2.0))", "                         *pow(max(0.0,dot(normalize(relM+vec2(1e-6)),cDir)),6.5)*0.62;", "            vec3 drCol=vec3(1.22,1.24,1.32)*(core+spike)+vec3(0.96,0.98,1.06)*(innerGlow+ringArc);", "            col+=min(drCol*uEclipseDiamond*outerMask,vec3(2.35));", "        }", "        if(uEclipseBeads>0.001) {", "            float cAng=atan(cDir.y,cDir.x);", "            vec3 beadsSum=vec3(0.0);", "            for(int bi=0;bi<4;bi++) {", "                float fi=float(bi);", "                float angOff=(fi==0.0)?-0.17:((fi==1.0)?-0.065:((fi==2.0)?0.055:0.155));", "                float beadSz=(fi==0.0)?0.013:((fi==1.0)?0.022:((fi==2.0)?0.018:0.011));", "                float ba=cAng+angOff;", "                vec2 bp=vec2(cos(ba),sin(ba))*(mr*1.002);", "                float bd=length(relM-bp)/mr;", "                float flick=0.42+0.58*sin(uTime*(8.8+fi*3.1)+fi*2.3);", "                float bead=exp(-pow(bd/beadSz,2.0))*flick;", "                float beadHalo=exp(-bd*28.0)*0.22*flick;", "                beadsSum+=vec3(1.24,1.25,1.32)*bead+vec3(0.90,0.95,1.06)*beadHalo;", "            }", "            col+=min(beadsSum*uEclipseBeads*outerMask,vec3(1.95));", "        }", "    }", "    col*=uExposure*uAutoExp;", "    col=pow(max(col/0.18,vec3(0.0001)),vec3(uAcesContrast))*0.18;", "    col=clamp((col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14),0.0,1.0);", "    col*=1.0-smoothstep(0.28,1.12,length(center*vec2(1.25,1.0)))*uVignette;", "    col=pow(clamp(col,0.0,1.0),vec3(1.0/2.2));", "    float n=ign(gl_FragCoord.xy+fract(uTime)*73.0)-0.5;", "    col+=n*(uGrain*0.065+uDither*(1.25/255.0));", "    gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);", "}"].join("\n") + "\n"
};
window.SOLAR_SHADERS_GLSL_NOISE = GLSL_NOISE;
window.SOLAR_SHADERS = SOLAR_SHADERS;
