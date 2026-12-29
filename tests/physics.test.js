'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {catalog,route,kinds,zoneAt,distanceInMetres}=require('../src/game/campaign');
const {models,stageGroups,measure,partStats,makeFlight,stepFlight,tickBoost,activate,softenedAcceleration,physicsSettings}=require('../src/game/physics');
const {freshProgress,normalizedProgress,buyPart,upgradeOwnedPart,settleFlight,coreValid}=require('../src/game/progress');
const {build,simulate,playCampaign}=require('../scripts/balance');

const starter=['N01','C01','F01','E01'];
const source=path.resolve(__dirname,'../src');

test('catalog, levels, resources and route',()=>{
  assert.equal(new Set(catalog.map(p=>p.id)).size,50);
  assert.deepEqual(Object.keys(kinds).map(kind=>catalog.filter(p=>p.kind===kind).length),[5,4,8,9,6,5,4,4,5]);
  assert.equal(catalog.filter(p=>p.zone===0&&p.price===0).length,6);
  assert.equal(catalog.filter(p=>p.secret).length,5);
  assert.equal(route.length,25);
  assert.equal(route.at(-1).name,'Льдиния');
  const manifests=vm.runInNewContext(['assets','tuning-assets','campaign-art'].map(name=>
    fs.readFileSync(path.join(source,'assets',name+'.js'),'utf8')).join('\n')+
    '\n;({artworkFiles,tunedArt,campaignArtwork})');
  const {artworkFiles,tunedArt,campaignArtwork}=manifests;
  const scoped={...artworkFiles,...campaignArtwork};
  for(const entry of Object.values(scoped)) assert(fs.existsSync(path.join(source,entry)),entry);
  for(const stop of route) {
    assert(scoped[stop.asset],stop.asset);
    assert.equal(zoneAt(stop.u),stop.id);
    assert.equal(distanceInMetres(stop.u),stop.metres);
  }
  assert(distanceInMetres(route.at(-1).u+1)>route.at(-1).metres);
  for(const part of catalog) {
    assert(part.mass>0&&part.price>=0&&part.flow>=0);
    for(let level=1;level<=5;level++) {
      const stats=partStats(part,level);
      assert(stats.mass>0&&stats.fuel>=0&&stats.thrust>=0&&stats.saving>=0);
      if(!tunedArt[part.id]) assert(campaignArtwork[part.id.toLowerCase()+'-'+level],part.id);
    }
    for(const asset of tunedArt[part.id]??[]) assert(artworkFiles[asset],asset);
  }
});

test('flight distinguishes mass, tuning and balance, including four nozzles',()=>{
  const base=build(starter,{2:['S01','S01']});
  const plain=simulate(base,{});
  assert.equal(zoneAt(plain.u),1);
  assert.equal(simulate(base,{}).u,plain.u);
  assert(simulate(base,{E01:2}).u>plain.u);
  assert(simulate(build(['C01']),{}).failed);
  assert(simulate(build(['N01','C01','F08','F08','F08','E01']),{}).u<plain.u);
  const pair=build(starter,{2:['B01','B01']});
  const uneven=build(starter,{2:['B01']});
  assert(measure(stageGroups(pair,{}).flat()).stability>measure(stageGroups(uneven,{}).flat()).stability);
  assert(simulate(pair,{},true).u>simulate(pair,{}).u);

  const row=build(['N01','C01','F01','F03','F03','E01'],{},4);
  const f=makeFlight(row,{E01:2,F03:2});
  const parts=f.groups.flat();
  assert.deepEqual(parts.filter(p=>p.id==='F03').map(p=>p.fuel),[48*1.12,48*1.12]);
  assert.equal(parts.find(p=>p.id==='F01').fuel,20);
  stepFlight(f);
  assert.equal(f.flare.size,4);
  assert.equal(parts.filter(p=>p.kind==='engine'&&p.thrust>6.6).length,4);
});

test('acceleration tapers above 10 000 m/s without affecting braking',()=>{
  const units=speed=>speed/physicsSettings.timeScale;
  assert.equal(softenedAcceleration(units(9.9),8),8);
  assert.equal(softenedAcceleration(units(10),8),8);
  const mid=softenedAcceleration(units(14),8);
  const high=softenedAcceleration(units(20),8);
  assert(8>mid&&mid>high&&high>0);
  assert.equal(softenedAcceleration(units(20),-4),-4);
});

test('five-second booster window and bounded module impulses',()=>{
  const pair=build(starter,{2:['B01','B01']});
  const delayed=makeFlight(pair,{});
  assert.equal(delayed.boost.wait/physicsSettings.timeScale,5);
  tickBoost(delayed,physicsSettings.countdown*physicsSettings.timeScale);
  const frames=Math.ceil((physicsSettings.boostSeconds-physicsSettings.countdown)*physicsSettings.timeScale/physicsSettings.dt);
  for(let i=1;i<frames;i++) stepFlight(delayed);
  assert(delayed.boost.wait>0);
  assert(delayed.groups[0].filter(p=>p.kind==='boost').every(p=>!delayed.flare.has(p.key)));
  const manual=structuredClone(delayed);
  assert(activate(manual,'boost'));
  assert(!activate(manual,'boost'));
  stepFlight(manual);
  assert(manual.groups[0].filter(p=>p.kind==='boost').every(p=>manual.flare.get(p.key)===1.08));
  stepFlight(delayed);
  assert(delayed.groups[0].filter(p=>p.kind==='boost').every(p=>p.fuel<8));
  const moduleShip=build(['N01','F06','E06'],{1:['U04','U05']});
  const flight=makeFlight(moduleShip,{});
  while(!flight.pulse&&!flight.done) stepFlight(flight);
  assert(flight.pulse.amount<=2.4);
  assert(activate(flight,'pulse'));
  assert(!activate(flight,'pulse'));
  while(!flight.done) stepFlight(flight);
  assert(flight.u>0&&Number.isFinite(flight.u));
});

