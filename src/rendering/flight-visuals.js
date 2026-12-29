'use strict';

const flightImages={};
function flightImage(name) {
  const source=artworkFiles[name]??campaignArtwork[name];
  if(!source) return null;
  if(!flightImages[name]) {
    const image=new Image();
    image.decoding='async';
    image.src=source;
    flightImages[name]=image;
  }
  return flightImages[name];
}
const waterBoosters=new Set(['B02','B05']);
const launchArt=['stratosky','bluelace','suncloud','rosecloud','earth','exhaust','parachute','enginefire'];
launchArt.forEach(flightImage);
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
const interpolate=(a,b,t)=>a+(b-a)*t;
const blend=(from,to,p)=>'rgb('+from.map((value,i)=>Math.round(interpolate(value,to[i],p))).join(' ')+')';
function smooth(min,max,value) {
  const x=clamp((value-min)/(max-min),0,1);
  return x*x*(3-2*x);
}
const descentSeconds=4.6;
const sceneStops=[0,.8,2,5,10,16,22,...route.slice(6).map((_,i)=>28+i*8)];
const distanceStops=[0,.8,...campaign.thresholds];
function sceneAltitude(distance) {
  const end=distanceStops.findIndex(stop=>stop>distance);
  if(end<0) return sceneStops.at(-1)+(distance-distanceStops.at(-1))*.25;
  const start=end-1;
  return interpolate(sceneStops[start],sceneStops[end],
    (distance-distanceStops[start])/(distanceStops[end]-distanceStops[start]));
}
const wrap=(value,length)=>((value%length)+length)%length;
const noise=(i)=>wrap(Math.sin(i*81.9132+4.179)*34803.93,1);

function flightLayer(id,maxPixels,maxRatio,opaque=false) {
  const canvas=document.getElementById(id);
  const ctx=canvas.getContext('2d',{alpha:!opaque});
  return {canvas,ctx,maxPixels,maxRatio,opaque};
}

function prepareLayer(layer,w,h) {
  const {canvas,ctx}=layer;
  if(!ctx||ctx.isContextLost?.()) return null;
  const ratio=Math.min(devicePixelRatio,layer.maxRatio,Math.sqrt(layer.maxPixels/(w*h)));
  const width=Math.max(1,Math.floor(w*ratio)), height=Math.max(1,Math.floor(h*ratio));
  if(canvas.width!==width||canvas.height!==height) {
    canvas.width=width;
    canvas.height=height;
  }
  ctx.setTransform(width/w,0,0,height/h,0,0);
  ctx.imageSmoothingQuality=layer.opaque?'medium':'low';
  if(!layer.opaque) ctx.clearRect(0,0,w,h);
  return ctx;
}

function picture(ctx,name,x,y,width,angle=0,opacity=1) {
  if(opacity<=0) return;
  const image=flightImage(name);
  if(!image?.naturalWidth) return;
  const height=width*image.naturalHeight/image.naturalWidth;
  ctx.save();
  ctx.globalAlpha=clamp(opacity,0,1);
  ctx.translate(x,y);
  if(angle) ctx.rotate(angle);
  ctx.drawImage(image,-width/2,-height/2,width,height);
  ctx.restore();
}

function cover(ctx,name,w,h,x,y,alpha,scale=1) {
  if(alpha<=0) return;
  const image=flightImage(name);
  if(!image?.naturalWidth) return;
  const width=Math.max(w,h*image.naturalWidth/image.naturalHeight)*scale;
  picture(ctx,name,w/2+x,h/2+y,width,0,alpha);
}

