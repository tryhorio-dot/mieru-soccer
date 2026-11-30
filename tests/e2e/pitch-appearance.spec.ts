import { test, expect } from '@playwright/test';

// Canvas自体のピクセルだけでなく、重ね合わせ後の画面を調べる。
// Chromeの低遅延Canvasの不具合では内部の透明度が正しくても画面は黒くなる。
test('芝生と白線が透明レイヤーの下に見え、サイズ変更と再表示でも黒くならない', async ({
  page,
}, info) => {
  await page.goto('./#board');
  const stage = page.locator('.board-stage');
  await expect(
    page.getByRole('button', { name: 'あお 2ばん', exact: true }),
  ).toBeVisible();
  for (const [width, height] of [
    [1280, 800],
    [360, 800],
    [1920, 1200],
  ]) {
    await page.setViewportSize({ width, height });
    if (width === 1920) {
      await page.goto('./');
      await page.goto('./#board');
      await expect(
        page.getByRole('button', { name: 'あお 2ばん', exact: true }),
      ).toBeVisible();
    }
    await expect
      .poll(() =>
        stage
          .locator('canvas')
          .first()
          .evaluate((c) => {
            const canvas = c as HTMLCanvasElement;
            return (
              Math.abs(
                canvas.width -
                  canvas.getBoundingClientRect().width * devicePixelRatio,
              ) <= 1
            );
          }),
      )
      .toBe(true);
    const screenshot = await stage.screenshot();
    const colors = await page.evaluate(async (bytes) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
      );
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let grass = 0,
        white = 0,
        black = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2];
        if (g > 75 && g < 160 && g > r * 1.5 && g > b * 1.2) grass++;
        if (r > 235 && g > 240 && b > 235) white++;
        if (r < 15 && g < 15 && b < 15) black++;
      }
      const total = canvas.width * canvas.height;
      return {
        grass: grass / total,
        white: white / total,
        black: black / total,
      };
    }, Array.from(screenshot));
    expect(colors.grass).toBeGreaterThan(0.15);
    expect(colors.white).toBeGreaterThan(0.001);
    expect(colors.black).toBeLessThan(0.01);
    await info.attach(`pitch-${width}`, {
      body: screenshot,
      contentType: 'image/png',
    });
  }
  // 透明なレイヤーに独立した低遅延表示面を割り当てない。
  const layers = await stage
    .locator('canvas:not(.board-pitch)')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const ctx = (node as HTMLCanvasElement).getContext('2d')!;
        const attrs = ctx.getContextAttributes();
        return {
          alpha: ctx.getImageData(0, 0, 1, 1).data[3],
          desynchronized: attrs.desynchronized ?? false,
        };
      }),
    );
  for (const layer of layers)
    expect(layer).toEqual({ alpha: 0, desynchronized: false });
});