test('normalization rebuilds a valid blueprint and keeps the best legacy upgrade per owned model',()=>{
  const data=freshProgress();
  data.core=build(starter,{2:['B01','B01']},4);
  const expected=normalizedProgress(data);
  assert.deepEqual(expected.core,data.core);
  data.core[1].key=data.core[0].key;
  data.core[2].sides.push({id:'B01',key:'extra'});
  data.levels.F03=4;
  data.tuned={
    'part-3':{id:'E01',level:2}, 'engine-3-1':{id:'E01',level:3}, detached:{id:'E01',level:5},
    'old-tank':{id:'F03',level:3}, 'side-2-0':{id:'F01',level:5},
    bad:{id:'B01',level:8}, 'not-owned':{id:'F08',level:4},
  };
  data.money=-50;
  const recovered=normalizedProgress(data);
  assert(coreValid(recovered.core));
  assert.equal(recovered.core.length,3);
  assert.equal(recovered.money,0);
  assert.equal(recovered.levels.E01,5);
  assert.equal(recovered.levels.F03,4);
  assert.equal(recovered.levels.F01,1);
  assert.equal(recovered.levels.B01,1);
  assert(!Object.hasOwn(recovered.levels,'F08'));
  assert(!Object.hasOwn(recovered,'tuned'));
  assert.deepEqual(normalizedProgress(JSON.parse(JSON.stringify(recovered))),recovered);
  assert.equal(normalizedProgress({version:0}),null);
  assert(!coreValid(build(['N01','E01'])));
});

test('purchase, one-time reward and continuation are consistent after saving',()=>{
  const state=freshProgress();
  assert.equal(buyPart(state,'F02'),false);
  state.money=49;
  assert.equal(buyPart(state,'F02'),false);
  const flight={id:'one',distance:921.5,failed:false,mass:6,asymmetry:true,boosters:false,drops:2};
  const result=settleFlight(state,flight);
  assert.equal(result.finaleBonus,1000);
  assert.equal(result.previousDistance,null);
  assert.equal(new Set(result.granted).size,5);
  assert.equal(state.levels.E09,1);
  const restored=normalizedProgress(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(restored.pendingResult,result);
  const coins=restored.money;
  assert.deepEqual(settleFlight(restored,flight),result);
  assert.equal(restored.money,coins);
  restored.pendingResult=null;
  assert.deepEqual(settleFlight(restored,flight),result);
  assert.equal(restored.money,coins);
  const repeat=settleFlight(restored,{...flight,id:'two'});
  assert.equal(repeat.finaleBonus,0);
  assert.equal(repeat.previousDistance,flight.distance);
  assert.equal(repeat.recordBonus,0);
  assert.equal(repeat.milestoneBonus,0);
  assert.equal(repeat.granted.length,0);
  assert(restored.money>coins);

  assert(buyPart(restored,'F02'));
  assert.equal(buyPart(restored,'F02'),false);
  const coinBalance=restored.money;
  assert.equal(upgradeOwnedPart(restored,'F03'),false);
  assert.equal(restored.money,coinBalance);
  for(let i=2;i<=5;i++) {
    assert(upgradeOwnedPart(restored,'E01'));
    assert.equal(restored.levels.E01,i);
  }
  assert.equal(upgradeOwnedPart(restored,'E01'),false);
  assert(restored.money>=0);
});

test('secret conditions can be reached with ordinary purchased models',()=>{
  const candidates=[
    ['B05',build(['N01','C01','F02','E01'],{},2),{},3],
    ['C04',build(['N01','C01','F03','E03'],{2:['B02']}),{},5],
    ['H04',build(['N01','C01','F06','E06','D03','F07','E07']),{},16],
    ['U05',build(['N01','C01','F04','E04','D01','F05','E05','D01','F06','E06'],
      {2:['B03','B03'],5:['B03','B03'],8:['B04','B04']}),{E04:2,E05:2,E06:2},13],
  ];
  for(const [id,core,levels,zone] of candidates) {
    const parts=stageGroups(core,levels).flat();
    const flight=simulate(core,levels);
    assert(zoneAt(flight.u)>=zone,id);
    const state=freshProgress();
    const result=settleFlight(state,{id,distance:flight.u,failed:flight.failed,mass:measure(parts).mass,
      asymmetry:Math.abs(parts.reduce((moment,p)=>moment+p.mass*p.side,0))>.01,
      boosters:parts.some(p=>p.kind==='boost'),drops:flight.drops.length});
    assert(result.granted.includes(id),id);
  }
});

test('campaign can be completed using only earned coins and automatic flight',()=>{
  const {state,log}=playCampaign();
  assert(state.freeMode);
  assert(state.record>=route.at(-1).u);
  assert.equal(state.levels.E09,1);
  assert(log.at(-1).launch<=150);
  assert(log.some(flight=>flight.zone===19));
});
