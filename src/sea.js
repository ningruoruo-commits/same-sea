// 海:一块全屏着色器。相机站在沙滩上,看向水平线。网页和嵌入组件共用这一份。
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform vec2 R;uniform float T,HZ,FOV,DAY,DUSK,CALM;uniform vec2 SUN;uniform vec3 RIP[4];
#define CAMH 1.55
float h1(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+3.7));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.1;a*=.5;}return s;}
float cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=8.,b=8.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=h2(i+g);o=.5+.42*sin(T*.55+6.283*o);float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
vec3 sky(vec3 d){
  float y=max(d.y,0.);
  vec3 day=mix(vec3(.80,.90,.93),vec3(.30,.56,.76),pow(smoothstep(0.,.75,y),.62));
  vec3 dusk=mix(vec3(.98,.76,.62),vec3(.42,.48,.68),pow(smoothstep(0.,.6,y),.55));
  vec3 night=mix(vec3(.13,.20,.31),vec3(.022,.042,.10),pow(smoothstep(0.,.55,y),.6));
  vec3 c=mix(mix(night,day,DAY),dusk,DUSK);
  vec3 s=normalize(vec3(SUN.x,SUN.y,1.));float m=max(dot(d,s),0.);
  vec3 warm=mix(mix(vec3(.62,.72,.92),vec3(1.,.96,.86),DAY),vec3(1.,.72,.48),DUSK);
  c+=warm*(pow(m,14.)*.10+pow(m,120.)*.20+pow(m,900.)*.35)*mix(.75,1.,DAY+DUSK);
  c+=warm*smoothstep(.99972,.99984,m)*mix(.85,1.,DAY);
  return c;}
float clouds(vec3 d){if(d.y<.015)return 0.;vec2 p=d.xz/(d.y+.12);float n=fbm(p*vec2(.55,1.1)+vec2(T*.006,0.))*.7+fbm(p*vec2(1.6,2.9)-vec2(T*.004,3.))*.3;return smoothstep(.50,.82,n)*smoothstep(.015,.12,d.y);}
vec2 wv(vec2 p,vec2 d,float f,float s,float a){float x=dot(p,d)*f+T*s;float k=exp(sin(x)-1.);return -d*f*a*k*cos(x);}
vec2 slope(vec2 p,float dist){
  vec2 w=vec2(vn(p*.33+T*.05),vn(p*.33-T*.04+9.))-.5;p+=w*1.3;vec2 n=vec2(0.);
  n+=wv(p,vec2(.12,-.99),.75,.85,.075);n+=wv(p,vec2(-.42,-.90),1.35,1.15,.042);n+=wv(p,vec2(.64,-.76),2.2,1.5,.024);
  float a=1./(1.+dist*.035);n+=a*wv(p,vec2(-.81,-.58),3.9,2.1,.012);n+=a*wv(p,vec2(.33,-.94),6.1,2.7,.0085);
  float b=1./(1.+dist*.09);vec2 q=p*7.;float e=.35;float c0=vn(q+T*.8);n+=b*vec2(vn(q+vec2(e,0.)+T*.8)-c0,vn(q+vec2(0.,e)+T*.8)-c0)*.16;
  return n*CALM;}
float lace(vec2 p,float s){vec2 q=p+vec2(fbm(p*1.3+s),fbm(p*1.3+s+5.2))*1.5-.75;q+=vec2(vn(p*6.+s),vn(p*6.+s+3.))*.16;
  float w=mix(.05,.26,vn(p*1.9+s*1.7));float a=smoothstep(w,.0,cell(q*vec2(2.7,3.3)));float b=smoothstep(.20,.0,cell(q*vec2(6.3,7.6)+3.));
  float patch_=smoothstep(.30,.68,fbm(p*vec2(.9,1.5)+s*2.3));return clamp(a*.72+b*.42*(.4+a),0.,1.)*patch_;}
