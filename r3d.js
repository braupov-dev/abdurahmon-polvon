/* 2.5D/3D renderer over the untouched game logic.
   Game space (x right, y down) maps to world (x, -y, z): the path runs at z=0. */
(function(){
'use strict';
var glc=document.getElementById('gl');
var R3;
try{R3=new THREE.WebGLRenderer({canvas:glc,antialias:true,powerPreference:'high-performance'});}
catch(e){window.NO3D=1;return;}
R3.outputEncoding=THREE.sRGBEncoding;
R3.shadowMap.enabled=true;R3.shadowMap.type=THREE.PCFSoftShadowMap;
var FOV=32,DEP=76;                              /* half depth of the path */
var scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(FOV,1,10,6000);
var hemi=new THREE.HemisphereLight(0xfff4e2,0x9fb886,0.62);scene.add(hemi);
var sun=new THREE.DirectionalLight(0xfff0d8,0.95);
sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-0.0008;sun.shadow.normalBias=1.5;
var SR=430;sun.shadow.camera.left=-SR;sun.shadow.camera.right=SR;sun.shadow.camera.top=SR;sun.shadow.camera.bottom=-SR;
sun.shadow.camera.near=100;sun.shadow.camera.far=1900;
scene.add(sun);scene.add(sun.target);
var lamp=new THREE.PointLight(0xffd9a0,0,420,1.4);scene.add(lamp);

/* ---------- clay material ---------- */
function noiseTex(){
  var c=document.createElement('canvas');c.width=c.height=256;var g=c.getContext('2d');
  g.fillStyle='#808080';g.fillRect(0,0,256,256);
  var r=rnd32(77);
  for(var i=0;i<420;i++){var x=r()*256,y=r()*256,s=5+r()*24,v=r()<.5?0:255,a=.03+r()*.06;
    for(var ox=-256;ox<=256;ox+=256)for(var oy=-256;oy<=256;oy+=256){
      if(x+ox<-s||x+ox>256+s||y+oy<-s||y+oy>256+s)continue;
      var q=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,s);
      q.addColorStop(0,'rgba('+v+','+v+','+v+','+a+')');q.addColorStop(1,'rgba('+v+','+v+','+v+',0)');
      g.fillStyle=q;g.fillRect(x+ox-s,y+oy-s,2*s,2*s);}}
  var t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}
var NT=noiseTex();
var CLAY=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:0,bumpMap:NT,bumpScale:1.6});
var FAR=new THREE.MeshLambertMaterial({vertexColors:true});
var GLOSS=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.32,metalness:.25});

/* ---------- geometry collector: many shapes, one draw call ---------- */
var _c=new THREE.Color(),_m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_e=new THREE.Euler(),
    _v=new THREE.Vector3(),_s=new THREE.Vector3(),_n=new THREE.Matrix3();
function Geo(){this.p=[];this.n=[];this.u=[];this.c=[];this.i=[];}
Geo.prototype.add=function(g,col,x,y,z,sx,sy,sz,rx,ry,rz){
  if(sx===undefined)sx=1;if(sy===undefined)sy=sx;if(sz===undefined)sz=sx;
  _m.compose(_v.set(x||0,y||0,z||0),_q.setFromEuler(_e.set(rx||0,ry||0,rz||0)),_s.set(sx,sy,sz));
  _n.getNormalMatrix(_m);
  var P=g.attributes.position,N=g.attributes.normal,b=this.p.length/3,k,v=new THREE.Vector3(),fn=typeof col==='function';
  if(!fn)_c.set(col).convertSRGBToLinear();
  for(k=0;k<P.count;k++){
    v.fromBufferAttribute(P,k);
    if(fn)_c.set(col(v)).convertSRGBToLinear();
    v.applyMatrix4(_m);this.p.push(v.x,v.y,v.z);
    var w=v.clone();
    v.fromBufferAttribute(N,k).applyMatrix3(_n).normalize();this.n.push(v.x,v.y,v.z);
    /* planar uv in world units, so the clay grain keeps one size */
    if(Math.abs(v.y)>.7)this.u.push(w.x/70,w.z/70);
    else if(Math.abs(v.x)>.7)this.u.push(w.z/70,w.y/70);else this.u.push(w.x/70,w.y/70);
    this.c.push(_c.r,_c.g,_c.b);}
  if(g.index)for(k=0;k<g.index.count;k++)this.i.push(b+g.index.getX(k));
  else for(k=0;k<P.count;k++)this.i.push(b+k);
  return this;};
