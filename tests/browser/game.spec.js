const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {test,expect}=require('@playwright/test');
const {SAVE_KEY,freshProgress,settleFlight}=require('../../src/game/progress');
const {build}=require('../../scripts/balance');

const starter=['N01','C01','F01','E01'];
async function seed(page,progress) {
  await page.addInitScript(({key,progress})=>{
    if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(progress));
  },{key:SAVE_KEY,progress});
}
const browserSave=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),SAVE_KEY);
const action=(page,name)=>page.locator('button[data-action="'+name+'"]').filter({visible:true}).last();

test('assemble a rocket and complete a real starter flight',async({page})=>{
  test.setTimeout(55_000);
  await page.setViewportSize({width:1024,height:768});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{
    const url=new URL(response.url());
    if(response.status()>=400&&url.pathname!=='/favicon.ico') errors.push(url.pathname);
  });
  await page.goto('/');
  await expect(page.locator('#coins')).toHaveText('0');
  await expect(action(page,'launch')).toBeDisabled();
  for(const id of starter) {
    await page.locator('#catalog [data-part="'+id+'"]').click();
    await page.locator('#assembly [data-port]').first().click();
  }
  await expect(page.locator('#assembly [data-piece]')).toHaveCount(4);
  await expect(page.locator('#workshop-meters').getByRole('meter')).toHaveCount(5);
  await action(page,'launch').click();
  await expect(page.getByRole('region',{name:'Полёт'})).toBeVisible();
  await expect(action(page,'return')).toBeVisible({timeout:32_000});
  await expect(page.getByRole('heading',{name:'Новый рекорд!'})).toBeVisible();
  await expect(page.locator('.altitude-mark.current .altitude-tag')).toBeVisible();
  await expect(page.locator('.altitude-mark.past')).toHaveCount(0);
  expect((await browserSave(page)).money).toBe(40);
  await page.reload();
  await expect(action(page,'return')).toBeVisible();
  await action(page,'return').click();
  await expect(page.locator('#coins')).toHaveText('40');
  await expect(page.locator('#workshop-record')).not.toHaveText('0 м');
  await action(page,'shop').click();
  await expect(page.locator('[data-buy="F02"]')).toContainText('Не хватает 30');
  await page.locator('#shop-category').selectOption('tank');
  await expect(page.locator('.shop-card')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('the vertical recap compares the last two flights independently of the record',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const progress=freshProgress();
  progress.record=13;
  const outcome={failed:false,mass:6,boosters:false,drops:0};
  settleFlight(progress,{...outcome,id:'previous',distance:6});
  progress.pendingResult=null;
  settleFlight(progress,{...outcome,id:'current',distance:6.1});
  await seed(page,progress);
  await page.goto('/');
  const scale=page.getByRole('group',{name:'Высота полёта'});
  const current=scale.locator('.current .altitude-tag'), past=scale.locator('.past .altitude-tag');
  await expect(scale).toBeVisible();
  await expect(current).toContainText('Сейчас');
  await expect(past).toContainText('Было');
  await expect(past.locator('strong')).toHaveText('1 км');
  await expect(scale.locator('.altitude-gain')).toContainText('Выше на');
  expect((await scale.locator('.altitude-track').boundingBox()).height).toBeGreaterThan(150);
  expect((await past.boundingBox()).y-(await current.boundingBox()).y).toBeGreaterThan(12);
  await expect(action(page,'return')).toBeInViewport({ratio:1});
  await expect(page.getByRole('heading',{name:'Хороший полёт!'})).toBeVisible();
  await page.reload();
  await expect(past.locator('strong')).toHaveText('1 км');
  await action(page,'return').click();
  await page.evaluate(outcome=>{
    const result=settleFlight(state,{...outcome,id:'ground',distance:0,failed:true});
    showResult(result);
  },outcome);
  await expect(current.locator('strong')).toHaveText('0 м');
  await expect(scale.locator('.altitude-gain')).toHaveCount(0);
  expect((await current.boundingBox()).y).toBeGreaterThan((await past.boundingBox()).y);
});

test('a tank model upgrades every copy and keeps its level after detaching and reloading',async({page})=>{
  const progress=freshProgress();
  progress.core=build(['N01','C01','F01','F03','F03','E01']);
  progress.levels.F03=1;
  progress.money=100;
  await seed(page,progress);
  await page.goto('/');
  const workshop=page.locator('#assembly');
  const soda=workshop.getByRole('button',{name:'Космолимонад',exact:true});
  const drop=workshop.getByRole('button',{name:'Капля',exact:true});
  const tray=page.locator('#catalog [data-part="F03"]');
  await soda.last().click();
  const inspection=page.getByRole('dialog');
  await expect(inspection.getByRole('heading',{name:'Космолимонад'})).toBeVisible();
  await expect(inspection.getByRole('meter')).toHaveCount(5);
  await inspection.getByRole('button',{name:/Улучшить модель/}).click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 2');
  await action(page,'close').click();
  await expect(page.locator('#coins')).toHaveText('30');
  for(const copy of await soda.all()) await expect(copy.locator('.sprite')).toHaveAttribute('style',/--asset-f03-2\b/);
  await expect(drop.locator('.sprite')).toHaveAttribute('style',/--asset-tank\b/);
  const box=await soda.last().boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(1100,360,{steps:8});
  await expect(page.locator('.drag-carrier.detaching')).toBeVisible();
  await page.mouse.up();
  await expect(soda).toHaveCount(1);
  await expect(tray).toHaveCount(1);
  await expect(tray).toContainText('ур. 2');
  await action(page,'undo').click();
  await expect(soda).toHaveCount(2);
  await soda.last().press('Delete');
  await soda.first().press('Delete');
  await expect(soda).toHaveCount(0);
  await page.reload();
  await expect(tray).toContainText('ур. 2');
  await tray.click();
  await workshop.getByRole('button',{name:'Космолимонад · Между деталями'}).first().click();
  await expect(soda).toHaveCount(1);
  await expect(soda.locator('.sprite')).toHaveAttribute('style',/--asset-f03-2\b/);
  await soda.click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 2');
});

test('all route stops, shop purchase, audio preferences and tab protection',async({page,context})=>{
  const progress=freshProgress();
  progress.money=90;
  progress.record=8;
  await seed(page,progress);
  await page.goto('/');
  await action(page,'map').click();
  await expect(page.locator('[data-stop]')).toHaveCount(25);
  await page.locator('[data-stop="24"]').click();
  await expect(page.locator('#stop-detail')).toContainText('Льдиния');
  await action(page,'close').click();
  await action(page,'shop').click();
  await page.locator('[data-buy="F02"]').click();
  await expect(page.locator('.shop-wallet')).toContainText('20');
  await action(page,'close').click();
  await action(page,'sound').click();
  await action(page,'toggle-sound').click();
  await action(page,'toggle-motion').click();
  await action(page,'close').click();
  await page.reload();
  await expect(page.locator('#coins')).toHaveText('20');
  const save=await browserSave(page);
  expect(save.levels.F02).toBe(1);
  expect(save.audio.muted).toBe(true);
  expect(save.audio.reducedMotion).toBe(true);
  const second=await context.newPage();
  await second.goto('/');
  await expect(second.locator('#storage-status')).toContainText('другой вкладке');
  await second.close();
});

test('first Ldinia flight settles the finale once and restores the blueprint',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  const progress=freshProgress();
  progress.core=build(['N01','C01','F07','E07','D02','F08','E08']);
  for(const part of progress.core) {
    progress.levels[part.id]=1;
    if(['F08','E08','E07'].includes(part.id)) progress.levels[part.id]=part.id==='E07'?3:2;
  }
  progress.record=712;
  progress.audio.muted=true;
  await seed(page,progress);
  await page.goto('/');
  const runCore=()=>page.evaluate(()=>{
    // Advance the actual fixed-step physics without drawing every frame.
    tickBoost(attempt.sim,campaign.countdown*campaign.timeScale);
    while(!attempt.sim.done) {
      stepFlight(attempt.sim);
      if(!state.freeMode&&attempt.sim.u>=route.at(-1).u) break;
    }
    attempt.elapsed=.1;
    if(state.freeMode) attempt.falling=descentSeconds+.1;
  });
  await action(page,'launch').click();
  await runCore();
  await expect(page.getByRole('heading',{name:'Мы на Льдинии!'})).toBeVisible();
  await expect(page.locator('.finale-confetti i')).toHaveCount(34);
  await expect(page.locator('.finale-prize')).toContainText('Сердце Льдинии');
  const shots=await page.locator('.finale').evaluate(async scene=>{
    const land=scene.querySelector('.finale-land');
    const animation=land.getAnimations()[0];
    animation.pause();
    await animation.ready;
    animation.currentTime=1000;
    const orbit=Number(getComputedStyle(land).opacity);
    animation.currentTime=11000;
    return {orbit,land:Number(getComputedStyle(land).opacity),surface:getComputedStyle(land).backgroundImage};
  });
  expect(shots.orbit).toBe(0);
  expect(shots.land).toBe(1);
  expect(shots.surface).toContain('ldinia-finale.webp');
  const finished=await browserSave(page);
  expect(finished.freeMode).toBe(true);
  expect(finished.pendingResult.finaleBonus).toBe(1000);
  expect(finished.levels.E09).toBe(1);
  await action(page,'skip-finale').click();
  await expect(page.getByRole('heading',{name:'Льдиния открыта!'})).toBeVisible();
  await action(page,'return').click();
  expect((await browserSave(page)).core).toEqual(progress.core);
  await action(page,'launch').click();
  await runCore();
  await expect(action(page,'return')).toBeVisible();
  const repeated=await browserSave(page);
  expect(repeated.pendingResult.finaleBonus).toBe(0);
  expect(repeated.pendingResult.granted).not.toContain('E09');
  expect(repeated.record).toBeGreaterThan(finished.record);
  await action(page,'return').click();
});

