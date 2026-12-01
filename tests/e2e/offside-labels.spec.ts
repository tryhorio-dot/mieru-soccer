import { test, expect } from '@playwright/test';
type LabelBounds = { left: number; right: number; top: number; bottom: number };
declare global {
  interface Window {
    lineLabelBounds: Record<string, LabelBounds>;
  }
}

test('ライン名は横・縦・拡大表示でタッチライン外に置く', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    type Bounds = { left: number; right: number; top: number; bottom: number };
    const state = window as Window & {
      lineLabelBounds?: Record<string, Bounds>;
    };
    state.lineLabelBounds = {};
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (
      text,
      x,
      y,
      maxWidth,
    ) {
      if (
        this.canvas.className === 'board-overlays' &&
        (text === 'あおの ライン' || text === 'あかの ライン')
      ) {
        const width = this.measureText(text).width + 12,
          matrix = this.getTransform(),
          rect = this.canvas.getBoundingClientRect(),
          ratio = this.canvas.width / rect.width;
        const corners = [
          [-width / 2, -10],
          [width / 2, -10],
          [-width / 2, 10],
          [width / 2, 10],
        ].map(([dx, dy]) => matrix.transformPoint({ x: x + dx, y: y + dy }));
        state.lineLabelBounds![text] = {
          left: Math.min(...corners.map((p) => p.x)) / ratio,
          right: Math.max(...corners.map((p) => p.x)) / ratio,
          top: Math.min(...corners.map((p) => p.y)) / ratio,
          bottom: Math.max(...corners.map((p) => p.y)) / ratio,
        };
      }
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto('./#board');
  await page
    .getByRole('button', { name: 'オフサイドラインを表示', exact: true })
    .click();
  for (const [width, height] of [
    [1280, 800],
    [360, 800],
  ]) {
    await page.evaluate(() => {
      (window as Window & { lineLabelBounds: unknown }).lineLabelBounds = {};
    });
    await page.setViewportSize({ width, height });
    // 同じサイズの場合も再描画する。
    await page.getByRole('button', { name: '表示を戻す', exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            Object.keys(
              (window as Window & { lineLabelBounds: object }).lineLabelBounds,
            ).length,
        ),
      )
      .toBe(2);
    const result = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.board-pitch')!,
        ctx = canvas.getContext('2d')!,
        data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let left = canvas.width,
        right = 0,
        top = canvas.height,
        bottom = 0;
      for (let y = 0; y < canvas.height; y += 2)
        for (let x = 0; x < canvas.width; x += 2) {
          const i = (y * canvas.width + x) * 4;
          if (
            data[i + 1] > 60 &&
            data[i + 1] < 180 &&
            data[i + 1] > data[i] * 1.5
          ) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      const ratio = canvas.width / canvas.getBoundingClientRect().width;
      return {
        field: {
          left: left / ratio,
          right: right / ratio,
          top: top / ratio,
          bottom: bottom / ratio,
        },
        labels: (
          window as Window & {
            lineLabelBounds: Record<
              string,
              { left: number; right: number; top: number; bottom: number }
            >;
          }
        ).lineLabelBounds,
      };
    });
    for (const bounds of Object.values(result.labels)) {
      if (width > height)
        expect(
          bounds.bottom < result.field.top || bounds.top > result.field.bottom,
        ).toBe(true);
      else
        expect(
          bounds.right < result.field.left || bounds.left > result.field.right,
        ).toBe(true);
    }
    await page.screenshot({
      path: info.outputPath('labels-' + width + '.png'),
      fullPage: true,
    });
  }
  await page.evaluate(() => {
    (window as Window & { lineLabelBounds: unknown }).lineLabelBounds = {};
  });
  await page.getByRole('button', { name: '拡大する', exact: true }).click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const labels = await page.evaluate(
    () =>
      (
        window as Window & {
          lineLabelBounds: Record<string, { left: number; right: number }>;
        }
      ).lineLabelBounds,
  );
  const field = await page.locator('.board-pitch').boundingBox();
  // タッチラインが画面外ならラベルも画面外となり、内側への張り付けはしない。
  for (const bounds of Object.values(labels))
    expect(bounds.right < 0 || bounds.left > field!.width).toBe(true);
});