let smokeTextures=null, smokeWarmup=null;
function warmSmoke() {
  if(smokeWarmup) return;
  const image=flightImage('exhaust');
  if(!image) return;
  const ready=image.decode?.()??Promise.resolve();
  smokeWarmup=ready.then(async()=>{
    if(!image.naturalWidth) return;
    const textures=[0,1,2,3].map(variant=>{
      const texture=document.createElement('canvas');
      texture.width=144;
      texture.height=126;
      const ctx=texture.getContext('2d');
      if(!ctx) return null;
      const side=variant%2, cropWidth=image.naturalWidth/2, cropHeight=image.naturalHeight*.73;
      ctx.save();
      ctx.translate(72,63);
      ctx.rotate(variant<2?-.23:.29);
      if(variant>1) ctx.scale(-1,1);
      ctx.drawImage(image,cropWidth*side,image.naturalHeight*.15,cropWidth,cropHeight,-72,-63,144,126);
      ctx.restore();
      ctx.globalCompositeOperation='destination-in';
      const fade=ctx.createRadialGradient(72,63,38,72,63,68);
      fade.addColorStop(0,'white');fade.addColorStop(.63,'white');fade.addColorStop(1,'#ffffff00');
      ctx.fillStyle=fade;
      ctx.fillRect(0,0,144,126);
      return texture;
    });
    smokeTextures=typeof createImageBitmap==='function'?
      await Promise.all(textures.map(async texture=>texture?createImageBitmap(texture).catch(()=>texture):null)):textures;
  }).catch(()=>{});
}
const smokeParticle=kind=>kind==='dust'||kind==='smoke';
const scenery=[
  ['bluelace',.23,.30,.40,.48],['suncloud',.85,-.13,.32,.61],['rosecloud',.10,-.47,.37,.67],
  ['suncloud',.60,-.82,.33,.51],['bluelace',.81,-1.13,.54,.53],['rosecloud',.08,-1.59,.52,.73],
  ['suncloud',.80,-1.85,.40,.70],['bluelace',.31,-2.36,.51,.57],['rosecloud',.94,-2.51,.50,.92],
  ['suncloud',.03,-3.0,.62,1.1],['bluelace',.77,-3.42,.59,.63],['rosecloud',.18,-4.04,.43,.90],
  ['suncloud',.81,-4.27,.39,.87],
];

class FlightVisuals {
  constructor() {
    this.particles=[];
    this.emission=new Map();
    this.serial=0;
    this.kick=null;
    this.boosting=false;
    this.fired=false;
    this.detachments=0;
    this.wake=0;
    this.world=flightLayer('flight-world',1_850_000,1.35,true);
    this.rear=flightLayer('sky',780_000,1.05);
    this.front=flightLayer('flight-front',720_000,1.05);
    this.lastWorldPaint=-Infinity;
    this.viewport=null;
    this.padFrame=false;
    this.slowFrames=0;
    this.compact=false;
    this.front.canvas.hidden=false;
    warmSmoke();
  }

  release() {
    for(const {canvas} of [this.world,this.rear,this.front]) {
      canvas.width=1;
      canvas.height=1;
    }
  }

  adjustEffects(dt,waiting) {
    if(waiting||this.compact||!dt) return;
    this.slowFrames=dt>.044?this.slowFrames+1:Math.max(0,this.slowFrames-1);
    if(this.slowFrames<3) return;
    this.compact=true;
    this.world.maxPixels=1_050_000;
    this.rear.maxPixels=380_000;
    this.front.canvas.hidden=true;
    this.front.canvas.width=1;
    this.front.canvas.height=1;
    this.lastWorldPaint=-Infinity;
  }

  react(a) {
    const sim=a.sim;
    const boosting=sim.groups[sim.stage].some(p=>p.kind==='boost'&&sim.flare.has(p.key));
    if(!this.fired&&sim.flare.size) {
      this.fired=true;
      this.kick={time:sim.t,force:1};
      this.ignite=true;
    }
    if(boosting&&!this.boosting) {
      this.kick={time:sim.t,force:.67};
      this.ignite=true;
    }
    if(sim.drops.length>this.detachments) {
      this.kick={time:sim.t,force:.43};
      this.detachments=sim.drops.length;
      this.separated=true;
    }
    this.boosting=boosting;
  }

