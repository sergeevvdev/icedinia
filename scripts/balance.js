'use strict';

const assert=require('node:assert/strict');
const {catalog,route,zoneAt}=require('../src/game/campaign');
const {makeFlight,stepFlight,activate,tickBoost,stageGroups,measure,physicsSettings}=require('../src/game/physics');
const {freshProgress,buyPart,upgradeOwnedPart,upgradePrice,settleFlight}=require('../src/game/progress');
const definitions=Object.fromEntries(catalog.map(part=>[part.id,part]));

function build(ids,sides={},sparks=1) {
  return ids.map((id,index)=>({
    id,key:'part-'+index,
    sides:[0,1].map(i=>sides[index]?.[i]?{id:sides[index][i],key:'side-'+index+'-'+i}:null),
    sparks:Array.from({length:id==='E01'?sparks-1:0},(_,i)=>({id,key:'engine-'+index+'-'+i})),
  }));
}
function simulate(core,levels,tuned=null,manual=false) {
  const flight=makeFlight(core,levels,tuned);
  tickBoost(flight,physicsSettings.countdown*physicsSettings.timeScale);
  while(!flight.done) {
    if(manual) {
      if(flight.boost?.wait>0) activate(flight,'boost');
      if(flight.pending) activate(flight,'detach');
      if(flight.pulse?.wait>0) activate(flight,'pulse');
    }
    const before=flight.u;
    stepFlight(flight);
    assert(flight.u>=before);
    assert(flight.groups.flat().every(part=>part.fuel>=0));
  }
  return flight;
}
const pair=id=>[id,id];
const standard=['N01','C01'];
const recipes=[
  {name:'Стартовая',ids:[...standard,'F01','E01'],reach:1},
  {name:'Двойная «Искра»',ids:[...standard,'F02','E01'],sparks:2,reach:3},
  {name:'Орбитальная',ids:[...standard,'F02','E02'],sides:{2:pair('B01')},reach:4},
  {name:'Факел с «Брызгами»',ids:[...standard,'F03','E03'],sides:{2:pair('B02')},levels:{E03:2},reach:8},
  {name:'Ионная',ids:[...standard,'F04','E05'],sides:{2:pair('B03')},reach:12},
  {name:'Две ступени',ids:[...standard,'F05','E05','D02','F06','E06'],sides:{2:pair('B03'),5:pair('B04')},
    levels:{E05:2,F06:2,E06:2},reach:19},
  {name:'Антиграв',ids:[...standard,'F06','E06','D03','F07','E07'],sides:{2:pair('B04'),5:pair('B04')},reach:20},
  {name:'Льдиния',ids:[...standard,'F07','E07','D02','F08','E08'],levels:{E07:3,E08:2,F08:2},reach:24},
];

function playCampaign() {
  const state=freshProgress(), log=[];
  let previous=null;
  function launch(core,tuned) {
    const groups=stageGroups(core,state.levels,tuned);
    const flight=simulate(core,state.levels,tuned);
    const parts=groups.flat();
    const result=settleFlight(state,{id:'flight-'+state.totalLaunches,distance:flight.u,failed:flight.failed,
      mass:measure(parts).mass,asymmetry:Math.abs(parts.reduce((moment,p)=>moment+p.mass*p.side,0))>.01,
      boosters:parts.some(p=>p.kind==='boost'),drops:flight.drops.length});
    state.pendingResult=null;
    return {flight,result};
  }
  function earn(cost) {
    while(state.money<cost) {
      assert(previous&&state.totalLaunches<250,'no affordable progression path');
      launch(previous.core,previous.tuned);
    }
  }
  for(const recipe of recipes) {
    const core=build(recipe.ids,recipe.sides,recipe.sparks), tuned={};
    const parts=core.flatMap(part=>[part,...part.sides.filter(Boolean),...part.sparks]);
    const copies=new Map();
    for(const part of parts) {
      const index=copies.get(part.id)??0;
      part.key='campaign-'+part.id+'-'+index;
      copies.set(part.id,index+1);
    }
    for(const id of new Set(parts.map(part=>part.id))) {
      if(state.levels[id]) continue;
      assert(state.record>=definitions[id].unlock,recipe.name+' requires '+id);
      earn(definitions[id].price);
      assert(buyPart(state,id));
    }
    state.core=core;
    for(const part of parts) {
      const level=recipe.levels?.[part.id]??1;
      for(let from=state.tuned[part.key]?.level??1;from<level;from++) {
        earn(upgradePrice(part.id,from));
        assert(upgradeOwnedPart(state,part));
      }
      if(state.tuned[part.key]?.id===part.id) tuned[part.key]=state.tuned[part.key];
    }
    const {flight,result}=launch(core,tuned);
    const reached=zoneAt(flight.u);
    assert(reached>=recipe.reach,recipe.name+' only reached '+route[reached].name);
    log.push({rocket:recipe.name,launch:state.totalLaunches,zone:reached,distance:+flight.u.toFixed(2),
      seconds:+(flight.t/physicsSettings.timeScale).toFixed(1),coins:result.coins});
    previous={core,tuned};
  }
  assert(state.freeMode&&state.levels.E09);
  return {state,log};
}
if(require.main===module) console.table(playCampaign().log);
module.exports={build,simulate,playCampaign};
