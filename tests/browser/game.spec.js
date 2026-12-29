const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {test,expect}=require('@playwright/test');
const {SAVE_KEY,freshProgress}=require('../../src/game/progress');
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
  expect((await browserSave(page)).money).toBe(40);
  await page.reload();
  await expect(action(page,'return')).toBeVisible();
  await action(page,'return').click();
  await expect(page.locator('#coins')).toHaveText('40');
  await action(page,'shop').click();
  await expect(page.locator('[data-buy="F02"]')).toContainText('Не хватает 30');
  await page.locator('#shop-category').selectOption('tank');
  await expect(page.locator('.shop-card')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('per-instance upgrade, drag to detach and undo',async({page})=>{
  const progress=freshProgress();
  progress.core=build(starter);
  progress.money=40;
  await seed(page,progress);
  await page.goto('/');
  const engines=page.locator('#assembly').getByRole('button',{name:'Искра',exact:true});
  await page.locator('#catalog [data-part="E01"]').click();
  await page.getByRole('button',{name:'Искра · Рядом с двигателем'}).click();
  const upgraded=engines.last();
  const key=await upgraded.getAttribute('data-build-key');
  await upgraded.click();
  const inspection=page.getByRole('dialog');
  await expect(inspection.getByRole('heading',{name:'Искра №2'})).toBeVisible();
  await expect(inspection.getByRole('meter')).toHaveCount(5);
  await inspection.getByRole('button',{name:/Улучшить/}).click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 2');
  await action(page,'close').click();
  await expect(page.locator('#coins')).toHaveText('15');
  const box=await upgraded.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(1100,360,{steps:8});
  await expect(page.locator('.drag-carrier.detaching')).toBeVisible();
  await page.mouse.up();
  await expect(engines).toHaveCount(1);
  await expect(page.locator('#catalog [data-stored="'+key+'"]')).toContainText('ур. 2');
  await action(page,'undo').click();
  await expect(engines).toHaveCount(2);
  await engines.first().click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 1');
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
  const progress=freshProgress();
  progress.core=build(['N01','C01','F07','E07','D02','F08','E08']);
  for(const part of progress.core) {
    progress.levels[part.id]=1;
    if(['F08','E08','E07'].includes(part.id)) progress.tuned[part.key]={id:part.id,level:2};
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