  camera(a,rocket,w,h) {
    const {sim,falling}=a, peak=sceneAltitude(sim.u);
    const descent=sim.failed?0:smooth(.10,descentSeconds-.23,falling);
    const opening=sim.failed?0:smooth(.09,.83,falling);
    const u=peak*(1-descent);
    const rise=h*.358*(1-Math.exp(-peak*1.6));
    const visibleRise=h*.358*(1-Math.exp(-u*1.6));
    const wide=a.wide;
    const flightFraction=interpolate(wide?.38:.50,wide?.28:.385,smooth(.06,3.8,peak));
    const goalZoom=Math.min(1.60,w*.86/Math.max(rocket.width,1),
      h*flightFraction*(1-.23*opening)/Math.max(rocket.total,85));
    this.zoom??=goalZoom;
    this.zoom=interpolate(this.zoom,goalZoom,.12);
    const zoom=this.zoom;
    const climb=h*(.198*u+1.23*(1-Math.exp(-u*.83)));
    const scroll=Math.max(0,climb-visibleRise);
    const change=this.kick?sim.t-this.kick.time:10;
    const shake=reducedMotion()||falling?0:(this.kick?.force??0)*Math.exp(-5.3*change);
    const drift=reducedMotion()?0:Math.sin(sim.t*1.12)*smooth(.08,1.2,peak)*Math.min(w*.029,39)*(1-descent);
    const lean=reducedMotion()?0:Math.sin(falling*2.9)*Math.min(17,w*.038)*opening*(1-descent);
    const sway=reducedMotion()?0:(1-measure(sim.groups.flat()).stability)*18*Math.sin(sim.t*2.9)*Math.min(1,peak)*(1-opening);
    const detached=sim.drops.at(-1);
    const livingBottom=detached?Math.max(...rocket.pieces.filter(part=>part.stage<=detached.next).map(part=>part.y+part.h)):rocket.total/2;
    const recenter=detached?(rocket.total/2-livingBottom)*zoom*.5*smooth(0,.75,sim.t-detached.time):0;
    const upper=h*.834-rocket.total*zoom/2-rise+recenter+opening*h*.058;
    const touchdown=h*.832-livingBottom*zoom;
    return {w,h,u,zoom,scroll,drift,opening,descent,
      x:w*.5+drift+lean+Math.sin(sim.t*48)*h*.008*shake,
      y:interpolate(upper,touchdown,descent)+Math.cos(sim.t*52)*h*.005*shake,
      angle:(sway+Math.sin(falling*2.6)*6*opening*(1-descent)+Math.sin(sim.t*42)*shake*2.4)*Math.PI/180};
  }

  background(ctx,a,c) {
    const {w,h,u,scroll,drift}=c;
    const night=smooth(3.1,10.8,u);
    const gradient=ctx.createLinearGradient(0,0,0,h);
    gradient.addColorStop(0,blend([82,183,212],[38,59,131],night));
    gradient.addColorStop(.58,blend([107,202,223],[70,108,165],night));
    gradient.addColorStop(1,'#fae2c4');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    const dark=ctx.createLinearGradient(0,0,0,h);
    dark.addColorStop(0,'#080e30');dark.addColorStop(.58,'#172956');dark.addColorStop(1,'#5989ba');
    ctx.globalAlpha=night;ctx.fillStyle=dark;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
    cover(ctx,'stratosky',w,h,-drift*.55,Math.sin(scroll/h*.44)*h*.054,night*.78,1.22);

    const far=smooth(3.7,7.8,u);
    if(far>.01) {
      for(let i=0;i<80;i++) {
        const depth=i%2?.16:.06;
        const x=wrap(noise(i+1)*w-drift*depth,w+20)-10;
        const y=wrap(noise(i+176)*(h+18)+scroll*depth,h+18)-9;
        ctx.globalAlpha=far*(.35+noise(i+9)*.58);
        ctx.fillStyle=i%9===0?'#ffe9b7':'#e5f1ff';
        const radius=(i%7===0?2.45:.73)*(.72+noise(i+87)*.46);
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
        if(i%11===0) {ctx.fillRect(x-.65,y-4,1.3,8);ctx.fillRect(x-4,y-.65,8,1.3);}
      }
      ctx.globalAlpha=1;
    }
    const globeSize=Math.max(w*.83,h*1.8);
    picture(ctx,'earth',w*.08-drift*.19,h*(1.24+(u-6)*.13),globeSize,-.35,night*.67);
    const moon=smooth(15,21,u)*(1-smooth(24,36,u));
    picture(ctx,'moon',w*.80-drift*.31,h*.28+Math.max(0,u-22)*h*.02,Math.min(w*.29,h*.57),-.17,moon*.94);
    if(u>=23) {
      const current=Math.min(route.length-1,Math.max(6,6+Math.floor((u-28)/8)));
      const begin=28+(current-6)*8;
      const progress=smooth(begin-5,begin+8,u);
      const alpha=smooth(begin-6,begin-2,u)*(current===route.length-1?1:1-smooth(begin+2,begin+8,u));
      const asset=route[current].asset;
      const glow=ctx.createRadialGradient(w*(current%2?.22:.78),h*.37,0,w*.5,h*.45,Math.max(w,h)*.61);
      glow.addColorStop(0,current%2?'#477fa55c':'#856acc59');
      glow.addColorStop(1,'#193b6900');
      ctx.fillStyle=glow;
      ctx.fillRect(0,0,w,h);
      picture(ctx,asset,w*(current%2?.22:.78)-drift*.7,h*(.12+progress*.50),
        Math.min(w*.54,h*.84)*(1+.13*progress),current%2?.14:-.15,alpha*.95);
      if(current+1<route.length&&u>begin+2) {
        picture(ctx,route[current+1].asset,w*(current%2?.78:.22),h*.21,
          Math.min(w*.35,h*.60),-.13,smooth(begin+2,begin+8,u)*.64);
      }
    }
  }

