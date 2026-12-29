const assert = require('node:assert/strict');
const { makeFlight, stepFlight, activate, tickBoost, stageGroups, measure, reward, DEMO } = require('../src/game/physics');

const starter = ['N01', 'C01', 'F01', 'E01'];
function stack(ids, sideParts = []) {
  return ids.map((id, index) => ({
    id, key: String(index),
    sides: index === ids.length - 2 ? sideParts : [],
  }));
}

function simulate(core, withBonus = false, levels = {}) {
  const snapshot = JSON.stringify(core);
  const flight = makeFlight(core, levels);
  tickBoost(flight, DEMO.countdown * DEMO.timeScale);
  flight.arrivals = [];
  for (let i = 0; i <= 2000 && !flight.done; i++) {
    stepFlight(flight);
    if(flight.u>=DEMO.thresholds[flight.arrivals.length]) flight.arrivals.push(flight.t/DEMO.timeScale);
    assert(flight.groups.flat().every(part => part.fuel >= 0));
    if (withBonus && flight.boost?.wait > .05) {
      assert(activate(flight, 'boost'));
      assert(!activate(flight, 'boost'));
    }
    if (withBonus && flight.pending?.wait < 2) {
      assert(activate(flight, 'detach'));
      assert(!activate(flight, 'detach'));
    }
  }
  assert(flight.done);
  assert.equal(JSON.stringify(core), snapshot);
  return flight;
}

const basic = simulate(stack(starter));
assert(basic.u > 8 && basic.u < 10);
assert.equal(simulate(stack(starter)).u,basic.u);
assert.equal(basic.arrivals.length,1);
assert(basic.arrivals[0]>7 && basic.arrivals[0]<9);
assert(simulate(stack(['C01'])).failed);
assert(simulate(stack(starter),false,{E01:2}).u>basic.u);
const first=reward(basic.u,0);
const repeat=reward(basic.u,basic.u);
assert.equal(first.reached,1);
assert.equal(repeat.reached,0);
assert(DEMO.money+first.coins+repeat.coins<32);
assert(DEMO.money+first.coins+2*repeat.coins>=32);
assert(reward(0,0).coins<repeat.coins);

const pair=stack(starter,['B01','B01']);
const asymmetric=stack(starter,['B01',null]);
assert(measure(stageGroups(asymmetric,{}).flat()).stability<measure(stageGroups(pair,{}).flat()).stability);
assert(simulate(pair,true).u>simulate(pair).u);
const delayed=makeFlight(pair,{});
assert.equal(delayed.boost.wait/DEMO.timeScale,5);
tickBoost(delayed,DEMO.countdown*DEMO.timeScale);
const beforeTimeout=Math.ceil((DEMO.boostSeconds-DEMO.countdown)*DEMO.timeScale/DEMO.dt)-1;
for(let i=0;i<beforeTimeout;i++) stepFlight(delayed);
assert(delayed.boost.wait>0);
assert(delayed.groups[0].filter(p=>p.kind==='boost').every(p=>!delayed.flare.has(p.key)));
const nearTimeout=structuredClone(delayed);
assert(activate(nearTimeout,'boost'));
stepFlight(nearTimeout);
assert(nearTimeout.groups[0].filter(p=>p.kind==='boost').every(p=>nearTimeout.flare.get(p.key)===1.08));
stepFlight(delayed);
assert(delayed.groups[0].filter(p=>p.kind==='boost').every(p=>delayed.flare.get(p.key)===1));
assert.equal(delayed.bonus.length,0);

const row=stack(starter);
row[3].sparks=[1,2,3].map(i=>({id:'E01',key:'motor-'+i}));
const tuned={'motor-2':{id:'E01',level:2}};
const clustered=makeFlight(row,{E01:1},tuned);
const motors=clustered.groups[0].filter(p=>p.kind==='engine');
assert.equal(motors.length,4);
assert.equal(motors.filter(p=>p.thrust>6.6).length,1);
assert.equal(motors.find(p=>p.thrust>6.6).key,'motor-2');
stepFlight(clustered);
assert.equal(clustered.flare.size,4);
assert(clustered.initialFuel-clustered.groups[0].find(p=>p.kind==='tank').fuel>2*motors[0].flow*DEMO.dt);
assert.equal(simulate(row).arrivals.length,1);
assert(makeFlight(stack(starter),{}).groups[0].filter(p=>p.kind==='engine').length===1);

const upper=['N01','C01','F02','E01'];
const atmosphere=simulate(stack(upper,['B01','B01']),false,{E01:3});
assert.equal(atmosphere.arrivals.length,2);
assert(atmosphere.arrivals[1]>12);
const twoStages=simulate(stack([...upper,'D01','F02','E02'],['B02','B02']),false,{E01:2,E02:2,F02:2});
assert.equal(twoStages.drops.length,1);
assert.equal(twoStages.stage,0);
assert.equal(twoStages.arrivals.length,3);
const manual=simulate(stack([...upper,'D01','F02','E02'],['B02','B02']),true,{E01:2,E02:2,F02:2});
assert(manual.bonus.some(event=>event.includes('Ручное отделение')));

const lunar=simulate(['N03','C03','F03','E03','D01','F03','E03'].map((id,i)=>({
  id,key:String(i),sides:i===2||i===5?['B02','B02']:[],
})),false,{E03:3,F03:3,B02:2});
assert.equal(lunar.arrivals.length,4);
assert(lunar.arrivals[3]>25);
console.log({cloudsAt:basic.arrivals[0],stratosphereAt:atmosphere.arrivals[1],moonAt:lunar.arrivals[3],
  first:first.coins,repeat:repeat.coins,fourEngines:clustered.flare.size});
