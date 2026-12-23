/** Stage B: web client, settings; also a wrong session secret. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getSettings, updateSettings } from '../../../apps/web/src/features/settings/api.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';
import { connectWebClient } from '../support/web.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
  connectWebClient(service);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await service.stop();
});

const stored = () =>
  service.rows('SELECT rounding_mode AS roundingMode, idle_threshold_minutes AS minutes, export_directory AS folder FROM app_setting');

describe('settings', () => {
  it('are saved, stored and read back', async () => {
    await updateSettings({ roundingMode: 'nearest', idleThresholdMinutes: 17, exportDirectory: service.exportDirectory });

    expect(stored()).toEqual([{ roundingMode: 'nearest', minutes: 17, folder: service.exportDirectory }]);
    expect((await getSettings()).settings).toMatchObject({
      roundingMode: 'nearest',
      idleThresholdMinutes: 17,
      exportDirectory: service.exportDirectory,
    });
  });

  it('an impossible value arrives as an error and changes nothing', async () => {
    const before = stored();

    await expect(updateSettings({ idleThresholdMinutes: 0 })).rejects.toMatchObject({
      name: 'TaktApiError',
      status: 422,
      code: 'validation_error',
    });
    expect(stored()).toEqual(before);
  });

  it('a wrong session secret arrives as 401, not as data', async () => {
    connectWebClient(service, 'falsches-geheimnis-0000000000000000000000');

    await expect(getSettings()).rejects.toMatchObject({ name: 'TaktApiError', status: 401 });
  });
});
