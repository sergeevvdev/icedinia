const campaignData = typeof module==='undefined' ? {campaign,catalog,kinds,route} : require('./campaign');
const physicsSettings = campaignData.campaign;
const models = Object.fromEntries(campaignData.catalog.map(model=>[model.id,model]));
const sideKinds = ['boost','fin','module'];
const shapes = {nose:[89,93],cabin:[85,113],tank:[85,115],engine:[85,102],boost:[31,97],fin:[49,52],joint:[87,26],module:[33,47],hull:[91,95]};
function partStats(model, level=1) {
  const scale = [1,1.12,1.27,1.45,1.67][level-1];
  const control = [1,1.10,1.22,1.37,1.55][level-1];
  const flow = [1,1.06,1.12,1.19,1.27][level-1];
  const light = ['cabin','joint','fin','nose','module','hull'].includes(model.kind);
  return {...model, mass:model.mass * (light ? 1 - .025*(level-1) : 1 + .015*(level-1)),
    fuel:model.fuel*scale, thrust:model.thrust*scale, flow:model.flow*flow,
    stability:model.stability*control, aero:model.aero*control,
    saving:(model.effect.saving??0)*control, impulse:(model.effect.impulse??0)*control,
    kick:(model.effect.kick??0)*control,pulse:(model.effect.pulse??0)*control};
}
const maxSparksInRow=4;
const sparkCount=piece=>piece.id==='E01'?1+(piece.sparks?.length??0):1;
const sideInstance=(piece,index)=>{
  const side=piece.sides?.[index];
  return typeof side==='string'?{id:side,key:piece.key+'-'+index}:side;
};
const levelOf=(part,levels,tuned)=>tuned==null?levels[part.id]:(tuned[part.key]?.level??1);
function stageGroups(core, levels, tuned) {
  const groups = [[]];
  for (const piece of core) {
    const group=groups.at(-1);
    const add=(part,side)=>group.push({...partStats(models[part.id],levelOf(part,levels,tuned)),key:part.key,side});
    add(piece,0);
    for(const engine of piece.sparks??[]) add(engine,0);
    for(let i=0;i<2;i++) {
      const part=sideInstance(piece,i);
      if(part) add(part,i?1:-1);
    }
    if(models[piece.id].kind==='joint') groups.push([]);
  }
  return groups;
}
const sum = (parts,key) => parts.reduce((total,part)=>total+part[key],0);
const clamp = (v,min,max)=>Math.min(max,Math.max(min,v));
function measure(parts) {
  const mass = sum(parts,'mass') + .035*sum(parts,'fuel');
  const sideParts = parts.filter(p=>p.side);
  const moment = Math.abs(sideParts.reduce((total,p)=>total+p.mass*p.side,0));
  const balance = sum(sideParts,'mass');
  const stability = parts.length ? clamp(.88 + .028*sum(parts,'stability') - .22*moment/(balance+.45) - Math.max(0,parts.length-12)*.008,.42,1) : 0;
  const drag = clamp(.15 + sideParts.length*.018 - .060*sum(parts,'aero'),.055,.3);
  return {mass,stability,drag,fuel:sum(parts,'fuel'),thrust:sum(parts,'thrust')*stability};
}
function makeFlight(core, levels, tuned) {
  const groups = stageGroups(core,levels,tuned);
  const readyStage = groups.findLastIndex(group=>group.some(p=>p.kind==='engine') && group.some(p=>p.kind==='tank'));
  const stage = readyStage<0 ? groups.length-1 : readyStage;
  return {groups,stage,initialFuel:sum(groups.flat(),'fuel'),
    t:0, v:0, u:0, pending:null, pulse:null, launchKick:false, boost:boostWindow(groups[stage]), flare:new Map(), drops:[], bonus:[], done:false, failed:false};
}
function boostWindow(group) {
  return group.some(p=>p.kind==='boost' && p.fuel>0) ? {wait:physicsSettings.boostSeconds*physicsSettings.timeScale,power:1} : null;
}
function tickBoost(f, dt) {
  if(!(f.boost?.wait>0)) return;
  if(f.boost.wait<=dt+1e-8) activate(f,'boost',false);
  else f.boost.wait-=dt;
}
function activate(flight, action, manual=true) {
  if (flight.done) return false;
  if (action==='boost' && flight.boost?.wait>0) {
    flight.boost.wait=0;
    flight.boost.power=manual ? 1.08 : 1;
    if(manual) flight.bonus.push('Ускорители: +8% тяги');
    return true;
  }
  if(action==='pulse'&&flight.pulse?.wait>0) {
    flight.pulse.wait=0;
    flight.v+=flight.pulse.amount*(manual?1.12:1);
    if(manual) flight.bonus.push('Импульс: +12%');
    return true;
  }
  if (action==='detach' && flight.pending) {
    const part = flight.groups[flight.pending.next].find(p=>p.kind==='joint');
    flight.drops.push({stage:flight.stage,next:flight.pending.next,time:flight.t});
    for(let i=flight.pending.next+1;i<=flight.stage;i++) flight.groups[i]=[];
    flight.stage=flight.pending.next;
    flight.pending=null;
    flight.pulse=null;
    flight.boost=boostWindow(flight.groups[flight.stage]);
    if(manual) {
      flight.v+=part?.impulse ?? .24;
      flight.bonus.push('Ручное отделение: +импульс');
    }
    return true;
  }
  return false;
}
function softenedAcceleration(velocity,acceleration) {
  const aboveCruise=Math.max(0,velocity*physicsSettings.timeScale-physicsSettings.cruiseSpeed);
  return acceleration<=0?acceleration:acceleration/(1+(aboveCruise/17)**1.2);
}
function stepFlight(f, dt=physicsSettings.dt) {
  if(f.done) return;
  f.t+=dt;
  f.flare.clear();
  const group=f.groups[f.stage];
  const tanks=group.filter(p=>p.kind==='tank');
  const engines=group.filter(p=>p.kind==='engine');
  const boosters=group.filter(p=>p.kind==='boost');
  const fuel=sum(tanks,'fuel');
  // The common feed makes a cluster a little more efficient, but each nozzle still burns fuel.
  const clusterFactor=1-Math.min(.24,.08*Math.max(0,engines.length-1));
  const flow=sum(engines,'flow')*clusterFactor*(1-Math.min(.25,sum(group,'saving')));
  const use=Math.min(fuel,flow*dt);
  const fraction=flow ? use/(flow*dt) : 0;
  if(fuel>0) for(const tank of tanks) tank.fuel=Math.max(0,tank.fuel-use*tank.fuel/fuel);
  let force=sum(engines,'thrust')*fraction;
  if(fraction>.001) for(const engine of engines) f.flare.set(engine.key,fraction);
  tickBoost(f,dt);
  if(f.boost?.wait===0) {
    for(const booster of boosters) {
      const burn=Math.min(booster.fuel,booster.flow*dt);
      const power=burn/(booster.flow*dt)*f.boost.power;
      booster.fuel-=burn;
      force+=booster.thrust*power;
      if(power>.001) f.flare.set(booster.key,power);
    }
  }
  if(force<.001 && f.u>.08 && !f.pending && !(f.boost?.wait>0)) {
    const next=f.groups.slice(0,f.stage).findLastIndex(parts=>parts.some(p=>p.kind==='engine') && parts.some(p=>p.kind==='tank' && p.fuel>0));
    if(next>=0) f.pending={next, wait:2.6};
  }
  const metrics=measure(f.groups.flat());
  const air=clamp(1-f.u/18,0,1);
  if(force>metrics.mass*1.05 && !f.launchKick) {
    f.v+=Math.min(.85,sum(group,'kick'));
    f.launchKick=true;
  }
  if(force>.001 && f.v>.25 && !f.pulse && sum(group,'pulse')>0) {
    f.pulse={wait:4*physicsSettings.timeScale,amount:Math.min(2.4,sum(group,'pulse'))};
  }
  if(f.pulse?.wait>0) {
    f.pulse.wait=Math.max(0,f.pulse.wait-dt);
    if(force<.001) f.pulse.wait=0;
    else if(!f.pulse.wait) f.v+=f.pulse.amount;
  }
  // The outer route has a higher cruising cost, so fuel and stronger engines
  // both matter as the rocket moves past the inner worlds.
  const cruisingLoss=.026+.00016*f.u;
  const acceleration=force>.001
    ? .84*(force*metrics.stability/Math.max(.15,metrics.mass) - (.26+.63*air+.0014*f.u))-(cruisingLoss+air*metrics.drag)*f.v
    : -.65-.078*f.v-.0014*f.u;
  f.v=clamp(f.v+softenedAcceleration(f.v,acceleration)*dt,0,physicsSettings.maxVelocity);
  if(f.pending) {
    f.v=Math.max(f.v,.17);
    f.pending.wait-=dt;
    if(f.pending.wait<=0) activate(f,'detach',false);
  }
  f.u+=f.v*dt;
  f.failed=f.t>2.7 && f.u<.08 && f.v<.07 && !(f.boost?.wait>0);
  f.done=f.failed || f.t>physicsSettings.maxTime || (f.t>2.7 && f.v<=0 && force<.001 && !f.pending && !(f.boost?.wait>0));
}
if(typeof module!=='undefined') module.exports={catalog:campaignData.catalog,models,makeFlight,stepFlight,activate,tickBoost,stageGroups,
  measure,partStats,softenedAcceleration,shapes,sideKinds,physicsSettings,sparkCount,maxSparksInRow};
