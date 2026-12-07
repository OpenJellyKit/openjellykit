import { expect, test } from '@playwright/test';

test.describe('data/gpx-kml-geojson-converter', () => {
  test('auto-detects GPX, converts across GeoJSON/KML/CSV, and renders offline SVG preview', async ({
    page,
  }) => {
    await page.goto('/data/gpx-kml-geojson-converter/');

    await expect(page.getByTestId('detected-format')).toHaveText('GPX 1.1');
    await expect(page.getByTestId('geo-preview-svg')).toBeVisible();

    const output = page.getByTestId('geo-output');
    await expect(output).toContainText('"type": "FeatureCollection"');
    await expect(output).toContainText('Coastal Ridge Trail');

    // Switch output to KML
    await page.getByText('KML', { exact: true }).click();
    await expect(output).toContainText('<kml xmlns="http://www.opengis.net/kml/2.2">');

    // Switch output to CSV
    await page.getByText('CSV', { exact: true }).click();
    await expect(output).toContainText('feature_index,name,geometry_type,latitude,longitude');

    // Load KML park sample and export to GPX (triggers polygon-to-track info notice)
    await page.getByRole('button', { name: 'KML park', exact: true }).click();
    await expect(page.getByTestId('detected-format')).toHaveText('KML 2.2');
    await page.getByText('GPX', { exact: true }).click();
    await expect(output).toContainText('<gpx version="1.1"');
    await expect(page.getByText(/Polygons were exported as closed GPX tracks/)).toBeVisible();

    // Verify no horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