  ground(c) {
    const {u,drift,scroll}=c;
    const ground=document.getElementById('pad-view');
    ground.style.opacity=String(1-smooth(.22,2.7,u));
    ground.style.transform='translate3d('+(-drift*.52)+'px,'+(scroll*.76)+'px,0) scale('+(1+.075*smooth(.06,1.5,u))+')';
  }

  clouds(ctx,c,front) {
    const {w,h,u,scroll,drift}=c;
    const air=1-smooth(5.2,9,u);
    if(air<=0) return;
    if(!front) {
      const area=Math.max(w,h*.95);
      for(const [sprite,x,y,size,depth] of scenery) {
        const screenY=(y*h+scroll*depth);
        if(screenY<-h*.6||screenY>h*1.65) continue;
        picture(ctx,sprite,w*x-depth*drift,screenY,area*size,0,air*(.48+depth*.20));
      }
    } else {
      const puffs=[
        ['rosecloud',.10,-.61,1.07,.59,-.13],['bluelace',.85,-1.44,1.42,.72,.10],
        ['rosecloud',.93,-2.15,1.47,.62,-.13],['suncloud',.09,-3.0,1.53,.61,.09],
      ];
      for(const [sprite,x,y,depth,size,angle] of puffs) {
        const screenY=y*h+scroll*depth;
        if(screenY<-h*.62||screenY>h*1.64) continue;
        const opacity=air*(.24+.32*smooth(0,h*.38,screenY));
        picture(ctx,sprite,x*w-drift*depth,screenY,Math.max(w,h*.95)*size,angle,opacity);
      }
    }
  }

