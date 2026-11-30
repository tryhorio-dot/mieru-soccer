import { test, expect } from '@playwright/test';

test('ボードだけで人数制・全配置・ラベル・オフサイドを操作できる', async ({
  page,
}, info) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('./#board');
  const labels = page.getByRole('button', {
    name: '背番号・ポジション名を切り替える',
    exact: true,
  });
  const offside = page.getByRole('button', {
    name: 'オフサイドラインを表示',
    exact: true,
  });
  await labels.click();
  await expect(labels).toHaveAttribute('aria-pressed', 'true');
  await labels.click();
  await expect(labels).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('タッチ', { exact: true })).toBeVisible();
  for (const [id, count, min] of [
    ['F5S', 5, 9],
    ['F8', 8, 13],
    ['F11', 11, 16],
  ] as const) {
    await page
      .getByRole('combobox', { name: '人数制', exact: true })
      .selectOption(id);
    const home = page.getByRole('combobox', {
      name: 'あおのフォーメーション',
      exact: true,
    });
    const away = page.getByRole('combobox', {
      name: 'あかのフォーメーション',
      exact: true,
    });
    const choices = await home
      .locator('option')
      .evaluateAll((nodes) => nodes.map((n) => (n as HTMLOptionElement).value));
    expect(choices.length).toBeGreaterThanOrEqual(min);
    for (const choice of choices) {
      await home.selectOption(choice);
      await expect(page.locator('.board-piece-target')).toHaveCount(
        count * 2 + 1,
      );
    }
    await away.selectOption(choices[choices.length - 1]);
    const field = await page.locator('.board-stage').boundingBox();
    const formation = await page.locator('.board-formations').boundingBox();
    expect(formation!.y).toBeGreaterThanOrEqual(field!.y + field!.height);
    if (id === 'F5S') await expect(offside).toBeDisabled();
    else {
      await offside.click();
      await expect(offside).toHaveAttribute('aria-pressed', 'true');
      await offside.click();
      await expect(offside).toHaveAttribute('aria-pressed', 'mixed');
      await offside.click();
      await expect(offside).toHaveAttribute('aria-pressed', 'false');
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath('board-controls.png'),
    fullPage: true,
  });
});
