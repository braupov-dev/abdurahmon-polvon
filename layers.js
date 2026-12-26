/* Chuqurlik qatlamlari: 1-olam uchun OpenArt rasmlari.
   Har bir qatlam o'z tezligida siljiydi (f: 0 — uzoq osmon, 1 — yo'lning o'zi, 1.4 — kamera oldi). */
(function(){
'use strict';
var N='mount city hills meadow h1 h2 h3 t1 t2 t3 t4 y1 y2 y3 y4 p1 p2 p3 p4 p5 f1 f2 f3 ground'.split(' '),A={},on=true;
A.sky=new Image();A.sky.src='assets/w1_sky.jpg';
N.forEach(function(n){A[n]=new Image();A[n].src='assets/w1_'+n+'.webp';});
var bg0=window.drawBg,draw0=window.draw,strip0=window.tileStrip,shadow0=window.shadow,HO=null,plan=null;
function active(){return on&&LV&&LV.w===0&&!inTun&&ok(A.sky)&&ok(A.city)&&ok(A.hills);}
/* the ground line of a layer: all of them meet at the path when the camera rests */
function lineY(f){var rest=GY+140-viewH;return GY-rest-(cam.y-rest)*f;}
/* a long strip; every second copy is mirrored, so the edges always match */
function strip(im,f,top,h){
  if(!ok(im))return;
  var w=iw(im)*(h/ih(im)),y=lineY(f)+top,off=cam.x*f,i=Math.floor(off/w),x=i*w-off;
  for(;x<viewW;x+=w,i++){
    if(i&1){ctx.save();ctx.translate(x+w,0);ctx.scale(-1,1);ctx.drawImage(im,-.5,y,w+1,h);ctx.restore();}
    else ctx.drawImage(im,x-.5,y,w+1,h);}
}
function put(o,f){
  var im=A[o.n];if(!ok(im))return;
  var h=o.h,w=iw(im)*(h/ih(im)),x=o.x-cam.x*f;
  if(x+w/2<-10||x-w/2>viewW+10)return;
  var y=lineY(f)+o.y;
  if(o.s){ctx.fillStyle='rgba(58,72,34,.2)';ctx.beginPath();ctx.ellipse(x+w*.05,y-2,w*o.s,w*o.s*.16,0,0,7);ctx.fill();}
  if(o.fl){ctx.save();ctx.translate(x,0);ctx.scale(-1,1);ctx.drawImage(im,-w/2,y-h,w,h);ctx.restore();}
  else ctx.drawImage(im,x-w/2,y-h,w,h);}
var F1=.6,F2=.8,F3=1.38;
function make(){
  plan={h:[],t:[],p:[],f:[]};HO=LV;
  var r=rnd32(LV.l*131+9),end=(LV.arena||LV.goal||2400)+400,x,i=0,q;
  var ho=['h1','h3','h2'],hh={h1:104,h2:108,h3:140},k=(r()*3)|0;
  for(x=90+r()*60;x<end*F1+500;x+=250+r()*120){
    q=ho[(k+i++)%3];plan.h.push({n:q,x:x,y:4,h:hh[q],s:.46,fl:r()<.4});
    if(r()<.8)plan.h.push({n:'t3',x:x+125+r()*20,y:0,h:128+r()*22,s:.22});}
  var tr=['t1','t2','t4','t1','t2'],th={t1:122,t2:128,t4:146},yd=['y2','y3','y4','y1'],yh={y1:52,y2:52,y3:50,y4:72};i=(r()*5)|0;
  for(x=30+r()*60;x<end*F2+500;x+=185+r()*90){
    q=tr[i%5];plan.t.push({n:q,x:x,y:12,h:th[q]*(.92+r()*.2),s:.3,fl:r()<.5});
    if(i%2){q=yd[(i>>1)%4];plan.t.push({n:q,x:x+98,y:15,h:yh[q],s:.44});}
    else plan.t.push({n:'p1',x:x+84,y:13,h:26,s:.4});
    i++;}
  /* small plants on the path itself, clear of anything the player must read */
  var busy=[];[foes,haz,mush,keys,gifts,chests].forEach(function(a){a.forEach(function(o){busy.push(o.x+(o.w||0)/2);});});
  if(LV.flag)busy.push(LV.flag.x);if(LV.tun)busy.push(LV.tun.x+27);if(LV.goal>0)busy.push(LV.goal-50,LV.goal,LV.goal+50);
  var pl=['p2','p3','p5','p4','p3','p1'],ph={p1:22,p2:30,p3:25,p4:30,p5:19};
  solids.forEach(function(s){if(s.k!=='g')return;
    for(var z=s.x+34+r()*40;z<s.x+s.w-28;z+=88+r()*90){
      var free=busy.every(function(b){return Math.abs(b-z)>46;});if(!free)continue;
      var n=pl[(r()*6)|0];plan.p.push({n:n,x:z,y:s.y+2,h:ph[n]*(.9+r()*.25),fl:r()<.5});}});
  for(x=260;x<end*F3+500;x+=430+r()*330)plan.f.push({n:'f'+(1+(r()*3|0)),x:x,h:66+r()*14,fl:r()<.5});
}
window.drawBg=function(){
  if(!active()){bg0();return;}
  if(HO!==LV)make();
  /* sky: always covers down to the horizon, drifts very slowly */
  var hz=lineY(.12),sh=Math.max(hz+30,250),sw=iw(A.sky)*(sh/ih(A.sky)),of=(cam.x*.05+t*2.2),i=Math.floor(of/sw),x=i*sw-of;
  for(;x<viewW;x+=sw,i++){
    if(i&1){ctx.save();ctx.translate(x+sw,0);ctx.scale(-1,1);ctx.drawImage(A.sky,-.5,0,sw+1,sh);ctx.restore();}
    else ctx.drawImage(A.sky,x-.5,0,sw+1,sh);}
  for(var c=0;c<7;c++){var ci=IMG['cloud'+(1+c%3)];if(!ok(ci))continue;     /* clay clouds */
    var cw=38+c%3*16,span=viewW+460,cx=((c*211+t*(3+c%3)-cam.x*(.06+c%3*.02))%span+span)%span-150,cy=hz-150-((c*97)%Math.max(90,hz-190));
    ctx.globalAlpha=.5;ctx.drawImage(ci,cx,cy,cw,cw*ih(ci)/iw(ci));ctx.globalAlpha=1;}
  strip(A.mount,.12,-196,150);
  strip(A.city,.24,-206,176);
  strip(A.hills,.4,-92,190);
  strip(A.meadow,F1,-14,170);
  plan.h.forEach(function(o){put(o,F1);});
  strip(A.meadow,F2,0,190);
  plan.t.forEach(function(o){put(o,F2);});
  /* a breath of warm air between the scenery and the path keeps the hero readable */
  var a1=ctx.createLinearGradient(0,lineY(1)-190,0,lineY(1));a1.addColorStop(0,'rgba(255,248,230,0)');a1.addColorStop(1,'rgba(255,248,230,.24)');
  ctx.fillStyle=a1;ctx.fillRect(0,lineY(1)-190,viewW,196);
  /* the gaps get darker towards the bottom, so a hole reads as a hole */
  var gy=GY-cam.y,g=ctx.createLinearGradient(0,gy+6,0,gy+130);
  g.addColorStop(0,'rgba(34,54,30,0)');g.addColorStop(.35,'rgba(34,54,30,.42)');g.addColorStop(1,'rgba(22,36,24,.82)');
  ctx.fillStyle=g;ctx.fillRect(0,gy+6,viewW,Math.max(0,viewH-gy));
  ctx.save();ctx.translate(-cam.x,-cam.y);
  plan.p.forEach(function(o){if(o.x<cam.x-50||o.x>cam.x+viewW+50)return;
    ctx.save();ctx.translate(o.x,o.y);ctx.rotate(Math.sin(t*1.6+o.x)*.025);   /* a light breeze */
    if(o.fl)ctx.scale(-1,1);var im=A[o.n],w=iw(im)*(o.h/ih(im));ctx.drawImage(im,-w/2,-o.h,w,o.h);ctx.restore();});
  ctx.restore();
};
/* ground blocks: rounded shoulders, shaded sides, light from the left */
window.tileStrip=function(mid,dx,dy,dw,dh){
  if(!active()||mid!==IMG.ground_mid){strip0(mid,dx,dy,dw,dh);return;}
  ctx.save();ctx.beginPath();var R=16;
  ctx.moveTo(dx,dy+dh+400);ctx.lineTo(dx,dy+R);ctx.quadraticCurveTo(dx,dy+4,dx+R,dy+1);ctx.lineTo(dx+R,dy-14);ctx.lineTo(dx+dw-R,dy-14);ctx.lineTo(dx+dw-R,dy+1);
  ctx.quadraticCurveTo(dx+dw,dy+4,dx+dw,dy+R);ctx.lineTo(dx+dw,dy+dh+400);ctx.closePath();ctx.clip();
  /* one long picture anchored to the world, so neighbouring blocks never look alike */
  var im=A.ground,H=226,w=iw(im)*(H/ih(im)),i=Math.floor(dx/w),x=i*w,top=dy-6;
  ctx.fillStyle='#b98450';ctx.fillRect(dx,dy+60,dw,dh+340);
  for(;x<dx+dw;x+=w,i++){
    if(x+w<cam.x-20||x>cam.x+viewW+20)continue;
    if(i&1){ctx.save();ctx.translate(x+w,0);ctx.scale(-1,1);ctx.drawImage(im,-.5,top,w+1,H);ctx.restore();}
    else ctx.drawImage(im,x-.5,top,w+1,H);}
  var g=ctx.createLinearGradient(0,dy+70,0,dy+dh+90);g.addColorStop(0,'rgba(120,70,30,0)');g.addColorStop(1,'rgba(96,56,30,.5)');
  ctx.fillStyle=g;ctx.fillRect(dx,dy+50,dw,dh+350);
  g=ctx.createLinearGradient(dx+dw-34,0,dx+dw,0);g.addColorStop(0,'rgba(70,45,22,0)');g.addColorStop(1,'rgba(70,45,22,.42)');
  ctx.fillStyle=g;ctx.fillRect(dx+dw-34,dy,34,dh+400);
  g=ctx.createLinearGradient(dx,0,dx+12,0);g.addColorStop(0,'rgba(255,244,214,.34)');g.addColorStop(1,'rgba(255,244,214,0)');
  ctx.fillStyle=g;ctx.fillRect(dx,dy,12,dh+400);
  ctx.restore();
};
/* the hero's shadow stays on the ground while he is in the air */
var dh0=window.drawHero;
window.drawHero=function(){
  if(!active()){dh0();return;}
  var cx=p.x+p.w/2,best=1e9;
  solids.forEach(function(s){if(!s.off&&s.k!=='d'&&cx>s.x-4&&cx<s.x+s.w+4&&s.y>=p.y+p.h-6&&s.y<best)best=s.y;});
  if(best<1e9){var d=best-(p.y+p.h),k=Math.max(.35,1-d/260);
    ctx.fillStyle='rgba(48,58,26,'+(.3*k).toFixed(3)+')';ctx.beginPath();ctx.ellipse(cx+4,best+3,19*k,5.5*k,0,0,7);ctx.fill();}
  window.shadow=function(){};dh0();window.shadow=shadow0;
};
window.draw=function(){
  draw0();
  if(!active()||!plan||HO!==LV)return;
  /* very close to the camera: soft, fast, and only along the bottom edge */
  plan.f.forEach(function(o){var im=A[o.n];if(!ok(im))return;
    var w=iw(im)*(o.h/ih(im)),x=o.x-cam.x*F3;if(x+w/2<0||x-w/2>viewW)return;
    ctx.save();ctx.translate(x,viewH+10);if(o.fl)ctx.scale(-1,1);ctx.drawImage(im,-w/2,-o.h,w,o.h);ctx.restore();});
};
window.LAY={toggle:function(){on=!on;return on;},ready:function(){return N.every(function(n){return ok(A[n]);})&&ok(A.sky);}};
})();
