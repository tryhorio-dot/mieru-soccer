import { test, expect } from '@playwright/test';
test('Materialのアイコン操作に名前・選択状態・48pxの操作領域がある', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#board');
  const palette = page.getByRole('navigation', {
    name: '書き込みツール',
    exact: true,
  });
  // 描画用9種類に、選手の目印・吹き出しの操作を加える。
  await expect(palette.getByRole('button')).toHaveCount(10);
  for (const button of await palette.getByRole('button').all()) {
    expect(await button.getAttribute('aria-label')).toBeTruthy();
    await expect(button.locator('svg.material-symbol')).toHaveCount(1);
    const bounds = await button.boundingBox();
    expect(bounds?.width).toBeGreaterThanOrEqual(48);
    expect(bounds?.height).toBeGreaterThanOrEqual(48);
    expect((await button.innerText()).trim()).toBe('');
  }
  const pen = page.getByRole('button', { name: 'ペン', exact: true });
  await pen.hover();
  await expect(page.locator('.icon-tooltip')).toBeVisible();
  await pen.click();
  await expect(pen).toHaveAttribute('aria-pressed', 'true');
  const arrow = page.getByRole('button', { name: '直線の矢印', exact: true });
  await arrow.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.icon-tooltip')).toHaveText('直線の矢印');
  await arrow.press('Enter');
  await expect(arrow).toHaveAttribute('aria-pressed', 'true');
  const finger = page.getByRole('checkbox', {
    name: '指・マウスでも描く',
    exact: true,
  });
  await finger.focus();
  await finger.press('Space');
  await expect(finger).toBeChecked();
  const stage = await page.locator('.board-stage').boundingBox();
  expect(stage?.y).toBeLessThan(260);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: info.outputPath('material-desktop.png'),
    fullPage: true,
  });
});
test('スマホとオフラインでもアイコンが表示され、設定を操作できる', async ({
  page,
  context,
}, info) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (
      !r.url().startsWith('http://127.0.0.1:4173/') &&
      !r.url().startsWith('https://tryhorio-dot.github.io/')
    )
      external.push(r.url());
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./#board');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page
      .getByRole('button', {
        name: '人数・配置・グラウンドの設定',
        exact: true,
      })
      .locator('svg'),
  ).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await page.locator('.board-stage').boundingBox())?.y).toBeLessThan(
    380,
  );
  await page.screenshot({
    path: info.outputPath('material-mobile.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'あおの人数', exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath('material-settings-mobile.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
  await page.locator('.writing-options summary').click();
  await expect(
    page.getByRole('combobox', { name: '線の太さ', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const notice = await page.evaluate(
    async () => await (await fetch('THIRD-PARTY-NOTICES.txt')).text(),
  );
  expect(notice).toContain('Material Symbols Rounded');
  expect(notice).toContain('License: Apache-2.0');
  expect(external).toEqual([]);
});
