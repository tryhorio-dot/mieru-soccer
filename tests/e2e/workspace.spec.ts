import { test, expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';
async function menu(page: Page) {
  await page
    .getByRole('button', { name: '場面・保存・共有', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: '今すぐ保存', exact: true }),
  ).toBeEnabled();
}
async function close(page: Page) {
  await page
    .locator('.workspace-dialog')
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .click();
}
async function rename(page: Page, name: string) {
  await page.getByRole('textbox', { name: '場面名', exact: true }).fill(name);
  await page.getByRole('button', { name: '名前を変更', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '今すぐ保存', exact: true }),
  ).toBeEnabled();
}
async function save(page: Page) {
  await expect(page.locator('.board-notice')).toHaveText('端末に保存済み');
}
async function download(
  page: Page,
  kind: string,
  info: TestInfo,
  name: string,
) {
  await page.getByRole('button', { name: kind, exact: true }).click();
  await expect(page.locator('.prepared-file')).toContainText(name);
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ダウンロード', exact: true }).click();
  const file = await event;
  const path = info.outputPath(name);
  await file.saveAs(path);
  return path;
}

test('移動・表示・人数を戻せて、再読み込みとページを閉じた後も最後の場面を復元する', async ({
  page,
  context,
}) => {
  await page.goto('./#board');
  const piece = page.getByRole('button', { name: 'あお 2ばん', exact: true });
  await expect(piece).toBeVisible();
  const before = await piece.boundingBox();
  await piece.focus();
  await piece.press('ArrowRight');
  const after = await piece.boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x);
  await page
    .getByRole('button', { name: 'オフサイドラインを表示', exact: true })
    .click();
  await page.getByRole('button', { name: '取り消す', exact: true }).click();
  await expect(
    page.getByLabel('オフサイドの表示状態', { exact: true }),
  ).toHaveText('オフ');
  await page.getByRole('button', { name: '取り消す', exact: true }).click();
  expect((await piece.boundingBox())!.x).toBeCloseTo(before!.x, 1);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await menu(page);
  await rename(page, '復元テスト');
  await close(page);
  await save(page);
  await page.reload();
  await expect(piece).toBeVisible();
  expect((await piece.boundingBox())!.x).toBeCloseTo(after!.x, 1);
  expect(await page.evaluate(() => performance.now())).toBeLessThan(2000);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('./');
  // 起動時はホームで遊び方を選ぶ。フリーボードを選ぶと最後の場面が開く。
  await reopened.getByRole('link', { name: /^フリーボード/ }).click();
  await expect(
    reopened.getByRole('button', { name: 'あお 2ばん', exact: true }),
  ).toBeVisible();
  await expect(reopened.locator('.brand')).toContainText('復元テスト');
});

