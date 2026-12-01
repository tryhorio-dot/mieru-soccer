import { test, expect } from '@playwright/test';
import type { Locator } from '@playwright/test';

async function pointer(
  pad: Locator,
  type: string,
  options: {
    x?: number;
    y?: number;
    pointerType?: string;
    buttons?: number;
    pressure?: number;
    width?: number;
    pointerId?: number;
  } = {},
) {
  const bounds = await pad.boundingBox();
  if (!bounds) throw new Error('試し書き面がありません');
  await pad.dispatchEvent(type, {
    pointerId: 7,
    pointerType: 'pen',
    button: 0,
    buttons: 1,
    pressure: 0.5,
    clientX: bounds.x + (options.x ?? 100),
    clientY: bounds.y + (options.y ?? 100),
    ...options,
  });
}
async function ink(pad: Locator, x = 100, y = 100) {
  return pad.evaluate(
    (element, point) => {
      const canvas = element as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      const pixel = canvas
        .getContext('2d')!
        .getImageData(
          Math.round((point.x * canvas.width) / rect.width),
          Math.round((point.y * canvas.height) / rect.height),
          1,
          1,
        ).data;
      return pixel[0] < 100 && pixel[1] < 150;
    },
    { x, y },
  );
}
test.beforeEach(async ({ page }) => {
  await page.goto('./#pen-trial');
});
test('ペンの筆圧・ホバー・ボタンを表示し、キャンセルと消去を扱う', async ({
  page,
}) => {
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  await pointer(pad, 'pointermove', { buttons: 0, pressure: 0 });
  await expect(page.getByTestId('action')).toHaveText('ホバー');
  await pointer(pad, 'pointerdown', { pressure: 0.2 });
  await pointer(pad, 'pointermove', { x: 180, pressure: 0.8 });
  await expect(page.getByTestId('pointer-type')).toHaveText('pen');
  await expect(page.getByTestId('pressure')).toHaveText('0.800');
  await pointer(pad, 'pointerup', { x: 180, buttons: 0, pressure: 0 });
  await expect(page.getByTestId('strokes')).toHaveText('1');
  expect(await ink(pad)).toBe(true);
  // 2本目の途中で中断しても、確定済みの1本目は残る。
  await pointer(pad, 'pointerdown', { y: 170 });
  await pointer(pad, 'pointercancel');
  await expect(page.getByTestId('strokes')).toHaveText('1');
  expect(await ink(pad, 100, 170)).toBe(false);
  await pointer(pad, 'pointerdown', { buttons: 2 });
  await expect(page.getByTestId('action')).toHaveText('消去');
  await pointer(pad, 'pointercancel');
  await expect(page.getByTestId('strokes')).toHaveText('1');
  expect(await ink(pad)).toBe(true);
  await pointer(pad, 'pointerdown', { buttons: 32 });
  await pointer(pad, 'pointerup', { buttons: 0 });
  await expect(page.getByTestId('strokes')).toHaveText('0');
  await expect(page.getByTestId('pen-buttons')).toContainText('32');
  expect(await ink(pad)).toBe(false);
});
test('比較用に指を許可してもペンの近接中・離れた直後・大きい接触を抑止する', async ({
  page,
}) => {
  await page
    .getByRole('checkbox', { name: '指の描画を許可（比較用）' })
    .check();
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  await pointer(pad, 'pointermove', { buttons: 0, pressure: 0 });
  await pointer(pad, 'pointerdown', { pointerType: 'touch', pointerId: 10 });
  await expect(page.getByTestId('strokes')).toHaveText('0');
  await pointer(pad, 'pointerleave', { buttons: 0 });
  await pointer(pad, 'pointerdown', { pointerType: 'touch', pointerId: 10 });
  await expect(page.getByTestId('strokes')).toHaveText('0');
  // 500msの抑止期間が終わった後も大きい接触を拒否する。
  await page.waitForTimeout(550);
  await pointer(pad, 'pointerdown', {
    pointerType: 'touch',
    pointerId: 10,
    width: 40,
  });
  await expect(page.getByTestId('strokes')).toHaveText('0');
  await pointer(pad, 'pointerdown', {
    pointerType: 'touch',
    pointerId: 10,
    width: 1,
  });
  await pointer(pad, 'pointerup', {
    pointerType: 'touch',
    pointerId: 10,
    buttons: 0,
  });
  await expect(page.getByTestId('strokes')).toHaveText('1');
});
test('マウスで書けて、比較設定とサイズ変更でも線が残り、確認後に全消去できる', async ({
  page,
}, info) => {
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  const bounds = await pad.boundingBox();
  if (!bounds) throw new Error('試し書き面がありません');
  await page.mouse.move(bounds.x + 100, bounds.y + 100);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 200, bounds.y + 100, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('strokes')).toHaveText('1');
  await page
    .getByRole('checkbox', { name: '低遅延描画をリクエスト' })
    .uncheck();
  await expect(page.getByTestId('strokes')).toHaveText('1');
  expect(await ink(pad)).toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByTestId('strokes')).toHaveText('1');
  await page.screenshot({
    path: info.outputPath('pen-mobile.png'),
    fullPage: true,
  });
  page.once('dialog', (dialog) => dialog.accept());
  await page
    .getByRole('button', { name: '試し書きを消す', exact: true })
    .click();
  await expect(page.getByTestId('strokes')).toHaveText('0');
  await page.getByRole('link', { name: '最初の画面に戻る' }).click();
  // ペンの試作は、ボードの設定シート「操作のヒント」から開く。
  await page.getByRole('link', { name: /^フリーボード/ }).click();
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定' })
    .click();
  await page.getByText('操作のヒント', { exact: true }).click();
  await page.getByRole('link', { name: 'ペンの書き心地を試す' }).click();
  await expect(pad).toBeVisible();
});
test('ライセンス一覧から開発ツールを除き、PWA の実行部品は残す', async ({
  request,
}) => {
  const response = await request.get('THIRD-PARTY-NOTICES.txt');
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text).toMatch(/react@/);
  expect(text).toMatch(/react-dom@/);
  expect(text).toMatch(/workbox-window@/);
  expect(text).toMatch(/workbox-precaching@/);
  expect(text).toContain('Material Symbols Rounded');
  expect(text).toContain('License: Apache-2.0');
  expect(text).not.toMatch(
    /(?:^|\n)(?:vite|vite-plugin-pwa|typescript|eslint|vitest|@playwright\/test)@/,
  );
  expect(text.length).toBeLessThan(100_000);
});
test('試作画面をオフラインでも開き、書き込める', async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  await pointer(pad, 'pointerdown');
  await pointer(pad, 'pointerup', { buttons: 0 });
  await expect(page.getByTestId('strokes')).toHaveText('1');
});
test('まとめ入力を描き、予測線は別レイヤーにだけ出す', async ({ page }) => {
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  const result = await pad.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const init = {
      pointerId: 9,
      pointerType: 'pen',
      button: 0,
      buttons: 1,
      pressure: 0.5,
      clientY: rect.top + 100,
    };
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { ...init, clientX: rect.left + 80 }),
    );
    const move = new PointerEvent('pointermove', {
      ...init,
      clientX: rect.left + 150,
    });
    Object.defineProperty(move, 'getCoalescedEvents', {
      value: () => [
        new PointerEvent('pointermove', { ...init, clientX: rect.left + 100 }),
        new PointerEvent('pointermove', { ...init, clientX: rect.left + 150 }),
      ],
    });
    Object.defineProperty(move, 'getPredictedEvents', {
      value: () => [
        new PointerEvent('pointermove', { ...init, clientX: rect.left + 250 }),
      ],
    });
    canvas.dispatchEvent(move);
    const overlay = canvas.nextElementSibling as HTMLCanvasElement;
    const x = Math.round((230 * canvas.width) / rect.width),
      y = Math.round((100 * canvas.height) / rect.height);
    return {
      main: canvas.getContext('2d')!.getImageData(x, y, 1, 1).data[0],
      overlay: overlay.getContext('2d')!.getImageData(x, y, 1, 1).data[3],
    };
  });
  expect(result.main).toBeGreaterThan(200);
  expect(result.overlay).toBeGreaterThan(0);
  await pointer(pad, 'pointerup', { pointerId: 9, buttons: 0 });
  await expect(page.getByTestId('strokes')).toHaveText('1');
});

