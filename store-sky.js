// The living aurora behind the glass. Its colours follow the time of day.
// Drawn small and slowly, and not at all while the page is hidden, to spare the battery.
(() => {
  const canvas = document.getElementById('sky');
  const root = document.documentElement;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { canvas.remove(); return; }

  // top of the sky, bottom of the sky, then the three curtains
  const SKIES = {
    night: { dark: ['#030720', '#0b1238', '#1fe6a8', '#2b9dff', '#8a4dff'], light: ['#c3d6ff', '#efeaff', '#4fe0bd', '#78b4ff', '#b793ff'] },
    dawn: { dark: ['#120d3a', '#3a1c4e', '#ff8f6b', '#ffcf6e', '#7d7bff'], light: ['#cfdcff', '#ffe9dc', '#ffa68a', '#ffd88a', '#a9a6ff'] },
    day: { dark: ['#041a3a', '#0a2c4d', '#28d9c8', '#38a8ff', '#6f7bff'], light: ['#bfe0ff', '#f2f6ff', '#63e0d0', '#7cc4ff', '#a5aeff'] },
    dusk: { dark: ['#150b33', '#35144a', '#ff5f87', '#ffab45', '#7457ff'], light: ['#d5d4ff', '#ffe6e8', '#ff93ad', '#ffc27d', '#a994ff'] },
  };
  const period = hour => (hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'dusk' : 'night');

  const vertex = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fragment = `precision mediump float;
uniform vec2 size;uniform float time,light;uniform vec3 top,low,one,two,three;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  vec3 colour=mix(low,top,smoothstep(0.,1.,uv.y));
  for(int i=0;i<3;i++){
    float n=float(i);
    float wave=noise(vec2(uv.x*2.1+time*(.045+n*.018)+n*4.7,time*.035+n*3.1));
    float base=.80-n*.25+(wave-.5)*.42+sin(uv.x*3.2+time*.11+n*2.)*.035;
    float d=uv.y-base;
    float curtain=exp(-max(d,0.)*5.5)*exp(-max(-d,0.)*15.);
    float rays=.52+.48*noise(vec2(uv.x*17.+wave*5.+time*.09,n*9.+time*.05));
    vec3 tint=i==0?one:(i==1?two:three);
    float amount=curtain*rays;
    colour=light>.5?mix(colour,tint,amount*.78):colour+tint*amount*(.52-n*.07);
  }
  colour+=(hash(gl_FragCoord.xy)-.5)/255.;
  gl_FragColor=vec4(colour,1.);
}`;
  const shader = (type, source) => {
    const made = gl.createShader(type);
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return made;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { canvas.remove(); return; }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = name => gl.getUniformLocation(program, name);
  const places = { size: at('size'), time: at('time'), light: at('light'), colours: ['top', 'low', 'one', 'two', 'three'].map(at) };

  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lightQuery = matchMedia('(prefers-color-scheme: light)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const isLight = () => (root.dataset.theme ? root.dataset.theme === 'light' : lightQuery.matches);
  const still = () => {
    try { if (localStorage.getItem('store:sky') === 'still') return true; } catch { /* keep moving */ }
    return calm.matches;
  };

  let frame = 0;
  let last = 0;
  const started = performance.now();
  const draw = now => {
    gl.uniform1f(places.time, 20 + (now - started) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const dress = () => {
    const light = isLight();
    const sky = SKIES[period(new Date().getHours())][light ? 'light' : 'dark'];
    sky.forEach((hex, i) => gl.uniform3fv(places.colours[i], rgb(hex)));
    gl.uniform1f(places.light, light ? 1 : 0);
    root.style.setProperty('--sky-now', sky[1]);
  };
  const fit = () => {
    const scale = Math.min(1, 420 / innerWidth) * 0.75;
    canvas.width = Math.max(1, Math.round(innerWidth * scale));
    canvas.height = Math.max(1, Math.round(innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(places.size, canvas.width, canvas.height);
  };
  const tick = now => {
    frame = requestAnimationFrame(tick);
    if (now - last < 50) return; // twenty pictures a second is plenty for a slow sky
    last = now;
    draw(now);
  };
  const start = () => {
    cancelAnimationFrame(frame);
    dress();
    fit();
    draw(performance.now());
    if (!still() && !document.hidden) frame = requestAnimationFrame(tick);
  };

  addEventListener('resize', start);
  addEventListener('store:look', start);
  document.addEventListener('visibilitychange', start);
  lightQuery.addEventListener?.('change', start);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); cancelAnimationFrame(frame); canvas.remove(); });
  setInterval(dress, 10 * 60 * 1000);
  start();
})();
