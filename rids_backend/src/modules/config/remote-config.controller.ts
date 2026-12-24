import { Controller, Get, Header } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { VehicleCategory } from '../../common/enums';

@Controller('config')
export class RemoteConfigController {
  constructor(private readonly dbService: DatabaseService) {}

  @Get('remote')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  getRemoteConfig() {
    const settingsRow = this.dbService.db
      .prepare("SELECT value_json, updated_at FROM system_settings WHERE key = 'platform'")
      .get() as { value_json: string; updated_at: string } | undefined;

    const settings = settingsRow
      ? (JSON.parse(settingsRow.value_json) as Record<string, unknown>)
      : {};

    const fareMeta = this.dbService.db
      .prepare(
        'SELECT COUNT(*) as cnt, MAX(created_at) as lastUpdated FROM fare_configs WHERE active = 1',
      )
      .get() as { cnt: number; lastUpdated: string | null } | undefined;

    const cityMeta = this.dbService.db
      .prepare(
        "SELECT COUNT(*) as cnt, MAX(updated_at) as lastUpdated FROM cities WHERE operating_status = 'ACTIVE'",
      )
      .get() as { cnt: number; lastUpdated: string | null } | undefined;

    const planMeta = this.dbService.db
      .prepare(
        'SELECT COUNT(*) as cnt FROM subscription_plans WHERE active = 1',
      )
      .get() as { cnt: number } | undefined;

    const updatedCandidates = [
      settingsRow?.updated_at ?? null,
      fareMeta?.lastUpdated ?? null,
      cityMeta?.lastUpdated ?? null,
    ].filter((v): v is string => Boolean(v));
    updatedCandidates.sort();
    const updatedAt =
      updatedCandidates[updatedCandidates.length - 1] ??
      new Date(0).toISOString();

    const payload = {
      updatedAt,
      appVersions: {
        minCustomerVersion: String(settings.minCustomerVersion ?? '1.0.0'),
        latestCustomerVersion: String(
          settings.latestCustomerVersion ?? '1.0.0',
        ),
        forceUpdateCustomer: Boolean(settings.forceUpdateCustomer ?? false),
        minCaptainVersion: String(settings.minCaptainVersion ?? '1.0.0'),
        latestCaptainVersion: String(settings.latestCaptainVersion ?? '1.0.0'),
        forceUpdateCaptain: Boolean(settings.forceUpdateCaptain ?? false),
        updateMessage: String(
          settings.updateMessage ??
            'A new version of RIDS is available with improvements and security updates.',
        ),
      },
      features: {
        locationGateRequired: true,
        maintenanceMode: Boolean(settings.maintenanceMode ?? false),
        customerBookingEnabled: settings.customerBookingEnabled !== false,
        captainAutoAcceptEnabled: settings.captainAutoAcceptEnabled !== false,
        sosEnabled: settings.sosEnabled !== false,
      },
      tracking: {
        captainIdleIntervalSec: Math.max(
          5,
          Number(settings.captainIdleIntervalSec ?? 12),
        ),
        captainActiveRideIntervalSec: Math.max(
          3,
          Number(settings.captainActiveRideIntervalSec ?? 5),
        ),
        captainMinDistanceMeters: Math.max(
          5,
          Number(settings.captainMinDistanceMeters ?? 15),
        ),
        staleLocationThresholdSec: Math.max(
          30,
          Number(settings.staleLocationThresholdSec ?? 90),
        ),
      },
      services: {
        vehicleCategories: Object.values(VehicleCategory),
        activeCitiesCount: Number(cityMeta?.cnt ?? 0),
        fareConfigCount: Number(fareMeta?.cnt ?? 0),
        activeSubscriptionPlansCount: Number(planMeta?.cnt ?? 0),
        pricingUpdatedAt: fareMeta?.lastUpdated ?? null,
      },
      support: {
        safetyPhone: String(settings.safetySupportPhone ?? '+911800000743'),
        supportEmail: String(settings.supportEmail ?? 'support@rids.in'),
      },
    };

    const configVersion = createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')
      .slice(0, 16);

    return {
      configVersion,
      ...payload,
      serverTime: new Date().toISOString(),
    };
  }
}
