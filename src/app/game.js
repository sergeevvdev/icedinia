'use strict';
const $ = id=>document.getElementById(id);
const iconPaths = {
  rocket:'<path d="M7 14c1-5 5-9 12-10 0 7-5 12-10 13l-2-3Zm4-5H6l-3 5h4m8-1v5l-5 3v-4M7 17l-3 3"/><circle cx="14.5" cy="8.5" r="1.6"/>',
  tool:'<path d="m14 7 3 3 4-4a6 6 0 0 1-7 8l-7 7-4-4 7-7a6 6 0 0 1 8-7Z"/>',
  shop:'<path d="M4 10h16v10H4zM3 10l2-6h14l2 6M9 10V4m6 0v6M9 20v-6h6v6"/>',
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15"/>',
  flag:'<path d="M5 22V3h14l-2 5 2 5H5"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4ZM3 7l9 4 9-4m-9 4v10m-5-16 9 4"/>',
  gauge:'<path d="M3 18a9 9 0 1 1 18 0ZM12 14l4-5"/><circle cx="12" cy="14" r="1.3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
  up:'<path d="m5 15 7-7 7 7"/>',down:'<path d="m5 9 7 7 7-7"/>',
  center:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><circle cx="12" cy="12" r="2"/>',
  undo:'<path d="M9 6l-5 5 5 5m-5-5h10a5 5 0 0 1 5 5v2"/>',
  clear:'<path d="m5 7 6-4 8 8-8 9H8l-5-5 6-7m0 0 7 7m-5 5h10"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 2v.1"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 0c2 2 2 4 0 6m3-9c4 3 4 9 0 12"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5"/>',
  pause:'<path d="M9 5v14m6-14v14"/>',
  play:'<path d="m8 5 11 7-11 7Z"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  bolt:'<path d="m13 2-8 12h6l-1 8 9-12h-7z"/>',
  drop:'<path d="M12 3c-3 4-6 7-6 12a6 6 0 1 0 12 0c0-5-3-8-6-12Z"/>',
  mass:'<path d="M7 8h10l4 12H3Zm2 0V6a3 3 0 1 1 6 0v2"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  wind:'<path d="M3 8h12c4 0 4-5 1-5M3 12h16c4 0 4 5 1 5M3 16h8c3 0 3 5 0 5"/>',
};
const icon=name=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+iconPaths[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(node=>node.innerHTML=icon(node.dataset.icon));
const allArtwork={...artworkFiles,...campaignArtwork};
for(const [name,source] of Object.entries(allArtwork)) {
  document.documentElement.style.setProperty('--asset-'+name,'url("'+source+'")');
}
const allParts=core=>core.flatMap(piece=>[piece,...(piece.sparks??[]),...piece.sides.filter(Boolean)]);
let canSave=true, readOnly=false, saveMessage='', persisted=null;
const storageWarning=()=>$('storage-status').textContent=saveMessage;
function load() {
  try {
    persisted=localStorage.getItem(SAVE_KEY);
    if(!persisted) return freshProgress();
    const raw=JSON.parse(persisted);
    const restored=normalizedProgress(raw);
    if(restored) {
      if(restored.core.length!==raw.core.length) saveMessage='Часть сборки не удалось восстановить.';
      return restored;
    }
  } catch(error) {
    if(error.name!=='SyntaxError') {
      canSave=false;saveMessage='Прогресс сохранится только до закрытия страницы.';
      return freshProgress();
    }
  }
  saveMessage='Сохранение не удалось прочитать. Начинаем с чистого верстака.';
  return freshProgress();
}
let state=load(), fresh=0, choice=null, developer=null;
let history=[], mode='', filter='all', shopKind='all', trayKind='all', notice='', noticeTimer=0, mapStop=0;
let dragging=null, placed=null, previewPort=null, fixedPreview=null, buildZoom=1;
const clone=data=>JSON.parse(JSON.stringify(data));
function save() {
  if(developer||!canSave||readOnly) return;
  try {
    if(localStorage.getItem(SAVE_KEY)!==persisted) {
      readOnly=true;
      saveMessage='Игра открыта в другой вкладке. Здесь сохранение приостановлено.';
    } else {
      persisted=JSON.stringify(state);
      localStorage.setItem(SAVE_KEY,persisted);
    }
  } catch {
    canSave=false;
    saveMessage='Прогресс сохранится только до закрытия страницы.';
  }
  storageWarning();
}
const idFor=()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+(++fresh)+'-'+Math.random().toString(36).slice(2,9);
const currency='<span class="coin" aria-hidden="true"><span class="coin-spin"><i></i><i></i><b></b></span></span>';
$('wallet-coin').innerHTML=currency;
const formatHeight=u=>formatDistance(distanceInMetres(u));
const costFor=upgradePrice;
const mountByKey=(core,key)=>{
  for(let index=0;index<core.length;index++) {
    const row=core[index];
    if(row.key===key) return {part:row,index,where:'core'};
    const side=row.sides.findIndex(part=>part?.key===key);
    if(side>=0) return {part:row.sides[side],index,where:'side',slot:side};
    const spark=row.sparks?.findIndex(part=>part.key===key)??-1;
    if(spark>=0) return {part:row.sparks[spark],index,where:'spark',slot:spark};
  }
  return null;
};
const currentLevel=id=>levelOf(id,state.levels);
function toast(message) {
  $('toast').textContent=message;
  $('toast').classList.add('show');
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>$('toast').classList.remove('show'),2350);
}
function report(message) { notice=message; toast(message); renderHint(); }
let audioCtx, musicDirector, audioStarted=false;
function syncAudio() {
  if(!audioStarted||!window.AudioContext) return;
  try {
    audioCtx??=new AudioContext();
    if(!document.hidden) audioCtx.resume().catch(()=>{});
    musicDirector??=createMusicDirector(audioCtx);
    const paused=document.hidden||attempt?.paused;
    const scene=mode==='finale'?'finale':attempt&&mode!=='result'?(attempt.elapsed<0?'countdown':'flight'):'workshop';
    musicDirector(paused?null:scene,state.audio.muted?0:state.audio.music);
  } catch {}
}
function reducedMotion() {
  return motionPreference.matches||state.audio.reducedMotion;
}

