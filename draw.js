// The picture: WebGL 2, no library. The ground with its grid of slopes, the line, the ball, the hole, the flag. Drawn only when something changes.
(function (G) {
'use strict'
const { min, max, sin, cos, PI, hypot, ceil } = Math
const CREAM = [1, .965, .86], DARK = [.03, .09, .06]
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`
const GROUND_V = `#version 300 es
in vec3 p; in vec2 g; uniform mat4 M; out vec3 q; out vec2 s; out float far;
void main(){ q=p; s=g; gl_Position=M*vec4(p,1.); far=gl_Position.w; }`
const GROUND_F = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 q; in vec2 s; in float far; out vec4 o;
uniform sampler2D map; uniform vec4 box; uniform vec2 up, line, home; uniform float grid, low, px;
${NOISE}
vec3 ramp(float m){ vec3 c=vec3(.16,.42,1.); c=mix(c,vec3(.10,.80,1.),smoothstep(.002,.01,m)); c=mix(c,vec3(.25,.92,.35),smoothstep(.01,.02,m)); c=mix(c,vec3(1.,.88,.12),smoothstep(.02,.035,m)); c=mix(c,vec3(1.,.45,.1),smoothstep(.035,.05,m)); return mix(c,vec3(1.,.16,.12),smoothstep(.05,.07,m)); }
float stripe(float v,float w){ float a=fwidth(v)/w; float t=abs(fract(v/w*.5)-.5)*2.; return smoothstep(.5-a,.5+a,t); }
float lines(vec2 v,float w){ vec2 d=fwidth(v)+1e-6; vec2 a=abs(fract(v-.5)-.5)/d; vec2 k=(1.-smoothstep(w,w+1.,a))*(1.-smoothstep(.10,.32,d)); return max(k.x,k.y); }
void main(){
  vec4 d=texture(map,(q.xz-box.xy)/box.zw);              // metres outside green, fairway, bunker, water
  vec2 inbox=abs((q.xz-box.xy)/box.zw-.5); if(max(inbox.x,inbox.y)>.499) d=vec4(6.);
  vec2 side=vec2(-up.y,up.x);
  float n1=noise(q.xz*.35),n2=noise(q.xz*2.3),n3=noise(q.xz*11.),n4=noise(q.xz*46.);
  float fine=1.-smoothstep(.006,.03,fwidth(q.x)+fwidth(q.z));
  float e=max(fwidth(d.x),.02);
  vec3 rough=mix(vec3(.29,.42,.15),vec3(.39,.50,.20),n1*.7+n2*.3); rough*=.86+.2*n3+.18*(n4-.5)*fine;
  float sf=stripe(dot(q.xz,side),4.6);
  vec3 fair=mix(vec3(.32,.50,.17),vec3(.37,.555,.20),sf); fair*=.94+.08*n2+.06*n3+.12*(n4-.5)*fine;
  vec3 fringe=vec3(.265,.455,.15)*(.93+.08*n2+.10*n3+.12*(n4-.5)*fine);
  float sg=stripe(dot(q.xz,normalize(up+side*.55)),1.9);
  vec3 green=mix(vec3(.375,.585,.225),vec3(.425,.635,.265),sg); green*=.965+.05*n2+.04*n3+.10*(n4-.5)*fine;
  vec3 sand=vec3(.90,.83,.66)*(.95+.05*n2+.06*(n4-.5)*fine);
  vec3 c=mix(fair,rough,smoothstep(-.12,.12,d.y));
  float lip=smoothstep(.55,.0,d.z);
  c=mix(c,c*.72,lip); c=mix(sand,c,smoothstep(-.05,.05,d.z)); c=mix(c,c*.86,(1.-smoothstep(0.,.5,-d.z))*step(d.z,0.)*.8);
  c=mix(vec3(.17,.33,.36)*(.95+.1*n2),c,smoothstep(-.06,.06,d.w));
  float f=smoothstep(1.3-.05,1.3+.05,d.x); c=mix(mix(c,fringe,.0+1.*step(-.02,d.z)),c,f);
  c=mix(green,c,smoothstep(-e,e,d.x));
  float l=dot(normalize(vec3(-s.x*3.,1.,-s.y*3.)),normalize(vec3(-.45,.8,-.35))); c*=.60+.48*l;
  if(grid>0. && d.x<0.){
    vec2 r=q.xz-home; vec2 a=vec2(dot(r,up),dot(r,side)), b=vec2(dot(r,line),dot(r,vec2(-line.y,line.x)));
    float k=mix(lines(a,.35*px*.5),lines(b,.55*px*.5),low)*smoothstep(0.,-.3,d.x);
    c=mix(c,ramp(length(s)),k*grid*mix(.62,.66,low)*(1.-.75*smoothstep(12.,34.,far)*low));
  }
  c=mix(c,vec3(.74,.82,.80),smoothstep(60.,420.,far)*.92);
  o=vec4(c,1.);
}`
const SKY_V = `#version 300 es
in vec2 p; out vec2 q; void main(){ q=p; gl_Position=vec4(p,1.,1.); }`
const SKY_F = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform float horizon;
void main(){ float t=clamp((q.y-horizon)*.9,0.,1.); o=vec4(mix(vec3(.80,.87,.85),vec3(.45,.66,.82),sqrt(t)),1.); }`
// a strip of the same width on the screen everywhere, or nearly: w = least, most, metres
const STRIP_V = `#version 300 es
in vec3 a,b; in vec2 k; in vec2 l; uniform mat4 M; uniform vec2 size; uniform vec3 w; uniform float more; out float at; out float across; out float half_;
void main(){ vec4 A=M*vec4(a,1.),B=M*vec4(b,1.); float n=.05; if(A.w<n&&B.w>n) A=mix(A,B,(n-A.w)/(B.w-A.w)); if(B.w<n&&A.w>n) B=mix(B,A,(n-B.w)/(A.w-B.w));
  vec2 P=A.xy/A.w*size,Q=B.xy/B.w*size; vec2 d=Q-P; float L=length(d); d=L>1e-4?d/L:vec2(1,0); vec4 C=k.x<.5?A:B;
  float r=clamp(w.z*size.y*2./C.w,w.x,w.y)*.5+more; half_=r; r+=1.; across=k.y*r; vec2 at2=(k.x<.5?P-d*min(r*.5,1.):Q+d*min(r*.5,1.))+vec2(-d.y,d.x)*k.y*r; at=k.x<.5?l.x:l.y;
  gl_Position=vec4(at2/size*C.w,0.,C.w); if(A.w<n&&B.w<n) gl_Position=vec4(2.,2.,2.,1.); }`
const STRIP_F = `#version 300 es
precision highp float; in float at,across,half_; out vec4 o; uniform vec4 ink; uniform vec2 dash; uniform vec4 free; // free: x, y, radius that stays open round the ball
void main(){ float a=clamp(half_+.5-abs(across),0.,1.); if(dash.x>0.&&fract(at/dash.x)>dash.y) discard; a*=smoothstep(free.z-.7,free.z+.7,distance(gl_FragCoord.xy,free.xy)); o=vec4(ink.rgb,ink.a*a); }`
const FLAT_V = `#version 300 es
in vec3 p; uniform mat4 M; void main(){ gl_Position=M*vec4(p,1.); }`
const FLAT_F = `#version 300 es
precision highp float; out vec4 o; uniform vec4 ink; void main(){ o=ink; }`
const DOT_V = `#version 300 es
in vec2 p; uniform vec2 at,size; uniform float r; out vec2 q; void main(){ q=p*(r+2.); gl_Position=vec4((at+q)/size*2.-1.,0.,1.); }`
const DOT_F = `#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform float r,kind; uniform vec4 ink;
void main(){ float d=length(q),a=clamp(r+.5-d,0.,1.);
  if(kind<.5){ vec3 n=vec3(q/r,sqrt(max(0.,1.-d*d/r/r))); float l=dot(n,normalize(vec3(-.4,.75,.55))); vec2 e=q/r*(1.+.45*d*d/r/r)*2.6; e.y/=.866; e.x+=mod(floor(e.y),2.)*.5; float dm=length((fract(e)-.5)*vec2(1.,.866)); float dim=smoothstep(7.,14.,r)*(smoothstep(.40,.22,dm)*.24-smoothstep(.12,0.,abs(dm-.42))*.03); o=vec4(vec3(.98,.98,.95)*(.66+.36*max(l,0.))-dim,a); }
  else if(kind<1.5) o=vec4(ink.rgb,ink.a*a);
  else o=vec4(ink.rgb,ink.a*smoothstep(r,r*.35,d)); }`

// the beads of the grid: they run downhill along its lines, faster where it is steeper. a: start and way of one metre of line, y: heights at its start, middle, end, v: metres a second, its place in time, strength
const BEAD_V = `#version 300 es
precision highp float; in vec4 a; in vec3 y,v; uniform mat4 M; uniform float T,R,low,lens; out float k,r;
void main(){ float ph=fract(T*v.x+v.y); k=smoothstep(0.,.12,ph)*smoothstep(0.,.12,1.-ph)*v.z; float h=ph<.5?mix(y.x,y.y,ph*2.):mix(y.y,y.z,ph*2.-1.);
  gl_Position=M*vec4(a.x+a.z*ph,h+.02,a.y+a.w*ph,1.); float w=max(gl_Position.w,.01); r=mix(1.9,clamp(.02*lens/w,1.5,3.6),low)*R; if(low>.5&&v.y>pow(9./max(9.,w),1.6)) k=0.; gl_PointSize=2.*r+4.*R; }`
const BEAD_F = `#version 300 es
precision highp float; in float k,r; uniform float R,ink; out vec4 o;
void main(){ float d=length(gl_PointCoord-.5)*(2.*r+4.*R), s=clamp(r+.5-d,0.,1.), e=clamp(r+R+.5-d,0.,1.); o=vec4(mix(vec3(.03,.09,.06),vec3(1.),s),max(s,e*.55)*k*ink); }`

function make(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'default' })
  if (!gl) return null
  function program(v, f) {
    const p = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q)
      if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(q))
      gl.attachShader(p, q)
    }
    gl.linkProgram(p)
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n) }
    return { p, u, a: n => gl.getAttribLocation(p, n) }
  }
  const P = { ground: program(GROUND_V, GROUND_F), sky: program(SKY_V, SKY_F), strip: program(STRIP_V, STRIP_F), flat: program(FLAT_V, FLAT_F), dot: program(DOT_V, DOT_F), bead: program(BEAD_V, BEAD_F) }
  function buffer(kind, data) { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b }
  function mesh(pr, data, layout, stride) { // layout: name, size, offset, in floats
    const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
    for (const [n, s, o] of layout) { const l = pr.a(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, stride * 4, o * 4) }
    gl.bindVertexArray(null)
    return { vao, b, n: data.length / stride }
  }
  const drop = m => { if (m) { gl.deleteBuffer(m.b); if (m.ib) gl.deleteBuffer(m.ib); gl.deleteVertexArray(m.vao) } }
  const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), sky = mesh(P.sky, quad, [['p', 2, 0]], 2), dot = mesh(P.dot, quad, [['p', 2, 0]], 2)
  let ground = null, map = null, box = null, O = [0, 0]
  const made = {}
  const curve = r => r.flatMap((b, i) => { // the outline as mown: round through its points. Only for the eye, the sums keep the measured one
    const n = r.length, a = r[(i + n - 1) % n], c = r[(i + 1) % n], d = r[(i + 2) % n], m = min(6, max(1, ceil(hypot(c[0] - b[0], c[1] - b[1]) / .8))), l = hypot(c[0] - b[0], c[1] - b[1])
    const way = (p, q, near) => { const h = hypot(q[0] - p[0], q[1] - p[1]) || 1, k = min(l, near); return [(q[0] - p[0]) / h * k, (q[1] - p[1]) / h * k] }
    const u = way(a, c, 1.5 * hypot(b[0] - a[0], b[1] - a[1])), v = way(b, d, 1.5 * hypot(d[0] - c[0], d[1] - c[1]))
    return Array.from({ length: m }, (_, j) => { const t = j / m, t2 = t * t, t3 = t2 * t; return [0, 1].map(e => (2 * t3 - 3 * t2 + 1) * b[e] + (t3 - 2 * t2 + t) * u[e] + (3 * t2 - 2 * t3) * c[e] + (t3 - t2) * v[e]) })
  })
  function setGreen(g) { // g: ground.open()
    const r = g.hole.green, xs = r.map(q => q[0]), zs = r.map(q => q[1]), x0 = min(...xs), x1 = max(...xs), z0 = min(...zs), z1 = max(...zs)
    O = [(x0 + x1) / 2, (z0 + z1) / 2]
    const steps = (a, b) => { const o = [], m = (a + b) / 2, half = (b - a) / 2 + 5, n = ceil(half * 2); for (let i = -n; i <= n; i++) o.push(m + i * half / n); let s = .6, l = m - half, h = m + half; while (h - m < 700) { s *= 1.28; l -= s; h += s; o.unshift(l); o.push(h) } return o }
    const X = steps(x0, x1), Z = steps(z0, z1), v = new Float32Array(X.length * Z.length * 5), s = [0, 0]
    let k = 0
    for (const z of Z) for (const x of X) { g.grad(x, z, .5, s); v[k++] = x - O[0]; v[k++] = g.height(x, z); v[k++] = z - O[1]; v[k++] = s[0]; v[k++] = s[1] }
    const I = new Uint32Array((X.length - 1) * (Z.length - 1) * 6), w = X.length
    k = 0
    for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; I[k++] = a; I[k++] = a + w; I[k++] = a + 1; I[k++] = a + 1; I[k++] = a + w; I[k++] = a + w + 1 }
    drop(ground); ground = mesh(P.ground, v, [['p', 3, 0], ['g', 2, 3]], 5)
    gl.bindVertexArray(ground.vao); ground.ib = buffer(gl.ELEMENT_ARRAY_BUFFER, I); gl.bindVertexArray(null); ground.count = I.length
    const half = max(x1 - x0, z1 - z0) / 2 + 58, N = 320, m = new Float32Array(N * N * 4), c = half * 2 / N // what grows where, as metres to its edge
    const D = G.ground.dist, S = [[g.hole.green], g.hole.fairwayEnd, g.hole.bunkers, g.hole.water].map(q => (q || []).map(curve))
    k = 0
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = O[0] - half + (i + .5) * c, z = O[1] - half + (j + .5) * c; for (const q of S) m[k++] = max(-6, D(q, x, z, 6)) }
    if (map) gl.deleteTexture(map)
    map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, map); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, N, N, 0, gl.RGBA, gl.FLOAT, m)
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b)
    box = [-half, -half, half * 2, half * 2]
    for (const n in made) { drop(made[n]); delete made[n] }
  }
  function strip(name, pts) { // pts: [x, y, z] of the world
    drop(made[name]); delete made[name]
    if (!pts || pts.length < 2) return
    const v = new Float32Array((pts.length - 1) * 60)
    let k = 0, l = 0
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = hypot(a[0] - b[0], a[2] - b[2], a[1] - b[1])
      for (const [e, s] of [[0, -1], [1, -1], [0, 1], [0, 1], [1, -1], [1, 1]]) { v[k++] = a[0] - O[0]; v[k++] = a[1]; v[k++] = a[2] - O[1]; v[k++] = b[0] - O[0]; v[k++] = b[1]; v[k++] = b[2] - O[1]; v[k++] = e; v[k++] = s; v[k++] = l; v[k++] = l + d }
      l += d
    }
    made[name] = mesh(P.strip, v, [['a', 3, 0], ['b', 3, 3], ['k', 2, 6], ['l', 2, 8]], 10)
  }
  function flat(name, tris) { // corners of triangles
    drop(made[name]); delete made[name]
    if (tris && tris.length) made[name] = mesh(P.flat, new Float32Array(tris.flatMap(q => [q[0] - O[0], q[1], q[2] - O[1]])), [['p', 3, 0]], 3)
  }
  function beads(name, rows) { // [x, z, dx, dz, y0, y1, y2, speed, time, strength]
    drop(made[name]); delete made[name]
    if (rows.length) made[name] = mesh(P.bead, new Float32Array(rows.flatMap(q => [q[0] - O[0], q[1] - O[1], ...q.slice(2)])), [['a', 4, 0], ['y', 3, 4], ['v', 3, 7]], 10)
  }
  let W = 0, H = 0, R = 1
  function size(w, h, ratio) { W = w; H = h; R = ratio; canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio) }
  // s: { cam, ball: [x, y, px, py, r, shadow], hole, ring, low, up, line, home, strips: [[name, ink, [least, most, metres], more, dash, round the ball?]], flats: [[name, ink]] }
  function frame(s) {
    if (!ground || gl.isContextLost()) return
    const c = s.cam, [f, r, u] = G.camera.axes(c.yaw, c.pitch), F = G.camera.lens(c, H) * 2, near = .08, far = 1800
    const X = c.x - O[0], Y = c.y, Z = c.z - O[1], a = F / W, b = F / H, q = -(far + near) / (far - near), t = -2 * far * near / (far - near)
    const dp = v => v[0] * X + v[1] * Y + v[2] * Z
    const M = new Float32Array([r[0] * a, u[0] * b, -f[0] * q, f[0], r[1] * a, u[1] * b, -f[1] * q, f[1], r[2] * a, u[2] * b, -f[2] * q, f[2], -dp(r) * a, -dp(u) * b, dp(f) * q + t, -dp(f)])
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT)
    if (c.pitch < 1.3) { gl.useProgram(P.sky.p); gl.uniform1f(P.sky.u.horizon, Math.tan(c.pitch) * b); gl.bindVertexArray(sky.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL)
    let p = P.ground; gl.useProgram(p.p)
    gl.uniformMatrix4fv(p.u.M, false, M); gl.uniform4fv(p.u.box, box); gl.uniform2fv(p.u.up, s.up); gl.uniform2fv(p.u.line, s.line); gl.uniform2f(p.u.home, s.home[0] - O[0], s.home[1] - O[1])
    gl.uniform1f(p.u.grid, s.grid ?? 1); gl.uniform1f(p.u.low, s.low); gl.uniform1f(p.u.px, R)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map); gl.uniform1i(p.u.map, 0)
    gl.bindVertexArray(ground.vao); gl.drawElements(gl.TRIANGLES, ground.count, gl.UNSIGNED_INT, 0)
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE)
    const open = s.open ? [s.open[0] * R, canvas.height - s.open[1] * R, s.open[2] * R, 0] : [0, 0, -9, 0]
    const round = (x, y, rad, kind, ink) => { const d = P.dot; gl.useProgram(d.p); gl.uniform2f(d.u.at, x * R, canvas.height - y * R); gl.uniform2f(d.u.size, canvas.width, canvas.height); gl.uniform1f(d.u.r, rad * R); gl.uniform1f(d.u.kind, kind); gl.uniform4fv(d.u.ink, ink); gl.bindVertexArray(dot.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
    for (const j of s.list) {
      if (j.dot) { round(...j.dot, j.kind, j.ink); continue }
      const m = made[j.name]
      if (!m) continue
      if (j.beads) { p = P.bead; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.M, false, M); gl.uniform1f(p.u.T, j.time); gl.uniform1f(p.u.R, R); gl.uniform1f(p.u.low, j.low); gl.uniform1f(p.u.lens, F / 2); gl.uniform1f(p.u.ink, j.ink); gl.bindVertexArray(m.vao); gl.drawArrays(gl.POINTS, 0, m.n); continue }
      if (j.flat) { p = P.flat; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.M, false, M); gl.uniform4fv(p.u.ink, j.ink); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); continue }
      p = P.strip; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.M, false, M); gl.uniform2f(p.u.size, canvas.width / 2, canvas.height / 2)
      gl.uniform3f(p.u.w, j.w[0] * R, j.w[1] * R, j.w[2] * F / H / 2); gl.uniform1f(p.u.more, (j.more || 0) * R); gl.uniform4fv(p.u.ink, j.ink); gl.uniform2fv(p.u.dash, j.dash || [0, 0]); gl.uniform4fv(p.u.free, j.open ? open : [0, 0, -9, 0])
      gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n)
    }
    gl.bindVertexArray(null)
  }
  return { setGreen, strip, flat, beads, frame, size, gl }
}
G.draw = { make, CREAM, DARK }
})(globalThis.GR = globalThis.GR || {})
