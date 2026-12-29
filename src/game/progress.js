'use strict';

const progressData=typeof module==='undefined'?{campaign,route,catalog,zoneAt}:require('./campaign');
const progressModels=Object.fromEntries(progressData.catalog.map(part=>[part.id,part]));
const SAVE_KEY='vpered-raketa-campaign-v1';
const campaignStarters=progressData.catalog.filter(part=>part.zone===0).map(part=>part.id);
const startingBlueprint=['N01','C01','F01','E01'];
const coreLinks={
  nose:['cabin','hull','tank'],cabin:['cabin','hull','tank'],hull:['cabin','hull','tank','engine','joint'],
  tank:['tank','hull','engine','joint'],engine:['joint'],joint:['tank','cabin','hull'],
};
const attachmentKinds=['boost','fin','module'];
const sideHost=kind=>kind==='tank'||kind==='hull';
function adjacency(upper,lower) {
  return !upper||!lower||Boolean(coreLinks[progressModels[upper]?.kind]?.includes(progressModels[lower]?.kind));
}
function coreValid(core) {
  return core.every((part,index)=>{
    const kind=progressModels[part.id]?.kind;
    return Object.hasOwn(coreLinks,kind)&&adjacency(core[index-1]?.id,part.id);
  });
}

function freshProgress() {
  return {
    version:1, money:0, record:0, totalLaunches:0, freeMode:false,
    levels:Object.fromEntries(campaignStarters.map(id=>[id,1])), core:[], tutorial:true,
    lastFlightId:null,lastResult:null,pendingResult:null,
    audio:{music:.34,sfx:.68,muted:false,reducedMotion:false},
  };
}

function normalizedProgress(data) {
  if(!data||data.version!==1||!Array.isArray(data.core)||!data.levels) return null;
  const state=freshProgress();
  const finite=(value,min,max,fallback=min)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
  state.money=Math.floor(finite(data.money,0,Number.MAX_SAFE_INTEGER));
  state.record=finite(data.record,0,10000);
  state.freeMode=data.freeMode===true&&state.record>=progressData.route.at(-1).u;
  state.totalLaunches=Math.floor(finite(data.totalLaunches,0,Number.MAX_SAFE_INTEGER));
  state.tutorial=data.tutorial!==false;
  for(const [id,level] of Object.entries(data.levels)) {
    if(Object.hasOwn(progressModels,id)) state.levels[id]=Number.isInteger(level)&&level>=1&&level<=5?level:1;
  }
  for(const name of ['music','sfx']) state.audio[name]=finite(data.audio?.[name],0,1,state.audio[name]);
  for(const name of ['muted','reducedMotion']) state.audio[name]=data.audio?.[name]===true;
  const keyValid=key=>typeof key==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(key);
  const keys=new Set();
  function verified(part,kinds) {
    if(!part||!state.levels[part.id]||!kinds.includes(progressModels[part.id].kind)||!keyValid(part.key)||
      keys.has(part.key)||keys.size>=progressData.campaign.limit) return null;
    keys.add(part.key);
    return {id:part.id,key:part.key};
  }
  for(const part of data.core) {
    if(!part||!adjacency(state.core.at(-1)?.id,part.id)) continue;
    const clean=verified(part,Object.keys(coreLinks));
    if(!clean) continue;
    const kind=progressModels[clean.id].kind;
    clean.sides=[0,1].map(i=>sideHost(kind)?verified(part.sides?.[i],attachmentKinds):null);
    clean.sparks=clean.id==='E01'&&Array.isArray(part.sparks)?
      part.sparks.slice(0,3).filter(spark=>spark?.id==='E01').map(spark=>verified(spark,['engine'])).filter(Boolean):[];
    state.core.push(clean);
  }
  const fitted=new Map(state.core.flatMap(part=>[part,...part.sparks,...part.sides.filter(Boolean)]).map(part=>[part.key,part.id]));
  // Older saves stored upgrades on both mounted and detached copies.
  for(const [key,part] of Object.entries(data.tuned??{})) {
    if(keyValid(key)&&Object.hasOwn(state.levels,part?.id)&&(!fitted.has(key)||fitted.get(key)===part.id)&&
       Number.isInteger(part.level)&&part.level>=2&&part.level<=5) {
      state.levels[part.id]=Math.max(state.levels[part.id],part.level);
    }
  }
  state.lastFlightId=keyValid(data.lastFlightId)?data.lastFlightId:null;
  state.lastResult=verifiedResult(data.lastResult??data.pendingResult,state.lastFlightId);
  state.pendingResult=data.pendingResult?.id===state.lastFlightId?state.lastResult:null;
  return state;
}

