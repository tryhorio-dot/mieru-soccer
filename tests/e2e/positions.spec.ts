import { test, expect } from '@playwright/test';

test('背番号とポジション名を切り替え、移動後も保持して戻せる', async ({
  page,
}, info) => {
  await page.goto('./#board');
  const before = await page
    .getByRole('button', { name: 'あお 3ばん', exact: true })
    .boundingBox();
  await page.getByRole('button', { name: '表示するもの', exact: true }).click();
  await page
    .getByRole('combobox', { name: '選手に表示する文字', exact: true })
    .selectOption('POSITION');
  await page
    .getByRole('button', { name: '表示を閉じる', exact: true })
    .first()
    .click();
  const cb = page.getByRole('button', {
    name: 'あお 3ばん（CB）',
    exact: true,
  });
  await expect(cb).toBeVisible();
  expect(await cb.boundingBox()).toEqual(before);
  await cb.focus();
  await cb.press('ArrowRight');
  await expect(cb).toBeVisible();
  await page.screenshot({
    path: info.outputPath('positions.png'),
    fullPage: true,
  });
  const ball = page.getByRole('button', { name: 'ボール', exact: true });
  await ball.focus();
  for (let i = 0; i < 16; i++) await ball.press('ArrowDown');
  await page.screenshot({
    path: info.outputPath('soccer-ball.png'),
    fullPage: true,
  });
  await page.getByRole('button', { name: '表示するもの', exact: true }).click();
  await page
    .getByRole('combobox', { name: '選手に表示する文字', exact: true })
    .selectOption('NUMBER');
  await page
    .getByRole('button', { name: '表示を閉じる', exact: true })
    .first()
    .click();
  await expect(
    page.getByRole('button', { name: 'あお 3ばん', exact: true }),
  ).toBeVisible();
});

test('スマホ幅とオフラインで切り替えられる', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./#board');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: '表示するもの', exact: true }).click();
  await page
    .getByRole('combobox', { name: '選手に表示する文字', exact: true })
    .selectOption('POSITION');
  await page
    .getByRole('checkbox', { name: '背番号・ポジション名を表示', exact: true })
    .uncheck();
  await page
    .getByRole('checkbox', { name: '背番号・ポジション名を表示', exact: true })
    .check();
  await page
    .getByRole('button', { name: '表示を閉じる', exact: true })
    .first()
    .click();
  await expect(
    page.getByRole('button', { name: 'あお 3ばん（CB）', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