function effect(name,count) {
  if(state.audio.muted||!state.audio.sfx||document.hidden) return;
  try {
    audioCtx??=new AudioContext();
    audioCtx.resume().catch(()=>{});
    const t=audioCtx.currentTime;
    const oscillator=audioCtx.createOscillator(), gain=audioCtx.createGain();
    let length=.12, frequency=410, finish=150;
    if(name==='count') {
      frequency=count===3?329.63:count===2?392:523.25;
      finish=frequency*.985;length=.21;oscillator.type='triangle';
    }
    if(name==='launch'){frequency=86;finish=42;length=.65;oscillator.type='triangle';}
    if(name==='reward'){frequency=685;finish=1050;length=.3;}
    if(name==='detach'){frequency=220;finish=460;length=.24;}
    oscillator.frequency.setValueAtTime(frequency,t);
    oscillator.frequency.exponentialRampToValueAtTime(finish,t+length);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0001,.075*state.audio.sfx),t+.018);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    oscillator.connect(gain);gain.connect(audioCtx.destination);
    oscillator.start();oscillator.stop(t+length+.02);
  } catch {}
}
const partArt = {N03:'sport', C03:'fish', D01:'joint', U01:'module'};
const partTint = {
  F02:'hue-rotate(133deg)', F03:'hue-rotate(218deg) saturate(.77)',
  E02:'hue-rotate(205deg) saturate(1.2)', E03:'hue-rotate(40deg) brightness(1.1)',
  B02:'hue-rotate(227deg) saturate(.85)',
};
function partArtwork(id,level) {
  const newAsset=id.toLowerCase()+'-'+level;
  const tuned=level>1?tunedArt[id]?.[Math.min(5,level)-2]:null;
  return campaignArtwork[newAsset]?newAsset:tuned??partArt[id]??models[id].kind;
}
function art(id,level=1,flip=false) {
  const asset=partArtwork(id,level);
  const direction=flip?'scaleX(-1)':'none';
  const filter=level===1&&!campaignArtwork[asset]?partTint[id]??'none':'none';
  return '<span class="artwork" style="transform:'+direction+
    '"><span class="sprite" style="--sprite:var(--asset-'+asset+');filter:'+filter+'"></span></span>';
}
const visualHeight=id=>id==='F03'?156:shapes[models[id].kind][1];
function visualSize(id,level) {
  const size=shapes[models[id].kind];
  const [width,height]=artworkSize[partArtwork(id,level)]??size;
  const displayHeight=visualHeight(id);
  return [displayHeight*width/height,displayHeight];
}
const countParts=core=>core.reduce((n,p)=>n+sparkCount(p)+p.sides.filter(Boolean).length,0);
const verticalGap=7;
const sideGap=11;
const engineGap=8;
function sidePosition(p,w,h,side) {
  return {x:side?p.w/2+sideGap:-p.w/2-w-sideGap,y:p.y+(p.h-h)/2};
}
function geometry(core,levels=state.levels) {
  const total=core.reduce((n,p)=>n+visualHeight(p.id),0)+Math.max(0,core.length-1)*verticalGap;
  let y=-total/2, stage=0;
  const pieces=[], axis=[];
  core.forEach((p,index)=>{
    const cluster=[p,...(p.sparks??[])];
    const sizes=cluster.map(part=>visualSize(part.id,levelOf(part.id,levels)));
    const h=sizes[0][1];
    const span=sizes.reduce((width,[w])=>width+w,0)+(cluster.length-1)*engineGap;
    const main={id:p.id,key:p.key,anchor:p.key,index,side:null,x:-span/2,y,w:span,h,stage};
    axis.push(main);
    let x=main.x;
    cluster.forEach((engine,i)=>{
      const [w]=sizes[i];
      const beam=i===0&&cluster.length>1?span-w/2-sizes.at(-1)[0]/2+12:0;
      pieces.push({...main,w,x,key:engine.key,beam});
      x+=w+engineGap;
    });
    p.sides.forEach((instance,side)=>{
      if(!instance) return;
      const [w,height]=visualSize(instance.id,levelOf(instance.id,levels));
      const scale=Math.min(1,h/height);
      pieces.push({id:instance.id,key:instance.key,anchor:p.key,index,side,stage,...sidePosition(main,w*scale,height*scale,side),w:w*scale,h:height*scale});
    });
    if(models[p.id].kind==='joint') stage++;
    y+=h+verticalGap;
  });
  return {pieces,axis,total,width:2*pieces.reduce((bound,p)=>Math.max(bound,-p.x,p.x+p.w),0)};
}
function matching(core,id) {
  if(!id || countParts(core)>=campaign.limit) return [];
  const kind=models[id].kind, [w,h]=visualSize(id,currentLevel(id)), {axis}=geometry(core);
  if(sideKinds.includes(kind)) {
    return axis.flatMap((p,index)=>{
      if(!sideHost(models[p.id].kind)) return [];
      const scale=Math.min(1,p.h/h), sw=w*scale, sh=h*scale;
      return core[index].sides.flatMap((current,side)=>current?[]:[{index,side,...sidePosition(p,sw,sh,side),w:sw,h:sh,kind:'side'}]);
    });
  }
  const rows=id==='E01'?axis.flatMap((p,index)=>p.id===id&&sparkCount(core[index])<maxSparksInRow
    ? [{index,side:null,x:p.x+p.w+engineGap,y:p.y,w,h,kind:'spark'}]:[]):[];
  return rows.concat(Array.from({length:core.length+1},(_,index)=>{
    if(!adjacency(core[index-1]?.id,id)||!adjacency(id,core[index]?.id)) return null;
    const seam=index>0&&index<core.length;
    return {index,side:null,x:-w/2,y:!core.length?-h/2:seam?axis[index].y:!index?axis[0].y-h-verticalGap:axis.at(-1).y+axis.at(-1).h+verticalGap,w,h,kind:seam?'between':'whole'};
  }).filter(Boolean));
}
function pullPart(core,mount) {
  const {index,where,slot}=mount, row=core[index];
  if(where==='side') row.sides[slot]=null;
  else if(where==='spark') row.sparks.splice(slot,1);
  else if(sparkCount(row)>1) {
    const [main,...sparks]=row.sparks;
    core[index]={...main,sides:row.sides,sparks};
  } else core.splice(index,1);
}
function withoutMove() {
  const core=clone(state.core);
  const mount=choice?.move&&mountByKey(core,choice.move.key);
  if(mount) pullPart(core,mount);
  return core;
}
let ports=[];
function validMounts(core,id) {
  return matching(core,id).filter(port=>coreValid(mountedCore(core,port,id)));
}
function unavailablePart(id) {
  if(validMounts(state.core,id).length) return '';
  const kind=models[id].kind;
  const core=state.core;
  if(countParts(core)>=campaign.limit) return 'Лимит деталей';
  if(kind==='nose'&&core.some(p=>models[p.id].kind==='nose')) return 'Один обтекатель';
  if(id==='E01'&&core.some(p=>p.id===id&&sparkCount(p)===maxSparksInRow)) return '4 из 4 в ряду';
  if(allParts(core).some(p=>p.id===id)) return 'Уже стоит';
  return 'Нет крепления';
}
const trayCategories=[
  ['all','Все детали',null],['nose','Носы','N01'],['cabin','Кабины','C01'],['tank','Баки','F01'],
  ['engine','Моторы','E01'],['boost','Бустеры','B01'],['fin','Крылья','S01'],['hull','Корпуса','H01'],
  ['joint','Стыки','D01'],['module','Модули','U01'],
];
const trayCategoryArt=id=>id?'<span class="tray-category-art" aria-hidden="true">'+art(id)+'</span>':
  '<span class="tray-category-art" aria-hidden="true">'+icon('box')+'</span>';
const trayFilterToggle=$('tray-filters'), trayFilterGrid=$('tray-categories');
trayFilterGrid.innerHTML=trayCategories.map(([kind,label,id])=>
  '<button class="tray-filter clay clay-cream" data-tray-kind="'+kind+'" aria-pressed="false">'+
  trayCategoryArt(id)+'<span>'+label+'</span></button>').join('');
