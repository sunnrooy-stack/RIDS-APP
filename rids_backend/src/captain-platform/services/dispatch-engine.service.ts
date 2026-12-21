import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainAutoAccept,
  CaptainAutoAcceptDocument,
  CaptainAvailability,
  CaptainAvailabilityDocument,
  CaptainProfile,
  CaptainProfileDocument,
  CaptainRidePreferences,
  CaptainRidePreferencesDocument,
  CaptainRideRequest,
  CaptainRideRequestDocument,
  CaptainUser,
  CaptainUserDocument,
  CaptainVerification,
  CaptainVerificationDocument,
} from '../database/schemas';
import { DistributedCircuitBreaker } from '../resilience/circuit-breaker';
import { KafkaEventBusService } from '../streaming/kafka-event-bus.service';

@Injectable()
export class DispatchEngineService {
  private readonly dispatchBreaker = new DistributedCircuitBreaker('dispatch-engine');

  constructor(
    @InjectModel(CaptainUser.name, CAPTAIN_DB_CONNECTION)
    private readonly userModel: Model<CaptainUserDocument>,
    @InjectModel(CaptainVerification.name, CAPTAIN_DB_CONNECTION)
    private readonly verificationModel: Model<CaptainVerificationDocument>,
    @InjectModel(CaptainAvailability.name, CAPTAIN_DB_CONNECTION)
    private readonly availModel: Model<CaptainAvailabilityDocument>,
    @InjectModel(CaptainProfile.name, CAPTAIN_DB_CONNECTION)
    private readonly profileModel: Model<CaptainProfileDocument>,
    @InjectModel(CaptainRidePreferences.name, CAPTAIN_DB_CONNECTION)
    private readonly prefModel: Model<CaptainRidePreferencesDocument>,
    @InjectModel(CaptainAutoAccept.name, CAPTAIN_DB_CONNECTION)
    private readonly autoAcceptModel: Model<CaptainAutoAcceptDocument>,
    @InjectModel(CaptainRideRequest.name, CAPTAIN_DB_CONNECTION)
    private readonly rideRequestModel: Model<CaptainRideRequestDocument>,
    private readonly redis: RedisClusterService,
    private readonly kafka: KafkaEventBusService,
  ) {}

  async setAvailability(input: {
    captainUuid: string;
    isOnline: boolean;
    activeVehicleCategory: string;
    serviceCity: string;
  }) {
    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    if (input.isOnline) {
      const verification = await this.verificationModel
        .findOne({ captainUuid: input.captainUuid })
        .lean();
      if (!verification || !verification.eligibleToDrive) {
        throw new ForbiddenException(
          'Captain cannot go ONLINE until verification is approved.',
        );
      }
    }

    const updated = await this.availModel.findOneAndUpdate(
      { captainUuid: input.captainUuid },
      {
        $set: {
          captainUserId: user._id,
          isOnline: input.isOnline,
          isAvailableForDispatch: input.isOnline,
          activeVehicleCategory: input.activeVehicleCategory,
          serviceCity: input.serviceCity,
          ...(input.isOnline ? { wentOnlineAt: new Date() } : { wentOfflineAt: new Date() }),
        },
      },
      { upsert: true, new: true, runValidators: true },
    );

    if (!input.isOnline) {
      await this.redis.geoRemoveCaptain(input.serviceCity, input.captainUuid);
    }

    await this.kafka.publish('captain.availability.changed', input.captainUuid, {
      captainUuid: input.captainUuid,
      isOnline: input.isOnline,
      city: input.serviceCity,
    });

    return updated;
  }

