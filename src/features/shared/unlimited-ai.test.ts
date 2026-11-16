import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), cct: vi.fn() }));
vi.mock('@/features/shared/wordpress-client', () => ({ wordpressFetch: mocks.fetch, wordpressCCTFetch: mocks.cct }));
vi.mock('@/features/shared/current-user', () => ({ getCurrentUserIdNumber: () => 70 }));
vi.mock('@/features/shared/own-profile-row', () => ({ linkOwnRow: vi.fn() }));
vi.mock('@/contexts/SiteContext', () => ({ detectSite: () => 'challenged' }));
import { completeOnboarding, fetchMyAiCredits, type AppId } from './app-profile';
const apps: AppId[] = ['challenged', 'carecnc', 'notchsafety', 'afresh', 'adry', 'ablocked', 'benotch'];
beforeEach(() => { vi.clearAllMocks(); window.dispatchEvent(new Event('wp-write')); });
it.each(apps)('%s has unlimited credits without reading a finite balance', async app => {
  await expect(fetchMyAiCredits(app)).resolves.toBe(Infinity);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.cct).not.toHaveBeenCalled();
});
it.each(apps)('%s finishing or skipping onboarding never grants or deducts credits', async app => {
  mocks.fetch.mockResolvedValue([{ child_object_id: 151 }]);
  mocks.cct.mockResolvedValue({ _ID: 151, a01: app, a91: '0' });
  await completeOnboarding({ name: ' Care name ' }, app);
  await completeOnboarding({}, app);
  const writes = mocks.cct.mock.calls.filter(([, options]) => options.method === 'PUT');
  expect(writes.map(([, options]) => options.body)).toEqual([
    { a70: 'b55', a55: 'Care name' }, { a70: 'b55' },
  ]);
});