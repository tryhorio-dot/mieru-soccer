import { test, expect } from '@playwright/test';
test('最小画面とインストール案内を表示する', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await expect(page).toHaveTitle('みえるサッカー');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'サッカーがわかる',
  );
  await page.getByRole('button', { name: 'ホーム画面への追加方法' }).click();
  await expect(
    page.getByRole('heading', { name: 'ホーム画面への追加方法' }),
  ).toBeVisible();
  await expect(
    page.getByText('iPhone・iPad：', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(
    page.getByRole('heading', { name: 'ホーム画面への追加方法' }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath('welcome.png'),
    fullPage: true,
  });
});
test('幅360pxから横向きまで横にはみ出さない', async ({ page }, testInfo) => {
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 1200, height: 800 },
    { width: 800, height: 1200 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('./');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('layout-' + viewport.width + '.png'),
      fullPage: true,
    });
    const button = page.getByRole('button', { name: 'ホーム画面への追加方法' });
    const bounds = await button.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(48);
  }
});
test('manifest とアイコンがサブパスから取得できる', async ({
  page,
  request,
}) => {
  await page.goto('./');
  const manifestHref = await page
    .locator('link[rel="manifest"]')
    .getAttribute('href');
  expect(manifestHref).toBe('/mieru-soccer/manifest.webmanifest');
  const response = await request.get(manifestHref!);
  const manifest: {
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string }[];
  } = await response.json();
  expect(manifest.start_url).toBe('/mieru-soccer/');
  expect(manifest.scope).toBe('/mieru-soccer/');
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    expect((await request.get(icon.src)).status()).toBe(200);
  }
});
test('キャッシュ後はオフラインで再起動できる', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'サッカーがわかる',
  );
  await page.getByRole('button', { name: 'ホーム画面への追加方法' }).click();
  await expect(
    page.getByRole('heading', { name: 'ホーム画面への追加方法' }),
  ).toBeVisible();
});