test('self-contained build renders and launches without network resources',async({browser,browserName})=>{
  const mobile=browserName==='chromium';
  const context=await browser.newContext({viewport:{width:360,height:720},...(mobile?{isMobile:true,hasTouch:true}:{})});
  try {
    const page=await context.newPage();
    await seed(page,{...freshProgress(),core:build(starter)});
    const html=await readFile(path.resolve(__dirname,'../../dist/vpered-raketa.html'),'utf8');
    const address='http://portable.test/';
    const external=[];
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      if(route.request().url()===address) return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(address);
    const launch=action(page,'launch');
    await expect(launch).toBeInViewport({ratio:1});
    const box=await launch.boundingBox();
    expect(box.width).toBe(box.height);
    if(mobile) await launch.tap();
    else await launch.click();
    await expect(page.getByRole('region',{name:'Полёт'})).toBeVisible();
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  } finally {
    await context.close();
  }
});

test('a fullscreen countdown shows 3, 2 and 1 before liftoff and respects pause',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  const progress=freshProgress();
  progress.core=build(starter);
  await seed(page,progress);
  await page.goto('/');
  await page.evaluate(()=>{
    const overlay=document.getElementById('countdown');
    window.observedCues=[];
    new MutationObserver(()=>{
      const {cue}=overlay.dataset, face=overlay.querySelector('.countdown-value');
      if(!face) return;
      const style=getComputedStyle(face);
      window.observedCues.push({cue,face:face.textContent,color:style.color,font:parseFloat(style.fontSize),motion:style.animationName});
    }).observe(overlay,{attributes:true,attributeFilter:['data-cue']});
  });

  await action(page,'launch').click();
  const overlay=page.locator('#countdown');
  await expect(overlay).toBeVisible();
  expect(await overlay.boundingBox()).toEqual({x:0,y:0,width:390,height:844});
  await action(page,'pause').click();
  await expect(overlay).toHaveText('Пауза');
  const pausedAt=await page.evaluate(()=>attempt.elapsed);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(await page.evaluate(()=>attempt.elapsed)).toEqual(pausedAt);
  await page.emulateMedia({reducedMotion:'reduce'});
  await action(page,'pause').click();
  await page.waitForFunction(()=>attempt?.sim.flare.size>=1);
  await expect(overlay).toBeHidden();

  const cues=await page.evaluate(()=>window.observedCues);
  const sequence=cues.filter(cue=>cue.cue!=='pause').filter((cue,i,all)=>cue.cue!==all[i-1]?.cue);
  expect(sequence.map(cue=>cue.cue)).toEqual(['3','2','1','launch']);
  expect(sequence.map(cue=>cue.face)).toEqual(['3','2','1','Старт!']);
  const digits=sequence.slice(0,3);
  expect(digits.every(({font})=>font>390)).toBe(true);
  expect(new Set(digits.map(({color})=>color)).size).toBe(3);
  expect(cues[0].motion).toBe('countdown-pop');
  const afterPause=cues.slice(cues.findIndex(cue=>cue.cue==='pause')+1);
  expect(afterPause.every(({motion})=>motion==='none')).toBe(true);
});