function verifiedResult(result,lastFlightId) {
  if(!lastFlightId||result?.id!==lastFlightId||
     ![result.distance,result.before,result.base,result.recordBonus,result.milestoneBonus,result.finaleBonus,result.coins].every(n=>Number.isFinite(n)&&n>=0)||
     !Array.isArray(result.opened)||!result.opened.every(id=>Object.hasOwn(progressModels,id))||
     !Array.isArray(result.granted)||!result.granted.every(id=>progressModels[id]?.secret)) return null;
  const {id,distance,before,base,recordBonus,milestoneBonus,finaleBonus,coins,opened,granted}=result;
  const previousDistance=Number.isFinite(result.previousDistance)&&result.previousDistance>=0?result.previousDistance:null;
  return {id,distance,before,previousDistance,base,recordBonus,milestoneBonus,finaleBonus,coins,opened,granted,
    failed:result.failed===true,firstFinale:result.firstFinale===true};
}

function upgradePrice(id,level) {
  if(!Object.hasOwn(progressModels,id)||!Number.isInteger(level)||level<1||level>=5) return Infinity;
  return 5*Math.round(Math.max(25,Math.max(45,progressModels[id].price)*[.55,.85,1.2,1.75][level-1])/5);
}
function buyPart(state,id) {
  const part=progressModels[id];
  if(!Object.hasOwn(progressModels,id)||state.levels[id]||part.secret||state.record<part.unlock||state.money<part.price) return false;
  state.money-=part.price;
  state.levels[id]=1;
  return true;
}
function upgradeOwnedPart(state,id) {
  const level=state.levels[id], cost=upgradePrice(id,level);
  if(state.money<cost) return false;
  state.money-=cost;
  state.levels[id]=level+1;
  return true;
}

function flightRewards(distance,before,firstFinale=false) {
  const {route,zoneAt,campaign}=progressData;
  const first=zoneAt(before), last=zoneAt(distance);
  const base=distance<.1?1:Math.floor(5+2.1*Math.sqrt(distance)+.30*distance);
  const recordBonus=distance-before>=.05?Math.floor(Math.min(155,4+.51*(distance-before))):0;
  const milestoneBonus=last>first?route.slice(first+1,last+1).reduce((coins,stop)=>coins+16+3*stop.id,0):0;
  const finaleBonus=firstFinale?campaign.finaleCoins:0;
  return {base,recordBonus,milestoneBonus,finaleBonus,coins:base+recordBonus+milestoneBonus+finaleBonus};
}

function settleFlight(state,outcome) {
  if(state.lastFlightId===outcome.id) return state.lastResult;
  if(state.pendingResult) return state.pendingResult;
  const {route,catalog}=progressData;
  const distance=outcome.distance;
  const before=state.record;
  const previousDistance=state.lastResult?.distance??null;
  const firstFinale=!state.freeMode&&distance>=route.at(-1).u;
  const earned=flightRewards(distance,before,firstFinale);
  const opened=catalog.filter(part=>!part.secret&&part.unlock>before&&part.unlock<=distance).map(part=>part.id);
  const achieved={
    C04:outcome.asymmetry&&distance>=route[5].u,
    B05:outcome.mass<=8.5&&distance>=route[3].u,
    H04:!outcome.boosters&&distance>=route[16].u,
    U05:outcome.drops>=2&&distance>=route[13].u,
    E09:firstFinale,
  };
  const granted=Object.keys(achieved).filter(id=>achieved[id]&&!state.levels[id]);
  for(const id of granted) state.levels[id]=1;
  const result={id:outcome.id,distance,before,previousDistance,failed:outcome.failed,firstFinale,opened,granted,...earned};
  state.money+=earned.coins;
  state.record=Math.max(before,distance);
  state.totalLaunches++;
  state.tutorial=state.tutorial&&outcome.failed;
  state.freeMode ||=firstFinale;
  state.lastFlightId=outcome.id;
  state.lastResult=result;
  state.pendingResult=result;
  return result;
}

if(typeof module!=='undefined') module.exports={SAVE_KEY,campaignStarters,startingBlueprint,adjacency,coreValid,sideHost,
  freshProgress,normalizedProgress,buyPart,upgradePrice,upgradeOwnedPart,flightRewards,settleFlight};
