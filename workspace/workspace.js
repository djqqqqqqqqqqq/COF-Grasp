'use strict';
const get = id => document.getElementById(id);
const {limits, offsets} = handModel;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const viridis = bytes(handModel.palette);
const samples = new Uint16Array(bytes(handModel.samples).buffer);
const slider = get('flexion');

// 剩余内屈空间。固定 1 mm 网格和统一色轴，不随滑块重新归一化。
const nx = 106, ny = 162, maxY = 105, colorMax = 32;
function sweep(q) {
  const peak = new Float32Array(nx * ny).fill(-1);
  let ref;
  const steps = [160, 94, 48].map((n, j) => Math.ceil(n * (limits[j] - q[j]) / limits[j]));
  const angle = (j, i) => steps[j] ? q[j] + (limits[j] - q[j]) * i / steps[j] : q[j];
  const cos = [], sin = [];
  for (let k = 0; k <= steps[0]; ++k) {
    cos.push(Math.cos(angle(0,k)));
    sin.push(Math.sin(angle(0,k)));
  }
  // MCP 在平面内只将整条链刚性旋转，w 保持不变。
  for (let j = 0; j <= steps[1]; ++j) {
    const b = angle(1,j);
    for (let i = 0; i <= steps[2]; ++i) {
      const {x, y, w} = pose([0, b, angle(2,i)]);
      // 和热图共用扫掠边界的连续坐标，避免圆心随 1 mm 栅格跳动。
      if (i===0 && j===0) {
        const k=steps[0];
        ref=circle(cos[k]*x + sin[k]*y, cos[k]*y - sin[k]*x);
      }
      for (let k = 0; k <= steps[0]; ++k) {
        const col = Math.round(cos[k] * x + sin[k] * y);
        const row = maxY - Math.round(cos[k] * y - sin[k] * x);
        if (col < 0 || col >= nx || row < 0 || row >= ny) continue;
        const cell = row * nx + col;
        if (w > peak[cell]) peak[cell] = w;
      }
    }
  }
  return {peak,ref};
}

const bitmap = document.createElement('canvas');
bitmap.width = nx;
bitmap.height = ny;
const raster = bitmap.getContext('2d');
function pixels(peak, ref, heat) {
  const img = raster.createImageData(nx, ny);
  for (let i = 0; i < peak.length; i++) {
    if (peak[i] < 0) continue;
    const j = i * 4;
    if (heat) {
      const k = 3 * Math.min(255, Math.round(peak[i] * 255 / colorMax));
      img.data[j] = viridis[k]; img.data[j+1] = viridis[k+1]; img.data[j+2] = viridis[k+2];
    } else {
      const dx = i % nx - ref.x, dy = maxY - Math.floor(i / nx) - ref.y;
      const inside = dx * dx + dy * dy <= ref.r * ref.r;
      img.data[j] = inside ? 137 : 132;
      img.data[j+1] = inside ? 124 : 164;
      img.data[j+2] = inside ? 205 : 188;
    }
    img.data[j+3] = 255;
  }
  raster.putImageData(img, 0, 0);
}

function fit(canvas) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * d)) canvas.width = Math.round(width * d);
  if (canvas.height !== Math.round(height * d)) canvas.height = Math.round(height * d);
  return {width, height, d};
}