test('developer controls test the campaign without writing into its save',async({page})=>{
  test.setTimeout(60_000);
  const campaignSave=freshProgress();
  campaignSave.core=build(starter);
  campaignSave.money=7;
  await seed(page,campaignSave);
  await page.goto('/');
  const before=await browserSave(page);
  await action(page,'sound').click();
  await action(page,'dev-enter').click();
  await expect(page.getByRole('heading',{name:'Режим разработчика'})).toBeVisible();
  await action(page,'dev-coins').click();
  await action(page,'dev-unlock').click();
  await expect(page.locator('#catalog [data-part]')).toHaveCount(50);
  await page.locator('#dev-zone').selectOption('15');
  await page.locator('[data-dev-preset="cluster"]').click();
  await expect(page.locator('#assembly').getByRole('button',{name:'Искра',exact:true})).toHaveCount(4);
  await expect(page.locator('#coins')).toHaveText('10007');
  await action(page,'dev-panel').click();
  await action(page,'dev-levels').click();
  await action(page,'close').click();
  await page.locator('#assembly').getByRole('button',{name:'Искра',exact:true}).last().click();
  await expect(page.getByRole('dialog')).toContainText('Максимальный уровень');
  await action(page,'close').click();
  await action(page,'dev-panel').click();
  await page.locator('#dev-speed').selectOption('8');
  await action(page,'dev-finale').click();
  await expect(action(page,'skip-finale')).toBeVisible({timeout:25_000});
  await action(page,'skip-finale').click();
  await expect(page.getByRole('heading',{name:'Льдиния открыта!'})).toBeVisible();
  await action(page,'return').click();
  expect(await browserSave(page)).toEqual(before);
  await action(page,'dev-panel').click();
  await action(page,'dev-exit').click();
  await expect(page.locator('#developer-badge')).toBeHidden();
  await expect(page.locator('#coins')).toHaveText('7');
  await expect(page.locator('#assembly [data-piece]')).toHaveCount(4);
  expect(await browserSave(page)).toEqual(before);
});

