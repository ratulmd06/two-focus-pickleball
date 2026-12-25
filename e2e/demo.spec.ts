import { expect, test, type Page } from '@playwright/test';

const bar = (page: Page) => page.getByRole('complementary', { name: 'Demo controls' });
const menu = (page: Page) => page.getByRole('button', { name: 'Open practice menu' });
const saved = (page: Page) => expect(page.locator('.save-chip')).toContainText('All changes saved');

async function switchTo(page: Page, name: string) {
  await bar(page).getByRole('button', { name }).click();
  await expect(bar(page).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Third shot drops' })).toBeVisible();
});

test('rating a drill files it, empties the slot and survives a reload', async ({ page }) => {
  await page
    .getByRole('group', { name: 'Rate Third shot drops' })
    .getByRole('button', { name: 'Better' })
    .click();
  await expect(page.getByText('Moved to Done.')).toBeVisible();
  await menu(page).click();
  await saved(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Add another focus drill' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Third shot drops' })).toHaveCount(0);
  await menu(page).click();
  await page.getByRole('button', { name: /Drill List/ }).click();
  await page.getByRole('tab', { name: /Done/ }).click();
  await expect(page.getByRole('button', { name: 'View Third shot drops' })).toBeVisible();
});

test('drills are private, plans are shared', async ({ page }) => {
  await menu(page).click();
  await page.getByRole('button', { name: /^Strategy/ }).click();
  await page.getByRole('button', { name: /^Third Shot/ }).click();
  await expect(page.getByRole('button', { name: /Open drill: Third shot drops/ })).toBeVisible();

  await switchTo(page, 'Riley');
  await expect(page.getByRole('heading', { name: 'Forehand drives' })).toBeVisible();
  await expect(page.getByText('Third shot drops')).toHaveCount(0);
  await menu(page).click();
  await page.getByRole('button', { name: /^Strategy/ }).click();
  await page.getByRole('button', { name: /^Third Shot/ }).click();
  await expect(page.getByText('Drop it short and move in together')).toBeVisible();
  await expect(page.getByText('Linked drill (not yours)')).toBeVisible();
  await expect(page.getByText('Third shot drops')).toHaveCount(0);
});

test('a note written offline waits, then syncs', async ({ page }) => {
  await bar(page).getByRole('button', { name: 'Go offline' }).click();
  await page.getByRole('button', { name: 'Add Notes to Drill' }).click();
  await page.getByLabel('What do you want to practice?').fill('Two-handed backhand');
  await page.getByRole('button', { name: 'Save note' }).click();
  await menu(page).click();
  await expect(page.locator('.save-chip')).toContainText('Changes waiting to save');

  await bar(page).getByRole('button', { name: 'Go online' }).click();
  await saved(page);
  await page.reload();
  await menu(page).click();
  await page.getByRole('button', { name: /Drill List/ }).click();
  await page.getByRole('tab', { name: /New Notes/ }).click();
  await expect(page.getByRole('button', { name: 'View Two-handed backhand' })).toBeVisible();
});

test('Work On Now stops at four drills', async ({ page }) => {
  await menu(page).click();
  await saved(page);
  await page.getByRole('button', { name: /Drill List/ }).click();
  await page.getByRole('tab', { name: /Work On Later/ }).click();
  await page.getByRole('button', { name: 'Move Backhand counter to Work On Now' }).click();
  await expect(page.getByRole('tab', { name: /4\s*Work On Now/ })).toBeVisible();
  await expect(async () => {
    await page.getByRole('button', { name: 'Move Lob recovery to Work On Now' }).click();
    await expect(page.getByText('Work On Now is full: 4 of 4.')).toBeVisible({ timeout: 1000 });
  }).toPass();
});
