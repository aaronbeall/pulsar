// Captures the real-app screenshots used on the marketing homepage (index.html, home/shots/).
// Usage: npm run build && npx vite preview --port 4173 & node scripts/capture-home-shots.mjs
// AI replies are canned (no key or network needed); the clock is pinned to a Monday.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.SHOTS_BASE || 'http://localhost:4173';
const OUT = process.env.SHOTS_OUT || 'home/shots';
const ONLY = process.env.SHOTS_ONLY; // optional comma list of shot names
mkdirSync(OUT, { recursive: true });

const ROUTINE = {
  name: 'Strong & Steady',
  description: 'Three dumbbell days plus a mobility reset, easy on the knees.',
  commentary: 'I kept it to dumbbells, skipped jumping because of your knees, and gave Saturday a short mobility flow so you keep the habit without the pounding.',
  schedule: [
    { day: 'Monday', kind: 'Upper Push', exercises: [{ name: 'Dumbbell Bench Press', sets: 4, reps: 8 }, { name: 'Push-up', sets: 3, reps: 12 }, { name: 'Arnold Dumbbell Press', sets: 3, reps: 10 }, { name: 'Plank', sets: 3, duration: 45 }] },
    { day: 'Wednesday', kind: 'Upper Pull', exercises: [{ name: 'Dumbbell Row', sets: 4, reps: 10 }, { name: 'Hammer Curls', sets: 3, reps: 12 }, { name: 'Reverse Flyes', sets: 3, reps: 12 }] },
    { day: 'Friday', kind: 'Lower Body', exercises: [{ name: 'Goblet Squat', sets: 4, reps: 10 }, { name: 'Romanian Deadlift', sets: 3, reps: 10 }, { name: 'Glute Bridge', sets: 3, reps: 15 }] },
    { day: 'Saturday', kind: 'Mobility', exercises: [{ name: 'Cat Stretch', sets: 2, duration: 60 }, { name: 'World\'s Greatest Stretch', sets: 2, duration: 60 }] },
  ],
};

// "Your call, every time": a sore shoulder, in the person's own words, and the change it brings.
const SHOULDER_ASK = 'My shoulder hurts, can you swap the overhead press?';
const CHANGE = {
  commentary: 'Sorry about the shoulder. I swapped Monday\'s Arnold press for a floor press, so nothing goes overhead. Accept it if it feels right.',
  patch: {
    dailySchedule: [
      { op: 'setDay', day: 'Monday', kind: 'Upper Push', exercises: [{ name: 'Dumbbell Bench Press', sets: 4, reps: 8 }, { name: 'Push-up', sets: 3, reps: 12 }, { name: 'Dumbbell Floor Press', sets: 3, reps: 10 }, { name: 'Plank', sets: 3, duration: 45 }] },
    ],
  },
};

// A Wednesday late in the month, so there's room for a streak before it.
const TODAY = new Date('2026-11-25T08:30:00-05:00');

async function newPage(browser, time = TODAY) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
    serviceWorkers: 'block',
    timezoneId: 'America/New_York',
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.clock.install({ time });
  await page.addInitScript(() => localStorage.setItem('pulsar:openaiApiKey', 'sk-shots'));
  // Headless Chromium has no Web Share; pretend it does, so the share sheet shows its phone look.
  await page.addInitScript(() => {
    navigator.share = async () => {};
    navigator.canShare = () => true;
  });
  return page;
}