test('shop disables locked purchases and can upgrade an owned model in the tray',async({page})=>{
  const progress=freshProgress();
  progress.core=build(starter);
  progress.record=8;
  progress.money=30;
  await seed(page,progress);
  await page.goto('/');
  await action(page,'shop').click();
  const tank=page.locator('[data-buy="F02"]');
  await expect(tank).toBeDisabled();
  await expect(tank).toContainText('Не хватает 40');
  const locked=page.locator('[data-buy="E08"]');
  await expect(locked).toBeDisabled();
  await expect(locked).toContainText('Рубеж');
  await expect(page.locator('[data-buy="E09"]')).toBeDisabled();

  const unplaced=page.locator('[data-shop-inspect="B01"]');
  await expect(unplaced).toBeEnabled();
  await unplaced.click();
  await page.locator('[data-upgrade="B01"]').click();
  await expect(page.getByRole('dialog')).toContainText('Уровень 2');
  await expect(page.locator('[data-upgrade="B01"]')).toBeDisabled();
  await action(page,'close').click();
  await action(page,'shop').click();
  await expect(page.locator('[data-model="B01"] .part-category')).toContainText('ур. 2');
  const progressAfter=await browserSave(page);
  expect(progressAfter.money).toBe(5);
  expect(progressAfter.levels.B01).toBe(2);
  expect(progressAfter.levels.E01).toBe(1);
});

test('all 250 part and upgrade sprites decode at high density',async({browser})=>{
  test.setTimeout(60_000);
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});
  try {
    const page=await context.newPage();
    await page.goto('http://127.0.0.1:4201/');
    const assets=await page.evaluate(async ()=>{
      const template=document.createElement('template');
      const results=[];
      for(const model of catalog) {
        for(let level=1;level<=5;level++) {
          template.innerHTML=art(model.id,level);
          const sprite=template.content.querySelector('.sprite');
          const variable=sprite.style.getPropertyValue('--sprite');
          const name=variable.slice('var(--asset-'.length,-1);
          const image=new Image();
          image.src=allArtwork[name];
          try {await image.decode();}
          catch(error) {throw new Error(model.id+' / '+level+' · '+image.src,{cause:error});}
          const [width,height]=visualSize(model.id,level);
          results.push({part:model.id,level,path:image.src,width:image.naturalWidth,height:image.naturalHeight,
            distortion:Math.abs(width/height-image.naturalWidth/image.naturalHeight)});
        }
      }
      return results;
    });
    expect(assets).toHaveLength(250);
    // Store art is at most 167 CSS px per side. The original source has at least 2× detail.
    const short=assets.filter(asset=>Math.max(asset.width,asset.height)<334);
    expect(short).toEqual([]);
    expect(assets.filter(asset=>asset.distortion>.001)).toEqual([]);
  } finally {await context.close();}
});