function plot(canvas, data, heat) {
  const {width, height, d} = fit(canvas);
  if (!width || !height) return;
  const {ref, peak} = data;
  const c = canvas.getContext('2d');
  c.setTransform(d,0,0,d,0,0);
  c.clearRect(0,0,width,height);
  const fs = Math.max(10, Math.min(14, Math.floor(width / 19)));
  const small = width < 280;
  const lo = -12, hi = 110, bot = -65, top = 110;
  const legend = heat ? (small ? 26 : 58) : 0;
  const available = width - (small ? 31 : 54) - legend;
  const scale = Math.min(available/(hi-lo), (height - fs*(small ? 4.05 : 3.2) - 6)/(top-bot));
  const x0 = (width - (hi-lo)*scale - legend + (small ? 21 : 33)) / 2;
  const y0 = (height - (top-bot)*scale - fs*2.7) / 2 + (small ? fs*.55 : 0);
  const X = value => x0 + (value-lo)*scale;
  const Y = value => y0 + (top-value)*scale;
  const x1 = X(hi), y1 = Y(bot);
  const line = (x,y,u,v) => {c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()};
  const text = (str,x,y) => c.fillText(str,x,y);
  const red = '#bd422b', ink = '#1c2026';
  c.font = fs + 'px Arial, sans-serif';
  c.fillStyle = c.strokeStyle = ink;
  c.textBaseline = 'middle';
  line(x0,y0,x0,y1);line(x0,y1,x1,y1);
  c.textAlign = 'center';
  for (const t of [0,50,100]) {
    line(X(t),y1,X(t),y1+3);
    text(t,X(t),y1+fs*.9);
  }
  text('x (mm)',(x0+x1)/2, y1+fs*2.24);
  c.textAlign = 'right';
  for (const t of [-40,0,40,80]) {
    line(x0-3,Y(t),x0,Y(t));
    text(t,x0-5,Y(t));
  }
  c.save();
  if (small) c.translate(x0+7,y0-fs*.82);
  else { c.translate(x0-36,Y(22)); c.rotate(-Math.PI/2) }
  c.textAlign = 'center'; text('y (mm)',0,0);
  c.restore();
  pixels(peak,ref,heat);
  c.imageSmoothingEnabled = false;
  c.drawImage(bitmap, X(-.5),Y(maxY+.5), nx*scale,ny*scale);
  if (heat) {
    const bar = x1 + (small ? 4 : 12);
    const h = y1 - y0 - 2 * fs, w = small ? 6 : 12;
    const grad = c.createLinearGradient(0,y1-fs,0,y0+fs);
    for(let i = 0; i <= 255; i += 5) {
      grad.addColorStop(i/255, 'rgb(' + viridis.slice(i*3,i*3+3).join(',') + ')');
    }
    c.fillStyle=grad;
    c.fillRect(bar,y0+fs,w,h);
    c.fillStyle=ink;
    c.textAlign='left';
    for (const t of [0,8,16,24,32]) text(t,bar+w+3,y1-fs-h*t/colorMax);
    if (!small) {
      c.save();c.translate(bar+w+34,(y1+y0)/2);c.rotate(-Math.PI/2);
      c.textAlign='center';text('w (10⁻⁴ m²/rad²)',0,0);
      c.restore();
    } else {
      text('w', bar, y0);
    }
  }
  const x=X(ref.x), y=Y(ref.y), radius=ref.r*scale;
  c.beginPath();c.arc(x,y,radius,0,2*Math.PI);
  c.lineWidth=3;c.strokeStyle='rgba(255,255,255,.87)';c.stroke();
  c.lineWidth=1.85;c.strokeStyle=red;c.stroke();
  c.fillStyle=ink;
  c.beginPath(); c.arc(x,y,2.6,0,2*Math.PI);c.fill();
  c.font='italic '+(fs+4)+'px Georgia,serif';
  c.strokeStyle='rgba(255,255,255,.83)';
  c.lineWidth=2.5;
  c.textAlign='center';
  const letter=(s,u,v)=>{c.strokeText(s,u,v);text(s,u,v)};
  letter('C',x+8,y-7);
  if (!heat) {
    c.lineWidth=1;c.strokeStyle=red;
    line(X(0),Y(0),X(2*ref.x),Y(2*ref.y));
    c.fillStyle=red;
    c.beginPath(); c.arc(X(2*ref.x),Y(2*ref.y),2.7,0,2*Math.PI);c.fill();
    const rx=ref.y*scale, ry=ref.x*scale;
    c.setLineDash([2,2]);line(x,y,x+rx,y+ry);c.setLineDash([]);
    c.fillStyle=ink;
    c.strokeStyle='rgba(255,255,255,.83)';
    c.lineWidth=2.5;
    letter('r',x+rx*.59+6,y+ry*.59+3);
  }
  const tip=data.tip;
  c.beginPath();c.arc(X(tip.x),Y(tip.y),small?2.6:3.8,0,2*Math.PI);
  c.lineWidth=1.5;c.strokeStyle='white';c.fillStyle=ink;c.fill();c.stroke();
}


// 手部网格使用 MJCF 的原生坐标和关节偏置。食指三屈曲轴均为局部 +Y。
function handFrames(q) {
  const frames = [{origin:[0,0,0], c:1, s:0}];
  let origin = offsets[0].slice(), angle=0;
  for (let i = 0; i < 3; ++i) {
    angle += q[i];
    const c=Math.cos(angle), s=Math.sin(angle);
    frames.push({origin,c,s});
    const [x,y,z]=offsets[i+1];
    origin=[origin[0]+c*x+s*z, origin[1]+y, origin[2]-s*x+c*z];
  }
  frames.tip=origin;
  return frames;
}

