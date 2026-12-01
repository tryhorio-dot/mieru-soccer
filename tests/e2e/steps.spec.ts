import type { BoardDocument } from '../../src/domain/workspace/document';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
async function button(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}
async function pixels(page: Page, selector: string) {
  return page.locator(selector).evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const data = canvas
      .getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0;
    for (const n of data) hash = (hash * 31 + n) >>> 0;
    return hash;
  });
}
test('ステップを複製して配置を保持し、並べ替え・削除を取り消して再起動できる', async ({
  page,
}, info) => {
  await page.goto('./#board');
  const ball = page.getByRole('button', { name: 'ボール', exact: true });
  await expect(ball).toBeVisible();
  const before = await ball.boundingBox();
  await button(page, 'いまのステップを複製');
  expect(
    (await page.getByLabel('再生の速さ', { exact: true }).boundingBox())!
      .height,
  ).toBeGreaterThanOrEqual(48);
  // 選択色の切り替えアニメーションが描画されるまで待つ。
  await expect
    .poll(() =>
      page.locator('.step-list > button').evaluateAll((buttons) => {
        const colors = buttons.map(
          (button) => getComputedStyle(button).backgroundColor,
        );
        return colors[0] !== colors[1];
      }),
    )
    .toBe(true);
  await ball.focus();
  for (let i = 0; i < 8; i++) await ball.press('ArrowRight');
  const after = await ball.boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x);
  await button(page, 'ステップ 1');
  expect((await ball.boundingBox())!.x).toBeCloseTo(before!.x, 1);
  await button(page, 'ステップ 2');
  expect((await ball.boundingBox())!.x).toBeCloseTo(after!.x, 1);
  await button(page, 'ステップを前へ並べ替える');
  await expect(
    page.getByRole('button', { name: 'ステップ 1', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await button(page, '取り消す');
  await expect(
    page.getByRole('button', { name: 'ステップ 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'このステップを削除');
  await expect(page.locator('.step-list > button')).toHaveCount(1);
  await button(page, '取り消す');
  await expect(
    page.getByRole('button', { name: 'ステップ 2', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.board-notice')).toHaveText('端末に保存済み');
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'ステップ 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect((await ball.boundingBox())!.x).toBeCloseTo(after!.x, 1);
  await page.screenshot({
    path: info.outputPath('steps-desktop.png'),
    fullPage: true,
  });
});

test('再生中もラインが動き、一時停止・速度・ループ・前の位置を使える', async ({
  page,
}) => {
  await page.goto('./#board');
  await button(page, 'オフサイドラインを表示');
  await button(page, 'いまのステップを複製');
  // 後ろから2人目を動かしてオフサイドラインの位置も変える。
  for (const name of ['あお 2ばん', 'あお 3ばん', 'あお 4ばん']) {
    const player = page.getByRole('button', { name, exact: true });
    await player.focus();
    for (let i = 0; i < 4; i++) await player.press('ArrowRight');
  }
  // 直前の移動も描き終わってから、前の位置の表示による差を比べる。
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const withoutGhost = await pixels(page, '.board-stage > canvas:last-of-type');
  await button(page, '前の位置を表示');
  await expect
    .poll(() => pixels(page, '.board-stage > canvas:last-of-type'))
    .not.toBe(withoutGhost);
  const withGhost = await pixels(page, '.board-stage > canvas:last-of-type');
  await button(page, '前の位置を表示');
  await expect
    .poll(() => pixels(page, '.board-stage > canvas:last-of-type'))
    .not.toBe(withGhost);
  await button(page, 'ステップ 1');
  const start = await pixels(page, '.board-overlays');
  // 描画や操作待ちの実時間で再生が終わらないよう、ここから時計を制御する。
  await page.clock.install({ time: new Date('2026-12-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-01T00:00:01Z'));
  await page
    .getByRole('button', { name: '再生する', exact: true })
    .dispatchEvent('click');
  await page.clock.runFor(300);
  expect(await pixels(page, '.board-overlays')).not.toBe(start);
  await page
    .getByRole('button', { name: '一時停止する', exact: true })
    .dispatchEvent('click');
  // 入力保護に伴う単発の再描画も完了させてから比較する。
  await page.clock.runFor(32);
  const paused = await pixels(page, '.board-overlays');
  await page.clock.runFor(200);
  expect(await pixels(page, '.board-overlays')).toBe(paused);
  await page
    .getByRole('button', { name: '再生する', exact: true })
    .dispatchEvent('click');
  await page.clock.runFor(2000);
  await expect(
    page.getByRole('button', { name: 'ステップ 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('再生の速さ', { exact: true }).selectOption('FAST');
  await page
    .getByRole('button', { name: 'くり返し再生', exact: true })
    .dispatchEvent('click');
  await page
    .getByRole('button', { name: '再生する', exact: true })
    .dispatchEvent('click');
  await page.clock.runFor(750);
  await expect(
    page.getByRole('button', { name: '一時停止する', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '再生を終えて編集する', exact: true })
    .dispatchEvent('click');
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toBeVisible();
});

test('スマホ幅・オフラインでも説明モードでステップ送りと表示切り替えができる', async ({
  page,
  context,
}, info) => {
  await page.goto('./#board');
  await button(page, 'いまのステップを複製');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await button(page, '説明モードを開く');
  // 狭い操作列でも先頭へ戻れることを、文字幅の異なる環境と同様に確かめる。
  await page.addStyleTag({
    content: '.presentation .step-controls { max-width: 180px; }',
  });
  await expect(page.locator('.board-toolbar')).toBeHidden();
  await expect(page.locator('.writing-palette')).toBeHidden();
  const board = await page.locator('.board-stage').boundingBox();
  expect(board!.height).toBeGreaterThan(500);
  await expect(
    page.getByRole('button', { name: 'ボール', exact: true }),
  ).toHaveCount(0);
  await button(page, '前のステップ');
  await button(page, '次のステップ');
  await button(page, 'オフサイドラインを表示');
  await page.screenshot({
    path: info.outputPath('presentation-mobile.png'),
    fullPage: true,
  });
  await button(page, '説明モードを閉じる');
  await expect(page.locator('.writing-palette')).toBeVisible();
});

test('吸着・全ステップの書き込みを保存・共有し、各ステップのPNGを用意できる', async ({
  page,
}) => {
  await page.goto('./#board');
  await button(page, '作品・保存・共有');
  await button(page, '作品ファイルを作る');
  const initialDownload = page.waitForEvent('download');
  await button(page, 'ダウンロード');
  const initialFile = await initialDownload;
  const document = JSON.parse(
    await readFile((await initialFile.path())!, 'utf8'),
  ) as BoardDocument;
  document.name = 'ステップ共有テスト';
  document.content.annotations = [
    {
      id: 'arrow',
      type: 'arrow',
      start: { x: 20, y: 20 },
      end: { x: 45, y: 30 },
      color: '#ffffff',
      widthM: 0.3,
      style: 'pass',
    },
  ];
  document.content.steps = [1, 2].map((index) => ({
    id: 'step-' + index,
    pieces: document.content.pieces,
    annotations: document.content.annotations,
    formationIds: document.content.formationIds,
  }));
  document.content.activeStepId = 'step-2';
  await page
    .getByLabel('作品・バックアップを読み込む', { exact: true })
    .setInputFiles({
      name: 'steps.tacboard',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(document)),
    });
  await expect(page.locator('.brand')).toContainText(
    'ステップ共有テストのコピー',
  );
  await page.locator('.writing-options > summary').click();
  await page
    .getByLabel('書き込みを選ぶ', { exact: true })
    .selectOption('arrow');
  await page.getByLabel('矢印の吸着先', { exact: true }).selectOption('ball');
  await page
    .getByRole('checkbox', { name: 'すべてのステップに表示', exact: true })
    .check();
  await button(page, 'ステップ 1');
  await expect(
    page.getByRole('button', { name: '矢印 1', exact: true }),
  ).toBeVisible();
  await button(page, '作品・保存・共有');
  await button(page, '全ステップのPNG画像を作る');
  await expect(page.locator('.prepared-file')).toHaveCount(2);
  await button(page, '作品ファイルを作る');
  const event = page.waitForEvent('download');
  await button(page, 'ダウンロード');
  const file = await event;
  const path = await file.path();
  const result = JSON.parse(await readFile(path!, 'utf8')) as {
    content: {
      steps: unknown[];
      sharedAnnotations: { attachedPieceId: string }[];
    };
  };
  expect(result.content.steps).toHaveLength(2);
  expect(result.content.sharedAnnotations[0].attachedPieceId).toBe('ball');
});

test('寸法・向き・人数制は全ステップへ、配置は選択したステップだけに反映する', async ({
  page,
}) => {
  await page.goto('./#board');
  await button(page, 'いまのステップを複製');
  const formation = page.getByRole('combobox', {
    name: 'あおのフォーメーション',
    exact: true,
  });
  const original = await formation.inputValue();
  const other = await formation
    .locator('option')
    .evaluateAll(
      (options, current) =>
        options
          .map((o) => (o as HTMLOptionElement).value)
          .find((v) => v !== current)!,
      original,
    );
  await formation.selectOption(other);
  await button(page, 'ステップ 1');
  await expect(formation).toHaveValue(original);
  await button(page, 'ステップ 2');
  await expect(formation).toHaveValue(other);
  await button(page, '人数・配置・グラウンドの設定');
  await page
    .getByRole('spinbutton', { name: '縦の長さ（m）', exact: true })
    .fill('80');
  await page
    .getByRole('spinbutton', { name: '横の長さ（m）', exact: true })
    .fill('60');
  await button(page, 'グラウンドに反映する');
  await button(page, '攻める向きを反転する');
  await page
    .locator('#board-settings')
    .getByRole('button', { name: 'ボードに戻る', exact: true })
    .first()
    .click();
  await button(page, 'ステップ 1');
  await expect(page.locator('.board-caption')).toContainText('80 × 60m');
  await button(page, 'ステップ 2');
  await expect(page.locator('.board-caption')).toContainText('80 × 60m');
  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('combobox', { name: '人数制', exact: true })
    .selectOption('F11');
  for (const step of ['ステップ 1', 'ステップ 2']) {
    await button(page, step);
    await expect(page.locator('.board-piece-target')).toHaveCount(23);
    await expect(page.locator('.board-caption')).toContainText('105 × 68m');
  }
  await expect(page.locator('.board-notice')).toHaveText('端末に保存済み');
  await page.reload();
  await button(page, 'ステップ 1');
  await expect(page.locator('.board-piece-target')).toHaveCount(23);
});