Geo.prototype.mesh=function(mat,cast,recv){
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(this.u,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
  g.setIndex(this.i);
  var m=new THREE.Mesh(g,mat||CLAY);m.castShadow=cast!==false;m.receiveShadow=recv!==false;return m;};
var SPH=new THREE.SphereGeometry(1,18,13),SPL=new THREE.SphereGeometry(1,10,7),
    CYL=new THREE.CylinderGeometry(1,1,1,18),CYT=new THREE.CylinderGeometry(.8,1,1,18),CON=new THREE.ConeGeometry(1,1,16),
    ICO3=new THREE.IcosahedronGeometry(1,1);
function torus(r,t,arc){return new THREE.TorusGeometry(r,t,8,22,arc||Math.PI*2);}
/* a box with really round edges */
function rbox(w,h,d,r,seg){
  seg=seg||[4,4,4];
  var g=new THREE.BoxGeometry(w,h,d,seg[0],seg[1],seg[2]),P=g.attributes.position,N=g.attributes.normal;
  var a=new THREE.Vector3(),b=new THREE.Vector3(),hx=w/2-r,hy=h/2-r,hz=d/2-r;
  for(var i=0;i<P.count;i++){
    a.fromBufferAttribute(P,i);
    /* pull the ring next to each edge onto the edge of the flat part */
    b.set(Math.max(-hx,Math.min(hx,a.x)),Math.max(-hy,Math.min(hy,a.y)),Math.max(-hz,Math.min(hz,a.z)));
    var e=a.clone().sub(b);
    if(e.lengthSq()>1e-6){e.normalize();a.copy(b).addScaledVector(e,r);P.setXYZ(i,a.x,a.y,a.z);N.setXYZ(i,e.x,e.y,e.z);}
  }
  return g;}
/* box whose grid has extra lines at the rounding, for long blocks */
function slab(w,h,d,r,step){
  var nx=Math.max(4,Math.round(w/(step||22))+2),g=rbox(w,h,d,r,[nx,6,6]);return g;}

/* ---------- props ---------- */
function shade(hex,k){var c=new THREE.Color(hex);c.r=Math.min(1,c.r*k);c.g=Math.min(1,c.g*k);c.b=Math.min(1,c.b*k);return '#'+c.getHexString();}
function tree(G,x,y,z,s,r,fruit){
  var k=r(),g1=k<.33?'#6fae4a':k<.66?'#5c9e4c':'#86ba52';
  G.add(CYT,'#8a5a38',x,y+22*s,z,6*s,46*s,6*s);
  var b=[[0,62,0,27],[-19,52,6,19],[19,54,-4,20],[4,54,17,18],[-6,78,-3,18]];
  b.forEach(function(q,i){G.add(SPL,shade(g1,.93+i*.035),x+q[0]*s,y+q[1]*s,z+q[2]*s,q[3]*s,q[3]*.88*s,q[3]*s);});
  if(fruit)for(var i=0;i<7;i++){var a=i*.9+r();G.add(SPL,'#e0402f',x+Math.cos(a)*24*s,y+(50+(i%3)*11)*s,z+Math.sin(a)*24*s,4.2*s);}
}
function poplar(G,x,y,z,s){
  G.add(CYL,'#8a6844',x,y+14*s,z,4*s,30*s,4*s);
  G.add(SPL,'#5b9a4e',x,y+72*s,z,15*s,52*s,15*s);G.add(SPL,'#69a957',x+3*s,y+52*s,z+3*s,16*s,30*s,16*s);}
function bush(G,x,y,z,s){
  G.add(SPL,'#5f9f45',x,y+7*s,z,14*s,11*s,12*s);G.add(SPL,'#74b352',x+11*s,y+5*s,z+3*s,10*s,8*s,9*s);
  G.add(SPL,'#6aa94c',x-10*s,y+5*s,z+4*s,9*s,8*s,9*s);}
function flower(G,x,y,z,c){
  G.add(CYL,'#4f9440',x,y+4,z,.8,9,.8);
  for(var i=0;i<5;i++){var a=i*1.257;G.add(SPL,c,x+Math.cos(a)*3,y+9+Math.sin(a)*3,z,2.1,2.1,1.3);}
  G.add(SPL,'#f6b93b',x,y+9,z+.8,1.9);}
function tuft(G,x,y,z){for(var i=-1;i<2;i++)G.add(CON,'#5fb03a',x+i*2.6,y+4.5,z,1.5,10,1.5,0,0,-i*.32);}
var B2=rbox(2,2,2,.16,[6,6,6]);
function house(G,x,y,z,s,ry,r){
  var wall=r()<.5?'#ecd9b4':'#e3c79b',W=function(g,c,a,b,d,sx,sy,sz){
    var ca=Math.cos(ry),sa=Math.sin(ry);G.add(g,c,x+(a*ca+d*sa)*s,y+b*s,z+(-a*sa+d*ca)*s,sx*s,sy*s,sz*s,0,ry,0);};
  W(B2,wall,0,30,0,46,32,34);W(B2,'#b98a58',0,65,0,51,4,39);W(B2,'#a5764a',0,71,0,48,3,36);
  W(B2,'#2f8f97',0,20,33,9,20,3);W(B2,'#8a5a38',0,20,32.2,12,23,3);
  W(B2,'#7fc4cf',-28,36,33.4,8,9,2);W(B2,'#7fc4cf',28,36,33.4,8,9,2);
  W(B2,'#8a5a38',-28,36,32.4,10.5,11.5,2);W(B2,'#8a5a38',28,36,32.4,10.5,11.5,2);
  for(var i=-3;i<4;i++)W(CYL,'#8a5a38',i*13,61,37,2.2,2.2,2.2);}
function dome(G,x,y,z,s){
  G.add(B2,'#ead6ae',x,y+45*s,z,60*s,45*s,50*s);
  G.add(B2,'#2c98a3',x,y+92*s,z,63*s,4*s,53*s);
  G.add(B2,'#e2c793',x,y+62*s,z+52*s,30*s,60*s,8*s);G.add(B2,'#2c98a3',x,y+122*s,z+52*s,32*s,4*s,9*s);
  G.add(CYL,'#1f7f8b',x,y+34*s,z+60.4*s,17*s,1,17*s,Math.PI/2);G.add(B2,'#1f7f8b',x,y+18*s,z+60*s,17*s,18*s,1);
  G.add(CYL,'#e2c793',x,y+106*s,z,34*s,26*s,34*s);G.add(CYL,'#2c98a3',x,y+114*s,z,35.5*s,6*s,35.5*s);
  G.add(SPH,'#35a9b5',x,y+126*s,z,37*s,42*s,37*s);G.add(CON,'#f0bd45',x,y+176*s,z,3*s,20*s,3*s);G.add(SPL,'#f0bd45',x,y+170*s,z,5*s);
  [-84,84].forEach(function(o){
    G.add(CYT,'#e6cfa2',x+o*s,y+80*s,z+20*s,13*s,160*s,13*s);
    [40,90,138].forEach(function(h){G.add(CYL,'#2c98a3',x+o*s,y+h*s,z+20*s,13.4*s-h*.017*s,7*s,13.4*s-h*.017*s);});
    G.add(CYL,'#f1dfba',x+o*s,y+163*s,z+20*s,15*s,8*s,15*s);G.add(SPH,'#35a9b5',x+o*s,y+168*s,z+20*s,11*s,15*s,11*s);});}

/* ---------- blocks ---------- */
function wob(x,z){return Math.sin(x*.071+z*.05)*.6+Math.sin(x*.163+1.3+z*.11)*.4;}
/* the grass top drips over the soil in a wavy line; the walking surface stays flat */
function turf(w,h,d,seedx){
  var g=slab(w,h,d,Math.min(9,h*.42),13),P=g.attributes.position;
  for(var i=0;i<P.count;i++){var y=P.getY(i),x=P.getX(i),z=P.getZ(i);
    if(y<-h*.05)P.setY(i,y+wob(x+seedx,z)*7*(-y/(h/2)));
    else P.setY(i,Math.min(h/2,y)+wob(x*1.7+seedx,z*2)*.7);}
  g.computeVertexNormals();return g;}
function grassy(G,x,y,w,h,d,med){
  var th=Math.min(30,h*.42),cx=x+w/2;
  var sg=slab(w-8,h-6,d-10,14,26),P=sg.attributes.position,i;
  for(i=0;i<P.count;i++){var px=P.getX(i),py=P.getY(i),k=wob(px*1.3+x,py*2.1);
    P.setZ(i,P.getZ(i)+k*2.2*Math.sign(P.getZ(i)));}
  sg.computeVertexNormals();
  G.add(sg,function(v){var q=(v.y+h/2)/h,b=wob(v.x*1.1+x,v.y*1.7);
    return b>.55?'#dcb27e':q<.25?'#d2a46f':'#e2ba86';},cx,-(y+h/2+2),0);
  G.add(turf(w+6,th,d+6,x),function(v){return wob(v.x*.9+x,v.z*1.9)>.35?'#83c84c':'#74bd42';},cx,-(y+th/2-.5),0);
  if(med){var mz=d/2-4.6;
    for(i=x+70;i<x+w-40;i+=130){var my=-(y+th+34);
      if(((i/130)|0)%2){for(var a=0;a<8;a++)G.add(SPL,'#c4935e',i+Math.cos(a*.785)*9,my+Math.sin(a*.785)*9,mz,4.6,4.6,1.6);
        G.add(SPL,'#b98652',i,my,mz,4,4,2);}
      else{G.add(SPL,'#cfa06c',i,my,mz,13,8,3);G.add(SPL,'#d6aa78',i+22,my-14,mz,8,6,3);}}}
}
function sp(G,k,s){ /* one solid -> mesh, origin at its top centre */
  var w=s.w;
  if(k==='c'){                                              /* crumbling stone */
    var n=Math.max(2,Math.round(w/34)),bw=w/n;
    for(var i=0;i<n;i++)for(var j=0;j<2;j++)for(var z=-1;z<2;z++)
      G.add(B2,['#a8917f','#988270','#b39d8a'][(i+j+z+3)%3],-w/2+bw*(i+.5),-9-j*17,z*32,bw/2-1,8.2,15,0,0,(i%2?1:-1)*.03);
  }else if(k==='m'){
    G.add(rbox(w,14,86,6,[6,6,6]),'#32b3a4',0,-7,0);G.add(rbox(w+6,11,92,4,[6,6,6]),'#8d929b',0,-15,0);
    [-1,1].forEach(function(a){[-1,1].forEach(function(b){G.add(SPL,'#6d727b',a*(w/2-4),-14,b*45,4);});});
  }else if(k==='cl'){
    var m=Math.max(3,Math.round(w/26));
    for(var q=0;q<m;q++){var f=q/(m-1),rr=16+9*Math.sin(f*3.14);
      G.add(SPH,'#ffffff',-w/2+f*w,-rr*.72,0,rr*1.15,rr*.72,34);G.add(SPH,'#f1f6fb',-w/2+f*w+5,-rr*.8-4,14,rr,rr*.6,24);}
  }else if(k==='d'){
    G.add(rbox(w,s.h,70,5,[5,8,5]),'#8e6b46',0,-s.h/2,0);G.add(rbox(w-6,s.h-10,74,4,[5,8,5]),'#b1865a',0,-s.h/2,0);
    G.add(SPH,'#f0bd45',0,-s.h/2,38,9,9,4);G.add(B2,'#6b4a2c',0,-s.h/2-1,42,1.6,4,1);
  }else{
    grassy(G,-w/2,0,w,44,84,false);
    for(var a=0;a<8;a++)G.add(SPL,'#c4935e',Math.cos(a*.785)*6,-29+Math.sin(a*.785)*6,37.4,3,3,1.4);
  }}

/* ---------- characters ---------- */
function part(fn,x,y,z,mat){var G=new Geo();fn(G);var m=G.mesh(mat||SKIN),o=new THREE.Group();o.add(m);o.position.set(x,y,z);return o;}
var SKIN=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,bumpMap:NT,bumpScale:.35});
function eye(G,x,y,z,r,iris){
  G.add(SPH,'#fffdf8',x,y,z,r,r*1.12,r*.6);G.add(SPH,iris,x*.93,y-.1*r,z+r*.42,r*.6,r*.68,r*.3);
  G.add(SPH,'#1d1512',x*.93,y-.1*r,z+r*.6,r*.34,r*.4,r*.18);G.add(SPL,'#ffffff',x*.93+r*.22,y+r*.28,z+r*.7,r*.17);}
