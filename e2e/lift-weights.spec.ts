import { test, expect } from './fixtures';
import { completeAllSets, createRoutineFromTemplate, navTab } from './helpers';

test('logs a weight on each set and sees the lift in Activity', async ({ page }) => {
  await createRoutineFromTemplate(page, 'Strength Builder');
  await page.getByRole('button', { name: /^Start today's workout/ }).click();
  await expect(page.getByRole('heading', { name: 'Deadlift' })).toBeVisible();

  // No weight by default: just a quiet "Set weight" link under Complete.
  await page.getByRole('button', { name: 'Start Set 1' }).click();
  await expect(page.getByTestId('complete-set')).toHaveAttribute('aria-label', 'Complete 5 Reps');
  await expect(page.getByTestId('complete-set-weight')).toBeHidden();
  await page.getByTestId('set-weight-link').click();
  const input = page.getByTestId('weight-input');
  await input.fill('135');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Heavier' }).click();
  await expect(input).toHaveValue('140');
  await expect(page.getByTestId('complete-set')).toHaveAttribute('aria-label', 'Complete 5 Reps at 140 lb');
  await page.getByTestId('complete-set').click();

  // The finished set shows its weight, and the next set keeps it.
  await expect(page.getByTestId('set-dot-0')).toContainText('140');
  await page.getByRole('button', { name: 'Start Set 2' }).click();
  await expect(page.getByTestId('complete-set')).toHaveAttribute('aria-label', 'Complete 5 Reps at 140 lb');
  await expect(page.getByTestId('set-weight-link')).toBeHidden();

  // Fix the first set: it was only 4 reps.
  await page.getByTestId('set-dot-0').click();
  const sheet = page.getByTestId('edit-set-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Decrement reps' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  await completeAllSets(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Deadlift').first()).toBeVisible();
  await expect(page.getByText(/5\/5 × 5 @ 140 lb/)).toBeVisible();

  await navTab(page, 'Activity').click();
  const lifts = page.getByTestId('lifts-card');
  await expect(lifts).toContainText('Deadlift');
  await expect(lifts).toContainText('140');
  await lifts.getByRole('button', { name: /Deadlift/ }).click();
  await expect(page.getByTestId('lift-progress')).toContainText('140×4');
});

test('the split arrow adjusts the reps done for a set', async ({ page }) => {
  await createRoutineFromTemplate(page, 'Strength Builder');
  await page.getByRole('button', { name: /^Start today's workout/ }).click();
  await page.getByRole('button', { name: 'Start Set 1' }).click();

  await expect(page.getByTestId('set-options-panel')).toBeHidden();
  await page.getByTestId('set-options').click();
  await page.getByTestId('reps-control').getByRole('button', { name: 'Decrement reps' }).click();
  await expect(page.getByTestId('complete-set')).toHaveAttribute('aria-label', 'Complete 4 Reps');
  await page.getByTestId('complete-set').click();

  // The next set starts back at the plan.
  await page.getByRole('button', { name: 'Start Set 2' }).click();
  await expect(page.getByTestId('complete-set')).toHaveAttribute('aria-label', 'Complete 5 Reps');
});