test('指の接触面積や離れ際のボタン値が変わっても描いた線は残る', async ({
  page,
}) => {
  await page
    .getByRole('checkbox', { name: '指の描画を許可（比較用）' })
    .check();
  const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
  await pointer(pad, 'pointerdown', { pointerType: 'touch', width: 10 });
  await pointer(pad, 'pointermove', {
    pointerType: 'touch',
    x: 180,
    width: 10,
  });
  expect(await ink(pad, 140, 100)).toBe(true);
  await pointer(pad, 'pointermove', {
    pointerType: 'touch',
    x: 230,
    width: 45,
  });
  await pointer(pad, 'pointermove', {
    pointerType: 'touch',
    x: 230,
    width: 10,
    buttons: 0,
  });
  await pointer(pad, 'pointerup', {
    pointerType: 'touch',
    x: 230,
    width: 45,
    buttons: 0,
    pressure: 0,
  });
  await expect(page.getByTestId('strokes')).toHaveText('1');
  await expect(page.getByTestId('canceled')).toHaveText('0');
  expect(await ink(pad, 140, 100)).toBe(true);
  // 真のキャンセルは、途中の2本目だけ取り消す。
  await pointer(pad, 'pointerdown', {
    pointerType: 'touch',
    y: 170,
    width: 10,
  });
  await pointer(pad, 'pointercancel', { pointerType: 'touch' });
  await expect(page.getByTestId('strokes')).toHaveText('1');
  await expect(page.getByTestId('canceled')).toHaveText('1');
  expect(await ink(pad, 100, 170)).toBe(false);
});
for (const mode of ['接触面積の変化', '速い横切り'] as const) {
  test('指の消しゴム：' + mode + 'の後も消去結果が残る', async ({ page }) => {
    await page
      .getByRole('checkbox', { name: '指の描画を許可（比較用）' })
      .check();
    const pad = page.getByRole('img', { name: 'ペンの試し書き面' });
    await pointer(pad, 'pointerdown', { pointerType: 'touch', width: 10 });
    await pointer(pad, 'pointermove', {
      pointerType: 'touch',
      x: 180,
      width: 10,
    });
    await pointer(pad, 'pointerup', {
      pointerType: 'touch',
      x: 180,
      buttons: 0,
    });
    await expect(page.getByTestId('strokes')).toHaveText('1');
    await page
      .getByRole('button', { name: '消しゴムを使う', exact: true })
      .click();
    if (mode === '接触面積の変化') {
      await pointer(pad, 'pointerdown', {
        pointerType: 'touch',
        x: 140,
        width: 10,
      });
      await pointer(pad, 'pointermove', {
        pointerType: 'touch',
        x: 160,
        width: 45,
      });
    } else {
      await pointer(pad, 'pointerdown', {
        pointerType: 'touch',
        x: 140,
        y: 30,
        width: 10,
      });
      await pointer(pad, 'pointermove', {
        pointerType: 'touch',
        x: 140,
        y: 170,
        width: 10,
      });
    }
    await pointer(pad, 'pointerup', {
      pointerType: 'touch',
      buttons: 0,
      width: 45,
    });
    await expect(page.getByTestId('strokes')).toHaveText('0');
    await expect(page.getByTestId('canceled')).toHaveText('0');
    expect(await ink(pad, 140, 100)).toBe(false);
  });
}
