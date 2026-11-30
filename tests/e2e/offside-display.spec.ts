import { test, expect } from '@playwright/test';
test('アイコンが3段階で循環し、表示パネルと連動する', async ({ page }) => {
  await page.goto('./#board');
  const icon = page.getByRole('button', {
    name: 'オフサイドラインを表示',
    exact: true,
  });
  const state = page.getByLabel('オフサイドの表示状態', { exact: true });
  await expect(state).toHaveText('オフ');
  for (const [name, pressed] of [
    ['オン', 'true'],
    ['オン＋目印', 'mixed'],
    ['オフ', 'false'],
  ] as const) {
    await icon.click();
    await expect(icon).toHaveAttribute('aria-pressed', pressed);
    await expect(state).toHaveText(name);
    await page
      .getByRole('button', { name: '表示するもの', exact: true })
      .click();
    const line = page.getByRole('checkbox', {
      name: 'オフサイドライン',
      exact: true,
    });
    const mark = page.getByRole('checkbox', {
      name: 'オフサイドの位置に目印をつける',
      exact: true,
    });
    if (name === 'オフ') await expect(line).not.toBeChecked();
    else await expect(line).toBeChecked();
    if (name === 'オン＋目印') await expect(mark).toBeChecked();
    else await expect(mark).not.toBeChecked();
    await page
      .getByRole('button', { name: '表示を閉じる', exact: true })
      .first()
      .click();
  }
  await icon.focus();
  await icon.press('Space');
  await icon.press('Enter');
  await expect(state).toHaveText('オン＋目印');
  await expect(icon.locator('.icon-badge')).toHaveText('!');
});