async function mockAI(page, reply) {
  await page.unroute('https://api.openai.com/**').catch(() => {});
  await page.route('https://api.openai.com/**', async (route) => {
    const body = route.request().postDataJSON();
    const content = JSON.stringify(typeof reply === 'function' ? reply(body) : reply);
    if (body?.stream) {
      const events = (content.match(/[\s\S]{1,8}/g) || []).map((p) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: p } }] })}\n\n`);
      return route.fulfill({ contentType: 'text/event-stream', body: `${events.join('')}data: [DONE]\n\n` });
    }
    return route.fulfill({ json: { choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }] } });
  });
}

async function answerSetup(page, answers) {
  for (let i = 0; i < answers.length; i++) {
    const box = page.getByRole('textbox');
    await box.waitFor();
    await box.fill(answers[i]);
    const next = page.getByRole('button', { name: 'Next' });
    if (i < answers.length - 1) await next.click();
  }
}

async function shot(page, name) {
  if (ONLY && !ONLY.split(',').includes(name)) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 80 });
  console.log('saved', name);
}


const browser = await chromium.launch();
let page;
try {
  page = await newPage(browser);
  await mockAI(page, ROUTINE);
  await page.goto(`${BASE}/app/workout/setup`);
  await answerSetup(page, ['get stronger without hurting my knees', 'dumbbells and a mat', '3-4 days, 40 minutes', 'bad knees, no jumping']);
  await shot(page, 'setup');
  await page.getByRole('button', { name: 'Make my routine!' }).click();
  const progress = page.getByTestId('routine-build-progress');
  await progress.getByText('Your routine is ready').waitFor();
  await shot(page, 'build');
  await progress.getByRole('button', { name: /See my routine/ }).click();
  await page.waitForURL(/\/workout\/routine\//);
  const routineUrl = page.url();

  await mockAI(page, CHANGE);
  const input = page.getByPlaceholder('Suggest changes or ask a question...');
  await input.fill(SHOULDER_ASK);
  await input.press('Enter');
  await page.getByText('Sorry about the shoulder').first().waitFor();
  await page.waitForTimeout(800);
  // The whole exchange on one screen: the ask, the reply and the suggested change under it.
  // The chat box is a short scroller in the app; here it's as tall as the screen allows.
  const chat = page.getByText(SHOULDER_ASK).locator('xpath=ancestor::div[contains(@class,"chakra-stack")][1]');
  await chat.evaluate((el) => { el.style.maxHeight = '640px'; el.scrollTop = el.scrollHeight; });
  await page.getByText('Pulsar AI', { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => window.scrollBy(0, -24));
  await shot(page, 'review');
  // Accept it, so the editor below shows the routine as it now is.
  await page.getByRole('button', { name: 'Accept all' }).first().click();
  await page.getByRole('button', { name: 'Accept all' }).waitFor({ state: 'detached' });

  // The Pulsar Planner, for the "No AI" step: its own page, so the AI routine stays as is.
  {
    const planner = await newPage(browser);
    await planner.goto(`${BASE}/app/workout/setup`);
    await answerSetup(planner, ['lose weight and tone my arms', 'dumbbells, bands', '3 days a week, not Thursdays, 45 min', 'bad knees, hate burpees']);
    await planner.getByRole('button', { name: 'Use the free Planner' }).click();
    await planner.getByRole('heading', { name: 'Your plan' }).waitFor();
    await planner.getByText('Extra focus').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await planner.evaluate(() => window.scrollBy(0, -90));
    await shot(planner, 'planner');
    await planner.context().close();
  }

  // "How was it?" and the offer to adjust, for the "tell it how it went" step: two earlier
  // workouts of a routine that felt too hard and too long, seeded straight into IndexedDB.
  {
    const feedback = await newPage(browser);
    await feedback.goto(`${BASE}/app/`);
    await feedback.evaluate(async () => {
      const db = await new Promise((resolve) => { const q = indexedDB.open('PulsarDB', 1); q.onsuccess = () => resolve(q.result); });
      const tx = db.transaction(['exercises', 'routines', 'workouts'], 'readwrite');
      const names = ['Goblet Squat', 'Dumbbell Bench Press', 'Dumbbell Row', 'Romanian Deadlift', 'Plank'];
      names.forEach((name, i) => tx.objectStore('exercises').put({ id: `fb${i}`, name, description: '', howToUrl: '', coverImageUrl: '', iconImageUrl: '' }));
      const exercises = names.map((_, i) => ({ exerciseId: `fb${i}`, sets: 4, reps: 10 }));
      tx.objectStore('routines').put({
        id: 'fb', name: 'Strong & Steady', description: '', active: true, createdAt: Date.now() - 20 * 864e5, chatHistory: [],
        dailySchedule: ['Monday', 'Wednesday', 'Friday'].map((day) => ({ day, kind: 'Full Body', exercises })),
      });
      for (const [id, daysAgo, feedbackNote] of [['fb1', 0, 'Legs were toast by the deadlifts'], ['fb2', 2, '']]) {
        const startedAt = Date.now() - daysAgo * 864e5 - 3600e3;
        tx.objectStore('workouts').put({
          id, nickname: 'Iron Monday', routineId: 'fb', day: 'Monday', startedAt, completedAt: startedAt + 58 * 60e3,
          effort: 'hard', lengthFeel: 'long', feedback: feedbackNote || undefined,
          exercises: exercises.map((e) => ({ ...e, completedSets: 4, completedAt: startedAt + 55 * 60e3 })),
        });
      }
      await new Promise((resolve) => { tx.oncomplete = resolve; });
    });
    await feedback.goto(`${BASE}/app/workout/session/fb1`);
    await feedback.getByTestId('routine-adjust-offer').waitFor();
    await feedback.getByText('How was it?').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await feedback.evaluate(() => window.scrollBy(0, -24));
    await shot(feedback, 'feedback');
    await feedback.context().close();
  }

  // The routine editor, for the "do it yourself" step.
  await page.goto(routineUrl);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByText('Dumbbell Bench Press').first().waitFor();
  await page.waitForTimeout(800);
  // Monday's card just below the editor's sticky Save bar.
  await page.getByText('Dumbbell Bench Press').first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => window.scrollBy(0, -175));
  await shot(page, 'editor');

  // Today's workout: mid-set, then finished.
  await page.goto(`${BASE}/app/`);
  await page.getByRole('button', { name: 'Start Workout' }).click();
  const startSet = page.getByRole('button', { name: /^Start Set \d+$/ });
  const completeSet = page.getByRole('button', { name: /^Complete \d+ Reps$/ });
  const done = page.getByRole('heading', { name: /Completed!$/ });
  await startSet.waitFor();
  // Two sets done, the third in progress, with believable times on the clock.
  for (let i = 0; i < 5; i++) {
    await startSet.or(completeSet).first().waitFor();
    if (await completeSet.isVisible()) await completeSet.click(); else await startSet.click();
    await page.clock.runFor(i % 2 ? '01:25' : '00:48');
  }
  await page.waitForTimeout(1200);
  await completeSet.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => window.scrollBy(0, 60));
  await shot(page, 'workout-set');
  for (let guard = 0; guard < 200; guard++) {
    // The celebration covers the session as soon as the last set is done.
    const celebration = done.or(page.getByRole('dialog'));
    await startSet.or(completeSet).or(celebration).first().waitFor();
    if (await celebration.count()) break;
    // Between sets the buttons can be mid-transition; only click one that's there.
    if (await completeSet.isVisible()) await completeSet.click({ timeout: 2000 }).catch(() => {});
    else if (await startSet.isVisible()) await startSet.click({ timeout: 2000 }).catch(() => {});
    else await page.waitForTimeout(200);
  }
  await page.waitForTimeout(1500);

  // Sharing a streak from Activity, for the "Share the win" step. A fresh page with dev mode's
  // "Long streak" test data, so the card has a streak worth sharing.
  {
    const sharePage = await newPage(browser);
    await sharePage.goto(`${BASE}/app/settings?dev=1`);
    await sharePage.getByLabel('Test data preset').selectOption('long-streak');
    await sharePage.getByRole('button', { name: 'Load Test Data' }).click();
    await sharePage.getByRole('button', { name: 'Replace & Load' }).click();
    await sharePage.waitForURL(/\/app\/?$/);
    await sharePage.goto(`${BASE}/app/activity`);
    await sharePage.getByTestId('activity-share').click();
    await sharePage.getByTestId('share-preview').waitFor();
    await sharePage.waitForTimeout(800);
    await shot(sharePage, 'share');
    await sharePage.close();
  }

  // Home's streak calendar, for the "Keep the streak" step: dev mode's "Long streak" test data
  // on a Tuesday, a rest day, so the streak isn't waiting on today's workout.
  {
    const streakPage = await newPage(browser, new Date('2026-11-24T08:30:00-05:00'));
    await streakPage.goto(`${BASE}/app/settings?dev=1`);
    await streakPage.getByLabel('Test data preset').selectOption('long-streak');
    await streakPage.getByRole('button', { name: 'Load Test Data' }).click();
    await streakPage.getByRole('button', { name: 'Replace & Load' }).click();
    await streakPage.waitForURL(/\/app\/?$/);
    await streakPage.goto(`${BASE}/app/?dev=0`);
    await streakPage.getByText('day streak').waitFor();
    await streakPage.waitForTimeout(1500);
    await streakPage.getByText('day streak').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await streakPage.evaluate(() => window.scrollBy(0, -200));
    await shot(streakPage, 'streak');
    await streakPage.close();
  }

} catch (err) {
  await page?.screenshot({ path: `${OUT}/_failure.png` }).catch(() => {});
  throw err;
} finally {
  await browser.close();
}
