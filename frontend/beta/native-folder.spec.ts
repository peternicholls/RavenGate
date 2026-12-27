import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { NativeDisplay } from './native-folder-x11';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { browserPage, button, closePair, compare, startPair } from './workspace';

const destination = '/tmp/ravengate-native-test';
const sentinel = 'Existing local file. RavenGate must leave this untouched.\n';

test('native directory access preserves existing files and resumes a checked transfer', async ({ browser, browserName }) => {
  test.skip(process.env.BETA_NATIVE_FOLDER !== '1', 'Run with scripts/beta-cross-browser.sh --native-folder.');
  if (process.platform !== 'linux' || process.env.DISPLAY !== ':99' || browserName !== 'chromium')
    throw new Error('This test requires the isolated Linux Chromium display.');
  test.setTimeout(180_000);
  const display = await new NativeDisplay().open();
  expect(await readdir(destination)).toEqual(['existing.txt']);
  expect(await readFile(join(destination, 'existing.txt'), 'utf8')).toBe(sentinel);
  const receiver = await browserPage(browser, 1280);
  const { a, b } = await startPair(browser, false, receiver).catch((error: unknown) => {
    display.close();
    throw error;
  });
  try {
    const original = await compare(a, b);
    const file = { name: 'rushes.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(34 * 1024 * 1024 + 107, 0x41) };
    const expected = createHash('sha256').update(file.buffer).digest('hex');
    await a.locator('input[aria-label="Select files"]').setInputFiles(file);
    await a.getByText('Transfer settings', { exact: true }).click();
    await a.getByRole('slider', { name: 'Upload limit' }).press('Home');
    await button(a, 'Send files').click();
    await b.bringToFront();
    await Promise.all([button(b, 'Accept to folder').click({ noWaitAfter: true }), display.selectTestFolder()]);

    let folder = '';
    await expect.poll(async () => {
      const names = await readdir(destination);
      folder = names.find((name) => /^RavenGate-[0-9a-f-]{36}$/.test(name)) || '';
      if (!folder) return 0;
      const entries = await readdir(join(destination, folder));
      const partial = entries.find((name) => /^\.rg-.*\.partial$/.test(name));
      if (!partial) return 0;
      return (await stat(join(destination, folder, partial))).size;
    }, { timeout: 40_000 }).toBeGreaterThanOrEqual(16 * 1024 * 1024);
    const folderPath = join(destination, folder);
    const initialEntries = await readdir(folderPath);
    expect(initialEntries.some((name) => name.startsWith('INCOMPLETE - DO NOT USE'))).toBeTruthy();
    await writeFile(join(folderPath, 'existing-note.txt'), sentinel, { flag: 'wx' });

    await b.reload();
    await Promise.all([a, b].map((page) => expect(page.getByTestId('sas')).toBeVisible({ timeout: 50_000 })));
    const [first, second] = await Promise.all([a, b].map((page) => page.getByTestId('sas').innerText()));
    expect(first === second && first !== original).toBeTruthy();
    await button(a, 'Codes match').click();
    await expect(a.getByText(/You confirmed/)).toBeVisible();
    await button(b, 'Codes match').click();
    await button(b, 'Resume in previous folder').click({ timeout: 15_000 });
    for (const page of [a, b])
      await expect(page.getByText('Transfer complete', { exact: true })).toBeVisible({ timeout: 65_000 });

    const saved = await readFile(join(folderPath, file.name));
    expect(createHash('sha256').update(saved).digest('hex')).toBe(expected);
    expect(await readFile(join(destination, 'existing.txt'), 'utf8')).toBe(sentinel);
    expect(await readFile(join(folderPath, 'existing-note.txt'), 'utf8')).toBe(sentinel);
    expect((await readdir(folderPath)).some((name) => name.startsWith('INCOMPLETE - DO NOT USE'))).toBeFalsy();
    expect((await readdir(destination)).filter((name) => name.startsWith('RavenGate-'))).toHaveLength(1);
  } finally {
    display.close();
    await closePair(a, b);
  }
});
