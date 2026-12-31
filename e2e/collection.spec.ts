import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';

const mountain = 'public/demo/mountains-01.jpg';
const food = 'public/demo/food-01.jpg';
async function select(page: Page, label: string, files: string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: label, exact: true }).first().click();
  await (await chooser).setFiles(files);
}
test('personal files, settings, edits and byte-identical ZIP', async ({ page }) => {
  const unexpected: string[] = [];
  page.context().on('request', (r) => {
    if (r.url().startsWith('http') && (new URL(r.url()).hostname !== 'localhost' || r.method() !== 'GET'))
      unexpected.push(r.method() + ' ' + r.url());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await select(page, 'Select photos', [mountain]);
  await expect(button('Organise 1 photo')).toBeVisible();
  await select(page, 'Add photos', [mountain, food]);
  await expect(button('Organise 3 photos')).toBeVisible();
  await button('Customise').click();
  await page.getByRole('dialog').getByRole('combobox').selectOption('custom');
  await page.getByLabel('Folder name').fill('Trip');
  await button('Apply settings').click();
  await button('Organise 3 photos').click();
  await expect(button('Open Trip')).toBeVisible({ timeout: 175000 });
  await button('1 duplicate set').click();
  await button('Keep this photo').click();
  await button('Done').click();
  await button('Options for Trip').click();
  await button('Rename').click();
  await page.getByLabel('Folder name').fill('Weekend');
  await button('Save name').click();
  await button('Undo').click();
  await expect(button('Open Trip')).toBeVisible();
  await button('Redo').click();
  await button('Open Weekend').click();
  await button('Select food-01.jpg').click();
  await expect(page.getByLabel('Destination')).toHaveValue('');
  await page.getByLabel('Destination').selectOption('new');
  await page.getByLabel('New folder name').fill('Lunch');
  await button('Move selected').click();
  await button('Back to folders').click();
  await button('Options for Lunch').click();
  await button('Merge').click();
  await page.getByRole('dialog').getByRole('combobox').selectOption({ label: 'Weekend' });
  await button('Merge').click();
  await expect(button('Open Lunch')).toHaveCount(0);
  await button('Undo').click();
  await button('Download organised ZIP').click();
  const download = page.waitForEvent('download');
  await page.getByRole('dialog').getByRole('button', { name: 'Download organised ZIP' }).click();
  const archive = unzipSync(readFileSync(await (await download).path()));
  const paths = Object.keys(archive).filter((path) => !path.endsWith('/'));
  expect(paths).toHaveLength(2);
  for (const [folder, file] of [
    ['Lunch', food],
    ['Weekend', mountain],
  ]) {
    const path = paths.find((p) => p.endsWith('/' + folder + '/' + file.split('/').pop()));
    expect(path).toBeTruthy();
    expect(Buffer.from(archive[path!]).equals(readFileSync(file))).toBe(true);
  }
  expect(unexpected).toEqual([]);
});

test('demo is separate from personal photos', async ({ page }, info) => {
  await page.goto('/');
  await page.getByText('Try demo', { exact: true }).click();
  await expect(page.getByText('24 photos ·', { exact: false }).first()).toBeVisible({ timeout: 175000 });
  if (process.env.CONVERGED_SHOTS) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'node_modules/verified-' + info.project.name + '.jpg' });
  }
  const filters = page.getByRole('button', { name: 'Search, filter and sort' });
  if (await filters.isVisible()) await filters.click();
  await page.getByLabel('Search folders or photos').fill('portrait-01.jpg');
  await expect(page.locator('.folder-card')).toHaveCount(1);
  await page.getByLabel('Search folders or photos').clear();
  await page.getByLabel('Sort folders').selectOption('name');
  await page.getByLabel('Filter folders').selectOption('duplicates');
  await expect(page.getByRole('button', { name: 'Open Duplicates' })).toBeVisible();
  await page.getByLabel('Filter folders').selectOption('');
  await select(page, 'Use my photos', [food]);
  await page.getByText('Continue demo').click();
  await expect(page.getByText('Demo collection')).toBeVisible();
  await select(page, 'Use my photos', [food]);
  await page.getByText('Start with my photos').click();
  await expect(page.getByText('1 photo selected')).toBeVisible();
  await expect(page.getByText('Demo collection')).toHaveCount(0);
});

test('sample controls work without preparing a model or selecting files', async ({ page }) => {
  const modelRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/models/')) modelRequests.push(req.url());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#example');
  await expect(page.getByText('Skip intro')).toBeHidden();
  const sample = page.locator('#example');
  await sample.getByRole('button', { name: 'Before', exact: true }).click();
  await expect(sample.getByText('12 photos together')).toBeVisible();
  await sample.getByRole('button', { name: /Coffee stop/ }).press('Enter');
  await expect(sample.locator('.selected strong')).toHaveText('Food & Drinks');
  await page.getByRole('button', { name: 'Exclude copy' }).click();
  await expect(page.locator('.sample-zip summary')).toContainText('12 files');
  await page.getByLabel('Move sample photo').selectOption('2');
  await expect(page.locator('.sample-zip')).not.toContainText('Needs review');
  await page.getByRole('button', { name: 'Undo move' }).click();
  await page.getByRole('button', { name: 'Restore copy' }).click();
  await expect(page.locator('.sample-zip')).toContainText('Needs review');
  await expect(page.locator('.sample-zip summary')).toContainText('13 files');
  expect(modelRequests).toEqual([]);
});

test('first visit can be skipped, replayed and interrupted by file drag', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where memories fall into place.');
  await expect(page.getByText('Skip intro')).toBeHidden();
  await page.getByRole('button', { name: 'Replay intro' }).click();
  await expect(page.getByText('Skip intro')).toBeVisible();
  await page.evaluate((data) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], 'test.jpg', { type: 'image/jpeg' }));
    for (const type of ['dragenter', 'dragover', 'drop'])
      window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, cancelable: true }));
  }, readFileSync(food).toString('base64'));
  await expect(page.getByRole('button', { name: 'Organise 1 photo' })).toBeVisible();
  await expect(page.getByText('Skip intro')).toBeHidden();
  await page.getByRole('button', { name: 'Review selection' }).click();
  await page.getByRole('checkbox', { name: 'Remove test.jpg' }).check();
  await page.getByRole('button', { name: 'Remove 1 photo' }).click();
  await expect(page.getByText('Choose photos to organise')).toBeVisible();
});
