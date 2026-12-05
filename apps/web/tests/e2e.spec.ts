import { test, expect } from '@playwright/test';

test.describe('SupplySphere Full-Stack Browser E2E', () => {
  test('logs in, inspects executive KPIs, runs live FastAPI MRP, and navigates core operational modules', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByText('SupplySphere ERP')).toBeVisible();

    await page.getByRole('button', { name: 'Administrator' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Executive Operations Control Tower')).toBeVisible();
    await expect(page.getByText('Total Inventory Value')).toBeVisible();

    // Navigate to Suppliers
    await page.getByRole('link', { name: 'Suppliers' }).click();
    await expect(page).toHaveURL(/\/suppliers/);
    await expect(page.getByText('Apex Electric Motors Ltd')).toBeVisible();

    // Navigate to MRP Planning and run live FastAPI calculation
    await page.getByRole('link', { name: 'MRP Planning' }).click();
    await expect(page).toHaveURL(/\/planning/);
    await page.getByRole('button', { name: 'Run MRP Engine' }).click();
    await expect(page.getByText('Engine: fastapi-planning-service')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('MAT-MOTOR-5HP').first()).toBeVisible();

    // Navigate to Work Orders, Quality, Dispatch, Finance, and Audit Logs
    await page.getByRole('link', { name: 'Work Orders' }).click();
    await expect(page.getByText('WO-2026-1001')).toBeVisible();

    await page.getByRole('link', { name: 'Quality' }).click();
    await expect(page.getByText('QI-2026-001')).toBeVisible();

    await page.getByRole('link', { name: 'Dispatch' }).click();
    await expect(page.getByText('DSP-2026-001')).toBeVisible();

    await page.getByRole('link', { name: 'Finance' }).click();
    await expect(page.getByText('INV-APEX-8821')).toBeVisible();

    await page.getByRole('link', { name: 'Audit Logs' }).click();
    await expect(page.getByText('Immutable Audit Trail')).toBeVisible();
  });
});
