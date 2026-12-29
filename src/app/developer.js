'use strict';

const developerPresets={
  starter:{name:'Стартовая ракета',core:['N01','C01','F01','E01']},
  cluster:{name:'Четыре «Искры»',core:['N01','C01','F02','E01'],sparks:4,sides:{2:['B01','B01']}},
  uneven:{name:'Асимметричная ракета',core:['N02','C02','F03','E03'],sides:{2:['B02']}},
  stages:{name:'Три ступени',core:['N01','C01','F04','E04','D01','F05','E05','D01','F06','E06'],
    sides:{2:['B03','B03'],5:['B03','B03'],8:['B04','U04']},levels:{E04:2,E05:2,E06:2}},
  failure:{name:'Запуск без двигателя',core:['N01','C01','F01']},
  finale:{name:'Экспедиция к Льдинии',core:['N01','C01','F07','E07','D02','F08','E08'],
    levels:{E07:3,F08:2,E08:2}},
};

function loadDeveloperPreset(state,name,nextId) {
  const preset=developerPresets[name];
  if(!preset) return false;
  const makePart=id=>({id,key:nextId()});
  state.core=preset.core.map((id,index)=>({
    ...makePart(id),
    sides:[0,1].map(side=>preset.sides?.[index]?.[side]?makePart(preset.sides[index][side]):null),
    sparks:Array.from({length:id==='E01'?(preset.sparks??1)-1:0},()=>makePart('E01')),
  }));
  state.tuned={};
  for(const part of state.core.flatMap(part=>[part,...part.sides.filter(Boolean),...part.sparks])) {
    state.levels[part.id]=1;
    const level=preset.levels?.[part.id];
    if(level) state.tuned[part.key]={id:part.id,level};
  }
  state.tutorial=false;
  state.pendingResult=null;
  return true;
}

function developerControls(state,speed) {
  const presets=Object.entries(developerPresets).map(([id,preset])=>
    '<button class="clay clay-cream" data-dev-preset="'+id+'">'+preset.name+'</button>').join('');
  const stops=route.map(stop=>'<option value="'+stop.id+'" '+(stop.id===zoneAt(state.record)?'selected':'')+'>'+stop.name+'</option>').join('');
  const tempos=[1,3,8].map(n=>'<option value="'+n+'" '+(n===speed?'selected':'')+'>'+n+'×</option>').join('');
  return '<p>Песочница. Изменения здесь не попадут в кампанию.</p>'+
    '<div class="dev-options"><label>Рубеж<select id="dev-zone">'+stops+'</select></label>'+
    '<label>Темп полёта<select id="dev-speed">'+tempos+'</select></label></div>'+
    '<div class="dev-actions"><button class="clay clay-green" data-action="dev-unlock">Получить все 50 деталей</button>'+
    '<button class="clay clay-green" data-action="dev-coins">+10 000 монет</button>'+
    '<button class="clay clay-cream" data-action="dev-levels">Уровень 5 для всей сборки</button>'+
    '<button class="clay clay-cream" data-action="dev-reset">Чистая песочница</button></div>'+
    '<h3>Готовые сборки</h3><div class="dev-actions">'+presets+'</div>'+
    '<div class="dev-actions dev-footer"><button class="clay clay-coral" data-action="dev-finale">Запустить первый финал</button>'+
    '<button class="clay clay-blue" data-action="dev-exit">Вернуться в кампанию</button></div>';
}
