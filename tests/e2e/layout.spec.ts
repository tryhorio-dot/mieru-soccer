import { test, expect } from '@playwright/test';
import type { Page, Locator } from '@playwright/test';
async function inside(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  await expect
    .poll(async () => {
      const r = await locator.boundingBox(),
        size = page.viewportSize()!;
      if (!r) return null;
      return {
        left: Math.max(0, -1 - r.x),
        top: Math.max(0, -1 - r.y),
        right: Math.max(0, r.x + r.width - size.width - 1),
        bottom: Math.max(0, r.y + r.height - size.height - 1),
      };
    })
    .toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
}
for (const size of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
  { width: 812, height: 375 },
]) {
  test(`${size.width}×${size.height}でボードと4種類のクイズが画面内に収まる`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('./#board');
    // OSごとの文字幅の違いにも余裕を持たせる。
    await page.addStyleTag({
      content: '.quiz-answer button { letter-spacing: .08em; }',
    });
    await inside(page, page.locator('.board-stage'));
    await expect
      .poll(() =>
        page.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
        })),
      )
      .toEqual(size);
    await page.screenshot({
      path: `test-results/layout-board-${size.width}.png`,
    });
    await page
      .getByRole('button', { name: 'クイズを選ぶ・作る', exact: true })
      .click();
    for (const title of [
      'パスをもらえる場所はどこ？',
      'オフサイドの位置にいる？',
      'どこを守る？',
      '空いているスペースはどこ？',
    ]) {
      await page
        .locator('.quiz-list > li')
        .filter({ hasText: title })
        .getByRole('button', { name: 'はじめる', exact: true })
        .click();
      await inside(page, page.locator('.quiz-stage'));
      expect(
        (await page.locator('.quiz-stage').boundingBox())!.height,
      ).toBeGreaterThan(80);
      if (title === 'オフサイドの位置にいる？')
        await page
          .getByRole('button', { name: 'オフサイドの位置にいる', exact: true })
          .click();
      else if (title === '空いているスペースはどこ？') {
        await page.locator('.quiz-stage canvas').focus();
        await page.locator('.quiz-stage canvas').press('Enter');
      } else
        await page
          .getByRole('button', { name: 'これでどう？', exact: true })
          .click();
      await expect(
        page.locator('.quiz-answer [role="status"]'),
      ).not.toBeEmpty();
      await inside(page, page.locator('.quiz-stage'));
      await inside(page, page.locator('.quiz-answer [role="status"]'));
      await inside(
        page,
        page.getByRole('button', { name: 'もういちど', exact: true }),
      );
      await inside(
        page,
        page.getByRole('button', { name: 'ボードに戻る', exact: true }),
      );
      await expect
        .poll(() =>
          page
            .locator('.quiz-playing')
            .evaluate((e) => e.scrollHeight - e.clientHeight),
        )
        .toBeLessThanOrEqual(1);
      await expect
        .poll(() =>
          page
            .locator('.quiz-answer')
            .evaluate((e) => e.scrollHeight - e.clientHeight),
        )
        .toBeLessThanOrEqual(1);
      if (title === 'オフサイドの位置にいる？')
        await page.screenshot({
          path: `test-results/layout-quiz-${size.width}.png`,
        });
      await page.getByRole('button', { name: '問題一覧', exact: true }).click();
    }
  });
}
