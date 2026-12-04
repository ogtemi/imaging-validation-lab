import { test, expect } from '@playwright/test';

test('IMG-05 operator receives a capture and reviewer confirms and inspects approval', async ({ page }) => {
  await page.goto('/');
  const status = page.getByRole('status');
  const submit = page.getByRole('button', {name:'Run action'});
  const action = page.getByLabel('Action');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Synthetic study ID')).toBeFocused();
  await submit.click();
  await expect(status).toHaveText('RECEIVED');
  await action.selectOption('review');
  await submit.click();
  await expect(status).toHaveText('IN_REVIEW');
  await action.selectOption('approve');
  await submit.click();
  await expect(status).toHaveText('Explicit approval confirmation required');
  await page.getByLabel('Confirm demo approval').check();
  await submit.click();
  await expect(status).toHaveText('APPROVED');
  await action.selectOption('audit');
  await submit.click();
  await expect(status).toHaveText('3 audit events');
  await expect(page.getByRole('listitem').last()).toContainText('APPROVED · reviewer-01');
});