  flybys(ctx,a,c) {
    if(a.falling) return;
    const {w,h,u,drift}=c, t=a.sim.t;
    // Positions live in altitude space, so approaching or slowing changes the crossing.
    const encounters=[
      ['glider',.25,2.50,-.16,.83,.03,.13,.86,-.48],
      ['balloon',.78,4.35,1.05,.80,-.22,.13,2.17,.23],
      ['orbital',7.0,12.7,-.14,.28,.05,.22,1.90,-.33],
      ['probe',13.5,19.5,1.09,.73,.02,.15,1.8,.40],
      ['satellite',4.8,13.2,1.08,.64,-.22,.19,2.1,.19],
      ['rock',12.3,18.9,-.10,.24,.14,.12,3,.4],
      ['rock',13.5,20.2,.96,.78,-.18,.076,2.8,-.4],
      ['comet',17.5,24.5,-.1,.72,.21,.23,3.65,.21],
      ['rock',33,44,1.10,.74,.02,.15,1.6,-.65],
      ['iceShard',55,64,-.10,.24,.14,.12,1.8,-.25],
      ['comet',67,77,1.15,.64,.06,.24,1.3,-.25],
      ['probe',84,96,-.12,.25,.07,.15,2.1,.26],
      ['iceShard',103,116,.98,.69,-.04,.18,2.5,.34],
      ['comet',126,134,-.24,.33,-.03,.22,1.5,-.32],
      ['iceShard',167,178,-.17,.23,.04,.16,2.3,-.28],
    ];
    for(const [name,start,end,x0,x1,y0,size,movement,roll] of encounters) {
      if(u<start-.2||u>end+.4) continue;
      const travel=clamp((u-start)/(end-start),0,1);
      const alpha=smooth(start,start+.9,u)*(1-smooth(end-.7,end+.4,u));
      const x=interpolate(x0,x1,smooth(0,1,travel))*w-drift*.35;
      const y=(y0+travel*movement*.52)*h+Math.sin(t*1.6)*h*.012;
      const width=Math.min(w*size,h*(size+.045))*interpolate(.64,1.33,travel);
      picture(ctx,name,x,y,width,t*.12*roll,alpha);
    }
  }

  airTrails(ctx,a,c,front) {
    if(this.compact||reducedMotion()) return;
    const {w,h,u,scroll}=c;
    if(a.falling) return;
    const speed=clamp(a.sim.v/4.2,0,1.35);
    const amount=smooth(.14,.46,u)*smooth(.38,1.4,a.sim.v);
    if(amount<.01) return;
    const count=front?13:24;
    ctx.lineCap='round';
    for(let i=0;i<count;i++) {
      const index=i+(front?42:0), depth=.40+noise(index+43)*1.6;
      const x0=noise(index+198);
      const x=(x0<.5?x0*.66:.67+(x0-.5)*.66)*w;
      const y=wrap(noise(index+43)*h+scroll*depth,h+110)-80;
      const length=(9+speed*27)*(front?1.50:.82)*depth;
      const streak=ctx.createLinearGradient(x,y,x,y+length);
      streak.addColorStop(0,'#ecfbff00');
      streak.addColorStop(1,u<8?'#d9faffd9':'#b8d7ffe0');
      ctx.globalAlpha=amount*(front?.34:.27)*(.55+noise(index+83)*.45);
      ctx.strokeStyle=streak;ctx.lineWidth=front?1.9:1;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(x+(x-w*.5)*.022*depth,y+length);ctx.stroke();
    }
    ctx.globalAlpha=1;
  }

  emit(kind,x,y,c,options={}) {
    const n=++this.serial;
    const r=()=>noise(++this.serial+n);
    const front=options.front??r()<.085;
    this.particles.push({
      kind,x,y:y-c.scroll,front,
      vx:options.vx??(r()-.5)*(kind==='dust'?234:53),
      vy:options.vy??(kind==='dust'?-16+r()*35:kind==='spark'?126+r()*177:40+r()*86),
      radius:options.radius??(kind==='spark'?1.5+r()*2.2:kind==='dust'?24+r()*28:14+r()*18),
      life:options.life??(kind==='spark'?.25+r()*.45:kind==='dust'?1.45+r()*1.25:1.04+r()*.82),
      texture:Math.floor(r()*4),age:0,
    });
  }

  nozzlePoint(part,c) {
    const x=(part.x+part.w/2)*c.zoom;
    const y=(part.y+part.h*.96)*c.zoom;
    const cos=Math.cos(c.angle), sin=Math.sin(c.angle);
    return {x:c.x+x*cos-y*sin,y:c.y+x*sin+y*cos};
  }