function showTrayFilters(open) {
  trayFilterToggle.setAttribute('aria-expanded',String(open));
}
function renderTrayFilters() {
  const [,label,id]=trayCategories.find(([kind])=>kind===trayKind);
  trayFilterToggle.innerHTML=trayCategoryArt(id)+'<span>'+label+'</span>'+icon('down');
  trayFilterToggle.setAttribute('aria-label','Категории деталей · '+label);
  for(const button of trayFilterGrid.children) button.setAttribute('aria-pressed',String(button.dataset.trayKind===trayKind));
}
function refreshTray() {
  const target=$('catalog'), over=target.scrollHeight-target.clientHeight;
  document.querySelector('[data-action="tray-back"]').disabled=target.scrollTop<2;
  document.querySelector('[data-action="tray-next"]').disabled=over-target.scrollTop<2;
}
function renderCatalog() {
  const target=$('catalog'), scroll=target.scrollTop;
  renderTrayFilters();
  const owned=catalog.filter(p=>state.levels[p.id]&&(trayKind==='all'||trayKind===p.kind));
  const suggested=!choice?tutorialStep().part:null;
  target.innerHTML=owned.map(p=>{
    const reason=unavailablePart(p.id), level=currentLevel(p.id);
    const active=choice?.id===p.id&&!choice.move;
    const guide=p.id===suggested&&!reason;
    return '<button class="part-card'+(active?' active':guide?' suggested':'')+'" data-part="'+p.id+
      '" title="'+(reason||p.description)+'" '+(reason?'disabled aria-label="'+p.name+' · '+reason+'"':'')+'>'+
      (level>1?'<span class="level">ур. '+level+'</span>':'')+
      '<span class="mini">'+art(p.id,level)+'</span><b>'+p.name+'</b>'+
      (guide?'<span class="guide-tray-arrow" aria-hidden="true">↓</span>':'')+
      (reason?'<span class="part-unavailable">'+reason+'</span>':'')+'</button>';
  }).join('')||'<p class="tray-empty">Пока пусто</p>';
  target.scrollTop=scroll;
  const card=target.querySelector('.suggested');
  if(card) {
    const visible=target.getBoundingClientRect(), selected=card.getBoundingClientRect();
    target.scrollTop+=Math.min(0,selected.top-visible.top)+Math.max(0,selected.bottom-visible.bottom);
  }
  refreshTray();
}
const previewKey='mount-preview';
function putPart(core,port,part) {
  if(port.kind==='spark') {
    const row=core[port.index];
    row.sparks??=[];
    row.sparks.push({id:part.id,key:part.key});
  } else if(port.side!=null) core[port.index].sides[port.side]={id:part.id,key:part.key};
  else core.splice(port.index,0,{...part,sides:part.sides??[null,null],sparks:part.sparks??[]});
}
function mountedCore(core,port,id) {
  const next=clone(core);
  putPart(next,port,{id,key:previewKey});
  return next;
}
const rectangle=p=>'left:'+p.x+'px;top:'+p.y+'px;width:'+p.w+'px;height:'+p.h+'px';
const pieceStyle=p=>rectangle(p)+';--engine-beam:'+(p.beam||0)+'px';
function rocketCouplers({axis,pieces},excluded) {
  const links=[];
  for(let i=1;i<axis.length;i++) {
    const upper=axis[i-1], lower=axis[i];
    if(upper.key===excluded||lower.key===excluded) continue;
    const w=Math.min(33,upper.w*.60,lower.w*.60);
    const top=upper.y+upper.h-Math.min(11,upper.h*.22);
    links.push({kind:'core',ends:[upper.key,lower.key],x:-w/2,y:top,w,h:lower.y+Math.min(11,lower.h*.22)-top});
  }
  for(const part of pieces) {
    if(part.side==null||part.key===excluded||part.anchor===excluded) continue;
    const host=axis[part.index];
    const hostInset=Math.min(21,host.w*.25), partInset=Math.min(19,part.w*.35);
    const w=hostInset+sideGap+partInset, h=clamp(part.h*.19,10,16);
    const x=part.side?part.x-sideGap-hostInset:part.x+part.w-partInset;
    links.push({kind:'side',ends:[host.key,part.key],x,y:part.y+part.h*.55-h/2,w,h});
  }
  return links;
}
const couplerMarkup=links=>links.map(link=>'<i aria-hidden="true" class="rocket-coupler '+link.kind+'" style="'+rectangle(link)+'"></i>').join('');
function previewLayout(core,port) {
  if(!port) return null;
  const proposed=geometry(mountedCore(core,port,choice.id));
  const key=previewKey;
  return {geometry:proposed,key,sprite:proposed.pieces.find(p=>p.key===key)};
}
function zonePosition(p) {
  return 'left:'+(p.x+p.w/2)+'px;top:'+(p.y+p.h/2)+'px;--slot-w:'+p.w+'px;--slot-h:'+p.h+'px';
}
function mountLabel(port) {
  if(!state.core.length) return 'На верстак';
  if(port.kind==='spark') return 'Рядом с двигателем';
  if(port.side!=null) return port.side?'Справа от бака':'Слева от бака';
  if(port.kind==='between') return 'Между деталями';
  return port.index?'Снизу':'Сверху';
}
function renderBuild() {
  const core=withoutMove(), base=geometry(core), area=$('build-area');
  ports=choice?validMounts(core,choice.id):[];
  // A single valid attachment can open its space immediately. At a junction
  // with several possible targets the position of each hitbox stays fixed.
  fixedPreview=ports.length===1?previewLayout(core,ports[0]):null;
  const maxHeight=base.total+(choice&&!sideKinds.includes(models[choice.id].kind)?visualHeight(choice.id)*2:0);
  const targetHeight=fixedPreview?.geometry.total??maxHeight;
  const plannedWidth=2*ports.reduce((bound,p)=>Math.max(bound,-p.x,p.x+p.w),0);
  const targetWidth=fixedPreview?.geometry.width??Math.max(base.width,plannedWidth);
  const scale=clamp(Math.min(1.33,(area.clientHeight-26)/Math.max(targetHeight,210),
    (area.clientWidth-18)/Math.max(targetWidth,1))*buildZoom,.045,2.4);
  $('assembly').style.transform='scale('+scale+')';
  $('assembly').style.setProperty('--min-target',(44/scale)+'px');
  const current=fixedPreview?.geometry??base;
  const markup=current.pieces.filter(p=>p.key!==fixedPreview?.key).map(p=>{
    const isNew=placed===p.key;
    const sparkle=isNew?'<span class="snap-stars" aria-hidden="true"><i></i><i></i><i></i></span>':'';
    return '<button class="piece'+(isNew?' placed':'')+'" data-piece="'+p.key+'" data-side="'+(p.side??'')+
      '" data-engine="'+(p.engine??'')+'" data-build-key="'+p.key+'" aria-label="'+models[p.id].name+'" aria-haspopup="dialog" style="'+pieceStyle(p)+'">'+art(p.id,currentLevel(p.id),p.side===0)+sparkle+'</button>';
  }).join('');
  $('assembly').innerHTML='<div id="construction-pieces">'+markup+'</div><div id="construction-joiners"></div>'+
    ports.map((port,index)=>{
      const sprite=fixedPreview?.sprite;
      const rect=sprite??(port.kind==='between'?{...port,y:port.y-10,h:20}:port);
      const classes='drop-zone '+(!sprite&&port.kind==='between'?'seam-zone':'shape-zone')+
        (index===0&&state.tutorial?' guide-port':'');
      const marker=index===0&&state.tutorial?'<span class="guide-port-arrow" aria-hidden="true">↓</span>':'';
      return '<button class="'+classes+'" data-port="'+index+'" aria-label="'+models[choice.id].name+' · '+mountLabel(port)+'" style="'+zonePosition(rect)+'">'+
        '<span class="drop-shaped">'+((sprite||port.kind!=='between')?art(choice.id,currentLevel(choice.id),port.side===0):'<span class="seam-guide"></span>')+'</span>'+marker+'</button>';
    }).join('')+'<div class="placement-ghost" id="placement-ghost" hidden></div>';
  placed=null;
  previewPort=null;
  updateJoiners(current,fixedPreview?.key);
}
function updateJoiners(layout,excluded) {
  $('construction-joiners').innerHTML=couplerMarkup(rocketCouplers(layout,excluded));
}
function highlightPort(index) {
  if(previewPort===index || !$('placement-ghost')) return;
  previewPort=index;
  const assembly=$('assembly'), ghost=$('placement-ghost');
  assembly.querySelectorAll('[data-port]').forEach((zone,i)=>zone.classList.toggle('near',i===index));
  const core=withoutMove();
  const proposal=index==null?null:fixedPreview??previewLayout(core,ports[index]);
  if(fixedPreview) return;
  const layout=proposal?.geometry??geometry(core);
  for(const p of layout.pieces) {
    const element=assembly.querySelector('[data-build-key="'+CSS.escape(p.key)+'"]');
    if(element) {
      element.style.left=p.x+'px';element.style.top=p.y+'px';
      element.style.setProperty('--engine-beam',(p.beam||0)+'px');
    }
  }
  updateJoiners(layout,proposal?.key);
  ghost.hidden=!proposal;
  if(proposal) {
    const p=proposal.sprite;
    ghost.style.cssText=rectangle(p);
    ghost.innerHTML=art(choice.id,currentLevel(choice.id),p.side===0);
  }
}
const metricConfig=[
  ['thrust','Тяга','bolt',9,'Насколько сильно ракета разгоняется'],
  ['fuel','Топливо','drop',37,'Как долго могут работать двигатели'],
  ['mass','Масса','mass',8,'Тяжёлую ракету сложнее разогнать'],
  ['stability','Устойчивость','target',1,'Насколько ровно летит ракета'],
  ['drag','Обтекаемость','wind',1,'Как легко ракета проходит воздух'],
];
const metricIcon=mark=>'<span class="metric-icon">'+icon(mark)+'</span>';
function score(metric,key,scale) {
  if(!metric.mass) return 0;
  if(key==='stability') return Math.round(metric.stability*100);
  if(key==='drag') return Math.round(100*(.32-metric.drag)/.32);
  return Math.round(100*(1-Math.exp(-metric[key]/scale)));
}
function tutorialStep() {
  if(!state.tutorial||readOnly) return {};
  const core=state.core;
  const hasEngine=stageGroups(core,state.levels)
    .some(stage=>stage.some(part=>part.kind==='tank')&&stage.some(part=>part.kind==='engine'));
  if(hasEngine) return {phase:'launch',text:'Ракета готова! Нажми «На старт!»'};
  const kindOrder=core.length?['cabin','tank','engine']:['nose'];
  const present=new Set(core.map(part=>models[part.id].kind));
  const suggested=kindOrder.filter(kind=>!present.has(kind))
    .map(kind=>startingBlueprint.find(id=>models[id].kind===kind))
    .find(id=>validMounts(core,id).length);
  if(!suggested) return {};
  if(trayKind!=='all'&&trayKind!==models[suggested].kind) {
    return {phase:'category',text:'Выбери «Все детали» в лотке'};
  }
  return {phase:'tray',part:suggested,text:'Возьми деталь «'+models[suggested].name+'»'};
}
function engineHint() {
  if(!state.core.length) return 'Поставь деталь на верстак.';
  if(!coreValid(state.core)) return 'Проверь, как соединены детали.';
  const group=stageGroups(state.core,state.levels);
  if(!group.flat().some(p=>p.kind==='tank')) return 'Поставь бак.';
  if(!group.some(parts=>parts.some(p=>p.kind==='tank')&&parts.some(p=>p.kind==='engine'))) return 'Поставь двигатель под баком.';
  return 'Нажми на деталь, чтобы улучшить её.';
}
function renderHint() {
  const step=choice&&ports.length?{phase:'attach',text:'Поставь деталь на светящееся место'}:tutorialStep();
  const text=notice||(choice&&!ports.length?'Здесь пока нет места для этой детали.':step.text??engineHint());
  const hint=$('hint');
  hint.dataset.phase=notice?'':step.phase??'';
  if($('hint-text').textContent!==text) $('hint-text').textContent=text;
  const picture=$('hint-picture');
  const mark=hint.dataset.phase==='tray'?'tray':hint.dataset.phase;
  if(picture.dataset.mark!==mark) {
    picture.dataset.mark=mark;
    picture.innerHTML=mark==='launch'?'<span class="clay-icon launch-icon"></span>':
      mark==='attach'?icon('center'):mark==='tray'||mark==='category'?icon('box'):'';
  }
  trayFilterToggle.classList.toggle('guided-category',mark==='category');
  trayFilterGrid.firstElementChild.classList.toggle('guided-category',mark==='category');
  $('launch').classList.toggle('guided-launch',!choice&&!notice&&step.phase==='launch');
}
function renderInfo() {
  $('launch').disabled=!state.core.length||!coreValid(state.core)||readOnly;
  $('coins').textContent=state.money;
  $('sound').setAttribute('aria-label',state.audio.muted?'Настройки · звук выключен':'Настройки');
  $('sound').classList.toggle('muted',state.audio.muted);
  $('undo').disabled=!history.length||readOnly;
  $('clear').disabled=!state.core.length||readOnly;
  $('workshop-meters').innerHTML=rocketMeters();
  const next=route[zoneAt(state.record)+1];
  const current=route[zoneAt(state.record)];
  $('mission').innerHTML='<button data-action="map">'+
    '<span class="mission-world" aria-hidden="true" style="--mission-world:var(--asset-'+(next??current).asset+')"></span>'+
    '<span class="mission-details"><span>Рекорд</span><b id="workshop-record">'+formatHeight(state.record)+'</b>'+
    '<span class="mission-next">'+(next?'Дальше · '+next.name:'Свободный полёт')+'</span></span></button>';
  $('skip-tutorial').hidden=!state.tutorial;
  $('developer-badge').hidden=!developer;
}
function rocketMeters() {
  const metrics=measure(stageGroups(state.core,state.levels).flat());
  return metricConfig.map(([key,label,mark,scale,tip])=>{
    const amount=score(metrics,key,scale);
    return '<div class="rocket-metric" data-metric="'+mark+'" title="'+tip+'">'+metricIcon(mark)+
      '<div class="rocket-metric-body"><div class="rocket-metric-label"><span>'+label+'</span><b>'+amount+'</b></div>'+
      '<div class="rocket-meter" role="meter" aria-label="'+label+'" aria-valuenow="'+amount+'" aria-valuemin="0" aria-valuemax="100">'+
      '<i style="width:'+amount+'%"></i></div></div></div>';
  }).join('');
}
function upgradeStats(model,level) {
  const values={
    engine:[['thrust','Тяга','bolt'],['flow','Расход','drop']],
    boost:[['thrust','Тяга','bolt'],['fuel','Топливо','drop']],
    tank:[['fuel','Топливо','drop']],
    nose:[['aero','Обтекаемость','wind']],
    cabin:[['mass','Масса','mass']],
    fin:[['stability','Устойчивость','target']],
    joint:[['impulse','Импульс','bolt']],
    hull:[['aero','Обтекаемость','wind'],['stability','Устойчивость','target']],
    module:model.effect.kick?[['kick','Подскок','bolt']]:model.effect.pulse?[['pulse','Импульс','bolt']]:
      model.effect.saving?[['saving','Экономия','drop']]:[['stability','Устойчивость','target']],
  };
  const current=partStats(model,level), next=partStats(model,Math.min(level+1,5));
  const short=(key,value)=>key==='saving'?Math.round(value*100)+'%':value.toLocaleString('ru-RU',{maximumFractionDigits:['mass','impulse','kick','pulse'].includes(key)?2:1});
  return values[model.kind].map(([key,label,mark])=>'<div class="upgrade-value" data-metric="'+mark+'">'+metricIcon(mark)+
    '<div><span class="metric-label">'+label+'</span><div class="metric-numbers"><b>'+short(key,current[key])+'</b>'+
    (level<5?'<span class="metric-arrow">→</span><strong>'+short(key,next[key])+'</strong>':'')+'</div></div></div>').join('');
}
function inspectPart(id,targetKey='',justImproved=false) {
  const model=models[id], level=state.levels[id];
  if(!model||!level) return;
  const cost=costFor(id,level);
  const bars=rocketMeters();
  const comparison='<div class="upgrade-comparison'+(justImproved?' upgraded-now':'')+(level===5?' maxed':'')+'">'+
    '<div class="upgrade-display current"><span class="mini">'+art(id,level)+'</span><b>Уровень '+level+'</b></div>'+
    (level===5?'':'<span class="upgrade-arrow" aria-hidden="true">➜</span><div class="upgrade-display future"><span class="mini">'+art(id,level+1)+'</span>'+
    '<b>Уровень '+(level+1)+'</b></div>')+'</div>';
  const short=cost-state.money;
  const purchase=level===5?'<button class="clay clay-cream upgrade-confirm" disabled>Максимальный уровень</button>':
    '<button class="clay clay-green upgrade-confirm" data-upgrade="'+id+'" '+(short>0||readOnly?'disabled title="Цена · '+cost+' монет"':'')+'>'+
    (short>0?'Не хватает '+short:'Улучшить модель · '+cost)+' '+currency+'</button>';
  modal(model.name,comparison+'<p class="part-purpose">'+model.description+'</p>'+'<div class="upgrade-metrics">'+upgradeStats(model,level)+'</div>'+
    '<section class="rocket-metrics" aria-labelledby="rocket-metrics-title"><h3 id="rocket-metrics-title">Вся ракета</h3>'+
    '<div class="rocket-metric-grid">'+bars+'</div></section><div class="upgrade-buy">'+purchase+
    '<small>Для всех таких деталей</small></div>','inspect');
  $('modal').dataset.inspectKey=targetKey;
  if(justImproved) ($('modal').querySelector('[data-upgrade]:not(:disabled)')??$('modal').querySelector('[data-action="close"]')).focus();
}
function render(){renderCatalog();renderBuild();renderInfo();renderHint();}
function commit(next) {
  if(readOnly||!coreValid(next)) return;
  history.push(clone(state.core));
  if(history.length>30) history.shift();
  state.core=next;
  notice='';
  choice=null;
  save();
  effect('click');
  render();
}
function choose(id,move=null) {
  if(readOnly||!state.levels[id]) return;
  const reason=!move&&unavailablePart(id);
  if(reason) {report(reason);return;}
  choice={id,move};
  notice='';
  renderCatalog();renderBuild();renderInfo();renderHint();
}
function place(port) {
  if(!port||!choice) return;
  const next=withoutMove(), {id,move}=choice;
  const mount=move&&mountByKey(state.core,move.key);
  const source=mount?.part;
  const part=source?(mount?.where==='core'&&sparkCount(source)===1?clone(source):{id,key:source.key}):{id,key:idFor()};
  putPart(next,port,part);
  if(!coreValid(next)||countParts(next)>campaign.limit) return report('Попробуй другую область.');
  placed=part.key;
  commit(next);
}
function removePart(key) {
  const next=clone(state.core), mount=mountByKey(next,key);
  if(!mount) return;
  pullPart(next,mount);
  const lowerDetached=!coreValid(next);
  if(lowerDetached) {
    if(next.length-mount.index>=4&&!confirm('Отцепить и нижнюю часть ракеты?')) {choice=null;render();return;}
    next.splice(mount.index);
  }
  commit(next);
  toast(lowerDetached?'Нижняя часть тоже отцепилась':'Деталь снята');
}
function modal(title,html,name) {
  mode=name;
  $('modal').dataset.view=name;
  $('modal').setAttribute('aria-labelledby','modal-title');
  $('modal-body').innerHTML=name==='result'||name==='finale'?html:'<div class="modal-head"><h2 id="modal-title">'+title+'</h2><button class="clay clay-cream" data-action="close" aria-label="Закрыть">'+icon('close')+'</button></div><div class="modal-content">'+html+'</div>';
  if(!$('modal').open) $('modal').showModal();
  $('modal').scrollTop=0;
}
function categoryOptions(selected) {
  return [['all','Все детали'],...Object.entries(kinds)].map(([id,name])=>
    '<option value="'+id+'" '+(selected===id?'selected':'')+'>'+name+'</option>').join('');
}
function shop(restore) {
  const scrolled=restore?$('modal').scrollTop:0;
  const group=p=>state.levels[p.id]?'owned':state.record<p.unlock?'locked':'buy';
  let html='<div class="shop-filters"><div class="shelf-tabs" role="group" aria-label="Полки лавки">'+
    [['all','Вся лавка'],['buy','Открытые'],['owned','Мои детали'],['locked','Закрытые']].map(([value,name])=>
      '<button class="clay '+(filter===value?'clay-green':'clay-cream')+'" data-filter="'+value+'" aria-pressed="'+(filter===value)+'">'+name+'</button>').join('')+
    '</div><div class="shop-tools"><select id="shop-category" aria-label="Категория в лавке">'+categoryOptions(shopKind)+'</select>'+
    '<strong class="shop-wallet">'+currency+' '+state.money+'</strong></div></div>';
  const list=catalog.filter(p=>(filter==='all'||group(p)===filter)&&(shopKind==='all'||p.kind===shopKind));
  if(!list.length) html+='<p class="shelf-empty">На этой полке пока пусто.</p>';
  else html+='<div class="shop-shelf">'+[...list].sort((a,b)=>['buy','owned','locked'].indexOf(group(a))-['buy','owned','locked'].indexOf(group(b))).map(p=>{
    const owned=state.levels[p.id], locked=state.record<p.unlock, short=state.money<p.price;
    const hidden=p.secret&&!owned;
    const label=owned?'К детали':hidden?'Секретная деталь':locked?'Рубеж · '+route[p.zone].name:short?'Не хватает '+(p.price-state.money)+' '+currency:'Взять за '+p.price+' '+currency;
    const attribute=owned?'data-show-part="'+p.id+'"':'data-buy="'+p.id+'"';
    const unavailable=!owned&&(locked||short||readOnly)?' disabled':'';
    const cost=costFor(p.id,owned);
    const canTune=owned&&!readOnly&&cost<=state.money;
    const upgradeLabel=canTune?'Улучшить':!Number.isFinite(cost)?'Максимальный уровень':
      readOnly?'Улучшить':'Не хватает '+(cost-state.money)+' '+currency;
    return '<article class="shop-card '+group(p)+'" data-model="'+p.id+'"><div class="shelf-art"><span class="mini '+(hidden?'mystery':'')+'">'+
      (hidden?'<b aria-hidden="true">?</b>':art(p.id,owned??1))+'</span></div><h3>'+(hidden?'Секрет':p.name)+'</h3>'+
      '<span class="part-category">'+kinds[p.kind]+(owned>1?' · ур. '+owned:'')+'</span><p>'+(hidden?secretClues[p.id]:p.description)+'</p>'+
      '<button class="clay '+(owned?'clay-cream':locked?'clay-lilac':'clay-green')+'" '+attribute+unavailable+'>'+label+'</button>'+
      (owned?'<button class="clay clay-cream" data-shop-inspect="'+p.id+'" '+(canTune?'':'disabled')+'>'+upgradeLabel+'</button>':'')+'</article>';
  }).join('')+'</div>';
  modal('<span class="clay-icon basket"></span> Лавка деталей',html,'shop');
  $('modal').scrollTop=scrolled;
}
function mapView() {
  const reached=zoneAt(state.record);
  const items=route.slice().reverse().map(stop=>{
    const i=stop.id;
    return '<li class="'+(i<=reached?'mapped':i===reached+1?'nearby':'distant')+'">'+
      '<button class="map-stop" data-stop="'+i+'" aria-pressed="'+(i===mapStop)+'">'+
      '<span class="map-orb" style="--planet:var(--asset-'+stop.asset+')" aria-hidden="true"></span>'+
      '<span><b>'+stop.name+'</b><small>'+formatHeight(stop.u)+'</small></span>'+
      (i===reached?'<span class="map-rider clay-icon launch-icon"></span>':i===reached+1?'<span class="map-next">Дальше</span>':'')+
      '</button></li>';
  }).join('');
  modal('<span class="clay-icon map"></span> Карта полётов',
    '<div class="campaign-map"><section id="stop-detail" class="stop-detail" aria-live="polite"></section>'+
    '<ol class="map-route" aria-label="Маршрут к Льдинии">'+items+'</ol></div>','map');
  selectStop(mapStop);
  $('modal').querySelector('[data-stop="'+mapStop+'"]')?.scrollIntoView({block:'center'});
}
function selectStop(index) {
  const stop=route[index];
  if(!stop) return;
  mapStop=index;
  $('modal').querySelectorAll('[data-stop]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.stop)===index)));
  const target=$('stop-detail');
  if(!target) return;
  const status=index===0?'Старт':state.record>=stop.u?'Достигнуто':'Впереди';
  target.innerHTML='<span class="clay-icon flag"></span><div><h3>'+stop.name+'</h3><p>'+stop.description+'</p></div><b>'+status+
    ' · Рекорд '+formatHeight(state.record)+'</b>';
}
function help() {
  modal('Как играть','<ul><li>Перетащи деталь из лотка в светящуюся область. Рядом с «Искрой» можно поставить ещё три таких двигателя.</li><li>Нажми на деталь ракеты, чтобы улучшить её. Чтобы снять деталь, оттащи её в сторону и отпусти.</li><li>Нажми «На старт!». На ручное включение ускорителей есть пять секунд.</li><li>За полёт получишь монеты. Потрать их на детали и улучшения.</li></ul><button class="secondary" data-action="tutorial">Включить подсказки</button>','help');
}
function developerPanel() {
  if(developer) modal('Режим разработчика',developerControls(state,developer.speed),'developer');
}
function enterDeveloper() {
  if(developer||attempt) return;
  developer={progress:state,history,readOnly,speed:1};
  state=clone(state);
  state.pendingResult=null;
  readOnly=false;
  history=[];choice=null;notice='';
  render();
  developerPanel();
}
function exitDeveloper() {
  if(!developer||attempt) return;
  ({progress:state,history,readOnly}=developer);
  developer=null;choice=null;notice='';
  closeModal();
  applyMotion();
  syncAudio();
  render();
}
function useDeveloperPreset(name) {
  if(!developer||!loadDeveloperPreset(state,name,idFor)) return;
  history=[];choice=null;notice='';trayKind='all';buildZoom=1;
  closeModal();
  render();
  toast(developerPresets[name].name);
}
function settings() {
  const sliders=[['music','Музыка'],['sfx','Эффекты']].map(([name,label])=>
    '<label class="volume-row">'+label+'<input type="range" min="0" max="1" step=".05" value="'+state.audio[name]+'" data-volume="'+name+'"></label>').join('');
  modal('Настройки','<p>'+(canSave?'Прогресс хранится в этом браузере.':'Прогресс сохранится только до закрытия страницы.')+
    '</p>'+sliders+'<div class="modal-actions"><button class="clay clay-cream" data-action="toggle-sound" aria-pressed="'+state.audio.muted+'">'+
    (state.audio.muted?'Включить звук':'Выключить звук')+'</button><button class="clay clay-cream" data-action="toggle-motion" aria-pressed="'+
    state.audio.reducedMotion+'">Спокойные эффекты</button><button class="clay clay-cream" data-action="tutorial">Подсказки</button>'+
    '<button class="clay clay-lilac" data-action="'+(developer?'dev-panel':'dev-enter')+'">Режим разработчика</button>'+
    '<button class="secondary" data-action="reset">Начать с нуля</button></div>','settings');
}
function closeModal() {
  if(mode==='result') return returnHome();
  if(mode==='finale') return finishFinale();
  const dialog=$('modal'), restorePart=mode==='inspect'?dialog.dataset.inspectKey:null;
  dialog.close();
  mode='';
  if(restorePart) $('assembly').querySelector('[data-build-key="'+CSS.escape(restorePart)+'"]')?.focus();
}
function launch() {
  if(!state.core.length||!coreValid(state.core)||attempt||readOnly) return;
  const core=clone(state.core);
  const levels={...state.levels};
  const sim=makeFlight(core,levels);
  attempt={id:idFor(),core,levels,sim,visuals:new FlightVisuals(),motor:startMotor(),elapsed:-campaign.countdown,accumulator:0,stamp:null,paused:false,count:campaign.countdown+1,
    falling:0,old:state.record,zone:0,wide:false};
  if($('modal').open) $('modal').close();
  mode='';$('flight').hidden=false;
  $('flight').dataset.paused='false';
  $('app').hidden=true;
  $('flight-message').textContent='';
  $('flight-message').dataset.message='';
  $('actions').innerHTML='';
  $('flight-camera').textContent='Общий план';
  $('flight-camera').setAttribute('aria-pressed','false');
  $('pause').setAttribute('aria-label','Пауза');
  $('pause').innerHTML=icon('pause');
  paintFlight();
  syncAudio();
  requestAnimationFrame(frame);
}
let attempt=null;
function startMotor() {
  if(!window.AudioContext||state.audio.muted||!state.audio.sfx) return null;
  try {
    audioCtx??=new AudioContext();
    audioCtx.resume().catch(()=>{});
    const buffer=audioCtx.createBuffer(1,audioCtx.sampleRate*2,audioCtx.sampleRate);
    const signal=buffer.getChannelData(0);
    let colored=0;
    for(let i=0;i<signal.length;i++) {
      const white=Math.random()*2-1;
      colored=.91*colored+white*.09;
      signal[i]=colored*.85+white*.15;
    }
    const source=audioCtx.createBufferSource(), tone=audioCtx.createBiquadFilter(), volume=audioCtx.createGain();
    source.buffer=buffer;source.loop=true;
    tone.type='lowpass';tone.frequency.value=270;
    volume.gain.value=0;
    source.connect(tone);tone.connect(volume);volume.connect(audioCtx.destination);
    source.start();
    return {source,tone,volume};
  } catch {return null;}
}
function updateMotor(a) {
  if(!a.motor) return;
  const {sim,motor}=a, now=audioCtx.currentTime;
  const active=!document.hidden&&!a.paused&&!sim.done;
  const engines=active?Array.from(sim.flare.values()).reduce((value,p)=>value+p,0):0;
  const loudness=state.audio.muted?0:state.audio.sfx;
  motor.volume.gain.setTargetAtTime(engines?Math.min(.52,.25+.085*engines)*loudness:0,now,engines?.08:.13);
  motor.tone.frequency.setTargetAtTime(270+Math.min(220,sim.v*46+engines*28),now,.12);
}
function stopMotor(a) {
  if(!a?.motor) return;
  const motor=a.motor, now=audioCtx.currentTime;
  a.motor=null;
  motor.volume.gain.setTargetAtTime(0,now,.095);
  motor.source.stop(now+.44);
  motor.source.onended=()=>{motor.source.disconnect();motor.tone.disconnect();motor.volume.disconnect();};
}
function createFlightRocket(a) {
  const layout=geometry(a.core,a.levels);
  const {pieces,total,width}=layout, links=rocketCouplers(layout), element=$('f-rocket');
  element.innerHTML=couplerMarkup(links)+pieces.map(p=>'<div class="piece" style="'+pieceStyle(p)+'">'+
    art(p.id,levelOf(p.id,a.levels),p.side===0)+(models[p.id].kind==='tank'?'<span hidden class="empty-tank" aria-label="Бак пуст">∅</span>':'')+'</div>').join('');
  return {total,width,dropCount:0,links:links.map((link,i)=>({...link,element:element.children[i]})),
    pieces:pieces.map((p,i)=>({...p,element:element.children[links.length+i]}))};
}
function paintCountdown({elapsed,paused}) {
  const overlay=$('countdown');
  const cue=paused?'pause':elapsed<0?String(Math.ceil(-elapsed)):elapsed<.5?'launch':'';
  if(overlay.dataset.cue===cue) return;
  const value=cue==='pause'?'Пауза':cue==='launch'?'Старт!':cue;
  overlay.dataset.cue=cue;
  overlay.hidden=!cue;
  const display=$('countdown-display');
  if(value) {
    const face=document.createElement('span');
    face.className='countdown-value';
    face.textContent=value;
    display.replaceChildren(face);
  } else display.replaceChildren();
  $('countdown-status').textContent=value;
}
function paintFlight(dt=0) {
  const {sim,elapsed,falling}=attempt;
  paintCountdown(attempt);
  const rocket=attempt.rocket??=createFlightRocket(attempt);
  const view=attempt.visuals.render(attempt,rocket,dt);
  $('f-rocket').style.transform='translate3d('+view.x+'px,'+view.y+'px,0) rotate('+view.angle+'rad) scale('+view.zoom+')';
  const liveParts=new Map(sim.groups.flat().map(part=>[part.key,part]));
  if(rocket.dropCount!==sim.drops.length) {
    rocket.dropCount=sim.drops.length;
    for(const link of rocket.links) link.element.hidden=link.ends.some(key=>!liveParts.has(key));
  }
  for(const part of rocket.pieces) {
    const dropped=sim.drops.find(d=>part.stage>d.next&&part.stage<=d.stage);
    const since=dropped?sim.t-dropped.time:0;
    part.element.hidden=!liveParts.has(part.key)&&(!dropped||since>2);
    if(part.element.hidden) continue;
    if(since) {
      part.element.style.transform='translate('+since*34+'px,'+(since*68+since*since*64)+'px) rotate('+since*23+'deg)';
      part.element.style.opacity=String(1-since/2);
    }
    const empty=part.element.querySelector('.empty-tank');
    if(empty) empty.hidden=(liveParts.get(part.key)?.fuel??0)>.001;
  }
  const speed=sim.v*campaign.timeScale;
  $('flight-speed').textContent=falling&&!sim.failed?'↓':Math.round(speed*1000).toLocaleString('ru-RU')+' м/с';
  const topSpeed=campaign.maxVelocity*campaign.timeScale;
  $('speed-needle').style.setProperty('--needle',(-114+228*Math.sqrt(clamp(speed/topSpeed,0,1)))+'deg');
  const level=campaign.thresholds.filter(n=>sim.u>=n).length;
  $('flight-zone').textContent=elapsed<0?'Космодром':falling&&!sim.failed?'Спуск':campaign.zones[level];
  $('altitude').textContent=formatHeight(sim.u*(1-view.descent));
  $('flight-record').textContent=attempt.old>0?(sim.u>attempt.old?'Новый рекорд!':'Рекорд '+formatHeight(attempt.old)):'';
  const tankDots=Array.from(sim.groups.flat()).filter(part=>part.kind==='tank'||part.kind==='boost')
    .map(part=>part.fuel>.01?'●':'○').join(' ');
  if($('tank-indicators').textContent!==tankDots) $('tank-indicators').textContent=tankDots;
  $('altitude-planet').style.setProperty('--hud-planet','var(--asset-'+route[level].asset+')');
  const next=campaign.thresholds[level];
  const floor=campaign.thresholds[level-1]??0;
  $('route-label').textContent=next?campaign.zones[level+1]:'Цель достигнута';
  $('route-planet').style.setProperty('--hud-planet','var(--asset-'+route[next?level+1:level].asset+')');
  $('route-progress').style.width=(next?clamp((sim.u-floor)/(next-floor),0,1)*100:100)+'%';
  const fuel=sim.initialFuel?Math.round(sum(sim.groups.flat(),'fuel')/sim.initialFuel*100):0;
  $('fuel').style.height=fuel+'%';$('fuel').classList.toggle('low',fuel<25);
  $('fuel-number').textContent=fuel+'%';
  if(level>attempt.zone) {
    attempt.zone=level;
    attempt.message=campaign.zones[level]+'!';
    attempt.flashZone=route[level].asset;
    if(!reducedMotion()) $('altitude-planet').animate(
      [{transform:'scale(.72) rotate(-13deg)'},{transform:'scale(1.13) rotate(4deg)',offset:.67},{transform:'scale(1)'}],
      {duration:480,easing:'ease-out'},
    );
    attempt.messageUntil=elapsed+1.7;
  }
  const message=falling?(sim.failed?'Добавим тяги?':falling>descentSeconds-.42?'Посадка!':'На парашюте'):elapsed<attempt.messageUntil?attempt.message:'';
  const landmark=message&&!falling?attempt.flashZone:null;
  const banner=$('flight-message');
  if(banner.dataset.message!==message) {
    banner.dataset.message=message;
    banner.classList.toggle('landmark-flash',Boolean(landmark));
    banner.innerHTML=(landmark?'<span class="banner-planet" aria-hidden="true" style="--hud-planet:var(--asset-'+landmark+')"></span>':'')+message;
  }
  const actions=(sim.pending?'detach':'')+(sim.boost?.wait>0?'boost':'')+(sim.pulse?.wait>0?'pulse':'');
  if(actions!==attempt.actions) {
    attempt.actions=actions;
    $('actions').innerHTML=(actions.includes('detach')?'<button class="primary clay clay-coral" data-flight="detach">Отделить ступень</button>':'')+
      (actions.includes('boost')?'<button class="primary clay clay-coral boost-window" data-flight="boost" aria-label="Включить ускорители"><span>Включить ускорители</span><b class="boost-count" aria-hidden="true">5 с</b></button>':'')+
      (actions.includes('pulse')?'<button class="primary clay clay-coral" data-flight="pulse">Дать импульс</button>':'');
  }
  if(sim.boost?.wait>0) {
    const control=$('actions').querySelector('[data-flight="boost"]');
    const remaining=sim.boost.wait/campaign.timeScale;
    control.style.setProperty('--boost-left',(remaining/campaign.boostSeconds*100)+'%');
    const count=Math.ceil(remaining-1e-8)+' с';
    const badge=control.querySelector('.boost-count');
    if(badge.textContent!==count) badge.textContent=count;
  }
}
function frame(timestamp) {
  if(!attempt||mode==='finale'||mode==='result') return;
  const a=attempt, realDt=a.stamp==null?0:Math.min(.25,(timestamp-a.stamp)/1000);
  const dt=Math.min(.40,realDt*(developer?.speed??1));
  a.stamp=timestamp;
  if(!a.paused && !document.hidden) {
    a.elapsed+=dt;
    const count=Math.ceil(-a.elapsed);
    if(count!==a.count&&count>=0) {
      a.count=count;
      if(count) effect('count',count);
      else {effect('launch');syncAudio();}
    }
    const flightTime=clamp(a.elapsed,0,dt);
    if(flightTime<dt) tickBoost(a.sim,(dt-flightTime)*campaign.timeScale);
    if(flightTime>0&&!a.sim.done) {
      a.accumulator+=flightTime*campaign.timeScale;
      while(a.accumulator>=campaign.dt&&!a.sim.done) {stepFlight(a.sim);a.accumulator-=campaign.dt;}
      if(!state.freeMode&&a.sim.u>=route.at(-1).u) {results();return;}
    } else if(a.sim.done) a.falling+=dt;
    if(a.falling>(a.sim.failed?1.3:descentSeconds)) {results();return;}
    paintFlight(Math.min(.075,realDt));
  }
  updateMotor(a);
  requestAnimationFrame(frame);
}
function pause() {
  if(!attempt||mode==='result') return;
  attempt.paused=!attempt.paused;
  $('flight').dataset.paused=String(attempt.paused);
  $('pause').innerHTML=icon(attempt.paused?'play':'pause');
  $('pause').setAttribute('aria-label',attempt.paused?'Продолжить':'Пауза');
  updateMotor(attempt);
  syncAudio();
  paintFlight();
}
function routeRecap(record) {
  const rank=zoneAt(record), next=route[rank+1], from=route[rank];
  const start=Math.min(Math.max(0,rank-2),route.length-5);
  const fraction=next?clamp((record-from.u)/(next.u-from.u),0,1):0;
  const position=(rank-start+fraction)/4;
  const prize=next&&catalog.find(p=>p.zone===next.id&&!state.levels[p.id]);
  const waypoints=route.slice(start,start+5).map(({asset,name,id})=>
    '<span class="recap-stop '+(id<=rank?'found':id===rank+1?'up-next':'')+'" title="'+name+'" role="img" aria-label="'+
    name+'" style="--recap-planet:var(--asset-'+asset+')"></span>').join('');
  return '<div class="recap-route" style="--recap-fill:'+position*100+'%"><div class="recap-track"><i></i></div><div class="recap-stops">'+waypoints+
    '</div></div><div class="recap-goal">'+(next?'<span>Дальше · '+next.name+'</span>':'<b>Свободный полёт</b>')+
    (prize?'<span class="recap-prize"><span class="mini">'+art(prize.id,1)+'</span>'+prize.name+'</span>':'')+'</div>';
}
let finaleTimer;
function startFinale(rocket) {
  const layout=geometry(rocket), {pieces,total,width}=layout;
  const zoom=Math.min(.63,168/Math.max(1,total),150/Math.max(1,width));
  const ship=couplerMarkup(rocketCouplers(layout))+pieces.map(p=>'<span class="piece" style="'+pieceStyle(p)+'">'+
    art(p.id,currentLevel(p.id),p.side===0)+'</span>').join('');
  const colors=['#ffd86b','#ff9fc6','#8eeddd','#b6cbff','#fff3bd'];
  const celebration=Array.from({length:34},(_,i)=>
    '<i style="--dx:'+(i*79%960-480)+'px;--dy:'+(-85-(i*41%220))+'px;--spin:'+(i*133%600-300)+'deg;'+
    '--spark:'+colors[i%colors.length]+';--delay:'+(i%7)*.075+'s"></i>').join('');
  modal('Льдиния','<section class="finale '+(reducedMotion()?'quiet':'')+'">'+
    '<div class="finale-space" aria-hidden="true"><div class="finale-ice"></div></div>'+
    '<div class="finale-land" aria-hidden="true"></div>'+
    '<div class="finale-aurora" aria-hidden="true"></div>'+
    '<div class="finale-wash" aria-hidden="true"></div>'+
    '<div class="finale-rocket" style="--rocket-half:'+(zoom*total/2)+'px" aria-hidden="true">'+
    '<div class="finale-ship" style="--landing-zoom:'+zoom+'">'+ship+'</div>'+
    '<span class="finale-chute"></span><span class="finale-touchdown"></span></div>'+
    '<div class="finale-confetti" aria-hidden="true">'+celebration+'</div>'+
    '<div class="finale-title"><h2 id="modal-title">Мы на Льдинии!</h2><p>Свободный полёт открыт</p></div>'+
    '<div class="finale-prize"><span class="mini">'+art('E09',1)+'</span><strong>Сердце Льдинии</strong></div>'+
    '<button autofocus class="clay clay-cream finale-skip" data-action="skip-finale">К итогам</button></section>','finale');
  syncAudio();
  finaleTimer=setTimeout(finishFinale,18000);
}
function finishFinale() {
  clearTimeout(finaleTimer);
  if(mode==='finale'&&state.pendingResult) showResult(state.pendingResult);
}
function results() {
  const {sim,id,core}=attempt;
  stopMotor(attempt);
  const parts=stageGroups(core,attempt.levels).flat();
  const asymmetry=Math.abs(parts.reduce((moment,part)=>moment+part.mass*part.side,0))>.01;
  const result=settleFlight(state,{id,distance:sim.u,failed:sim.failed,mass:measure(parts).mass,asymmetry,
    boosters:parts.some(part=>part.kind==='boost'),drops:sim.drops.length});
  save();
  $('actions').innerHTML='';
  if(result.firstFinale) startFinale(core);
  else showResult(result);
}
function recapAltitude(distance,previousDistance) {
  const hasPrevious=previousDistance!=null;
  const low=Math.min(previousDistance??0,distance), high=Math.max(previousDistance??0,distance);
  let bottom=route[Math.max(0,zoneAt(low)-1)].u;
  let top=route[zoneAt(high)+1]?.u??high+route.at(-1).u-route.at(-2).u;
  const difference=high-low;
  if(hasPrevious&&difference>=.05&&difference<(top-bottom)*.12) {
    const margin=Math.max(.35,difference*1.5);
    bottom=Math.max(bottom,low-margin);
    top=Math.min(top,high+margin);
  }
  const position=value=>100*(value-bottom)/(top-bottom)+'%';
  const gain=hasPrevious?distanceInMetres(distance)-distanceInMetres(previousDistance):0;
  const marker=(name,label,value)=>'<div class="altitude-mark '+name+'" style="--altitude:'+position(value)+'">'+
    '<div class="altitude-tag"><span>'+label+'</span><strong>'+formatHeight(value)+'</strong></div></div>';
  return '<div class="recap-altitude" role="group" aria-label="Высота полёта" style="--altitude:'+position(distance)+
    ';--altitude-from:'+position(low)+'"><div class="altitude-scale">'+
    '<div class="altitude-track" aria-hidden="true"><i></i></div>'+
    (hasPrevious?marker('past','Было',previousDistance):'')+marker('current','Сейчас',distance)+'</div>'+
    (gain>=1?'<span class="altitude-gain">↑ Выше на '+formatDistance(gain)+'</span>':'')+'</div>';
}
function showResult(result) {
  const {distance,before,previousDistance,coins,failed,firstFinale,opened,granted}=result;
  const record=distance-before>=.05&&!failed;
  const title=firstFinale?'Льдиния открыта!':failed?'Ещё попытка!':record?'Новый рекорд!':'Хороший полёт!';
  const confetti=record?'<div class="recap-confetti" aria-hidden="true">'+Array.from({length:13},(_,i)=>
    '<i style="--piece:'+i+';left:'+(7+i*16%87)+'%;top:'+(20+i*11%69)+'%"></i>').join('')+'</div>':'';
  const gifts=[...granted,...opened];
  const present=gifts.length?'<div class="recap-unlocks"><b>'+(granted.length?'Новые детали и награды':'Открыто в лавке')+
    '</b><div class="recap-parts">'+gifts.slice(0,5).map(id=>'<span class="mini" title="'+models[id].name+
      '" aria-label="'+models[id].name+'">'+art(id,1)+'</span>').join('')+
    (gifts.length>5?'<span>+'+(gifts.length-5)+'</span>':'')+'</div></div>':'';
  const breakdown=[['Полёт',result.base],['Рекорд',result.recordBonus],['Рубежи',result.milestoneBonus],['Льдиния',result.finaleBonus]]
    .filter(([,amount])=>amount).map(([label,amount])=>'<span>'+label+' <b>+'+amount+'</b></span>').join('');
  const summary='<section class="recap '+(record?'record-recap':'ordinary-recap')+'"><div class="recap-sky">'+confetti+
    '<div class="recap-heading"><h2 id="modal-title">'+title+'</h2><div class="recap-award" aria-hidden="true"></div></div>'+
    recapAltitude(distance,previousDistance)+'</div>'+
    '<div class="recap-score"><div><span>Рекорд</span><strong>'+formatHeight(state.record)+'</strong></div>'+
    '<div><span>Награда</span><strong>+'+coins+' '+currency+'</strong></div></div><div class="recap-breakdown">'+breakdown+'</div>'+
    '<div class="recap-journey">'+routeRecap(state.record)+'</div>'+present+
    '<div class="recap-actions"><button class="primary clay clay-coral recap-return" data-action="return">В мастерскую</button></div></section>';
  modal(title,summary,'result');
  syncAudio();
  effect('reward');
}
function returnHome() {
  if($('modal').open) $('modal').close();
  stopMotor(attempt);
  attempt?.visuals.release();
  attempt=null;mode='';notice='';
  $('flight').hidden=true;$('app').hidden=false;
  if(state.pendingResult&&!readOnly){state.pendingResult=null;save();}
  syncAudio();
  render();
}
document.addEventListener('click',event=>{
  if(suppressClick) return;
  if(!audioStarted&&event.isTrusted) {audioStarted=true;syncAudio();}
  if(!event.target.closest('.tool-tray')) showTrayFilters(false);
  const button=event.target.closest('button');
  if(!button||button.disabled) return;
  if(event.isTrusted&&event.pointerType==='touch'&&lastTouchTap?.button===button) {
    if(lastTouchTap.sent) return;
    lastTouchTap.received=true;
  }
  const {action,part,piece,port,upgrade,buy,flight,stop,showPart,shopInspect,devPreset,trayKind:nextKind,filter:nextFilter}=button.dataset;
  if(devPreset) {useDeveloperPreset(devPreset);return;}
  if(stop!=null) {selectStop(Number(stop));return;}
  if(shopInspect) {inspectPart(shopInspect);return;}
  if(showPart) {
    trayKind='all';closeModal();choose(showPart);
    $('catalog').querySelector('[data-part="'+showPart+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    return;
  }
  if(nextFilter) {filter=nextFilter;shop(false);return;}
  if(nextKind) {
    const wasOpen=trayFilterToggle.getAttribute('aria-expanded')==='true';
    trayKind=nextKind;
    showTrayFilters(false);
    $('catalog').scrollTop=0;
    renderCatalog();renderHint();
    if(wasOpen) trayFilterToggle.focus({preventScroll:true});
    return;
  }
  if(part) {choose(part);if(event.detail===0) $('assembly').querySelector('[data-port]')?.focus();return;}
  if(piece) {
    if(choice) {choice=null;notice='';render();}
    const mounted=mountByKey(state.core,piece)?.part;
    if(mounted) inspectPart(mounted.id,piece);
    return;
  }
  if(port!=null) {place(ports[Number(port)]);if(event.detail===0) $('catalog').querySelector('button:not(:disabled)')?.focus();return;}
  if(upgrade) {
    if(event.detail>1) return;
    if(!readOnly&&upgradeOwnedPart(state,upgrade)) {
      save();render();effect('reward');inspectPart(upgrade,$('modal').dataset.inspectKey,true);
    }
    return;
  }
  if(buy) {
    if(!readOnly&&buyPart(state,buy)) {
      save();renderCatalog();renderInfo();shop(true);effect('reward');toast(models[buy].name+' теперь в лотке');
    }
    return;
  }
  if(flight&&attempt&&!attempt.paused) {
    if(activate(attempt.sim,flight)) {
      attempt.flashZone=null;attempt.message=attempt.sim.bonus.at(-1);attempt.messageUntil=attempt.elapsed+2;effect('detach');
    }
    return;
  }
  switch(action) {
    case 'home': closeModal(); break;
    case 'shop':filter='all';shopKind='all';shop();break;
    case 'map':mapStop=campaign.thresholds.filter(value=>value<=state.record).length;mapView();break;
    case 'tray-filters':showTrayFilters(trayFilterToggle.getAttribute('aria-expanded')!=='true');break;
    case 'tray-back':case 'tray-next': {
      const tray=$('catalog'), direction=action==='tray-next'?1:-1;
      tray.scrollBy({top:direction*Math.max(95,tray.clientHeight-32),behavior:reducedMotion()?'instant':'smooth'});
      break;
    }
    case 'sound':settings();break;
    case 'dev-enter':enterDeveloper();break;
    case 'dev-panel':developerPanel();break;
    case 'dev-exit':exitDeveloper();break;
    case 'dev-coins':if(developer){state.money+=10000;renderInfo();toast('Добавлено 10 000 монет');}break;
    case 'dev-unlock':if(developer){
      for(const model of catalog) state.levels[model.id]??=1;
      render();toast('Все 50 деталей в лотке');
    }break;
    case 'dev-levels':if(developer){
      for(const part of allParts(state.core)) state.levels[part.id]=5;
      render();toast('Вся сборка на пятом уровне');
    }break;
    case 'dev-reset':if(developer){
      state=freshProgress();history=[];choice=null;notice='';trayKind='all';buildZoom=1;
      applyMotion();syncAudio();render();developerPanel();
    }break;
    case 'dev-finale':if(developer){
      useDeveloperPreset('finale');
      state.freeMode=false;state.record=route.at(-2).u;delete state.levels.E09;
      launch();
    }break;
    case 'toggle-sound':if(!readOnly){state.audio.muted=!state.audio.muted;save();syncAudio();renderInfo();settings();}break;
    case 'toggle-motion':if(!readOnly){state.audio.reducedMotion=!state.audio.reducedMotion;save();applyMotion();settings();}break;
    case 'zoom-in':buildZoom=Math.min(1.65,buildZoom*1.16);renderBuild();break;
    case 'zoom-out':buildZoom=Math.max(.60,buildZoom/1.16);renderBuild();break;
    case 'center':buildZoom=1;renderBuild();break;
    case 'help':help();break;
    case 'tutorial':if(!readOnly){state.tutorial=true;trayKind='all';save();closeModal();render();}break;
    case 'skip-tutorial':if(!readOnly){state.tutorial=false;save();render();}break;
    case 'close':closeModal();break;
    case 'reset':if(!readOnly&&confirm('Начать с нуля?')&&confirm('Стереть сборку, монеты и рекорд?')) {
      state=freshProgress();choice=null;history=[];notice='';save();applyMotion();closeModal();syncAudio();render();
    } break;
    case 'clear':if(!readOnly&&confirm('Освободить весь верстак?')) commit([]);break;
    case 'undo':if(!readOnly&&history.length){state.core=history.pop();choice=null;notice='';save();render();}break;
    case 'skip-finale':finishFinale();break;
    case 'launch':launch();break;
    case 'pause':pause();break;
    case 'flight-camera':if(attempt&&mode!=='result') {
      attempt.wide=!attempt.wide;
      button.setAttribute('aria-pressed',String(attempt.wide));
      button.textContent=attempt.wide?'Крупный план':'Общий план';
      paintFlight();
    } break;
    case 'return':returnHome();break;
  }
});
$('modal').addEventListener('cancel',event=>{event.preventDefault();closeModal();});
document.addEventListener('keydown',event=>{
  if($('modal').open||event.defaultPrevented) return;
  const piece=event.target.closest('[data-piece]');
  if(event.key==='Delete'&&piece&&!attempt&&!dragging) {
    event.preventDefault();
    removePart(piece.dataset.piece);
    $('undo').focus();
    return;
  }
  if(event.key!=='Escape') return;
  if(attempt) pause();
  else if(trayFilterToggle.getAttribute('aria-expanded')==='true') {
    showTrayFilters(false);
    trayFilterToggle.focus({preventScroll:true});
  }
  else if(dragging?.carrier) finishPointer({pointerId:dragging.pointer},true);
  else if(choice) {choice=null;notice='';render();}
});
function hitRegion(x,y) {
  const nodes=[...$('assembly').querySelectorAll('[data-port]')];
  let nearest=null;
  for(const node of nodes) {
    const rect=node.getBoundingClientRect();
    const cx=(rect.left+rect.right)/2, cy=(rect.top+rect.bottom)/2;
    const dx=Math.abs(x-cx),dy=Math.abs(y-cy);
    const halfWidth=rect.width/2+7,halfHeight=rect.height/2+7;
    if(dx>halfWidth||dy>halfHeight) continue;
    const distance=Math.hypot(dx/halfWidth,dy/halfHeight);
    const index=Number(node.dataset.port);
    if(!nearest||distance<nearest.distance) nearest={index,distance};
  }
  return nearest?.index??null;
}
let suppressClick=false, touchTap=null, lastTouchTap=null;
function dragArt(x,y) {
  if(!dragging.carrier) return;
  dragging.carrier.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
}
function outsideAssembly(drag,x,y) {
  if(!drag.bounds) return false;
  const {left,right,top,bottom}=drag.bounds;
  const margin=28;
  return x<left-margin||x>right+margin||y<top-margin||y>bottom+margin;
}
document.addEventListener('pointerdown',event=>{
  if(event.pointerType==='touch'&&event.isPrimary) {
    const button=event.target.closest('button');
    touchTap=button?{button,pointer:event.pointerId,x:event.clientX,y:event.clientY}:null;
  }
  const source=event.target.closest('[data-part],[data-piece]');
  if(readOnly||!source || source.disabled || event.button!==0 || !event.isPrimary || attempt) return;
  const {part,piece}=source.dataset;
  const mounted=piece&&mountByKey(state.core,piece)?.part;
  const id=part??mounted?.id;
  if(!id) return;
  dragging={pointer:event.pointerId,x:event.clientX,y:event.clientY,id,
    move:mounted?{key:mounted.key}:null,panTray:Boolean(part)&&event.pointerType==='touch',
    carrier:null,origin:mounted?source.getBoundingClientRect():null};
});
document.addEventListener('pointermove',event=>{
  if(dragging?.pointer!==event.pointerId) return;
  const {clientX:x,clientY:y}=event;
  if(!dragging.carrier) {
    const dx=x-dragging.x, dy=y-dragging.y;
    if(Math.hypot(dx,dy)<7||(dragging.panTray&&Math.abs(dx)<Math.abs(dy))) return;
    $('app').setPointerCapture(event.pointerId);
    choose(dragging.id,dragging.move);
    const level=currentLevel(dragging.id), [w,h]=visualSize(dragging.id,level);
    const badge=document.createElement('span');
    badge.className='drag-carrier';badge.style.width=w*.77+'px';badge.style.height=h*.77+'px';
    badge.innerHTML=art(dragging.id,level);
    if(dragging.move) {
      const bounds={left:dragging.origin.left,right:dragging.origin.right,top:dragging.origin.top,bottom:dragging.origin.bottom};
      for(const node of $('assembly').querySelectorAll('[data-piece],[data-port]')) {
        const rect=node.getBoundingClientRect();
        bounds.left=Math.min(bounds.left,rect.left);bounds.right=Math.max(bounds.right,rect.right);
        bounds.top=Math.min(bounds.top,rect.top);bounds.bottom=Math.max(bounds.bottom,rect.bottom);
      }
      dragging.bounds=bounds;
      badge.insertAdjacentHTML('beforeend','<span class="detach-hint" aria-hidden="true">Отпусти, чтобы снять</span>');
    }
    document.body.append(badge);
    dragging.carrier=badge;
  }
  dragArt(x,y);
  const target=hitRegion(x,y);
  dragging.carrier.classList.toggle('snapping',target!=null);
  dragging.carrier.classList.toggle('detaching',target==null&&outsideAssembly(dragging,x,y));
  highlightPort(target);
  event.preventDefault();
},{passive:false});
function finishPointer(event,cancelled) {
  if(dragging?.pointer!==event.pointerId) return;
  const drag=dragging, {carrier}=drag;
  dragging=null;
  if(!carrier) return;
  carrier.remove();
  suppressClick=true;
  setTimeout(()=>{suppressClick=false;},0);
  const target=cancelled?null:hitRegion(event.clientX,event.clientY);
  if(target!=null) place(ports[target]);
  else if(!cancelled&&outsideAssembly(drag,event.clientX,event.clientY)) removePart(drag.move.key);
  else {
    choice=null;render();
    if(!cancelled&&!drag.move) report('Отпусти деталь над светящейся областью.');
  }
}
document.addEventListener('pointerup',event=>{
  const wasDrag=Boolean(dragging?.carrier);
  finishPointer(event,false);
  const tap=touchTap;
  if(tap?.pointer!==event.pointerId) return;
  touchTap=null;
  if(wasDrag||Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>8||event.target.closest('button')!==tap.button) return;
  // Some touch browsers suppress a native click immediately after a captured drag.
  lastTouchTap=tap;
  setTimeout(()=>{
    if(lastTouchTap!==tap||tap.received||!tap.button.isConnected) return;
    tap.sent=true;
    tap.button.click();
  },65);
});
document.addEventListener('pointercancel',event=>{
  if(touchTap?.pointer===event.pointerId) touchTap=null;
  finishPointer(event,true);
});
$('app').addEventListener('lostpointercapture',event=>finishPointer(event,true));
$('assembly').addEventListener('pointerover',event=>{
  if(dragging?.carrier) return;
  const zone=event.target.closest('[data-port]');
  highlightPort(zone?Number(zone.dataset.port):null);
});
$('assembly').addEventListener('focusin',event=>{
  const zone=event.target.closest('[data-port]');
  highlightPort(zone?Number(zone.dataset.port):null);
});
$('build-area').addEventListener('pointerleave',()=>{if(!dragging?.carrier) highlightPort(null);});
new ResizeObserver(()=>{if(!attempt&&!dragging?.carrier) renderBuild();}).observe($('build-area'));
new ResizeObserver(refreshTray).observe($('catalog'));
$('catalog').addEventListener('scroll',refreshTray,{passive:true});
document.addEventListener('visibilitychange',()=>{
  if(attempt) {
    attempt.stamp=null;
    updateMotor(attempt);
  }
  syncAudio();
});
document.addEventListener('input',event=>{
  const volume=event.target.dataset.volume;
  if(!readOnly&&volume) {state.audio[volume]=Number(event.target.value);syncAudio();}
});
document.addEventListener('change',event=>{
  if(developer&&event.target.id==='dev-speed') developer.speed=Number(event.target.value);
  if(developer&&event.target.id==='dev-zone') {
    const stop=route[Number(event.target.value)];
    if(stop) {
      state.record=stop.u;state.freeMode=stop===route.at(-1);
      if(state.freeMode) state.levels.E09??=1;
      renderInfo();
    }
  }
  if(event.target.id==='shop-category') {
    shopKind=event.target.value;shop(false);$('shop-category').focus();
  }
  if(event.target.dataset.volume) save();
});
$('build-area').addEventListener('wheel',event=>{
  if(attempt||dragging?.carrier) return;
  event.preventDefault();
  buildZoom=clamp(buildZoom*(event.deltaY<0?1.10:1/1.10),.60,1.65);
  renderBuild();
},{passive:false});
function applyMotion() {
  document.body.classList.toggle('reduced-motion',reducedMotion());
}
function boot() {
  applyMotion();
  storageWarning();
  render();
  if(state.pendingResult) showResult(state.pendingResult);
  else if(new URLSearchParams(location.search).get('dev')==='1') enterDeveloper();
}
if(canSave&&navigator.locks) {
  navigator.locks.request(SAVE_KEY,{ifAvailable:true},lock=>{
    state=load();
    if(!lock) {
      readOnly=true;
      saveMessage='Игра уже открыта в другой вкладке. Здесь можно только посмотреть.';
      boot();
      return;
    }
    boot();
    return new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}));
  }).catch(boot);
} else {
  boot();
  window.addEventListener('storage',event=>{
    if(event.key!==SAVE_KEY) return;
    if(developer) {developer.readOnly=true;return;}
    readOnly=true;
    saveMessage='Игра открыта в другой вкладке. Здесь сохранение приостановлено.';
    storageWarning();
    renderInfo();
  });
}
window.addEventListener('pageshow',event=>{if(event.persisted) location.reload();});
