import { expect, test } from '@playwright/test';

test.describe('files/ics-calendar-tool', () => {
  test('inspects .ics events, switches CSV/JSON exports, and builds a new .ics event', async ({
    page,
  }) => {
    await page.goto('/files/ics-calendar-tool/');

    await expect(page.getByTestId('ics-event-count')).toHaveText('3');
    await expect(page.getByTestId('ics-event-card')).toHaveCount(3);
    await expect(
      page.getByRole('heading', { name: 'Sprint 14 Kickoff & Scope Lock' }),
    ).toBeVisible();
    await expect(
      page.getByTestId('ics-event-card').nth(1).getByText('Weekly · on Tue, Thu · 6 times'),
    ).toBeVisible();

    // Switch export to JSON and verify structured output
    const exportBox = page.getByTestId('ics-export-output');
    await expect(exportBox).toContainText('summary,start,end,all_day');
    await page.getByText('JSON', { exact: true }).click();
    await expect(exportBox).toContainText('"eventCount": 3');

    // Load Meeting invite sample
    await page.getByRole('button', { name: 'Meeting invite', exact: true }).click();
    await expect(page.getByTestId('ics-event-count')).toHaveText('1');
    await expect(
      page.getByRole('heading', { name: 'Offline Storage & Sync Architecture Review' }),
    ).toBeVisible();

    // Switch to Create .ics event builder and inspect generated RFC 5545 output
    await page.getByText('Create .ics event', { exact: true }).click();
    const built = page.getByTestId('ics-built-output');
    await expect(built).toContainText('BEGIN:VCALENDAR');
    await expect(built).toContainText('SUMMARY:Quarterly Roadmap Review');

    // Hand off built event directly back to Inspector
    await page.getByRole('button', { name: 'Inspect this .ics', exact: true }).click();
    await expect(page.getByTestId('ics-event-count')).toHaveText('1');
    await expect(page.getByRole('heading', { name: 'Quarterly Roadmap Review' })).toBeVisible();

    // Confirm zero horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