test('the animated guide points to the tray, the mount and launch in order',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setViewportSize({width:1024,height:768});
  await page.goto('/');
  const hint=page.locator('#hint');
  await expect(hint).toHaveAttribute('data-phase','tray');
  await expect(page.locator('[data-part="N01"] .guide-tray-arrow')).toHaveCSS('animation-name','guide-point');
  await page.getByRole('button',{name:'Баки',exact:true}).click();
  await expect(hint).toHaveAttribute('data-phase','category');
  const all=page.getByRole('button',{name:'Все детали',exact:true});
  await expect(all).toHaveClass(/guided-category/);
  await all.click();
  await expect(hint).toHaveAttribute('data-phase','tray');
  for(const id of starter) {
    await expect(page.locator('[data-part="'+id+'"]')).toHaveClass(/suggested/);
    await page.locator('[data-part="'+id+'"]').click();
    await expect(hint).toHaveAttribute('data-phase','attach');
    const target=page.locator('#assembly .guide-port');
    await expect(target.locator('.guide-port-arrow')).toBeVisible();
    await target.click();
  }
  await expect(hint).toHaveAttribute('data-phase','launch');
  await expect(action(page,'launch')).toHaveClass(/guided-launch/);
  const sizes=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect().toJSON();
    return {start:box('#launch'),shop:box('.wall-nav [data-action=shop]'),map:box('.wall-nav [data-action=map]'),tray:box('.tool-tray')};
  });
  expect(sizes.start.width).toBeGreaterThan(130);
  expect(sizes.start.width).toBe(sizes.start.height);
  expect(sizes.start.left).toBeGreaterThan(sizes.tray.right);
  expect(sizes.shop.height).toBeGreaterThanOrEqual(64);
  expect(sizes.map.height).toBeGreaterThanOrEqual(64);

  await action(page,'sound').click();
  await action(page,'toggle-motion').click();
  await action(page,'close').click();
  const quiet=await action(page,'launch').evaluate(button=>getComputedStyle(button,'::after').animationName);
  expect(quiet).toBe('none');
  await action(page,'skip-tutorial').click();
  await expect(hint).toHaveAttribute('data-phase','');
  await expect(action(page,'launch')).not.toHaveClass(/guided-launch/);
});

test.describe('touch workshop',()=>{
  test.use({hasTouch:true,viewport:{width:360,height:740}});

  test('the side tray scrolls by touch and filters with large buttons',async({page})=>{
    const progress=freshProgress();
    progress.tutorial=false;
    progress.core=build(starter);
    for(let i=2;i<=8;i++) progress.levels['F0'+i]=1;
    await seed(page,progress);
    await page.goto('/');

    const shelf=page.getByRole('complementary',{name:'Лоток деталей'});
    const catalog=page.locator('#catalog');
    const rocket=page.locator('#build-area');
    const shelfBox=await shelf.boundingBox(), rocketBox=await rocket.boundingBox();
    expect(shelfBox.x+shelfBox.width).toBeLessThan(rocketBox.x);
    const card=await catalog.locator('[data-part="N01"]').boundingBox();
    expect(card.width).toBeGreaterThan(90);
    expect(card.height).toBeGreaterThan(95);

    const position=()=>catalog.evaluate(element=>element.scrollTop);
    const next=shelf.getByRole('button',{name:'Следующие детали'});
    const back=shelf.getByRole('button',{name:'Предыдущие детали'});
    await expect(next).toBeEnabled();
    await next.tap();
    await expect.poll(position).toBeGreaterThan(90);
    await back.tap();
    await expect.poll(position).toBe(0);

    const list=await catalog.boundingBox();
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,
      touchPoints:y==null?[]:[{x:Math.round(list.x+list.width/2),y:Math.round(y)}]});
    const start=list.y+list.height*.73;
    await touch('touchStart',start);
    for(let step=1;step<=5;step++) await touch('touchMove',start-step*15);
    await touch('touchEnd');
    await expect.poll(position).toBeGreaterThan(20);
    await expect(page.locator('.drag-carrier')).toHaveCount(0);

    const filter=page.locator('#tray-filters');
    await filter.tap();
    const tanks=page.getByRole('button',{name:'Баки',exact:true});
    const target=await tanks.boundingBox();
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    await tanks.tap();
    await expect(filter).toHaveAttribute('aria-expanded','false');
    await expect(filter).toContainText('Баки');
    await expect(catalog.locator('[data-part]')).toHaveCount(8);
    await expect(catalog.locator('[data-part="E01"]')).toHaveCount(0);
    await catalog.locator('[data-part="F01"]').tap();
    await expect(rocket.locator('[data-port]').first()).toBeVisible();
  });
});