function makeHero(){                                        /* faces +z, 58 units tall */
  var h=new THREE.Group(),b=new THREE.Group();h.add(b);
  var body=part(function(G){
    G.add(CYT,'#f4ecdd',0,8,0,7.6,17,6.3);G.add(SPH,'#f4ecdd',0,16,0,6.6,3.6,5.6);
    [-1,1].forEach(function(s){                              /* green waistcoat, open at the front */
      G.add(SPH,'#3f7a4a',s*4.6,9,-.2,4.6,8.6,7);G.add(rbox(1.3,15,1.4,.5),'#e3b04a',s*2.5,8.6,6.1,1,1,1,-.06,0,s*.05);
      for(var i=0;i<3;i++)G.add(SPL,'#e3b04a',s*5,5+i*4,6.1-(i*.1),.85);});
    G.add(SPH,'#3f7a4a',0,9,-2.8,7.4,8.8,4.8);
    G.add(torus(6.9,1.7),'#c93a35',0,1,0,1,.9,1,Math.PI/2);G.add(SPH,'#c93a35',2.4,.6,6.8,2,1.9,1.3);
    G.add(rbox(2,6,1.2,.5),'#b7302c',3.4,-2.6,6.9,1,1,1,0,0,.25);
    G.add(rbox(12,13,7,2.6,[6,6,6]),'#8a5a35',0,9.5,-9);G.add(rbox(10,5,2.4,1.1),'#a06c42',0,7,-13);
    G.add(CYL,'#a97a4c',0,17.4,-9,2.6,13,2.6,0,0,Math.PI/2);
    [-1,1].forEach(function(s){G.add(torus(6.4,.95,Math.PI*1.1),'#6f4526',s*5.4,9.5,-1.2,1,1.05,1,0,Math.PI/2,0);});
  },0,18,0);
  b.add(body);
  var head=part(function(G){
    G.add(SPH,'#f0b58c',0,9.6,0,11.2,10.4,10.2);
    G.add(SPH,'#f0b58c',-10.9,8.6,-.4,2.4,3,1.8);G.add(SPH,'#f0b58c',10.9,8.6,-.4,2.4,3,1.8);
    G.add(SPH,'#f3a184',-6.6,5.8,7.1,2.5,1.8,1);G.add(SPH,'#f3a184',6.6,5.8,7.1,2.5,1.8,1);
    eye(G,-4,9.6,8.7,2.7,'#6b3f22');eye(G,4,9.6,8.7,2.7,'#6b3f22');
    G.add(SPH,'#e9a57b',0,7,10.4,1.6,1.3,1.3);
    [-1,1].forEach(function(s){G.add(rbox(4.4,1.2,1.1,.5),'#3a241a',s*4.1,14,9.2,1,1,1,0,s*.3,-s*.12);});
    G.add(torus(2.7,.55,Math.PI),'#8c3a2c',0,5,9.6,1,1,1,.2,0,Math.PI);
    var r=rnd32(5);                                          /* curls all round under the cap */
    for(var i=0;i<30;i++){var a=i/30*Math.PI*2,back=Math.cos(a)<.25;
      if(!back){G.add(SPL,'#3d271c',Math.sin(a)*9.8,16.2+r(),Math.cos(a)*8.9,2.3);continue;}
      for(var j=0;j<4;j++)G.add(SPL,j%2?'#3d271c':'#4a3023',Math.sin(a)*(10.6+r()),16.4-j*3.1+r(),Math.cos(a)*(9.8+r()),2.7);}
    /* do'ppi */
    G.add(CYT,'#1f8794',0,19.4,-.3,11.4,7,10.6);G.add(SPH,'#24929f',0,22.4,-.3,9.2,3.2,8.6);
    G.add(torus(11.1,.65),'#f3ead6',0,16.6,-.3,1,.94,1,Math.PI/2);G.add(torus(9.5,.5),'#f3ead6',0,22.3,-.3,1,.94,1,Math.PI/2);
    for(i=0;i<22;i++){a=i/22*Math.PI*2;var up=i%2;
      G.add(rbox(3.7,.95,.8,.3,[2,2,2]),'#fbf5e6',Math.sin(a)*10.65,19.4,-.3+Math.cos(a)*9.95,1,1,1,0,a,up?.85:-.85);}
    for(i=0;i<4;i++){a=i*Math.PI/2+.78;G.add(SPL,'#f3ead6',Math.sin(a)*5.2,24.6,-.3+Math.cos(a)*4.9,1.6,.7,1.6);}
  },0,33.5,0);
  b.add(head);
  function arm(s){return part(function(G){G.add(SPH,'#f8f1e3',0,-1,0,3.5);G.add(CYT,'#f8f1e3',0,-5.4,0,3,8.4,3);
    G.add(torus(2.9,.6),'#c9a24a',0,-9.4,0,1,1,1,Math.PI/2);G.add(SPH,'#f0b58c',0,-12,0,2.9,3,2.9);G.add(SPL,'#f0b58c',-s*1.6,-11,2,1.2,1.7,1.2);},s*9,32.5,0);}
  function leg(s){return part(function(G){G.add(SPH,'#33658f',0,0,0,4.5,4.2,4.6);G.add(CYT,'#33658f',0,-5,0,4.1,9,4.1);
    G.add(CYL,'#6b3f22',0,-11,0,3.7,5,3.7);G.add(torus(3.6,.7),'#84522f',0,-9,0,1,1,1,Math.PI/2);
    G.add(SPH,'#6b3f22',0,-14.6,2,4,3.2,6);G.add(rbox(7.4,1.8,11.6,.8),'#4b2b17',0,-16.8,1.8);},s*4.2,17.7,0);}
  var A=[arm(-1),arm(1)],L=[leg(-1),leg(1)];A.concat(L).forEach(function(o){b.add(o);});
  var hel=part(function(G){G.add(SPH,'#e9b83f',0,2,0,12.6,9.6,11.8);G.add(torus(12.4,1.2),'#c9922c',0,0,0,1,.94,1,Math.PI/2);G.add(CON,'#e2574c',0,14,0,2.6,8,2.6);},0,51,0,GLOSS);
  b.add(hel);
  return {o:h,b:b,body:body,head:head,A:A,L:L,hel:hel};}