// 将同一平面圆和采样指尖放在 MCP pitch 所在的 XZ 屈曲平面内。
function spatialCircle({x,y,r}) {
  const [ox,oy,oz]=offsets[0];
  const verts=[];
  for (let k=0; k<96; ++k) {
    const a=k*Math.PI/48;
    verts.push(ox+x+r*Math.cos(a),oy,oz+y+r*Math.sin(a));
  }
  verts.push(ox,oy,oz,ox+2*x,oy,oz+2*y,ox+x,oy,oz+y);
  return new Int16Array(verts.map(mm=>Math.round(mm*100)));
}

// 固定归一化样本映射到剩余可动角度，样本只用于画图。
function cloud(q) {
  const n = Math.ceil(samples.length/3 * (1 - q[0]/limits[0])**1.7);
  const out = new Int16Array(3 * n);
  const [ox,oy,oz]=offsets[0];
  for(let i=0;i<n;i++) {
    const angles=q.map((a,j)=>a+(samples[3*i+j]/65535)*(limits[j]-a));
    const {x,y}=pose(angles);
    out[3*i]=Math.round(100*(ox+x));
    out[3*i+1]=Math.round(100*oy);
    out[3*i+2]=Math.round(100*(oz+y));
  }
  return out;
}

function makeViewer() {
  const canvas = get('hand');
  const gl = canvas.getContext('webgl', {antialias:true, alpha:false, preserveDrawingBuffer:true});
  if (!gl) {
    get('model').hidden=true;
    document.querySelector('.views').classList.add('plots-only');
    return null;
  }
  const program = gl.createProgram();
  function shader(type, code) {
    const s=gl.createShader(type);
    gl.shaderSource(s,code);gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec3 pos, normal;
    uniform mat3 local, view;
    uniform vec3 origin;
    uniform vec2 fit;
    uniform float pointSize;
    varying vec3 light;
    void main() {
      vec3 p = view * (local * (pos * .01) + origin - vec3(18.,0.,132.));
      gl_Position=vec4(p.xy*fit,-.004*p.z,1.);
      gl_PointSize=pointSize;
      light=view * local * normal;
    }`);
  shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying vec3 light;
    uniform vec3 tint;
    uniform float alpha;
    void main() {
      if (alpha==0.) {gl_FragColor=vec4(tint,1.); return;}
      if (alpha<1.) {
        vec2 uv=gl_PointCoord-vec2(.5);
        if(dot(uv,uv)>.25) discard;
        gl_FragColor=vec4(tint,alpha);
        return;
      }
      vec3 n=normalize(light);
      if(n.z<0.) n=-n;
      vec3 l=normalize(vec3(-.65,.75,1.));
      float diffuse=.81+.19*max(0.,dot(n,l))+.025*n.y;
      float spec=.037*pow(max(dot(n,normalize(l+vec3(0,0,1))),0.),32.);
      gl_FragColor=vec4(tint*diffuse+spec,1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(1,1,1,1);
  const u={};
  for (const key of ['fit','origin','local','view','tint','pointSize','alpha']) u[key]=gl.getUniformLocation(program,key);
  const coord=gl.getAttribLocation(program,'pos');
  const norm=gl.getAttribLocation(program,'normal');
  gl.enableVertexAttribArray(coord);gl.enableVertexAttribArray(norm);
  function upload(type,data) {
    const b=gl.createBuffer();
    gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);
    return b;
  }
  const links=handModel.links.map(({mesh,j})=>{
    const f=bytes(mesh.f);
    const vertex=upload(gl.ARRAY_BUFFER,bytes(mesh.v));
    const index=upload(gl.ELEMENT_ARRAY_BUFFER,f);
    return {vertex,index,level:j,count:f.length/2};
  });
  const points=gl.createBuffer();
  const bones=gl.createBuffer();
  const ring=gl.createBuffer();
  let cloudData;
  let yaw=.32, pitch=.1;
  function draw() {
    const {width,height}=fit(canvas);
    if (!width||!height) return;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const a=Math.cos(yaw),b=Math.sin(yaw),d=Math.cos(pitch),e=Math.sin(pitch);
    gl.uniformMatrix3fv(u.view,false,[a,-b*e,b*d,b,a*e,-a*d,0,d,e]);
    const scale=Math.min(width/232,height/288);
    gl.uniform2f(u.fit,2*scale/width,2*scale/height);
    gl.uniform1f(u.alpha,1);
    gl.uniform1f(u.pointSize,1);
    const frames=handFrames(current.q);
    for (const link of links) {
      const {origin,c,s}=frames[link.level];
      gl.uniform3fv(u.origin,origin);
      gl.uniformMatrix3fv(u.local,false,[c,0,-s,0,1,0,s,0,c]);
      gl.uniform3fv(u.tint,link.level?[.77,.815,.86]:[.86,.865,.88]);
      gl.bindBuffer(gl.ARRAY_BUFFER,link.vertex);
      gl.vertexAttribPointer(coord,3,gl.SHORT,false,12,0);
      gl.vertexAttribPointer(norm,3,gl.SHORT,true,12,6);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,link.index);
      gl.drawElements(gl.TRIANGLES,link.count,gl.UNSIGNED_SHORT,0);
    }
    gl.uniformMatrix3fv(u.local,false,[1,0,0,0,1,0,0,0,1]);
    gl.uniform3fv(u.origin,[0,0,0]);
    gl.disableVertexAttribArray(norm);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (current.points.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER,points);
      if (cloudData!==current.points) {
        cloudData=current.points;
        gl.bufferData(gl.ARRAY_BUFFER,cloudData,gl.DYNAMIC_DRAW);
      }
      gl.uniform3fv(u.tint,[.23,.45,.62]);
      gl.uniform1f(u.alpha,.295);
      gl.uniform1f(u.pointSize,Math.max(1.8,2.1*scale)*canvas.width/width);
      gl.vertexAttribPointer(coord,3,gl.SHORT,false,6,0);
      gl.drawArrays(gl.POINTS,0,cloudData.length/3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,ring);
    gl.bufferData(gl.ARRAY_BUFFER,current.ring,gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(coord,3,gl.SHORT,false,6,0);
    gl.uniform3fv(u.tint,[.74,.26,.17]);
    gl.uniform1f(u.alpha,0);
    gl.drawArrays(gl.LINE_LOOP,0,96);
    gl.drawArrays(gl.LINES,96,2);
    gl.uniform1f(u.alpha,.98);
    gl.uniform1f(u.pointSize,Math.max(3.7,4.25*scale)*canvas.width/width);
    gl.drawArrays(gl.POINTS,97,2);
    const vertices=new Int16Array(frames.slice(1).flatMap(f=>f.origin).map(mm=>Math.round(mm*100)).concat(frames.tip.map(mm=>Math.round(mm*100))));
    gl.bindBuffer(gl.ARRAY_BUFFER,bones);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(coord,3,gl.SHORT,false,6,0);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform3fv(u.tint,[.14,.18,.23]);
    gl.uniform1f(u.alpha,0);
    gl.drawArrays(gl.LINE_STRIP,0,4);
    gl.uniform1f(u.alpha,.98);
    gl.uniform1f(u.pointSize,Math.max(3.7,4.7*scale)*canvas.width/width);
    gl.drawArrays(gl.POINTS,0,4);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enableVertexAttribArray(norm);
  }
  let drag=null;
  function rotate(dx,dy) {
    yaw+=dx;pitch=Math.min(1.5,Math.max(-1.5,pitch+dy));draw();
  }
  canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if (!drag||!canvas.hasPointerCapture(e.pointerId)) return;
    rotate((drag[0]-e.clientX)*.012,(e.clientY-drag[1])*.012);drag=[e.clientX,e.clientY];
  };
  canvas.onlostpointercapture=()=>{drag=null};
  canvas.onkeydown=e=>{
    const step={ArrowLeft:[.14,0],ArrowRight:[-.14,0],ArrowUp:[0,-.14],ArrowDown:[0,.14]}[e.key];
    if (step) {e.preventDefault();rotate(...step)}
  };
  canvas.ondblclick=()=>{yaw=.32;pitch=.1;draw()};
  return draw;
}

let current, drawHand;
function draw() {
  if (drawHand) drawHand();
  plot(get('reference'),current,false);
  plot(get('heatmap'),current,true);
}
function update() {
  const percent=slider.valueAsNumber;
  const q=limits.map(a=>a*(percent/100));
  const {ref,peak}=sweep(q);
  current={q,ref,tip:pose(q),peak,points:cloud(q),ring:spatialCircle(ref)};
  get('level').value=percent+'%';
  slider.setAttribute('aria-valuetext',percent+'% flexion');
  get('center').textContent='('+ref.x.toFixed(1)+', '+ref.y.toFixed(1)+')';
  // 先消除旋转造成的末位浮点误差，保证 52.35 mm 显示为 52.4 mm。
  get('radius').textContent=Number(ref.r.toPrecision(14)).toFixed(1);
  draw();
}
let frame;
slider.addEventListener('input',()=>{
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(update);
});
const main=document.querySelector('main');
new ResizeObserver(()=>{
  if (!main.clientWidth) return;
  if (!current) {
    drawHand=makeViewer();
    update();
  } else draw();
  const height=Math.ceil(main.getBoundingClientRect().height);
  if (window!==parent) parent.postMessage({type:'cof-workspace-resize',height},'*');
}).observe(main);