test('the tall soda tank and its couplers carry over from workshop to flight',async({page})=>{
  const progress=freshProgress();
  progress.tutorial=false;
  progress.core=build(['N03','C02','F03','E01'],{2:['B02']},4);
  for(const id of ['N03','C02','F03','B02']) progress.levels[id]=1;
  progress.tuned={'engine-3-1':{id:'E01',level:4}};
  await seed(page,progress);
  await page.goto('/');
  await expect(page.locator('#assembly [data-build-key]')).toHaveCount(8);

  const references=await page.evaluate(async ()=>{
    const load=async path=>{
      const image=new Image();
      image.src=path;
      await image.decode();
      return image.naturalWidth/image.naturalHeight;
    };
    return Promise.all(['B02','C02','E04','F03'].map(async id=>{
      const source=await load('assets/art-references/'+id.toLowerCase()+'.webp');
      return Math.max(...await Promise.all([1,2,3,4,5].map(async level=>
        Math.abs(source-await load(allArtwork[partArtwork(id,level)])))));
    }));
  });
  expect(references.every(value=>value<.01)).toBe(true);
  await action(page,'shop').click();
  const sodaArt=page.locator('.shop-card').filter({has:page.getByRole('heading',{name:'Космолимонад',exact:true})}).locator('.sprite');
  await expect(sodaArt).toBeVisible();
  await expect(sodaArt).toHaveCSS('background-size','contain');
  await action(page,'close').click();
  const before=await page.evaluate(()=>{
    const boxes=[...document.querySelectorAll('#assembly [data-build-key]')].map(button=>({
      width:button.offsetWidth,height:button.offsetHeight,
      shape:getComputedStyle(button.querySelector('.sprite')).backgroundSize,
    }));
    const layout=geometry(state.core);
    const engine=layout.pieces.filter(piece=>piece.id==='E01');
    const cabin=layout.pieces.find(piece=>piece.id==='C02');
    const tank=layout.pieces.find(piece=>piece.id==='F03');
    const couplers=rocketCouplers(layout);
    return {boxes,tankRatio:tank.w/tank.h,tankHeight:tank.h,cabinHeight:cabin.h,
      couplers:couplers.map(({kind,x,y,w,h})=>({kind,x,y,w,h})),
      connected:couplers.every(link=>link.ends.every(key=>{
        const piece=layout.axis.find(part=>part.key===key)??layout.pieces.find(part=>part.key===key);
        return link.x<piece.x+piece.w&&link.x+link.w>piece.x&&link.y<piece.y+piece.h&&link.y+link.h>piece.y;
      })),
      gaps:engine.slice(1).map((part,i)=>part.x-engine[i].x-engine[i].w),
      totalWidth:engine.at(-1).x+engine.at(-1).w+engine[0].x};
  });
  expect(before.boxes.every(box=>box.shape==='contain')).toBe(true);
  expect(before.tankRatio).toBeCloseTo(310/593,2);
  expect(before.tankHeight).toBeGreaterThan(before.cabinHeight*1.3);
  expect(before.connected).toBe(true);
  expect(before.couplers.map(link=>link.kind)).toEqual(['core','core','core','side']);
  await expect(page.locator('#assembly .rocket-coupler')).toHaveCount(4);
  expect(before.gaps.every(gap=>Math.abs(gap-8)<.01)).toBe(true);
  expect(before.totalWidth).toBeCloseTo(0,4);
  await action(page,'launch').click();
  await expect(page.locator('#f-rocket .piece')).toHaveCount(8);
  const inFlight=await page.locator('#f-rocket .piece').evaluateAll(pieces=>pieces.map(piece=>({
    width:piece.offsetWidth,height:piece.offsetHeight,shape:getComputedStyle(piece.querySelector('.sprite')).backgroundSize,
  })));
  expect(inFlight).toEqual(before.boxes);
  await expect(page.locator('#f-rocket .rocket-coupler')).toHaveCount(4);
  const flightCouplers=await page.evaluate(()=>attempt.rocket.links.map(({kind,x,y,w,h})=>({kind,x,y,w,h})));
  expect(flightCouplers).toEqual(before.couplers);
});