  updateParticles(a,c,nozzles,dt) {
    if(dt<=0) return;
    const air=1-smooth(3.2,7,c.u);
    const simple=this.compact||reducedMotion();
    // Distribute the cloud across the nozzles instead of creating a full cloud per engine.
    const sharing=Math.sqrt(Math.max(1,nozzles.length));
    for(const [part,power] of nozzles) {
      const pos=this.nozzlePoint(part,c);
      const wet=waterBoosters.has(part.id);
      const speed=(air*20+15)*Math.sqrt(power)*(simple?.58:1)/sharing;
      let debt=(this.emission.get(part.key)??0)+dt*speed;
      while(debt>=1) {
        const puff=!wet&&noise(this.serial+17)<air*.77;
        const kind=wet?'drop':puff?'smoke':'spark';
        this.emit(kind,pos.x,pos.y+(puff?20:7)*c.zoom,c,wet?{
          radius:(2+noise(this.serial+92)*4)*c.zoom,vy:130+noise(this.serial+55)*80,life:.32+noise(this.serial+14)*.48,
        }:{});
        debt--;
      }
      this.emission.set(part.key,debt);
      if(this.ignite) {
        for(let i=0;i<Math.ceil((simple?5:12)/sharing);i++) {
          const dust=c.u<.17;
          this.emit(dust?'dust':wet?'drop':'spark',pos.x+(noise(i+11)-.5)*c.h*.038,(dust?Math.max(pos.y+4,c.h*.802):pos.y)+noise(i+71)*22,c,{
            vx:(i%2===0?1:-1)*(57+noise(i+11)*(dust?243:138)),
            vy:dust?(-41+noise(i+2)*38):(48+noise(i+29)*145),
            front:i%5===0,
            radius:dust?27+noise(i+4)*36:1.8+noise(i+23)*2.1,
          });
        }
      }
    }
    if(nozzles.length&&a.sim.t<.95&&c.u<.25) {
      this.wake+=dt*(simple?12:26);
      while(this.wake>=1) {
        const n=this.serial+7, direction=n%2===0?-1:1;
        this.emit('dust',c.w*.50+direction*noise(n)*c.h*.095,c.h*.821,c,{
          vx:direction*(73+noise(n+13)*156),vy:-21-noise(n+27)*17,front:n%3===0,
        });
        this.wake--;
      }
    }
    if(this.separated) for(let i=0;i<21;i++) this.emit('spark',c.x+(noise(i)*2-1)*21,c.y+c.h*.04,c,{
      vx:(noise(i+9)*2-1)*145,vy:noise(i+56)*180-25,front:i%3===0,life:.46+noise(i+13)*.38,
    });
    this.ignite=false;this.separated=false;
    const drag=Math.exp(-1.55*dt);
    const particleLimit=simple?56:100, cloudLimit=simple?20:42;
    const visible=[];
    let clouds=0;
    for(let i=this.particles.length-1;i>=0&&visible.length<particleLimit;i--) {
      const p=this.particles[i];
      p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
      p.vx*=p.kind==='spark'?1:drag;
      p.vy+=dt*(p.kind==='dust'?26:p.kind==='smoke'?8:28);
      const y=p.y+c.scroll, isCloud=smokeParticle(p.kind);
      if(p.age>=p.life||y>c.h+125||y< -125||p.x< -125||p.x>c.w+125||(isCloud&&clouds>=cloudLimit)) continue;
      if(isCloud) clouds++;
      visible.push(p);
    }
    this.particles=visible.reverse();
  }

