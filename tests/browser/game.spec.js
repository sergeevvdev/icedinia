const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const saveKey = 'vpered-raketa-demo-v3';

test('upgrading one engine and removing it from the rocket preserves its level', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(key => {
    const save = JSON.parse(localStorage.getItem(key));
    save.money = 40;
    localStorage.setItem(key, JSON.stringify(save));
  }, saveKey);
  await page.reload();

  const engines = page.locator('#assembly').getByRole('button', { name: 'Искра', exact: true });
  await page.locator('#catalog [data-part="E01"]').click();
  await page.getByRole('button', { name: 'Искра · Рядом с двигателем' }).click();
  await expect(engines).toHaveCount(2);

  const upgradedEngine = engines.last();
  const key = await upgradedEngine.getAttribute('data-build-key');
  await upgradedEngine.click();
  const inspection = page.getByRole('dialog');
  await expect(inspection.getByRole('heading', { name: 'Искра №2' })).toBeVisible();
  await expect(inspection.getByRole('meter')).toHaveCount(5);
  await expect(inspection.locator('details')).toHaveCount(0);
  await inspection.getByRole('button', { name: /Улучшить/ }).click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 2');
  await inspection.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.locator('#coins')).toHaveText('8');

  const box = await upgradedEngine.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(1100, 360, { steps: 8 });
  await expect(page.getByText('Отпусти, чтобы снять')).toBeVisible();
  await page.mouse.up();
  await expect(engines).toHaveCount(1);
  await expect(page.locator('#catalog [data-stored="' + key + '"]')).toContainText('ур. 2');
  await page.getByRole('button', { name: 'Отменить последнее действие' }).click();
  await expect(engines).toHaveCount(2);

  await engines.first().click();
  await expect(inspection.locator('.upgrade-display.current')).toHaveText('Уровень 1');
});

test('a starter flight pays coins and unlocks the first shop items', async ({ page }) => {
  test.setTimeout(45_000);
  await page.setViewportSize({ width: 800, height: 650 });
  const missingFiles = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400 && url.pathname !== '/favicon.ico') missingFiles.push(url.pathname);
  });
  await page.goto('/');
  await expect(page.locator('#coins')).toHaveText('5');
  await page.getByRole('button', { name: 'На старт!' }).click();
  await expect(page.getByRole('region', { name: 'Полёт' })).toBeVisible();
  await page.getByRole('button', { name: 'В мастерскую' }).click({ timeout: 30_000 });
  await expect(page.locator('#coins')).toHaveText('20');
  await page.getByRole('button', { name: 'Лавка' }).click();
  const tank = page.locator('[data-buy="F02"]');
  await expect(tank).toBeDisabled();
  await expect(tank).toContainText('Не хватает 20');
  expect(missingFiles).toEqual([]);
});

test('the portable HTML opens on a phone without loading external resources', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 720 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    const html = await readFile(path.resolve(__dirname, '../../dist/vpered-raketa.html'), 'utf8');
    const address = 'http://portable.test/';
    const externalRequests = [];
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', route => {
      if (route.request().url() === address) {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      }
      externalRequests.push(route.request().url());
      return route.abort();
    });
    await page.goto(address);
    const launch = page.getByRole('button', { name: 'На старт!' });
    await expect(launch).toBeInViewport({ ratio: 1 });
    const launchBox = await launch.boundingBox();
    expect(launchBox.width).toBe(launchBox.height);
    expect(launchBox.x).toBeGreaterThan(180);

    await page.locator('#assembly').getByRole('button', { name: 'Искра' }).tap();
    const inspection = page.getByRole('dialog');
    await expect(inspection.getByRole('meter')).toHaveCount(5);
    await inspection.getByRole('button', { name: 'Закрыть' }).tap();
    await launch.tap();
    await expect(page.getByRole('region', { name: 'Полёт' })).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  } finally {
    await context.close();
  }
});
