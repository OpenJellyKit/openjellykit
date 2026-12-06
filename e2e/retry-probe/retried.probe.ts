import { expect } from '@playwright/test';
import { createReusablePageTest } from '../support';

const probeTest = createReusablePageTest();

probeTest(
  'fails on its first attempt and passes on its retry',
  async ({ reusedPage }, testInfo) => {
    await reusedPage.goto('/about/');
    expect(testInfo.retry, 'the first attempt fails on purpose').toBe(1);
  },
);