function makeFoe(){                                          /* the purple one, 50 tall */
  var h=new THREE.Group(),b=new THREE.Group();h.add(b);
  b.add(part(function(G){
    G.add(SPH,'#9360d2',0,27,0,14.5,17.5,12.5);G.add(SPH,'#9b6ad8',0,21,1,15.2,13,13);
    [-1,1].forEach(function(s){G.add(CON,'#c3a0ea',s*8.6,45,0,3.2,10,3.2,0,0,-s*.42);eye(G,s*6,34,9.8,5.2,'#3a2a22');
      G.add(SPH,'#b88be6',s*10.4,25,8.6,2.4,1.7,1);});
    G.add(SPH,'#ae85e2',0,18,10.4,8.4,8,4);G.add(torus(3.8,.8,Math.PI),'#4b2a78',0,26,14.2,1,1,1,.1,0,Math.PI);
    G.add(SPL,'#7f4dbd',-11,31,-6,2.6);G.add(SPL,'#7f4dbd',9,18,-9,3);
  },0,0,0));
  function arm(s){return part(function(G){G.add(SPH,'#8a57c9',s*1.5,-4,0,3.3,6.6,3.3,0,0,s*.35);G.add(SPH,'#9360d2',s*3.4,-9.8,0,3.6);},s*13.6,28,0);}
  function leg(s){return part(function(G){G.add(CYL,'#8a57c9',0,-3,0,4,8,4);G.add(SPH,'#7d4bbb',0,-7.4,2.6,5.4,3.6,7.4);},s*6.6,11,0);}
  var A=[arm(-1),arm(1)],L=[leg(-1),leg(1)];A.concat(L).forEach(function(o){b.add(o);});
  return {o:h,b:b,A:A,L:L};}