test('PNG・場面ファイル・共有リンクを作り、コピーとして読み込める', async ({
  page,
  browser,
}, info) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await menu(page);
  await rename(page, '書き出しテスト');
  const png = await download(page, 'PNG画像を作る', info, '書き出しテスト.png');
  expect((await readFile(png)).subarray(0, 8).toString('hex')).toBe(
    '89504e470d0a1a0a',
  );
  const work = await download(
    page,
    '場面ファイルを作る',
    info,
    '書き出しテスト.tacboard',
  );
  const data = JSON.parse(await readFile(work, 'utf8')) as {
    content: { pieces: unknown[] };
  };
  expect(data.content.pieces).toHaveLength(17);
  await page
    .getByRole('button', { name: '共有リンクを作る', exact: true })
    .click();
  const input = page.getByRole('textbox', { name: '共有リンク', exact: true });
  await expect(input).toHaveValue(/#share=[dj]\./);
  const url = await input.inputValue();
  expect(url.length).toBeLessThanOrEqual(8000);
  const other = await browser.newContext();
  const shared = await other.newPage();
  await shared.goto(url);
  await expect(shared.locator('.brand')).toContainText(
    '書き出しテストのコピー',
  );
  await expect(
    shared.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('場面・バックアップを読み込む', { exact: true })
    .setInputFiles(work);
  await expect(page.locator('.brand')).toContainText('書き出しテストのコピー');
  await menu(page);
  await expect(
    page.getByRole('button', {
      name: '場面を開く：書き出しテスト',
      exact: true,
    }),
  ).toBeVisible();
  await other.close();
});

test('バックアップは既存場面を残して追加し、不正ファイルでは変更しない', async ({
  page,
  browser,
}, info) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await menu(page);
  await rename(page, 'バックアップ元');
  await page.getByRole('button', { name: '新しい場面', exact: true }).click();
  await rename(page, '残す場面');
  const backup = await download(
    page,
    'すべての場面のバックアップを作る',
    info,
    'tiki-taka-backup.json',
  );
  await page
    .getByLabel('場面・バックアップを読み込む', { exact: true })
    .setInputFiles(backup);
  await expect(page.locator('.brand')).toContainText('バックアップ元のコピー');
  await menu(page);
  await expect(page.locator('.workspace-library article')).toHaveCount(4);
  await page.screenshot({
    path: info.outputPath('library.png'),
    fullPage: true,
  });
  await expect(
    page.getByRole('button', { name: '場面を開く：残す場面', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('場面・バックアップを読み込む', { exact: true })
    .setInputFiles({
      name: 'bad.tacboard',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion":9}'),
    });
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: '読み込めませんでした。' })
      .last(),
  ).toBeVisible();
  await expect(page.locator('.brand')).toContainText('バックアップ元のコピー');
  const remove = page.getByRole('button', {
    name: '場面を削除：残す場面',
    exact: true,
  });
  page.once('dialog', (d) => d.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await remove.click();
  await expect(remove).toHaveCount(0);
  const other = await browser.newContext(),
    fresh = await other.newPage();
  await fresh.goto(page.url());
  await expect(
    fresh.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await menu(fresh);
  await fresh
    .getByLabel('場面・バックアップを読み込む', { exact: true })
    .setInputFiles(backup);
  await expect(fresh.locator('.brand')).toContainText('バックアップ元のコピー');
  await menu(fresh);
  await expect(fresh.locator('.workspace-library article')).toHaveCount(3);
  await other.close();
});

test('オフラインで設定を保存・再開し、保存失敗でも画面を保つ', async ({
  page,
  context,
}, info) => {
  await page.goto('./#board');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'コマの大きさ', exact: true })
    .selectOption('L');
  await page.getByLabel('自チームの色', { exact: true }).fill('#008080');
  // 選手の見た目：ドット絵の選手にも切りかえられる。
  await page
    .getByRole('combobox', { name: '選手の見た目', exact: true })
    .selectOption('PIXEL');
  await page
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
  await save(page);
  await page.reload();
  await page
    .getByRole('button', { name: '人数・配置・グラウンドの設定', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'コマの大きさ', exact: true }),
  ).toHaveValue('L');
  await expect(page.getByLabel('自チームの色', { exact: true })).toHaveValue(
    '#008080',
  );
  await expect(
    page.getByRole('combobox', { name: '選手の見た目', exact: true }),
  ).toHaveValue('PIXEL');
  await page
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'boards')
        throw new DOMException('容量不足', 'QuotaExceededError');
      return original.apply(this, args);
    };
  });
  const ball = page.getByRole('button', { name: 'ボール', exact: true });
  await ball.focus();
  await ball.press('ArrowDown');
  await expect(page.locator('.board-notice')).toContainText(
    '保存できませんでした。',
  );
  await expect(ball).toBeVisible();
  await menu(page);
  const rescued = await download(
    page,
    '場面ファイルを作る',
    info,
    '無題の場面.tacboard',
  );
  expect(
    (
      JSON.parse(await readFile(rescued, 'utf8')) as {
        content: { appearance: { homeColor: string } };
      }
    ).content.appearance.homeColor,
  ).toBe('#008080');
});

test('場面を複製し、現在の場面を削除しても別場面を残す', async ({ page }) => {
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await menu(page);
  await rename(page, '複製元');
  await page.getByRole('button', { name: '場面を複製', exact: true }).click();
  await expect(page.locator('.brand')).toContainText('複製元のコピー');
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: '場面を削除：複製元のコピー', exact: true })
    .click();
  await expect(page.locator('.brand')).toContainText('複製元');
  await expect(page.locator('.workspace-library article')).toHaveCount(1);
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('button', { name: '場面を削除：複製元', exact: true })
    .click();
  await expect(page.locator('.brand')).toContainText('無題の場面');
  await expect(page.locator('.workspace-library article')).toHaveCount(1);
});

test('スマホでファイルをドロップでき、File Handlingの受け取りでもコピーを開く', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    type Receive = (params: {
      files: { getFile: () => Promise<File> }[];
    }) => Promise<void>;
    const target = window as Window & { testLaunch?: Receive };
    Object.defineProperty(window, 'launchQueue', {
      value: {
        setConsumer: (receive: Receive) => {
          target.testLaunch = receive;
        },
      },
    });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./#board');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
  await menu(page);
  await rename(page, 'ドロップ場面');
  const path = await download(
    page,
    '場面ファイルを作る',
    info,
    'ドロップ場面.tacboard',
  );
  const text = await readFile(path, 'utf8');
  await close(page);
  const transfer = await page.evaluateHandle((text) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([text], 'board.tacboard', { type: 'application/json' }),
    );
    return transfer;
  }, text);
  await page
    .locator('.app-shell')
    .dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.locator('.brand')).toContainText('ドロップ場面のコピー');
  await page.evaluate(async (text) => {
    const target = window as Window & {
      testLaunch?: (params: {
        files: { getFile: () => Promise<File> }[];
      }) => Promise<void>;
    };
    await target.testLaunch?.({
      files: [
        {
          getFile: async () =>
            new File([text], 'launch.tacboard', { type: 'application/json' }),
        },
      ],
    });
  }, text);
  await menu(page);
  await expect(page.locator('.workspace-library article')).toHaveCount(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const dimensions = await page
    .locator('.workspace-dialog')
    .evaluate((node) => ({
      scroll: node.scrollWidth,
      client: node.clientWidth,
    }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
  await page.screenshot({
    path: info.outputPath('mobile-library.png'),
    fullPage: true,
  });
});