  async dispatchRideRequest(input: {
    bookingUuid: string;
    bookingCode: string;
    customerUuid: string;
    customerFirstName: string;
    city: string;
    vehicleCategory: string;
    pickupLng: number;
    pickupLat: number;
    pickupLabel: string;
    dropLng: number;
    dropLat: number;
    dropLabel: string;
    estimatedTripKm: number;
    estimatedDurationMin: number;
    estimatedFareInr: string;
    paymentMode: 'CASH' | 'DIGITAL';
  }) {
    return this.dispatchBreaker.execute(async () => {
      const geoCandidates = await this.redis.geoSearchNearby(
        input.city,
        input.pickupLng,
        input.pickupLat,
        5,
        25,
      );
      if (geoCandidates.length === 0) {
        return { matchedCount: 0, candidates: [] };
      }

      const candidateUuids = geoCandidates.map((g) => g.captainUuid);
      const distMap = new Map(geoCandidates.map((g) => [g.captainUuid, g.distanceKm]));

      const [availList, profiles, prefs, autoAccepts] = await Promise.all([
        this.availModel
          .find({
            captainUuid: { $in: candidateUuids },
            isOnline: true,
            isAvailableForDispatch: true,
            activeVehicleCategory: input.vehicleCategory,
          })
          .lean(),
        this.profileModel
          .find({ captainUuid: { $in: candidateUuids } })
          .select('captainUuid ratingAverage')
          .lean(),
        this.prefModel.find({ captainUuid: { $in: candidateUuids } }).lean(),
        this.autoAcceptModel
          .find({
            captainUuid: { $in: candidateUuids },
            enabled: true,
            explicitConsentGiven: true,
          })
          .lean(),
      ]);

      const ratingMap = new Map(
        profiles.map((p) => [p.captainUuid, p.ratingAverage ?? 5.0]),
      );
      const prefMap = new Map(prefs.map((p) => [p.captainUuid, p]));
      const autoMap = new Map(autoAccepts.map((a) => [a.captainUuid, a]));

      const eligibleRanked = availList
        .filter((a) => {
          const pref = prefMap.get(a.captainUuid);
          if (pref) {
            if (input.paymentMode === 'CASH' && !pref.acceptCashRides) return false;
            if (input.paymentMode === 'DIGITAL' && !pref.acceptDigitalRides) return false;
          }
          return true;
        })
        .map((a) => {
          const pickupDistKm = distMap.get(a.captainUuid) ?? 5;
          const rating = ratingMap.get(a.captainUuid) ?? 5.0;
          const aa = autoMap.get(a.captainUuid);
          const autoAcceptEligible =
            !!aa &&
            input.estimatedTripKm >= aa.minTripKm &&
            input.estimatedTripKm <= aa.maxTripKm &&
            pickupDistKm <= aa.maxPickupDistanceKm &&
            Number(input.estimatedFareInr) >= Number(String(aa.minFareInr));

          return {
            captainUuid: a.captainUuid,
            pickupDistKm,
            rating,
            score: rating * 2 - pickupDistKm,
            autoAcceptEligible,
          };
        })
        .sort((x, y) => y.score - x.score)
        .slice(0, 10);

      const offers = eligibleRanked.map((c) => ({
        captainUuid: c.captainUuid,
        bookingUuid: input.bookingUuid,
        bookingCode: input.bookingCode,
        customerUuid: input.customerUuid,
        customerFirstName: input.customerFirstName.slice(0, 40),
        vehicleCategory: input.vehicleCategory,
        pickupGeo: { type: 'Point' as const, coordinates: [input.pickupLng, input.pickupLat] },
        pickupLabel: input.pickupLabel,
        dropGeo: { type: 'Point' as const, coordinates: [input.dropLng, input.dropLat] },
        dropLabel: input.dropLabel,
        estimatedTripKm: input.estimatedTripKm,
        pickupDistanceKm: c.pickupDistKm,
        estimatedDurationMin: input.estimatedDurationMin,
        estimatedFareInr: Types.Decimal128.fromString(input.estimatedFareInr),
        dispatchStatus: 'PENDING',
        authoritativeTripState: 'SEARCHING_FOR_DRIVER',
        expiresAt: new Date(Date.now() + 60_000),
      }));

      if (offers.length > 0) {
        await this.rideRequestModel.insertMany(offers, { ordered: false }).catch(() => {});
        await this.kafka.publish('captain.ride.requested', input.bookingUuid, {
          bookingUuid: input.bookingUuid,
          bookingCode: input.bookingCode,
          candidateCount: offers.length,
        });
      }

      return { matchedCount: eligibleRanked.length, candidates: eligibleRanked };
    });
  }

  async assignRideAtomically(captainUuid: string, bookingUuid: string) {
    const lockKey = `ride_assign:${bookingUuid}`;
    const locked = await this.redis.acquireLock(lockKey, 20);
    if (!locked) {
      throw new ConflictException(
        'DUPLICATE ASSIGNMENT PREVENTED: Booking lock is already held.',
      );
    }

    try {
      const alreadyWon = await this.rideRequestModel
        .findOne({
          bookingUuid,
          dispatchStatus: { $in: ['ACCEPTED', 'AUTO_ACCEPTED'] },
        })
        .lean();

      if (alreadyWon && alreadyWon.captainUuid !== captainUuid) {
        throw new ConflictException(
          'DUPLICATE ASSIGNMENT PREVENTED: Booking already assigned to another Captain.',
        );
      }

      let assigned: CaptainRideRequestDocument | null = null;
      try {
        assigned = await this.rideRequestModel.findOneAndUpdate(
          { bookingUuid, captainUuid, dispatchStatus: 'PENDING' },
          {
            $set: {
              dispatchStatus: 'ACCEPTED',
              authoritativeTripState: 'DRIVER_ASSIGNED',
              respondedAt: new Date(),
            },
          },
          { new: true },
        );
      } catch (err: any) {
        if (err?.code === 11000) {
          throw new ConflictException(
            'DUPLICATE ASSIGNMENT PREVENTED: Booking uniquely assigned to another Captain.',
          );
        }
        throw err;
      }
      if (!assigned) {
        throw new ConflictException('Ride offer unavailable or already assigned.');
      }

      await this.availModel.updateOne(
        { captainUuid },
        { $set: { isAvailableForDispatch: false, activeTripUuid: bookingUuid } },
      );

      await this.kafka.publish('captain.ride.assigned', bookingUuid, {
        bookingUuid,
        captainUuid,
        assignedAt: new Date().toISOString(),
      });

      return { assigned: true, captainUuid, bookingUuid };
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }
}
