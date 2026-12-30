import { test, expect } from './fixtures';
import { createRoutineFromTemplate, navTab } from './helpers';

test('a new user is welcomed and sent to routine setup', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByText('Welcome to Pulsar!')).toBeVisible();
  await page.getByRole('button', { name: 'Create My First Workout' }).click();

  // With no routines yet, the workout tab goes straight to setup.
  await expect(page).toHaveURL(/\/workout\/setup$/);
  await expect(page.getByRole('heading', { name: 'What are your goals?' })).toBeVisible();
});

test('creates a routine from a template and keeps it after a reload', async ({ page }) => {
  await createRoutineFromTemplate(page, 'Strength Builder');

  await expect(page.getByText('Strength Builder')).toBeVisible();
  await expect(page.getByText('Active', { exact: true })).toBeVisible();
  // The weekly schedule lists the template's days and exercises.
  await expect(page.getByText('Monday', { exact: true })).toBeVisible();
  await expect(page.getByText('Deadlift').first()).toBeVisible();
  // Nothing to sum up yet, so there's no activity summary.
  await expect(page.getByTestId('activity-summary')).toHaveCount(0);

  // Routines live in IndexedDB, so they survive a reload.
  await page.reload();
  await expect(page.getByText('Strength Builder')).toBeVisible();

  await navTab(page, 'Workout').click();
  await expect(page).toHaveURL(/\/workout$/);
  await expect(page.getByText('Strength Builder').first()).toBeVisible();
  await expect(page.getByText('Create New Routine')).toBeVisible();
});

test("editing a routine happens in place in its header, with Pulsar AI still below", async ({ page }) => {
  await createRoutineFromTemplate(page, 'Strength Builder');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();

  // Start and the Active switch step aside for Cancel and Save.
  await expect(page.getByTestId('routine-today')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(page.getByPlaceholder('Suggest changes or ask a question...')).toBeVisible();

  await page.getByRole('textbox', { name: 'Routine name' }).fill('Strength Builder Plus');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Strength Builder Plus' })).toBeVisible();
  await expect(page.getByTestId('routine-today')).toBeVisible();
});