  paintParticles(ctx,c,front) {
    ctx.save();
    for(const p of this.particles) {
      if(front!==null&&p.front!==front) continue;
      const age=p.age/p.life, y=p.y+c.scroll;
      if(p.kind==='drop') {
        ctx.globalAlpha=.88*(1-age);
        ctx.fillStyle=age<.4?'#d8fbff':'#6dc8f8';
        ctx.beginPath();
        ctx.ellipse(p.x,y,p.radius,p.radius*(1.55-age*.4),p.vx/170,0,Math.PI*2);
        ctx.fill();
      } else if(p.kind==='spark') {
        ctx.globalAlpha=.78*(1-age)**1.15;
        ctx.strokeStyle=age<.4?'#fff5b2':'#ffa258';ctx.lineWidth=p.radius;
        ctx.lineCap='round';ctx.beginPath();
        ctx.moveTo(p.x,y);ctx.lineTo(p.x-p.vx*.026,y-p.vy*.039);ctx.stroke();
      } else {
        const dust=p.kind==='dust', grow=dust?3.5:2.55;
        const radius=Math.min(dust?110:84,p.radius*(.75+grow*(1-Math.exp(-2.2*p.age))));
        if(p.x+radius*1.12<0||p.x-radius*1.12>c.w||y+radius<0||y-radius>c.h) continue;
        ctx.globalAlpha=(dust?.82:.61)*(1-age)**.84;
        const texture=smokeTextures?.[p.texture];
        if(texture) {
          ctx.drawImage(texture,p.x-radius*1.12,y-radius,radius*2.24,radius*2);
        } else {
          ctx.globalAlpha*=.30;
          ctx.fillStyle='#fff5df';
          ctx.beginPath();
          ctx.ellipse(p.x,y,radius*.73,radius*.58,0,0,Math.PI*2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  plume(ctx,part,power,a,c) {
    const {zoom}=c, t=a.sim.t;
    const point=this.nozzlePoint(part,c);
    const width=Math.max(4,part.w*zoom*.33)*Math.sqrt(power);
    const length=(61+Math.sin(t*41)*8+Math.sin(t*64)*5+Math.min(61,a.sim.v*13))*zoom*Math.sqrt(power);
    ctx.save();ctx.translate(point.x,point.y);ctx.rotate(c.angle);
    const wet=waterBoosters.has(part.id);
    const flame=wet?null:flightImages.enginefire;
    if(this.compact&&flame?.naturalWidth) {
      const jetWidth=Math.min(width*2.8,length*.59);
      ctx.drawImage(flame,-jetWidth/2,-length*.04,jetWidth,length*1.26);
      ctx.restore();
      return;
    }
    const core=ctx.createLinearGradient(0,0,0,length);
    core.addColorStop(0,wet?'#f0ffff':'#fff9d5');core.addColorStop(.23,wet?'#bbf5ff':'#ffe094');
    core.addColorStop(.52,wet?'#6acff0':c.u>6?'#90d9ff':'#ffb35e');
    core.addColorStop(1,wet?'#72c6ff00':'#ff836100');
    if(!this.compact) {
      const light=ctx.createRadialGradient(0,length*.25,1,0,length*.25,length*.83);
      light.addColorStop(0,wet?'#91e7ff82':'#ffc47199');light.addColorStop(1,'#ffad4500');
      ctx.fillStyle=light;ctx.fillRect(-length,length*-.63,length*2,length*1.8);
    }
    if(flame?.naturalWidth) {
      ctx.save();
      ctx.globalAlpha=.88+.09*Math.sin(t*28);
      const jetWidth=Math.min(width*2.8,length*.59);
      ctx.drawImage(flame,-jetWidth/2,-length*.04,jetWidth,length*1.26);
      ctx.restore();
    }
    ctx.globalAlpha=flame?.naturalWidth ? .36 : 1;
    ctx.fillStyle=core;ctx.beginPath();ctx.moveTo(-width,0);
    ctx.bezierCurveTo(-width*.94,length*.39,-width*.52,length*.81,Math.sin(t*20)*width*.19,length);
    ctx.bezierCurveTo(width*.64,length*.7,width*.96,length*.32,width,0);ctx.fill();
    ctx.globalAlpha=.9;
    ctx.fillStyle='#fffee4d9';ctx.beginPath();ctx.ellipse(0,length*.09,width*.34,length*.12,0,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  ignitionGlow(ctx,part,power,c) {
    const point=this.nozzlePoint(part,c);
    const strength=Math.sqrt(power);
    const width=Math.max(2,part.w*c.zoom*.18*strength);
    const reach=width*3.1;
    ctx.save();ctx.translate(point.x,point.y+2*c.zoom);ctx.rotate(c.angle);
    const heat=ctx.createLinearGradient(0,0,0,reach);
    const wet=waterBoosters.has(part.id);
    heat.addColorStop(0,wet?'#f2ffff':'#fffde5');
    heat.addColorStop(.26,wet?'#c5f7ff':'#ffec9c');
    heat.addColorStop(.60,wet?'#75deffd9':'#ff9b4ed9');
    heat.addColorStop(1,wet?'#75deff00':'#ff784600');
    ctx.fillStyle=heat;ctx.globalAlpha=.87;
    ctx.beginPath();ctx.moveTo(-width,0);ctx.quadraticCurveTo(-width*.94,reach*.42,0,reach);
    ctx.quadraticCurveTo(width*.94,reach*.42,width,0);ctx.closePath();ctx.fill();
    ctx.restore();
  }

  parachute(ctx,a,c,rocket) {
    if(c.opening<=0) return;
    const slack=1-.54*smooth(.90,1,c.descent);
    const size=Math.min(c.w*.51,c.h*.34)*c.opening;
    const high=-rocket.total/2*c.zoom;
    const anchorX=c.x-high*Math.sin(c.angle), anchorY=c.y+high*Math.cos(c.angle);
    const span=c.h*.13*c.opening*slack;
    const flutter=reducedMotion()?0:Math.sin(a.falling*3.1)*size*.095;
    const x=anchorX+flutter;
    const y=anchorY-span;
    ctx.save();
    ctx.globalAlpha=Math.min(1,c.opening*2.5);
    ctx.lineWidth=1.6;
    ctx.strokeStyle='#ffebbe';
    ctx.lineCap='round';
    ctx.beginPath();
    for(const offset of [-.40,-.24,.24,.40]) {
      ctx.moveTo(x+size*offset,y+size*.088);
      ctx.lineTo(anchorX+offset*9,anchorY+6);
    }
    ctx.stroke();
    ctx.restore();
    const image=flightImages.parachute;
    if(image?.naturalWidth) {
      picture(ctx,'parachute',x,y-size*.035,size,flutter/Math.max(size,1)*.52,c.opening*1.8);
    } else {
      ctx.fillStyle='#f8b585';
      ctx.beginPath();
      ctx.ellipse(x,y+size*.08,size/2,size*.18,0,Math.PI,0);
      ctx.lineTo(x+size/2,y+size*.08);ctx.closePath();ctx.fill();
    }
  }

  render(a,rocket,dt) {
    const w=document.documentElement.clientWidth, h=innerHeight;
    this.react(a);
    const c=this.camera(a,rocket,w,h);
    const resized=this.viewport?.w!==w||this.viewport?.h!==h||this.viewport?.ratio!==devicePixelRatio;
    this.viewport={w,h,ratio:devicePixelRatio};
    const waiting=a.elapsed<0&&a.sim.t===0;
    this.adjustEffects(dt,waiting);
    if(waiting&&this.padFrame&&!resized) return c;
    this.ground(c);
    // Keep scenery at 30 fps. The rocket and its local effects can still follow the screen refresh.
    const now=performance.now();
    if(resized||dt===0||now-this.lastWorldPaint>=(this.compact?50:32)) {
      const world=prepareLayer(this.world,w,h);
      if(world) {
        this.background(world,a,c);
        this.clouds(world,c,false);
        this.flybys(world,a,c);
      }
      this.lastWorldPaint=now;
    }
    const rear=prepareLayer(this.rear,w,h);
    const front=this.compact?null:prepareLayer(this.front,w,h);
    const power=a.sim.done?[]:rocket.pieces.flatMap(p=>{
      const strength=a.sim.flare.get(p.key);
      return strength?[[p,strength]]:[];
    });
    this.updateParticles(a,c,power,dt);
    if(rear) {
      this.airTrails(rear,a,c,false);
      this.paintParticles(rear,c,front?false:null);
      for(const [part,strength] of power) this.plume(rear,part,strength,a,c);
      this.parachute(rear,a,c,rocket);
    }
    if(front) {
      this.clouds(front,c,true);
      this.airTrails(front,a,c,true);
      this.paintParticles(front,c,true);
      for(const [part,strength] of power) this.ignitionGlow(front,part,strength,c);
    }
    this.padFrame=waiting;
    return c;
  }
}