/* ---------- small things ---------- */
var STAR5=(function(){var s=new THREE.Shape();for(var i=0;i<10;i++){var a=i*Math.PI/5+Math.PI/2,r=i%2?6.6:13.5;
  s[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}s.closePath();
  var g=new THREE.ExtrudeGeometry(s,{depth:3,bevelEnabled:true,bevelThickness:2.6,bevelSize:2.4,bevelSegments:4});g.translate(0,0,-1.5);return g;})();
var PROTO={
  star:function(G){G.add(STAR5,'#ffc531');},
  coin:function(G){G.add(CYL,'#f2b233',0,0,0,12,3.4,12,Math.PI/2);G.add(torus(11.2,1.7),'#ffd25e');
    [-1,1].forEach(function(s){G.add(torus(4.6,1.5,Math.PI*1.35),'#c98a1e',0,0,s*1.9,1,1,.6,0,0,.9);});},
  gift:function(G){G.add(rbox(25,20,25,2.4,[6,6,6]),'#2fb3aa',0,-6,0);G.add(rbox(28,7,28,2.2,[6,6,6]),'#3cc4ba',0,6,0);
    G.add(rbox(5,28,28.8,.8),'#d8393c',0,-3.4,0);G.add(rbox(28.8,28,5,.8),'#d8393c',0,-3.4,0);
    [-1,1].forEach(function(s){G.add(torus(5,1.9),'#e2484a',s*5.4,14,0,1.1,.8,1,0,0,s*.5);});G.add(SPH,'#c22f33',0,12.4,0,3.2);},
  chest:function(G){G.add(rbox(38,18,26,2.6,[6,6,6]),'#8a5531',0,-10,0);G.add(CYL,'#9a6238',0,0,0,12.6,37,12.6,0,0,Math.PI/2);
    [-15,0,15].forEach(function(x){G.add(CYL,'#e6ae38',x,0,0,13.4,4.4,13.4,0,0,Math.PI/2);G.add(rbox(4.4,19,27.6,.9),'#e6ae38',x,-10,0);});
    G.add(rbox(39.4,3.4,27.4,1),'#e6ae38',0,-1,0);G.add(SPH,'#ffd15a',0,-3,14.4,4,5,2);},
  key:function(G){G.add(torus(6.4,2.3),'#ffc93c',0,8,0);G.add(CYL,'#ffc93c',0,-6,0,2,18,2);G.add(rbox(7,3.4,3.4,1),'#ffc93c',4,-13,0);G.add(rbox(5,3,3.4,1),'#ffc93c',3.4,-7.6,0);},
  stone:function(G){G.add(ICO3,'#8d9094',0,0,0,9,7.4,8);},
  spike:function(G){G.add(B2,'#8a8886',0,-12,0,29,4,24);
    [[-17,20],[0,33],[17,22]].forEach(function(q){[-12,10].forEach(function(z,i){G.add(CON,i?'#a5a3a0':'#918f8c',q[0]+(i?0:5),-9+q[1]*.42,z,7.4,q[1]*.84,7.4);});});},
  mush:function(G){G.add(CYT,'#f3e2c6',0,-10,0,10,20,10);G.add(SPH,'#e13f36',0,3,0,24,14,24);G.add(CYL,'#f7e9d2',0,1,0,21,2,21);
    for(var i=0;i<6;i++){var a=i*1.047+.5;G.add(SPH,'#fffaf0',Math.cos(a)*16.5,10,Math.sin(a)*16.5,4.4,3,4.4);}G.add(SPH,'#fffaf0',0,16.4,0,5.4,2.2,5.4);
    [-1,1].forEach(function(s){G.add(SPH,'#2b1c16',s*3.6,-7,9.4,1.4,1.8,.9);G.add(SPL,'#f29b8a',s*6.4,-10,8,1.6,1.1,.8);});
    G.add(torus(1.9,.45,Math.PI),'#7c3b2c',0,-9.6,9.8,1,1,1,0,0,Math.PI);},
  rock:function(G){G.add(ICO3,'#8b8783',0,0,0,19,17,18);G.add(ICO3,'#9a9691',7,7,6,9);}
};
var PM={};function proto(k){if(!PM[k]){var G=new Geo();PROTO[k](G);PM[k]=G.mesh((k==='star'||k==='coin'||k==='key'||k==='chest')?GLOSS:SKIN);}
  var m=PM[k].clone();return m;}
function gate(){                                             /* the finish: a small pishtoq */
  var G=new Geo();
  [-1,1].forEach(function(s){
    G.add(CYT,'#efdfbd',s*52,68,0,13,136,13);G.add(CYL,'#e3cfa5',s*52,7,0,17,14,17);G.add(CYL,'#f7ebcf',s*52,139,0,16,10,16);
    [30,66,104].forEach(function(h){G.add(CYL,'#259aa2',s*52,h,0,12.9-h*.018,6,12.9-h*.018);});
    G.add(SPH,'#35a9b5',s*52,146,0,11,12,11);});
  G.add(rbox(112,34,22,4,[8,5,5]),'#efdfbd',0,136,0);
  G.add(torus(36,6,Math.PI),'#259aa2',0,84,0,1.05,1.1,1.7);
  for(var i=-3;i<4;i++)G.add(B2,i%2?'#259aa2':'#dcb35a',i*13,140,11.4,4.4,4.4,1.2,0,0,.785);
  G.add(SPH,'#35a9b5',0,154,0,19,20,14);G.add(CON,'#f0bd45',0,180,0,2.4,14,2.4);
  return G.mesh(CLAY);}
function mound(dark){
  var G=new Geo();G.add(SPH,'#6e4a34',0,-2,-6,58,46,36);G.add(SPH,'#7c553b',-30,-2,4,26,20,24);G.add(SPH,'#7c553b',31,-2,4,25,18,24);
  G.add(CYL,'#120d18',0,16,28.6,20,3,20,Math.PI/2);G.add(B2,'#120d18',0,6,28.6,20,10,1.5);
  for(var i=0;i<9;i++){var a=Math.PI*i/8;G.add(B2,i%2?'#a5998d':'#8f8479',Math.cos(a)*23.5,16+Math.sin(a)*23.5,28,5.4,4.6,5,0,0,a);}
  [-1,1].forEach(function(s){G.add(B2,'#998d81',s*23.5,6,28,4.6,6.4,5);});
  tuft(G,-16,42,-4);tuft(G,14,43,-6);tuft(G,-40,12,18);
  return G.mesh(CLAY);}

/* ---------- billboards: everything without a model yet keeps its clay sprite ---------- */
var BT={},BQ=new THREE.PlaneGeometry(1,1);BQ.translate(0,.5,0);
function bmat(im){
  var k=im.src||im;if(BT[k])return BT[k];
  var tx=new THREE.Texture(im);tx.encoding=THREE.sRGBEncoding;tx.anisotropy=4;tx.needsUpdate=true;
  return BT[k]=new THREE.MeshLambertMaterial({map:tx,alphaTest:.5,side:THREE.DoubleSide,emissive:0xffffff,emissiveMap:tx,emissiveIntensity:.28});}
var bpool=[],bn=0;
function bill(im,x,y,h,flip,rot,z){
  if(!ok(im))return;
  var m=bpool[bn];if(!m){m=new THREE.Mesh(BQ,bmat(im));m.castShadow=true;scene.add(m);bpool.push(m);}
  bn++;m.visible=true;m.material=bmat(im);
  m.scale.set(iw(im)*(h/ih(im))*(flip?-1:1),h,1);m.position.set(x,-y,z||0);m.rotation.set(0,yawNow,0);
  if(rot!==undefined){m.position.y-=h/2;m.rotateZ(-rot);}
  return m;}

/* ---------- level ---------- */
var L3=null,built=null,hero=makeHero();scene.add(hero.o);
var waterM=new THREE.MeshStandardMaterial({color:0x4fb4cf,roughness:.18,metalness:.1,transparent:true,opacity:.92,bumpMap:NT,bumpScale:5});
var SKYT=null;
function skyTex(a,b){var c=document.createElement('canvas');c.width=4;c.height=256;var g=c.getContext('2d'),q=g.createLinearGradient(0,0,0,256);
  q.addColorStop(0,'#8fd0f2');q.addColorStop(.45,a);q.addColorStop(.75,b);q.addColorStop(1,b);g.fillStyle=q;g.fillRect(0,0,4,256);
  var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;}
var DARK=new THREE.Color(0x15162c),SKYC=new THREE.Color();
function dispose(g){g.traverse(function(o){if(o.isMesh&&o.userData.own)o.geometry.dispose();});scene.remove(g);}
function own(m){m.userData.own=1;return m;}
function build(){
  if(L3)dispose(L3.g);
  var g=new THREE.Group(),out=new THREE.Group();g.add(out);scene.add(g);
  L3={g:g,out:out,S:[],st:[],co:[],gi:[],ch:[],ke:[],hz:[],mu:[],fo:[]};built=solids;
  var cfg=W[LV.w],sk=SKY[cfg.sky];
  SKYC.set(sk[1]).convertSRGBToLinear();
  if(SKYT)SKYT.dispose();SKYT=skyTex(sk[0],sk[1]);
  scene.fog=new THREE.Fog(SKYC.getHex(),1500,3600);scene.fog.color.copy(SKYC);
  var r=rnd32(LV.w*1000+LV.l*77+5),end=(LV.arena||LV.goal||2400)+700;
  solids.forEach(function(s,i){
    var G=new Geo(),m;
    if(s.k==='g'){
      grassy(G,s.x,s.y,s.w,Math.min(s.h,330),DEP*2,true);
      /* dressing: never on the running line itself, |z| > 26 */
      var x,lx=-99;
      for(x=s.x+26;x<s.x+s.w-20;x+=20+r()*26){
        var q=r(),back=-(40+r()*26),front=52+r()*14;
        if(LV.goal>0&&Math.abs(x-LV.goal)<80)continue;
        if(q<.17&&x-lx>95){tree(G,x,-s.y,-50,.92+r()*.4,r,r()<.6);lx=x;}
        else if(q<.32)bush(G,x,-s.y,back,.8+r()*.5);
        else if(q<.6)flower(G,x,-s.y,r()<.5?back:front,['#fffaf0','#f28bb0','#ffd24a','#e8604c'][(r()*4)|0]);
        else if(q<.9){tuft(G,x,-s.y,r()<.45?back:front);tuft(G,x+7,-s.y,front-6);}
        else G.add(ICO3,'#a5a29b',x,-s.y+3,front,7,5,6);}
      m=own(G.mesh(CLAY));g.add(m);L3.S[i]=m;
    }else{sp(G,s.k,s);m=own(G.mesh(CLAY));g.add(m);L3.S[i]=m;}
  });
  /* far land, the same on both sides so the view holds all the way round */
  var base=-(GY+84),far,near;
  [-1,1].forEach(function(sd){
    var F=new Geo(),x,k,B={},at=function(x){var i=Math.floor(x/800);return B[i]||(B[i]=new Geo());};
    var pl=new THREE.PlaneGeometry(end+3600,2600,60,16);pl.rotateX(-Math.PI/2);
    var P=pl.attributes.position;
    for(k=0;k<P.count;k++){var px=P.getX(k),pz=P.getZ(k),dz=(1300+pz*-sd*-1);
      P.setY(k,(Math.sin(px*.004+sd)*.5+.5)*Math.max(0,(1300-Math.abs(pz-sd*-1300)*0-0))*0+Math.sin(px*.006+pz*.004)*9);}
    pl.computeVertexNormals();
    F.add(pl,function(v){return Math.sin(v.x*.011+v.z*.009)>.25?'#a5cf78':'#98c56c';},end/2,base,sd*(1300+(sd<0?150:330)));
    for(x=-1500;x<end+1500;x+=250+r()*170){                 /* hills */
      var hr=280+r()*300,hz=sd*(1380+r()*800);
      F.add(SPH,['#8fbd66','#a3cb7b','#7fb060','#b3d38a'][(r()*4)|0],x,base-40,hz,hr*1.5,hr*(.5+r()*.35),hr);}
    for(x=-700;x<end+700;x+=130+r()*130){
      var z=sd*((sd<0?240:430)+r()*430),q=r();
      var F1=at(x);if(q<.28)house(F1,x,base,z,1.05+r()*.4,(sd<0?0:Math.PI)+(r()-.5)*.7,r);
      else if(q<.62)tree(F1,x,base,z,1.3+r()*.9,r,q<.4);
      else if(q<.84){poplar(F1,x,base,z,1.2+r()*.6);poplar(F1,x+44,base,z-20*sd*-1,1+r()*.6);}
      else bush(F1,x,base,z,2+r());}
    for(x=420;x<end;x+=1250)dome(at(x),x+r()*200,base,sd*760,1.7);
    for(x=-900;x<end+900;x+=210+r()*240){                     /* clouds */
      var cy=-40+r()*330,cz=sd*(560+r()*700),cs=.9+r()*1.2;
      [[0,0,46,24],[-42,-7,32,17],[42,-6,35,18],[16,12,30,20],[-18,10,27,18]].forEach(function(b){
        at(x).add(SPH,'#fffaf2',x+b[0]*cs,cy+b[1]*cs,cz,b[2]*cs,b[3]*cs,b[2]*.8*cs);});}
    out.add(own(F.mesh(FAR,false,false)));for(k in B)out.add(own(B[k].mesh(FAR,false,false)));});
  var wm=new THREE.Mesh(new THREE.PlaneGeometry(end+3600,900,1,1),waterM);wm.rotation.x=-Math.PI/2;wm.position.set(end/2,base-26,90);
  NT.repeat.set(1,1);wm.userData.own=1;wm.receiveShadow=true;
  var uv=wm.geometry.attributes.uv;for(var u=0;u<uv.count;u++)uv.setXY(u,uv.getX(u)*(end+3600)/160,uv.getY(u)*900/160);
  out.add(wm);
  function many(a,k,to){a.forEach(function(){var m=proto(k);g.add(m);to.push(m);});}
  many(stars,'star',L3.st);many(coins,'coin',L3.co);many(gifts,'gift',L3.gi);many(chests,'chest',L3.ch);many(keys,'key',L3.ke);many(mush,'mush',L3.mu);
  haz.forEach(function(h){var m=null;if(!h.k||h.k==='spike')m=proto('spike');else if(h.k==='rock')m=proto('rock');if(m)g.add(m);L3.hz.push(m);});
  foes.forEach(function(e){var m=null;if(!e.t){m=makeFoe();g.add(m.o);}L3.fo.push(m);});
  if(LV.goal>0){var ga=own(gate());ga.position.set(LV.goal,-GY,-46);g.add(ga);}
  if(LV.flag){var F2=LV.flag,G2=new Geo();
    G2.add(CYL,'#9a5a35',0,F2.h/2,0,2.6,F2.h+4,2.6);G2.add(SPH,'#b06a40',0,F2.h+4,0,4);G2.add(CYT,'#8f877d',0,3,0,17,7,17);
    var pole=own(G2.mesh(CLAY));pole.position.set(F2.x+F2.w/2,-(F2.y+F2.h),-30);g.add(pole);
    var fg=new THREE.PlaneGeometry(46,28,12,5);fg.translate(23,0,0);
    var cl3=new THREE.Mesh(fg,new THREE.MeshStandardMaterial({color:0x9c968e,side:THREE.DoubleSide,roughness:.8}));
    cl3.position.set(2,F2.h-14,0);cl3.castShadow=true;cl3.userData.own=1;pole.add(cl3);L3.flag=cl3;
    var fs=proto('star');fs.scale.setScalar(.62);fs.position.set(24,0,0);fs.visible=false;cl3.add(fs);L3.fstar=fs;}
  if(LV.tun){var T=LV.tun,a=own(mound());a.position.set(T.x+T.w/2,-(T.y+T.h)-2,-34);g.add(a);L3.tun=a;
    var b=own(mound());b.position.set(LV.tun.ox+26,-GY-2,-34);g.add(b);L3.tuo=b;}
  yaw=0;pit=0;
}

/* ---------- view ---------- */
var YAW0=-.2,PIT0=.17,yaw=0,pit=0,yawNow=0,spin=0,drag=null,idle=9,look={x:0,y:0},faceA=1,pw=0,ph=0,DPR=Math.min(window.devicePixelRatio||1,2);
cv.style.pointerEvents='auto';
cv.addEventListener('pointerdown',function(e){if(state!=='play'||!use3d)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};spin=0;});
window.addEventListener('pointermove',function(e){if(!drag||e.pointerId!==drag.id)return;
  yaw-=(e.clientX-drag.x)*.0085;pit+=(e.clientY-drag.y)*.004;pit=Math.max(-.14,Math.min(.75,pit));drag.x=e.clientX;drag.y=e.clientY;idle=0;});
