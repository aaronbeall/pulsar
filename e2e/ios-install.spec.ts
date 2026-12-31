import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures';
import { createRoutineFromTemplate } from './helpers';

// On iPhone and iPad the Home Screen app keeps its own storage, apart from Safari's, so
// Pulsar asks people to install before they build anything, and carries data made in Safari
// over with a backup. Chromium stands in for Safari here, with an iPhone user agent.
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

test.use({ userAgent: IPHONE_SAFARI });

test.beforeEach(async ({ page }) => {
  // Force the backup download path: the phone profile would otherwise try the share sheet.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
});

test('a new iPhone user in Safari is asked to install before building anything', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByText('Install Pulsar before you start.')).toBeVisible();
  // The welcome card says it, so the floating banner stays out of the way here.
  await expect(page.getByTestId('install-banner-how')).toHaveCount(0);

  await page.getByRole('button', { name: 'Install Pulsar First' }).click();
  const sheet = page.getByTestId('install-sheet');
  await expect(sheet).toContainText('Install Pulsar first');
  await expect(sheet).toContainText('Add to Home Screen');
  await expect(sheet.getByRole('button', { name: 'Save Backup' })).toHaveCount(0);

  // Back closes the sheet, and starting in Safari anyway still works.
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('button', { name: 'Start here in Safari instead' }).click();
  await expect(page).toHaveURL(/\/workout\/setup$/);
});

test('an iPhone user with data in Safari saves a backup before installing', async ({ page }) => {
  // Close the floating install banner so it doesn't cover setup's buttons.
  await page.goto('/app/workout/setup');
  await page.getByRole('button', { name: 'Dismiss install prompt' }).click();
  await createRoutineFromTemplate(page, 'Strength Builder');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByTestId('menu-install')).toContainText('Bring your routines along with a backup');
  await page.getByTestId('menu-install').click();

  const sheet = page.getByTestId('install-sheet');
  await expect(sheet).toContainText('Install Pulsar, keep your data');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    sheet.getByRole('button', { name: 'Save Backup' }).click(),
  ]);
  const backup = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(backup.routines).toHaveLength(1);
  await expect(sheet).toContainText('Backup saved');
  await expect(sheet).toContainText('Restore a backup');
});

test('the installed iPhone app offers to restore a backup made in Safari', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  await page.goto('/app/');
  await expect(page.getByText('Get started by creating your first workout routine.')).toBeVisible();
  await expect(page.getByText('Started in your browser?')).toBeVisible();
  await expect(page.getByTestId('install-banner-how')).toHaveCount(0);

  const backup = {
    app: 'pulsar', formatVersion: 1, exportedAt: Date.now(), exercises: [], workouts: [],
    routines: [{ id: 'r1', name: 'From Safari', description: '', active: true, createdAt: Date.now(), dailySchedule: [], chatHistory: [] }],
  };
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Restore a backup' }).click(),
  ]);
  await chooser.setFiles({ name: 'pulsar-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  const dialog = page.getByRole('alertdialog', { name: 'Restore this backup?' });
  await expect(dialog).toContainText('1 routine');
  await dialog.getByRole('button', { name: 'Replace & Restore' }).click();
  await expect(page.getByText('Backup restored')).toBeVisible();
  await expect(page.getByText('Welcome to Pulsar!')).toHaveCount(0);
});

test.describe('in Chrome on iPhone', () => {
  test.use({ userAgent: IPHONE_SAFARI.replace('Version/18.2', 'CriOS/131.0.6778.73') });

  test('the install copy says "your browser" instead of Safari', async ({ page }) => {
    await page.goto('/app/');
    await expect(page.getByText('keeps its own data, apart from your browser.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start here in your browser instead' })).toBeVisible();
    await page.getByRole('button', { name: 'Install Pulsar First' }).click();
    const sheet = page.getByTestId('install-sheet');
    await expect(sheet).toContainText('apart from your browser');
    await expect(sheet).not.toContainText('Safari');
  });
});
