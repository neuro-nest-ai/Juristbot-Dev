const { test, expect } = require('playwright/test');

test('marketplace list-first navigation smoke test', async ({ page, request }) => {
  const login = await request.post('http://localhost:3002/auth/login', {
    data: { email: 'steffi.francis98@gmail.com', pass_word: 'Demo@12345' },
  });
  expect(login.ok()).toBeTruthy();
  const token = await login.json();
  await page.goto('http://localhost:3000');
  await page.evaluate((authToken) => {
    sessionStorage.setItem('authToken', authToken);
    localStorage.setItem('authToken', authToken);
  }, token);
  await page.goto('http://localhost:3000/marketplace', { waitUntil: 'networkidle' });
  await page.getByText('Legal Marketplace', { exact: true }).first().click();
  await page.getByText('Workspace', { exact: true }).last().click();
  await expect(page.getByText('Upload a Draft', { exact: true }).first()).toBeVisible({ timeout: 15000 });
  await page.getByText('Review & Accept Bids', { exact: true }).last().click();
  await expect(page.getByText('Select a project', { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Client Requirements', { exact: true })).toHaveCount(0);
  const checkBiddings = page.getByRole('button', { name: 'Check Biddings' }).first();
  if (await checkBiddings.count()) {
    await checkBiddings.click();
    await expect(page).toHaveURL(/\/marketplace\/biddings$/);
    await expect(page.getByText('Advocate Quotes', { exact: true })).toBeVisible();
  }
  await page.getByText('Upload a Draft', { exact: true }).first().click();
  await expect(page).toHaveURL(/\/marketplace\/uploaddraft$/);
  await expect(page.getByText('Upload Completed Draft', { exact: true })).toHaveCount(0);
  await page.getByText('Draft Request', { exact: true }).first().click();
  await expect(page).toHaveURL(/\/marketplace\/draftrequest$/);
  await expect(page.getByText('Upload Completed Draft', { exact: true })).toHaveCount(0);
});

test('marketplace payment receipt is downloadable', async ({ page, request }) => {
  const login = await request.post('http://localhost:3002/auth/login', {
    data: { email: 'steffi.francis98@gmail.com', pass_word: 'Demo@12345' },
  });
  expect(login.ok()).toBeTruthy();
  const token = await login.json();
  await page.goto('http://localhost:3000');
  await page.evaluate((authToken) => sessionStorage.setItem('authToken', authToken), token);
  await page.goto('http://localhost:3000/payment-success?marketplace=1&orderId=JB-TEST-001&requestTitle=Commercial%20Lease&amount=6000&paymentMethod=UPI');
  await expect(page.getByRole('heading', { name: 'Payment Successful', exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download Payment Receipt/i }).click();
  const download = await downloadPromise;
   expect(download.suggestedFilename()).toBe('payment-receipt-JB-TEST-001.pdf');
  const failure = await download.failure();
  expect(failure).toBeNull();
});

test('payment completed notification exposes a downloadable receipt', async ({ page, request }) => {
  const login = await request.post('http://localhost:3002/auth/login', {
    data: { email: 'steffi.francis98@gmail.com', pass_word: 'Demo@12345' },
  });
  expect(login.ok()).toBeTruthy();
  const token = await login.json();
  await page.goto('http://localhost:3000');
  await page.evaluate((authToken) => sessionStorage.setItem('authToken', authToken), token);
  await page.route('http://localhost:3002/marketplace/notifications', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{ id: 'payment-test', type: 'payment_completed', title: 'Payment Completed', message: 'Your payment was completed.', amount: 6000, order_id: 'JB-TEST-002', is_read: 0, created_at: new Date().toISOString() }]),
  }));
  await page.goto('http://localhost:3000/marketplace/notifications');
  await page.getByText('Payment Completed', { exact: true }).first().click();
  const receiptButton = page.getByRole('button', { name: 'Download Payment Receipt' });
  await expect(receiptButton).toBeVisible();
  const receiptBox = await receiptButton.boundingBox();
  const notificationBox = await page.locator('.marketplace_notification_content_modal').boundingBox();
  expect(receiptBox.x).toBeGreaterThanOrEqual(notificationBox.x);
  expect(receiptBox.y).toBeGreaterThanOrEqual(notificationBox.y);
  expect(receiptBox.x + receiptBox.width).toBeLessThanOrEqual(notificationBox.x + notificationBox.width);
  expect(receiptBox.y + receiptBox.height).toBeLessThanOrEqual(notificationBox.y + notificationBox.height);
  expect(notificationBox.y + notificationBox.height - (receiptBox.y + receiptBox.height)).toBeGreaterThanOrEqual(16);
  await receiptButton.click({ force: true });
});
