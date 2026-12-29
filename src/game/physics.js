const DEMO = {
  limit: 22,
  thresholds: [6, 19, 40, 72],
  zones: ['Земля', 'Облака', 'Стратосфера', 'Космос', 'Луна'],
  money: 5,
  dt: 1 / 60,
  timeScale: .72,
  countdown: 3,
  boostSeconds: 5,
  maxTime: 32,
};
const [cloudsHeight, stratosphereHeight, spaceHeight] = DEMO.thresholds;
const catalog = [
  ['N01','Стрела','nose','#e57a52', .5,0,0,0,0, .9, 0,0,'Рассекатель воздуха для верхушки.'],
  ['C01','Пилот','cabin','#ddd7bb', 1.1,0,0,0,0,0, 0,0,'Кабина с широким иллюминатором.'],
  ['F01','Капля','tank','#e8a348', 1.1,20,0,0,0,0, 0,0,'Питает двигатель своей ступени.'],
  ['E01','Искра','engine','#8dabc0', 1,0,6.6,3.8,0,0, 0,0,'Лёгкий двигатель для первого полёта.'],
  ['B01','Шмель','boost','#e78643', .65,8,3.3,3.05,0,0, 0,0,'Добавляет тягу и несёт своё топливо.'],
  ['S01','Ласточка','fin','#68a9b5', .21,0,0,0,2.8,0, 0,0,'Помогает держать курс.'],
  ['F02','Термос','tank','#509fbc', 1.35,27,0,0,0,0, cloudsHeight,26,'Вмещает больше топлива.'],
  ['N03','Клюв','nose','#e2b448', .55,0,0,0,0,1.3, cloudsHeight,23,'Острый, как клюв космической птицы.'],
  ['C03','Аквариум','cabin','#68c5b7', 1.32,0,0,0,1.1,0, cloudsHeight,30,'Кабина с пузырьками и рыбкой. Гасит качку.'],
  ['D01','Кольцо','joint','#d9874f', .26,0,0,0,0,0, stratosphereHeight,25,'Отделяет пустую нижнюю ступень.'],
  ['E02','Буря','engine','#da754f', 1.25,0,8.4,4.35,0,0, stratosphereHeight,36,'Мощный двигатель с широким соплом.'],
  ['B02','Комета','boost','#9a8bc9', .82,10,4.35,3.45,0,0, stratosphereHeight,32,'Дольше и сильнее толкает ракету.'],
  ['F03','Цистерна','tank','#a29acb', 1.64,35,0,0,0,0, spaceHeight,43,'Большой бак для долгой работы.'],
  ['E03','Факел','engine','#59b8ad', 1.35,0,10.2,4.8,0,0, spaceHeight,52,'Горячее сопло и сильная тяга.'],
  ['U01','Экономайзер','module','#8bad67', .38,0,0,0,0,0, spaceHeight,39,'Помогает ступени расходовать меньше топлива.'],
].map(([id,name,kind,color,mass,fuel,thrust,flow,stability,aero,unlock,price,description]) =>
  ({id,name,kind,color,mass,fuel,thrust,flow,stability,aero,unlock,price:Math.round(price*1.45/5)*5,description}));
const models = Object.fromEntries(catalog.map(model => [model.id, model]));
const kinds = {nose:'Обтекатель',cabin:'Кабина',tank:'Бак',engine:'Двигатель',boost:'Ускоритель',fin:'Стабилизатор',joint:'Разделитель',module:'Модуль'};
const sideKinds = ['boost','fin','module'];
const shapes = {nose:[89,93],cabin:[85,113],tank:[85,115],engine:[85,102],boost:[31,97],fin:[49,52],joint:[87,26],module:[33,47]};
function partStats(model, level=1) {
  const scale = [1,1.12,1.27,1.45,1.67][level-1];
  const control = [1,1.10,1.22,1.37,1.55][level-1];
  const flow = [1,1.06,1.12,1.19,1.27][level-1];
  const light = ['cabin','joint','fin','nose','module'].includes(model.kind);
  return {...model, mass:model.mass * (light ? 1 - .025*(level-1) : 1 + .015*(level-1)),
    fuel:model.fuel*scale, thrust:model.thrust*scale, flow:model.flow*flow,
    stability:model.stability*control, aero:model.aero*control,
    saving:model.kind==='module' ? .12*control : 0, impulse:model.kind==='joint' ? .24*control : 0};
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
    t:0, v:0, u:0, pending:null, boost:boostWindow(groups[stage]), flare:new Map(), drops:[], bonus:[], done:false, failed:false};
}
function boostWindow(group) {
  return group.some(p=>p.kind==='boost' && p.fuel>0) ? {wait:DEMO.boostSeconds*DEMO.timeScale,power:1} : null;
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
  if (action==='detach' && flight.pending) {
    const part = flight.groups[flight.pending.next].find(p=>p.kind==='joint');
    flight.drops.push({stage:flight.stage,next:flight.pending.next,time:flight.t});
    for(let i=flight.pending.next+1;i<=flight.stage;i++) flight.groups[i]=[];
    flight.stage=flight.pending.next;
    flight.pending=null;
    flight.boost=boostWindow(flight.groups[flight.stage]);
    if(manual) {
      flight.v+=part?.impulse ?? .24;
      flight.bonus.push('Ручное отделение: +импульс');
    }
    return true;
  }
  return false;
}
function stepFlight(f, dt=DEMO.dt) {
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
  const air=clamp(1-f.u/12,0,1);
  const acceleration=force>.001
    ? .84*(force*metrics.stability/Math.max(.15,metrics.mass) - (.26+.63*air))-(.035+air*metrics.drag)*f.v
    : -.66-.055*f.v;
  f.v=clamp(f.v+acceleration*dt,0,20);
  if(f.pending) {
    f.v=Math.max(f.v,.17);
    f.pending.wait-=dt;
    if(f.pending.wait<=0) activate(f,'detach',false);
  }
  f.u+=f.v*dt;
  f.failed=f.t>2.7 && f.u<.08 && f.v<.07 && !(f.boost?.wait>0);
  f.done=f.failed || f.t>DEMO.maxTime || (f.t>2.7 && f.v<=0 && force<.001 && !f.pending && !(f.boost?.wait>0));
}
function reward(distance, oldRecord) {
  const reached=DEMO.thresholds.filter(zone=>zone<=distance && zone>oldRecord).length;
  if(distance<.1) return {reached,coins:1};
  const travel=4+Math.min(40,Math.floor(1.7*Math.sqrt(distance)+.17*distance));
  return {reached,coins:travel+3*reached+(distance-oldRecord>=.05?2:0)};
}
if (typeof module!=='undefined') module.exports={catalog,models,makeFlight,stepFlight,activate,tickBoost,stageGroups,measure,reward,DEMO,sparkCount,maxSparksInRow};
