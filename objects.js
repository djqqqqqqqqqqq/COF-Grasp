// Fill the final byte buffer directly, without a temporary array of characters.
function bytes(encoded) {
  const raw = atob(encoded);
  const data = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
  return data;
}
// Native WebGL views of the frozen surface triangles. Region bits can overlap.
const objectData = document.currentScript.dataset.src;
const objectTab = document.querySelector('[aria-controls="method-3"]');
function loadModels() {
  objectTab.removeEventListener('click',loadModels);
  document.removeEventListener('objects-ready',loadModels);
  const element = document.querySelector('#method-3 .model');
  const chips = [...element.querySelectorAll('[data-bit]')];
  const colored = new Set();
  chips.forEach(b=>b.onclick=()=>{
    const bit=b.dataset.bit;
    if(colored.has(bit)) colored.delete(bit);
    else colored.add(bit);
    b.setAttribute('aria-pressed',String(colored.has(bit)));
  });
  const data = document.createElement('script');
  element.setAttribute('aria-busy','true');
  data.onload = () => {
    element.removeAttribute('aria-busy');
    try {
      setupModels(chips, colored);
    } catch (error) {
      element.dispatchEvent(new Event('model-error'));
      throw error;
    }
    element.dispatchEvent(new Event('model-ready'));
  };
  data.onerror = () => {
    element.removeAttribute('aria-busy');
    element.hidden = true;
    element.dispatchEvent(new Event('model-error'));
    document.querySelector('#method-3 .no-webgl').hidden = false;
  };
  data.src = objectData;
  document.head.append(data);
}
objectTab.addEventListener('click',loadModels);
document.addEventListener('objects-ready',loadModels);