float edge(float x,float ph){return (vn(vec2(x*.32+ph*3.7,ph*5.3))-.5)*1.15+(vn(vec2(x*1.15,ph*9.1+2.))-.5)*.34+(vn(vec2(x*3.6,ph*4.4+7.))-.5)*.09;}
void main(){
  vec2 uv=(gl_FragCoord.xy-vec2(.5*R.x,HZ*R.y))/R.y*FOV;vec3 d=normalize(vec3(uv,1.));vec3 col;
  float px=1./R.y;
  if(uv.y>0.){
    col=sky(d);float c=clouds(d);vec3 cc=mix(mix(vec3(.10,.14,.22),vec3(.97,.98,.99),DAY),vec3(1.,.80,.70),DUSK);col=mix(col,cc,c*mix(.38,.62,DAY+DUSK*.6));
    if(DAY<.6){vec2 g=d.xy/d.z*70.;vec2 i=floor(g);float s=h1(i);vec2 o=h2(i+4.)*.7+.15;float tw=.6+.4*sin(T*(1.+s*2.)+s*40.);float st=step(.93,s)*smoothstep(.085,.0,length(fract(g)-o))*tw*smoothstep(.02,.25,d.y);col+=vec3(.86,.91,1.)*st*(1.-DAY)*(1.-DUSK*.7)*(1.-c)*.95;}
  }else{
    float t=CAMH/max(-d.y,.0004);vec2 p=vec2(d.x,d.z)*t;float dist=length(p);
    // 三层潮水错开时间涌上来,每一道的边都不一样
    float per=9.5,wet=0.,best=-9.,foam=0.,film=0.;float base=4.15;float reach=9.;float bk=0.;
    for(int i=0;i<3;i++){float ph=T/per+float(i)/3.;float id=floor(ph),f=fract(ph);
      float run=f<.42?sin(f/.42*1.5708):1.-pow((f-.42)/.58,1.7);float amp=.95+.55*h1(vec2(id,float(i)*7.));
      float e=base+edge(p.x,id*1.7+float(i)*13.)+.55-amp*run*1.25;reach=min(reach,e);
      float s=p.y-e;float life=f<.42?1.:1.-(f-.42)/.58;
      float lc=lace(vec2(p.x,p.y-e*.75),id*3.1+float(i)*5.);float w=mix(.03,.15,vn(vec2(p.x*1.7,id)))*(.45+life);float bub=.62+.55*vn(p*34.)*vn(p*13.+T*.2);
      foam=max(foam,smoothstep(w,w*.25,abs(s-w*.6))*(.5+.5*life)*smoothstep(-.02,.02,s)*bub);
      foam=max(foam,smoothstep(1.7,.05,s)*step(0.,s)*lc*life*bub*1.05);}
    vec2 q0=p;float top=base-.95+edge(p.x,3.)*.6;
    float sh=p.y-reach;
    // 沙
    float g=vn(p*38.)*.5+vn(p*90.)*.5;float g2=fbm(p*1.6);
    vec3 dry=mix(mix(vec3(.10,.115,.16),vec3(.87,.81,.71),DAY),vec3(.74,.60,.53),DUSK);vec3 damp=mix(mix(vec3(.052,.068,.105),vec3(.60,.56,.50),DAY),vec3(.47,.37,.37),DUSK);
    dry*=.93+.09*g+.10*(g2-.5);damp*=.96+.05*g;
    float wetness=smoothstep(top-.35,top+.25,p.y);
    vec3 sand=mix(dry,damp,wetness);
    vec2 sn=(vec2(vn(p*3.+T*.02),vn(p*3.+11.))-.5)*.05;vec3 rd=reflect(d,normalize(vec3(sn.x,1.,sn.y)));float fr=pow(1.-max(-d.y,0.),4.);
    sand=mix(sand,sky(normalize(vec3(rd.x,abs(rd.y),rd.z))),wetness*(.10+.55*fr));
    // 水
    vec2 n=slope(p,dist);float depth=max(sh,0.);
    for(int i=0;i<4;i++){vec3 r=RIP[i];if(r.z>=0.&&r.z<5.){vec2 v=p-r.xy;float l=length(v)+1e-3;float rr=r.z*1.05;float en=exp(-pow((l-rr)*2.1,2.))*exp(-r.z*.75);n+=v/l*cos((l-rr)*9.)*en*.32;}}
    float flat_=smoothstep(0.,2.4,depth);n*=mix(.22,1.,flat_);
    vec3 N=normalize(vec3(-n.x,1.,-n.y));vec3 rf=reflect(d,N);rf.y=abs(rf.y)+.004;rf=normalize(rf);
    float F=.02+.98*pow(1.-max(dot(-d,N),0.),5.);F=min(F,.86);
    vec3 deep=mix(mix(vec3(.010,.030,.062),vec3(.035,.235,.330),DAY),vec3(.105,.170,.265),DUSK);
    vec3 shal=mix(mix(vec3(.040,.095,.140),vec3(.36,.70,.70),DAY),vec3(.46,.47,.52),DUSK);
    float dp=1.-exp(-depth*.34);vec3 body=mix(shal,deep,pow(dp,.8));
    float ca=smoothstep(.20,.0,cell(p*1.7+n*1.8))*exp(-depth*.42)*smoothstep(.15,.9,depth);body+=mix(vec3(.05,.08,.11),vec3(.20,.24,.20),DAY)*ca*.55;
    body=mix(sand*mix(vec3(.80,.90,.93),vec3(.86,.97,.97),DAY),body,1.-exp(-depth*1.15));
    body+=shal*max(0.,-n.y)*.42*flat_;
    vec3 refl=sky(rf);vec3 w=mix(body,refl,F*mix(.55,1.,flat_));
    vec3 s=normalize(vec3(SUN.x,max(SUN.y,.05),1.));vec3 sc=mix(mix(vec3(.72,.82,1.),vec3(1.,.97,.88),DAY),vec3(1.,.74,.50),DUSK);
    float sp=max(dot(rf,s),0.);float sparkle=.55+.9*vn(p*vec2(9.,5.)/(1.+dist*.07)+T*1.6);w+=sc*(pow(sp,70.)*.16+pow(sp,520.)*1.5*sparkle)*flat_*mix(.62,1.,DAY+DUSK);
    // 远处两道慢慢推过来的浪线
    for(int i=0;i<2;i++){float ph=fract(T/19.+float(i)*.5);float z=mix(15.,6.0,ph)+edge(p.x*.45,floor(T/19.+float(i)*.5)*3.+float(i)*5.)*1.6;float a=smoothstep(0.,.25,ph)*smoothstep(1.,.86,ph);float dd=p.y-z;float br=smoothstep(.42,.75,vn(vec2(p.x*.42+float(i)*9.,floor(T/19.+float(i)*.5))));
      w=mix(w,w*.80+shal*.05,smoothstep(.75,.0,abs(dd+.42))*a*.50);float fl=smoothstep(.30,.0,dd)*step(0.,dd)*(.45+.55*vn(p*vec2(5.,8.)))+smoothstep(1.7,.1,dd)*step(.0,dd)*lace(p*vec2(.7,1.),float(i)*4.)*.55;bk=max(bk,fl*a*br);}
    foam=max(foam,bk*.92);
    vec3 fc=mix(mix(vec3(.36,.45,.58),vec3(.985,.995,.99),DAY),vec3(1.,.89,.84),DUSK);
    float water=smoothstep(0.,.03,sh);col=mix(sand,w,water);
    float shadow=smoothstep(-.10,0.,sh)*(1.-water);col*=1.-shadow*.10;
    col=mix(col,fc,clamp(foam,0.,1.)*.90);
    float hz=exp(-max(0.,-d.y)*46.);col=mix(col,sky(normalize(vec3(d.x,.012,d.z))),hz*.62);
  }
  float v=length((gl_FragCoord.xy/R.xy-.5)*vec2(.8,.9));col*=1.-.16*v*v;
  col=min(col,vec3(1.));col=mix(col,col*col*(3.-2.*col),.18);col+=(h1(gl_FragCoord.xy+fract(T)*61.)-.5)/190.;
  gl_FragColor=vec4(col,1.);}`;

// 一天里的光:返回白昼、霞光和日月的位置
export function light(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const day = sm(6, 8, h) * (1 - sm(17, 18.6, h)), dusk = Math.max(sm(5.4, 6.6, h) * (1 - sm(7, 8.4, h)), sm(16.2, 17.6, h) * (1 - sm(18.3, 19.4, h)));
  const night = h >= 18.6 || h < 6, k = night ? ((h - 18.6 + 24) % 24) / 11.4 : (h - 6) / 12.6;
  return { day, dusk, night, sun: [(k - .5) * -1.1, (night ? .11 : .12) + Math.sin(k * Math.PI) * (night ? .16 : .62) - (night ? 0 : .06)] };
}
export function createSea(canvas, { time = null, quality = 1, still = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  const cam = { hz: .64, fov: 1.05, h: 1.55 }, rip = [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1]];
  let W = 1, H = 1, q = quality, raf = 0, last = 0, t = 40 + Math.random() * 200, slow = 0, fast = 0, dead = false, L = light(), forced = time, prog, U = {}, ok = false, calm = still, spare = 0, tick2 = 0, beat = 0;
  const api = { cam, ok: false, get t() { return t; }, get light() { return L; },
    // 海面上的一点落在屏幕哪里
    project(x, z) { const s = H / cam.fov; return { x: W / 2 + x / z * s, y: H * (1 - cam.hz) + cam.h / z * s, s: s / z }; },
    unproject(px, py) { const s = H / cam.fov, dy = (py - H * (1 - cam.hz)) / s; if (dy <= .004) return null; const z = cam.h / dy; return { x: (px - W / 2) / s * z, z }; },
    ripple(x, z) { rip.pop(); rip.unshift([x, z, 0]); }, setTime(v) { forced = v; L = light(v || new Date()); draw(); },
    resize, stop() { cancelAnimationFrame(raf); raf = 0; clearInterval(spare); clearTimeout(tick2); tick2 = 0; }, start() { if (raf || dead) return; last = 0; raf = requestAnimationFrame(loop); clearInterval(spare); spare = setInterval(watch, 500); }, get running() { return !!raf; }, set gentle(v) { calm = v; }, draw, onframe: null, destroy() { dead = true; api.stop(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); } };
  function build() {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error('link'); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['R', 'T', 'HZ', 'FOV', 'DAY', 'DUSK', 'CALM', 'SUN']) U[n] = gl.getUniformLocation(prog, n); U.RIP = gl.getUniformLocation(prog, 'RIP[0]');
  }
  // 画不了 WebGL 时时间照样走,由外面用轻的画法接着画浪
  try { if (!gl) throw Error('no webgl'); build(); ok = api.ok = true; } catch (e) { console.warn('换成轻一点的海面:', e.message); }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = api.ok = false; }); canvas.addEventListener('webglcontextrestored', () => { try { build(); ok = api.ok = true; resize(); } catch { } });
  function resize() { W = canvas.clientWidth || 1; H = canvas.clientHeight || 1; const p = W / H < .8; cam.fov = p ? 1.5 : 1.05; cam.hz = p ? .66 : .63; const d = Math.min(devicePixelRatio || 1, 2) * q, cap = Math.sqrt(1500000 * q * q / Math.max(1, W * H * d * d)), k = d * Math.min(1, cap); canvas.width = Math.max(1, Math.round(W * k)); canvas.height = Math.max(1, Math.round(H * k)); draw(); }
  function draw() { if (!ok) return; gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(U.R, canvas.width, canvas.height); gl.uniform1f(U.T, t); gl.uniform1f(U.HZ, cam.hz); gl.uniform1f(U.FOV, cam.fov); gl.uniform1f(U.DAY, L.day); gl.uniform1f(U.DUSK, L.dusk); gl.uniform1f(U.CALM, 1); gl.uniform2f(U.SUN, ...L.sun); gl.uniform3fv(U.RIP, rip.flat()); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  let lt = 0, skip = 0;
  // 有的内嵌网页不给 requestAnimationFrame,半秒没动静就自己数拍子
  function watch() { if (raf && !tick2 && !document.hidden && performance.now() - beat > 450) { const go = () => { if (!raf) return; tick2 = setTimeout(go, 33); step(performance.now()); }; go(); } }
  function loop(now) { raf = requestAnimationFrame(loop); if (tick2) { clearTimeout(tick2); tick2 = 0; } step(now); }
  function step(now) {
    beat = performance.now(); const real = last ? now - last : 16, dt = Math.min(.05, Math.max(0, real / 1000)) * (calm ? .5 : 1); last = now; t += dt; for (const r of rip) if (r[2] >= 0) r[2] += dt; if (now - lt > 30000) { lt = now; L = light(forced || new Date()); }
    // 跟不上就降清晰度,稳了再慢慢加回来。省电模式本来就只给 30 帧,那不算跟不上
    if (!api.lazy && real > 42 && real < 1500) { if (++slow > 18 && q > .35) { q = Math.max(.35, q * .75); slow = 0; fast = 0; resize(); } } else { slow = Math.max(0, slow - .5); if (real < 36 && q < quality && ++fast > 900) { q = Math.min(quality, q * 1.15); fast = 0; resize(); } }
    if (api.lazy && ++skip % 3) return; draw(); api.onframe?.(t, api.lazy ? dt * 3 : dt);
  }
  L = light(forced || new Date()); resize(); return api;
}