function up(e){if(drag&&e.pointerId===drag.id)drag=null;}
window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
var use3d=true;
window.R3D={lite:function(){R3.shadowMap.enabled=false;R3.render=function(){};},spin:function(){spin=Math.PI*2;idle=9;yaw=0;},toggle:function(){use3d=!use3d;return use3d;},
  info:function(){return {calls:R3.info.render.calls,tris:R3.info.render.triangles,dpr:DPR,fps:Math.round(1/avg),shadow:R3.shadowMap.enabled};},
  view:function(a,b){yaw=a;pit=b||0;idle=0;hold=1;}};
var hold=0,avg=1/60,lastT=0,slowT=0,tier=0;
/* a slow phone first gets fewer pixels, then loses the shadows */
function quality(dt){
  if(dt<.2)avg+=(dt-avg)*.04;
  if(avg>1/38){slowT+=dt;if(slowT>2.5&&tier<3){tier++;slowT=0;avg=1/55;
    if(tier===1)DPR=Math.min(DPR,1.35);if(tier===2){DPR=1;}if(tier===3){R3.shadowMap.enabled=false;sun.castShadow=false;}
    pw=0;}}else slowT=0;}
function sync(dt){
  var i,m,s;
  for(i=0;i<solids.length;i++){s=solids[i];m=L3.S[i];if(!m||s.k==='g')continue;
    var bo=s.bump>0?Math.sin(s.bump*Math.PI)*7:0,sh=(s.k==='c'&&s.ct>0)?Math.sin(s.ct*70)*2:0;
    m.visible=!(s.off||(s.k==='d'&&hasKey));
    m.position.set(s.x+s.w/2+sh,-s.y+bo,0);}
  for(i=0;i<stars.length;i++){s=stars[i];m=L3.st[i];m.visible=!s.got;m.position.set(s.x,-(s.y+Math.sin(t*3+s.x*.02)*5),0);m.rotation.y=t*2.2+s.x;}
  for(i=0;i<coins.length;i++){s=coins[i];m=L3.co[i];m.visible=!s.got;m.position.set(s.x,-(s.y+Math.sin(t*4+s.x*.02)*3),0);m.rotation.y=t*2.6+s.x*.02;}
  for(i=0;i<gifts.length;i++){s=gifts[i];m=L3.gi[i];
    if(!s.got){m.position.set(s.x,-(s.y+Math.sin(t*2.4+s.x*.01)*4),0);m.rotation.y=t*.9+i;}
    else{m.visible=false;if(s.got<.9){s.got+=.016;bill(IMG.giftopen,s.x,s.y+18-s.got*18,36,false);}}}
  for(i=0;i<chests.length;i++){s=chests[i];m=L3.ch[i];m.visible=!s.got;m.position.set(s.x,-(s.y+1),0);m.rotation.y=-.25;}
  for(i=0;i<keys.length;i++){s=keys[i];m=L3.ke[i];m.visible=!s.got;m.position.set(s.x,-(s.y+Math.sin(t*3)*4),0);m.rotation.y=t*2;}
  for(i=0;i<mush.length;i++){s=mush[i];m=L3.mu[i];var sq=s.t>0?.66:1;m.scale.set(1.05+(1-sq)*.4,sq,1.05+(1-sq)*.4);m.position.set(s.x+s.w/2,-(s.y+s.h)+20*sq,0);}
  for(i=0;i<haz.length;i++){s=haz[i];m=L3.hz[i];var hx=s.x+s.w/2,hb=s.y+s.h;
    if(s.k==='saw')bill(IMG.saw,hx,s.y+s.h/2-25,50,false,s.rot);
    else if(s.k==='fire'){if(s.on)bill(IMG.fire2,hx,hb+3,94+Math.sin(t*22)*5);else if(s.ph%s.per>s.per*.42)bill(IMG.fire1,hx,hb+3,24);}
    else if(s.k==='rock'){m.position.set(hx,-(hb-17),0);m.rotation.z=s.vy?s.y*.02:0;}
    else m.position.set(hx,-(hb-15),0);}
  for(i=0;i<foes.length;i++){s=foes[i];m=L3.fo[i];var on=!(s.dead>.7);
    if(m){m.o.visible=on;if(!on)continue;
      m.o.position.set(s.x+s.w/2,-(s.y+s.h),0);
      var ta=(s.d<0?-.8:.8)+YAW0;m.b.rotation.y+=(ta-m.b.rotation.y)*Math.min(1,dt*9);
      if(s.dead){m.b.scale.set(1.35,.28,1.35);}else{
        var w=Math.sin(t*9+i);m.b.scale.set(1,1+Math.abs(w)*.035,1);m.L[0].rotation.x=w*.75;m.L[1].rotation.x=-w*.75;m.A[0].rotation.x=-w*.7;m.A[1].rotation.x=w*.7;m.b.rotation.z=w*.05;m.b.position.y=Math.abs(w)*1.6;}
      continue;}
    if(!on||Math.abs(s.x-p.x)>900)continue;
    var pre=['foe_','foe2_','foe3_','crow_','foe4_','foe5_','foe6_'][s.t],ey=s.t===2?s.y+Math.sin(s.b)*16:s.y,by=ey+s.h;
    if(s.dead)bill(IMG[pre+'dead'],s.x+s.w/2,by,s.t===1?26:30);
    else{var fr=s.t===4?(s.thr>0?'b':'a'):s.t===5?(s.on?'a':'b'):s.t===6?(s.hide>0?'b':'a'):((Math.floor(t*(s.t===3?9:6))%2)?'b':'a');
      bill(IMG[pre+fr],s.x+s.w/2,by,{1:50,2:44,3:42,4:52,5:40,6:44}[s.t],s.d<0);}}
  if(boss&&boss.hp>0&&!(boss.inv>0&&Math.floor(boss.inv*14)%2===0))bill(IMG['b'+W[cw2].bi],boss.x+boss.w/2,boss.y+boss.h,100,boss.d>0);
  function rockAt(a,h){a.forEach(function(q){bill(IMG.stone,q.x,q.y+h/2,h);});}
  rockAt(bshots,18);rockAt(shots,18);
  items.forEach(function(q){if(!q.got)bill(IMG[q.kind==='stone'?'stone':q.kind],q.x,q.y+16+(q.rest?Math.sin(t*4)*3:0),q.kind==='stone'?22:30);});
  if(L3.flag){var fp=L3.flag.geometry.attributes.position;
    for(i=0;i<fp.count;i++){var fx=fp.getX(i);fp.setZ(i,Math.sin(fx*.13-t*6)*fx*.09);}
    fp.needsUpdate=true;L3.flag.geometry.computeVertexNormals();L3.flag.material.color.set(flagOn?0x159a96:0x9c968e);L3.fstar.visible=!!flagOn;L3.fstar.position.z=Math.sin(24*.13-t*6)*2.2;}
  if(L3.tun){L3.tuo.visible=!!inTun;}
  /* hero */
  var H=hero,run=p.on&&(Math.abs(p.vx)>1),a=p.walk*1.12,win=state==='win';
  H.o.position.set(p.x+p.w/2,-(p.y+p.h),0);
  H.o.scale.setScalar(1.12);H.o.visible=!(p.inv>0&&state==='play'&&Math.floor(p.inv*12)%2===0);
  faceA+=(p.face-faceA)*Math.min(1,dt*12);
  H.b.rotation.y=(win?0:faceA*(run?.86:.66))+YAW0;
  var g=function(o,x,z){o.rotation.x+=(x-o.rotation.x)*Math.min(1,dt*22);o.rotation.z+=((z||0)-o.rotation.z)*Math.min(1,dt*22);};
  if(win){g(H.A[0],0,-2.6+Math.sin(t*9)*.25);g(H.A[1],0,2.6-Math.sin(t*9)*.25);g(H.L[0],0);g(H.L[1],0);H.b.position.y=Math.abs(Math.sin(t*6))*9;}
  else if(p.hurt>0){g(H.A[0],-.6,-1.5);g(H.A[1],-.6,1.5);g(H.L[0],.5);g(H.L[1],-.4);H.b.position.y=0;}
  else if(!p.on){g(H.A[0],-.5,-2.2);g(H.A[1],-.5,2.2);g(H.L[0],-.95);g(H.L[1],.75);H.b.position.y=0;}
  else if(run){var sn=Math.sin(a);H.L[0].rotation.x=sn*1.05;H.L[1].rotation.x=-sn*1.05;H.A[0].rotation.x=-sn*1.15;H.A[1].rotation.x=sn*1.15;H.A[0].rotation.z=-.22;H.A[1].rotation.z=.22;H.b.position.y=Math.abs(Math.cos(a))*3;}
  else{var br=Math.sin(t*2.4);g(H.A[0],.05,-.16-br*.03);g(H.A[1],.05,.16+br*.03);g(H.L[0],0);g(H.L[1],0);H.b.position.y=0;H.body.scale.y=1+br*.012;}
  H.b.rotation.x=run?.12:0;H.head.rotation.x=run?-.1:Math.sin(t*2.4)*.02;H.hel.visible=!!helmet;
}
function wproj(x,y,z){_v.set(x,-y,z||0).project(camera);return {x:(_v.x*.5+.5)*viewW,y:(-_v.y*.5+.5)*viewH};}
var draw2d=window.draw,mini2d=window.drawMini;
window.drawMini=function(){glc.style.display='none';mini2d();};
window.draw=function(){
  var now=performance.now()/1000,dt=Math.min(.05,Math.max(.001,now-lastT)),raw=now-lastT;lastT=now;
  if(!use3d){glc.style.display='none';draw2d();return;}
  if(!LV)return;
  glc.style.display='block';
  var iwn=window.innerWidth,ihn=window.innerHeight;
  if(pw!==iwn||ph!==ihn){pw=iwn;ph=ihn;R3.setPixelRatio(DPR);R3.setSize(iwn,ihn,false);camera.aspect=iwn/ihn;}
  if(built!==solids)build();
  quality(raw);
  /* the view swings back by itself as soon as the hero moves */
  idle+=dt;
  if(spin>0){var st=Math.min(spin,dt*1.5);spin-=st;yaw+=st;if(spin<=0)yaw=0;}
  else if(!drag&&!hold&&(idle>3||Math.abs(p.vx)>1)){yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));yaw*=Math.pow(.02,dt);pit*=Math.pow(.02,dt);}
  yawNow=YAW0+yaw;var pt=PIT0+pit;
  bn=0;sync(dt);for(var i=bn;i<bpool.length;i++)bpool[i].visible=false;
  var dist=viewH/2/Math.tan(FOV*Math.PI/360)*1.0,off=Math.min(1,Math.abs(Math.sin(yaw/2))*1.6);
  var fx=cam.x+viewW/2,fy=cam.y+viewH/2;
  /* while turned, circle the hero rather than the middle of the screen */
  fx+=(p.x+p.w/2-fx)*off;fy+=(p.y-20-fy)*off*.8;
  camera.position.set(fx+Math.sin(yawNow)*Math.cos(pt)*dist,-fy+Math.sin(pt)*dist,Math.cos(yawNow)*Math.cos(pt)*dist);
  camera.lookAt(fx,-fy,0);camera.near=Math.max(10,dist-300);camera.far=5200;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  var tx=p.x+80;sun.target.position.set(tx,-GY+60,0);sun.position.set(tx-330,-GY+760,470);
  waterM.bumpMap.offset.x=0;
  var dk=!!inTun;L3.out.visible=!dk;scene.background=dk?DARK:SKYT;
  if(scene.fog){scene.fog.color.copy(dk?DARK:SKYC);scene.fog.near=dk?dist+60:1500;scene.fog.far=dk?dist+520:3600;}
  hemi.intensity=dk?.22:.62;sun.intensity=dk?.22:.95;lamp.intensity=dk?1.5:0;lamp.position.set(p.x+14,-p.y+50,70);
  R3.render(scene,camera);
  /* text and weather stay on the old canvas, on top */
  ctx.clearRect(0,0,viewW,viewH);
  if(boss&&boss.hp>0){var B=wproj(boss.x+boss.w/2,boss.y-22);
    ctx.fillStyle='rgba(255,253,248,.9)';ctx.fillRect(B.x-57,B.y-2,114,12);ctx.fillStyle='#e2574c';ctx.fillRect(B.x-55,B.y,110*(boss.hp/boss.max),8);}
  ctx.font='700 17px Fredoka, sans-serif';ctx.textAlign='center';
  pops.forEach(function(o){var q=wproj(o.x,o.y-o.t*34);ctx.globalAlpha=Math.max(0,1-o.t/1.5);ctx.lineWidth=4;ctx.strokeStyle='#fffdf8';
    ctx.strokeText(o.txt,q.x,q.y);ctx.fillStyle='#4a3b2f';ctx.fillText(o.txt,q.x,q.y);ctx.globalAlpha=1;});
  wxDraw();
};
})();