function setupModels(chips, colored) {
  const panel = document.querySelector('#method-3');
  const surface = panel.querySelector('#geometry');
  const overlay = panel.querySelector('#arrows');
  const ctx = overlay.getContext('2d');
  const rotate = panel.querySelector('#spin');
  const resetView = panel.querySelector('#reset');
  const dirs = panel.querySelector('input');
  const gl = surface.getContext('webgl', {antialias:true,alpha:true,preserveDrawingBuffer:true});
  if (!gl) {
    panel.querySelector('.model').hidden = true;
    panel.querySelector('.no-webgl').hidden = false;
    return;
  }
  function compile(type, code) {
    const s = gl.createShader(type);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const program=gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec3 pos, normal;
    attribute float tag;
    uniform mat3 rot;
    uniform vec2 fit, origin;
    uniform vec3 enabled;
    varying vec3 light;
    varying vec3 regions;
    void main(){
      vec3 p=rot*pos;
      gl_Position=vec4(p.xy*fit+origin,-.4*p.z,1.);
      light=rot*normal;
      regions=mod(floor(tag/vec3(1.,2.,4.)),2.)*enabled;
    }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec3 light;
    varying vec3 regions;
    void main(){
      vec3 n=normalize(light+vec3(0.,0.,0.0001));
      if(n.z<0.) n=-n;
      vec3 c=vec3(.75,.76,.775);
      float k=dot(regions,vec3(1.));
      float stripe=mod(gl_FragCoord.x+gl_FragCoord.y,16.);
      if(regions.x>.5) c=vec3(35.,145.,245.)/255.;
      if(regions.y>.5 && (k<1.5 || stripe<=8.)) c=vec3(250.,201.,34.)/255.;
      if(regions.z>.5 && (k<1.5 || stripe>8.)) c=vec3(239.,79.,108.)/255.;
      vec3 l=normalize(vec3(-.55,.75,1.));
      float diffuse=.88+.28*max(dot(n,l),0.);
      float spec=.05*pow(max(dot(n,normalize(l+vec3(0,0,1))),0.),8.);
      gl_FragColor=vec4(c*diffuse+spec,1.);
    }`));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0,0,0,0);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [name,size,offset] of [['pos',3,0],['normal',3,12],['tag',1,24]]){
    const loc=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,offset);
  }
  const uniforms={};
  for(const name of ['rot','fit','enabled','origin']) uniforms[name]=gl.getUniformLocation(program,name);
  const decode = (s,T)=>new T(bytes(s).buffer);
  const scene = surface.parentElement;
  const shadows = panel.querySelector('#shadows');
  const floor = shadows.getContext('2d');
  const exhibits = panel.querySelector('#exhibits');
  const back = panel.querySelector('#all-objects');
  // Keep a single screwdriver in the overview. Both remain in the grasp gallery.
  const objects = [...document.querySelectorAll('[data-series]:not([data-series="O19"])')].map(button =>
    cofObjects.find(m => m.id === button.dataset.series));
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let model, yaw, pitch, zoom, frame, running=false, previous=0, inView=false;
  let collectionYaw=0, collectionPlaying=!reduceMotion.matches, layoutChanged=true;
  // C/O/F derived.length from the same *_direction_meta.json records as model.dirs.
  const lengths = {
    O01:[1.5468548269182887, 0.47844615707966703, null],
    O02:[1.5233412902805838, 0.0940597979059039, 1.2910188836006222],
    O03:[1.7450419678914828, 0.31545224981365033, 0.26654003058975806],
    O04:[1.0918241147437693, 0.40483446472996976, 1.3083596317037345],
    O05:[0.5430711863879079, 0.31559702658263133, 0.2866869050235835],
    O06:[1.7818773050611836, 0.23330017308816361, 1.0476113937370721],
    O07:[1.7324419943994736, 0.16336357293899847, 0.7610070348697465],
    O08:[1.1342571833907298, 0.14949214759331653, 1.1581138030136984],
    O09:[1.3619408857522228, 0.01864561000865927, 0.6403598757362116],
    O10:[1.572806752839425, 0.023825203595836966, 0.4353552322469402],
    O11:[1.8248418818295464, 0.3034271373250124, 0.17653464762076268],
    O12:[2.0013954509111507, null, null],
    O13:[1.0973126042252408, null, 0.9080061411819383],
    O14:[1.1832067068658236, null, 0.812642520847099],
    O15:[1.3341946012978196, null, 0.8325750021634806],
    O16:[2.184886857392427, null, 1.9239876705726842],
    O17:[1.8976428954761206, null, 2.0200799358682797],
    O18:[1.2385244558270359, null, 1.0069640050388269],
    O20:[1.27976062631947, null, 1.5277837257253717],
    O21:[0.9156554988518663, null, 0.2700997908532838],
    O22:[0.19302061823064953, null, null]
  };
  const directionColors=['#0078ff','#e89545','#ef233c'];
  // The stored meshes are in annotation coordinates, before the Blender basis change.
  function alignment({id, dirs}) {
    if (['O15','O17','O20','O21','O22'].includes(id)) return [1,0,0,0,0,-1,0,1,0];
    if (id==='O14') return [-1,0,0,0,-1,0,0,0,1];
    if (id==='O18') {
      const axis = dirs[2][0].map((x,i)=>x-dirs[0][0][i]);
      const [x,y,z] = axis.map(v=>v/Math.hypot(...axis));
      const d=Math.hypot(x,y);
      return [y/d,x,-x*z/d, -x/d,y,-y*z/d, 0,z,d];
    }
    return [1,0,0,0,1,0,0,0,1];
  }
  function layoutMatrix(m,a,b) {
    const C=Math.cos(b),S=Math.sin(b),c=Math.cos(a),s=Math.sin(a);
    const v=[c,s*S,-s*C,0,C,S,s,-c*S,c*C], r=m.alignment;
    return r.map((_,i)=>{
      const row=i%3,col=i-row;
      return v[row]*r[col]+v[row+3]*r[col+1]+v[row+6]*r[col+2];
    });
  }
  const poses = {
    O01:[-.55,.29], O02:[-.62,.24], O03:[.62,.24], O04:[1.18,.34],
    O05:[0,.46], O06:[.45,.26], O07:[.67,.28], O08:[-.68,.28], O09:[.48,.37],
    O10:[-.36,.16], O11:[-.55,.3], O12:[.64,.31], O13:[-.42,.25], O14:[.56,.33],
    O15:[.57,.35], O16:[.46,.3], O17:[-.57,.43], O18:[.38,.3],
    O20:[-.45,.31], O21:[.72,.29], O22:[-.68,.68]
  };
  function reset() {
    [yaw,pitch]=poses[model.id];
    zoom=1;
    draw();
  }
  // Upload the original triangles once. Display transforms never change their region bits.
  function prepare(model,first,faces) {
    const xyz=decode(model.xyz,Float32Array);
    const normals=decode(model.normals,Int8Array);
    const tags=decode(model.masks,Uint8Array);
    const count=faces.length;
    const array=new Float32Array(count*7);
    for(let i=0;i<count;i++){
      for(let j=0;j<3;j++){
        array[i*7+j]=xyz[faces[i]*3+j];
        array[i*7+j+3]=normals[faces[i]*3+j]/127;
      }
      array[i*7+6]=tags[Math.floor(i/3)];
    }
    let radius=0,halfExtent=0;
    for(let i=0;i<xyz.length;i+=3){
      radius=Math.max(radius,Math.hypot(xyz[i],xyz[i+1],xyz[i+2]));
      halfExtent=Math.max(halfExtent,Math.abs(xyz[i]),Math.abs(xyz[i+1]),Math.abs(xyz[i+2]));
    }
    // COF_annotation.py displays the two endpoints symmetrically around the anchor.
    const arrows=model.dirs.map((pair,k)=>{
      if(!pair)return null;
      const [center,direction]=pair;
      const offset=direction.map(v=>v*lengths[model.id][k]/2);
      return [center.map((v,j)=>v-offset[j]),center.map((v,j)=>v+offset[j])];
    });
    // All meshes are centered on their bounding box. Cone size is 6% of its longest side.
    Object.assign(model,{first,count,xyz,radius,arrows,headSize:2*halfExtent*.06,alignment:alignment(model)});
    gl.bufferSubData(gl.ARRAY_BUFFER,first*28,array);
    const card=document.createElement('button');
    card.type='button';
    card.setAttribute('aria-label',model.label);
    card.onclick=()=>choose(model,true);
    exhibits.append(card);
    model.card=card;
    return first+count;
  }
  function choose(next,focus=false){
    const last=model;
    model=next;
    layoutChanged=true;
    dirs.checked=!!model;
    scene.classList.toggle('collection',!model);
    exhibits.hidden=!!model;
    back.hidden=!model;
    panel.querySelector('.direction').hidden=resetView.hidden=!model;
    surface.tabIndex=model?0:-1;
    surface.setAttribute('aria-hidden',String(!model));
    chips.forEach((c,k)=>{
      c.disabled=!!model&&!model.dirs[k];
      c.setAttribute('aria-pressed',String(!c.disabled && colored.has(c.dataset.bit)));
    });
    if(model){
      surface.setAttribute('aria-label',model.label+' surface. Drag or use the arrow keys to rotate. Scroll or use plus and minus to zoom. Press 0 to reset.');
      reset();
      if(focus) {
        surface.focus({preventScroll:true});
        panel.querySelector('.model').scrollIntoView({block:'nearest'});
      }
    }else{
      draw();
      if(focus && last)last.card.focus();
    }
    play(model ? !reduceMotion.matches : collectionPlaying);
  }
  function arrow(r,start,end,color,label,x,y,scale,dpr){
    const project=v=>[r[0]*v[0]+r[3]*v[1]+r[6]*v[2],-(r[1]*v[0]+r[4]*v[1]+r[7]*v[2])];
    const [a,b]=project(start),[u,v]=project(end);
    const startX=x+a*scale,startY=y+b*scale;
    const len=Math.hypot(u-a,v-b)*scale;
    const angle=Math.atan2(v-b,u-a);
    // Keep the arrowhead inside even a very short projected span.
    const head=Math.min(model.headSize*scale,len*.65);
    const halfWidth=Math.min(head*.58,model.headSize*scale*.32);
    ctx.save();
    ctx.translate(startX,startY);
    ctx.rotate(angle);
    const short=len<8*dpr;
    ctx.lineWidth=Math.min(4*dpr,Math.max(.5*dpr,len*.28));
    ctx.lineCap='round';
    ctx.strokeStyle=color;
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.arc(0,0,Math.min(3*dpr,len*.20),0,2*Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0,0);ctx.lineTo(len-head,0);
    ctx.stroke();
    ctx.beginPath();
    if(short && len>.3*dpr){
      // A small open marker on the actual tip remains readable edge-on.
      ctx.moveTo(len-4*dpr,-3*dpr);ctx.lineTo(len,0);ctx.lineTo(len-4*dpr,3*dpr);
      ctx.lineJoin='round';
      ctx.lineWidth=4*dpr;ctx.strokeStyle='white';ctx.stroke();
      ctx.lineWidth=2*dpr;ctx.strokeStyle=color;ctx.stroke();
    }else{
      ctx.moveTo(len,0);ctx.lineTo(len-head,-halfWidth);ctx.lineTo(len-head,halfWidth);
      ctx.fill();
    }
    ctx.translate(len,0);ctx.rotate(-angle);
    ctx.font='bold '+14*dpr+'px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    // At a shared region boundary, keep the C label off the outgoing F line.
    const shared=label==='C' && model.arrows[2] &&
      Math.hypot(...end.map((t,i)=>t-model.arrows[2][0][i])) < model.headSize*.35;
    const side=shared ? angle-Math.PI/2 : short ? Math.atan2(v,u) : angle;
    const tx=13*dpr*Math.cos(side),ty=13*dpr*Math.sin(side);
    ctx.strokeStyle='white';ctx.lineWidth=3*dpr;ctx.strokeText(label,tx,ty);
    ctx.fillText(label,tx,ty);
    ctx.restore();
  }
  function render(m,r,x,y,scale) {
    const {width:w,height:h}=surface;
    gl.uniform2f(uniforms.origin,2*x/w-1,1-2*y/h);
    gl.uniformMatrix3fv(uniforms.rot,false,r);
    gl.uniform2f(uniforms.fit,2*scale/w,2*scale/h);
    gl.drawArrays(gl.TRIANGLES,m.first,m.count);
  }
  function arrangeCollection(w,h) {
    const sizes=w/h>1.7?[7,7,7]:w/h>1?[5,6,5,5]:[4,4,4,3,3,3];
    const stride=.94*h/sizes.length;
    let index=0;
    for(const [row,columns] of sizes.entries()){
      const span=w*.96/columns;
      const depth=row/(sizes.length-1);
      for(let i=0;i<columns;i++){
        const m=objects[index++];
        const b=poses[m.id][1]+.08*(1-depth);
        const r=m.alignment, v=m.xyz;
        // Fit a full revolution once, so the grid, scales and shadows stay put.
        const C=Math.cos(b),S=Math.sin(b);
        let radius=0,t=-Infinity,d=Infinity;
        for(let j=0;j<v.length;j+=3){
          const x=r[0]*v[j]+r[3]*v[j+1]+r[6]*v[j+2];
          const y=r[1]*v[j]+r[4]*v[j+1]+r[7]*v[j+2];
          const z=r[2]*v[j]+r[5]*v[j+1]+r[8]*v[j+2];
          const reach=Math.hypot(x,z);
          radius=Math.max(radius,reach);
          t=Math.max(t,C*y+S*reach);
          d=Math.min(d,C*y-S*reach);
        }
        const scale=Math.min(span*.43/radius,stride*(.77+.11*depth)/(t-d));
        const cx=w*.02+span*(i+.5);
        const bottom=h*.03+stride*(row+.915);
        m.view={x:cx,y:bottom+d*scale,scale,pitch:b};
        floor.save();
        floor.translate(cx,bottom);
        floor.scale(Math.min(span*.52,Math.max(span*.29,radius*scale*1.2)),stride*.081);
        const shadow=floor.createRadialGradient(0,0,0,0,0,1);
        shadow.addColorStop(0,'rgba(40,43,46,.15)');
        shadow.addColorStop(1,'rgba(40,43,46,0)');
        floor.fillStyle=shadow;
        floor.fillRect(-1,-1,2,2);
        floor.restore();
        Object.assign(m.card.style,{left:100*(cx-span*.5)/w+'%',top:100*(h*.03+stride*row)/h+'%',width:100*span/w+'%',height:100*stride/h+'%'});
      }
    }
  }
  function draw(){
    if (!surface.clientWidth) return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.round(surface.clientWidth*dpr),h=Math.round(surface.clientHeight*dpr);
    const resized=layoutChanged||w!==surface.width||h!==surface.height;
    if(resized) {
      shadows.width=overlay.width=surface.width=w;
      shadows.height=overlay.height=surface.height=h;
      layoutChanged=false;
    }
    const active=chips.map(c=>Number(c.getAttribute('aria-pressed')==='true'));
    surface.classList.toggle('transparent',!!model && dirs.checked);
    gl.uniform3fv(uniforms.enabled,active);
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(!model) {
      if(resized)arrangeCollection(w,h);
      for(const m of objects) {
        const {x,y,scale,pitch}=m.view;
        render(m,layoutMatrix(m,poses[m.id][0]+collectionYaw,pitch),x,y,scale);
      }
      if(resized) scene.querySelector('.still')?.remove();
      return;
    }
    ctx.clearRect(0,0,w,h);
    const r=layoutMatrix(model,yaw,pitch);
    const side=Math.min(w,h);
    let fit=.44*side/model.radius;
    if (dirs.checked) {
      for (const pair of model.arrows) {
        if (!pair) continue;
        const reach=Math.max(Math.hypot(...pair[0]),Math.hypot(...pair[1]));
        fit=Math.min(fit,Math.max(1,side/2-23*dpr)/reach);
      }
    }
    const scale=fit*zoom;
    render(model,r,w/2,h/2,scale);
    if(dirs.checked) model.arrows.forEach((pair,k)=>{
      if(pair)arrow(r,...pair,directionColors[k],'COF'[k],w/2,h/2,scale,dpr);
    });
  }
  const turn=(x,y)=>{
    yaw+=x;
    pitch=Math.min(1.57,Math.max(-1.57,pitch+y));
    draw();
  };
  function animate(t){
    if (!running || !inView || panel.hidden || document.hidden) return;
    if(!previous)previous=t;
    const elapsed=t-previous;
    if(model || elapsed>=1000/30){
      if(model)turn(Math.min(100,elapsed)*.00075,0);
      else {
        collectionYaw+=Math.min(100,elapsed)*Math.PI/12000;
        draw();
      }
      previous=t;
    }
    frame=requestAnimationFrame(animate);
  }
  function schedule(){
    cancelAnimationFrame(frame);
    previous=0;
    if(running && inView && !panel.hidden && !document.hidden)frame=requestAnimationFrame(animate);
  }
  function play(value){
    running=value;
    if(!model)collectionPlaying=value;
    rotate.classList.toggle('playing',running);
    rotate.title=running?'Pause rotation':'Rotate';
    rotate.setAttribute('aria-label',rotate.title);
    schedule();
  }
  let drag;
  surface.onpointerdown=e=>{
    if(!model)return;
    play(false);drag=[e.clientX,e.clientY];surface.setPointerCapture(e.pointerId);
  };
  surface.onpointermove=e=>{
    if(!drag || !surface.hasPointerCapture(e.pointerId))return;
    turn((e.clientX-drag[0])*.012,(e.clientY-drag[1])*.012);
    drag=[e.clientX,e.clientY];
  };
  surface.onlostpointercapture=()=>{drag=null};
  function magnify(factor) {
    zoom=Math.min(2.65,Math.max(.55,zoom*factor));
    draw();
  }
  surface.addEventListener('wheel',e=>{
    if (!model || e.ctrlKey || e.metaKey || !e.deltaY) return;
    e.preventDefault();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?surface.clientHeight:1);
    magnify(Math.exp(-Math.min(180,Math.max(-180,pixels))*.0018));
  },{passive:false});
  surface.ondblclick=()=>{if(model){play(false);reset()}};
  surface.onkeydown=e=>{
    if (!model || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key==='+' || e.key==='=') magnify(1.18);
    if (e.key==='-') magnify(1/1.18);
    if (e.key==='0') {play(false);reset()}
    const d={ArrowLeft:[-.14,0],ArrowRight:[.14,0],ArrowUp:[0,-.14],ArrowDown:[0,.14]}[e.key];
    if(d){e.preventDefault();play(false);turn(...d)}
  };
  back.onclick=()=>choose(null,true);
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape' && model)choose(null,true);
  });
  chips.forEach(b=>b.addEventListener('click',draw));
  dirs.onchange=draw;
  rotate.onclick=()=>play(!running);
  resetView.onclick=()=>{play(false);reset()};
  new ResizeObserver(draw).observe(surface);
  new IntersectionObserver(([e])=>{
    inView=e.isIntersecting;
    schedule();
  }).observe(surface);
  document.addEventListener('visibilitychange',schedule);
  const indices=objects.map(m=>decode(m.faces,Uint16Array));
  const total=indices.reduce((n,faces)=>n+faces.length,0);
  gl.bufferData(gl.ARRAY_BUFFER,total*28,gl.STATIC_DRAW);
  objects.reduce((first,m,i)=>prepare(m,first,indices[i]),0);
  choose(null);
}