test.describe('retina flight',()=>{
  test.use({deviceScaleFactor:2});

  test('launches keep exhaust within budget and release the canvases between flights',async({page})=>{
    test.setTimeout(45_000);
    await page.setViewportSize({width:1600,height:1000});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.goto('/?dev=1');
    await page.locator('#dev-speed').selectOption('3');
    await page.locator('[data-dev-preset="cluster"]').click();

    await action(page,'launch').click();
    await page.waitForFunction(()=>attempt?.sim.flare.size>=4&&attempt.visuals.particles.length>0);
    const ignition=await page.evaluate(()=>{
      const pixels=id=>{
        const canvas=document.getElementById(id);
        return canvas.width*canvas.height;
      };
      return {
        flames:attempt.sim.flare.size,
        particles:attempt.visuals.particles.length,
        clouds:attempt.visuals.particles.filter(p=>smokeParticle(p.kind)).length,
        world:pixels('flight-world'),rear:pixels('sky'),front:pixels('flight-front'),
      };
    });
    expect(ignition.flames).toBeGreaterThanOrEqual(4);
    expect(ignition.clouds).toBeGreaterThan(0);
    expect(ignition.particles).toBeLessThanOrEqual(100);
    expect(ignition.clouds).toBeLessThanOrEqual(42);
    expect(ignition.world).toBeLessThanOrEqual(1_850_000);
    expect(ignition.rear).toBeLessThanOrEqual(780_000);
    expect(ignition.front).toBeLessThanOrEqual(720_000);

    await action(page,'pause').click();
    await expect(page.locator('#countdown')).toHaveText('Пауза');
    const pausedAt=await page.evaluate(()=>attempt.sim.t);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    expect(await page.evaluate(()=>attempt.sim.t)).toBe(pausedAt);
    await action(page,'pause').click();
    await expect(action(page,'return')).toBeVisible({timeout:25_000});
    await action(page,'return').click();
    expect(await page.locator('#flight canvas').evaluateAll(layers=>layers.map(layer=>[layer.width,layer.height])))
      .toEqual([[1,1],[1,1],[1,1]]);

    await action(page,'launch').click();
    await page.waitForFunction(()=>attempt?.sim.flare.size>=4&&attempt.visuals.particles.length>0);
    await expect(action(page,'return')).toBeVisible({timeout:25_000});
    await action(page,'return').click();
    await expect(action(page,'launch')).toBeEnabled();
  });
});

test('sustained slow frames simplify effects while keeping the rocket moving',async({page})=>{
  await page.goto('/?dev=1');
  await page.locator('[data-dev-preset="cluster"]').click();
  await action(page,'launch').click();
  const result=await page.evaluate(()=>{
    const visuals=attempt.visuals;
    const early=[.070,.070,.070];
    for(const delta of early) visuals.adjustEffects(delta,true);
    const duringCountdown=visuals.compact;
    for(const delta of early) visuals.adjustEffects(delta,false);
    return {duringCountdown,compact:visuals.compact,hidden:visuals.front.canvas.hidden};
  });
  expect(result).toEqual({duringCountdown:false,compact:true,hidden:true});
  await page.waitForFunction(()=>attempt?.sim.u>.3&&attempt.visuals.particles.length>0);
  const metrics=await page.evaluate(()=>({
    clouds:attempt.visuals.particles.filter(p=>smokeParticle(p.kind)).length,
    rear:$('sky').width*$('sky').height,
    front:$('flight-front').width*$('flight-front').height,
  }));
  expect(metrics.clouds).toBeLessThanOrEqual(20);
  expect(metrics.rear).toBeLessThanOrEqual(380_000);
  expect(metrics.front).toBe(1);
});
