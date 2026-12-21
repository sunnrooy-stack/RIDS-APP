import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import * as crypto from 'node:crypto';
import { Connection, Model, Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { CAPTAIN_DB_CONNECTION } from '../database/captain-mongo.module';
import {
  CaptainAuditLog,
  CaptainAuditLogDocument,
  CaptainEarnings,
  CaptainEarningsDocument,
  CaptainPayout,
  CaptainPayoutDocument,
  CaptainSubscription,
  CaptainSubscriptionDocument,
  CaptainUser,
  CaptainUserDocument,
  CaptainWallet,
  CaptainWalletDocument,
  FinancialLedger,
  FinancialLedgerDocument,
  PayoutStatus,
} from '../database/schemas';
import { KmsEnvelopeService } from '../security/kms-envelope.service';
import { KafkaEventBusService } from '../streaming/kafka-event-bus.service';

@Injectable()
export class CaptainFinanceService {
  constructor(
    @InjectConnection(CAPTAIN_DB_CONNECTION)
    private readonly connection: Connection,
    @InjectModel(CaptainUser.name, CAPTAIN_DB_CONNECTION)
    private readonly userModel: Model<CaptainUserDocument>,
    @InjectModel(CaptainEarnings.name, CAPTAIN_DB_CONNECTION)
    private readonly earningsModel: Model<CaptainEarningsDocument>,
    @InjectModel(CaptainWallet.name, CAPTAIN_DB_CONNECTION)
    private readonly walletModel: Model<CaptainWalletDocument>,
    @InjectModel(CaptainPayout.name, CAPTAIN_DB_CONNECTION)
    private readonly payoutModel: Model<CaptainPayoutDocument>,
    @InjectModel(CaptainSubscription.name, CAPTAIN_DB_CONNECTION)
    private readonly subscriptionModel: Model<CaptainSubscriptionDocument>,
    @InjectModel(FinancialLedger.name, CAPTAIN_DB_CONNECTION)
    private readonly ledgerModel: Model<FinancialLedgerDocument>,
    @InjectModel(CaptainAuditLog.name, CAPTAIN_DB_CONNECTION)
    private readonly auditModel: Model<CaptainAuditLogDocument>,
    private readonly kms: KmsEnvelopeService,
    private readonly kafka: KafkaEventBusService,
  ) {}

  private toCents(dec: Types.Decimal128 | string | number): number {
    return Math.round(Number.parseFloat(String(dec)) * 100);
  }

  private fromCents(cents: number): Types.Decimal128 {
    return Types.Decimal128.fromString((cents / 100).toFixed(2));
  }

  verifyWebhookSignature(rawPayload: string, signatureHex: string, secret: string): boolean {
    const expected = crypto.createHmac('sha256', secret).update(rawPayload).digest('hex');
    const a = Buffer.from(signatureHex);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async recordRideEarningTransactional(input: {
    captainUuid: string;
    bookingUuid: string;
    bookingCode: string;
    paymentMode: 'CASH' | 'UPI' | 'ONLINE' | 'CARD';
    grossFareInr: string;
    platformFeeInr: string;
    subscriptionDeductionInr?: string;
    taxWithheldInr?: string;
    idempotencyKey?: string;
  }) {
    const grossCents = this.toCents(input.grossFareInr);
    const feeCents = this.toCents(input.platformFeeInr);
    const subCents = this.toCents(input.subscriptionDeductionInr ?? '0.00');
    const taxCents = this.toCents(input.taxWithheldInr ?? '0.00');
    const netCents = grossCents - feeCents - subCents - taxCents;

    if (grossCents <= 0 || feeCents < 0 || netCents < 0) {
      throw new BadRequestException('Invalid fare calculation.');
    }

    const idemKey = input.idempotencyKey ?? `earn:${input.bookingUuid}`;
    const dupLedger = await this.ledgerModel.findOne({ idempotencyKey: idemKey }).lean();
    if (dupLedger) {
      throw new ConflictException(`IDEMPOTENCY BLOCK: Earning "${idemKey}" already settled.`);
    }

    const session = await this.connection.startSession();
    let createdEarningUuid = '';

    try {
      await session.withTransaction(async () => {
        const user = await this.userModel
          .findOne({ captainUuid: input.captainUuid })
          .session(session);
        if (!user) throw new NotFoundException('Captain not found.');

        const wallet = await this.walletModel
          .findOne({ captainUuid: input.captainUuid })
          .session(session);
        if (!wallet) throw new NotFoundException('Captain wallet not found.');

        createdEarningUuid = uuidv4();
        await this.earningsModel.create(
          [
            {
              earningUuid: createdEarningUuid,
              captainUserId: user._id,
              captainUuid: input.captainUuid,
              bookingUuid: input.bookingUuid,
              bookingCode: input.bookingCode,
              paymentMode: input.paymentMode,
              grossFareInr: this.fromCents(grossCents),
              platformFeeInr: this.fromCents(feeCents),
              subscriptionDeductionInr: this.fromCents(subCents),
              taxWithheldInr: this.fromCents(taxCents),
              netPayableInr: this.fromCents(netCents),
              earnedAt: new Date(),
            },
          ],
          { session },
        );

        const currentAvail = this.toCents(wallet.availableBalanceInr);
        const currentCash = this.toCents(wallet.cashCollectedTotalInr);
        const currentDigital = this.toCents(wallet.digitalEarningsTotalInr);
        const currentFees = this.toCents(wallet.platformChargesTotalInr);

        let nextAvail = currentAvail;
        if (input.paymentMode === 'CASH') {
          nextAvail = currentAvail - feeCents - subCents;
          wallet.availableBalanceInr = this.fromCents(nextAvail);
          wallet.cashCollectedTotalInr = this.fromCents(currentCash + grossCents);
        } else {
          nextAvail = currentAvail + netCents;
          wallet.availableBalanceInr = this.fromCents(nextAvail);
          wallet.digitalEarningsTotalInr = this.fromCents(currentDigital + netCents);
        }
        wallet.platformChargesTotalInr = this.fromCents(currentFees + feeCents);
        await wallet.save({ session });

        const prevLedger = await this.ledgerModel
          .findOne({ captainUuid: input.captainUuid })
          .sort({ createdAt: -1 })
          .session(session)
          .lean();
        const prevEntryHash = prevLedger?.entryHash ?? 'GENESIS';
        const ledgerUuid = uuidv4();
        const entryHash = this.kms.sha256(
          `${prevEntryHash}|${ledgerUuid}|${input.captainUuid}|CREDIT_EARNING|${(netCents / 100).toFixed(2)}|${idemKey}`,
        );

        await this.ledgerModel.create(
          [
            {
              ledgerUuid,
              idempotencyKey: idemKey,
              captainUuid: input.captainUuid,
              entryType: 'CREDIT_EARNING',
              amountInr: this.fromCents(netCents),
              balanceAfterInr: this.fromCents(nextAvail),
              referenceUuid: createdEarningUuid,
              prevEntryHash,
              entryHash,
            },
          ],
          { session },
        );

        await this.auditModel.create(
          [
            {
              auditUuid: uuidv4(),
              actorUuid: 'PLATFORM_SETTLEMENT',
              actorRole: 'PLATFORM_SYNC',
              action: 'EARNING_SETTLED_TX',
              collectionName: 'captain_earnings',
              targetUuid: createdEarningUuid,
              diffSummary: { bookingUuid: input.bookingUuid, netPayableInr: (netCents / 100).toFixed(2) },
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.kafka.publish('captain.earnings.updated', input.captainUuid, {
      captainUuid: input.captainUuid,
      earningUuid: createdEarningUuid,
      netPayableInr: (netCents / 100).toFixed(2),
    });

    return {
      earningUuid: createdEarningUuid,
      netPayableInr: (netCents / 100).toFixed(2),
    };
  }

  async createPayoutTransactional(input: {
    captainUuid: string;
    amountInr: string;
    method: 'UPI' | 'IMPS' | 'NEFT';
    rawDestination: string;
    idempotencyKey: string;
  }) {
    if (!input.idempotencyKey || input.idempotencyKey.trim().length < 6) {
      throw new BadRequestException('Idempotency key (>=6 chars) required.');
    }

    const dup = await this.ledgerModel
      .findOne({ idempotencyKey: input.idempotencyKey })
      .lean();
    if (dup) {
      throw new ConflictException(
        'DUPLICATE PAYOUT BLOCKED: This idempotencyKey was already processed.',
      );
    }

    const reqCents = this.toCents(input.amountInr);
    if (reqCents <= 0) {
      throw new BadRequestException('Payout amount must be positive.');
    }

    const session = await this.connection.startSession();
    const payoutUuid = uuidv4();
    const dualApprovalRequired = reqCents >= 10000 * 100;

    try {
      await session.withTransaction(async () => {
        const user = await this.userModel
          .findOne({ captainUuid: input.captainUuid })
          .session(session);
        if (!user) throw new NotFoundException('Captain not found.');

        const wallet = await this.walletModel
          .findOne({ captainUuid: input.captainUuid })
          .session(session);
        if (!wallet) throw new NotFoundException('Wallet not found.');
        if (wallet.payoutHold) {
          throw new ForbiddenException('Payout hold active on this wallet.');
        }

        const availCents = this.toCents(wallet.availableBalanceInr);
        if (availCents < reqCents) {
          throw new BadRequestException('Insufficient wallet balance.');
        }

        const nextAvail = availCents - reqCents;
        const pendingCents = this.toCents(wallet.pendingSettlementInr);
        wallet.availableBalanceInr = this.fromCents(nextAvail);
        wallet.pendingSettlementInr = this.fromCents(pendingCents + reqCents);
        await wallet.save({ session });

        await this.payoutModel.create(
          [
            {
              payoutUuid,
              captainUserId: user._id,
              captainUuid: input.captainUuid,
              amountInr: this.fromCents(reqCents),
              method: input.method,
              destinationEncrypted: this.kms.encrypt(input.rawDestination, {
                actorUuid: input.captainUuid,
                purpose: 'PAYOUT_DESTINATION',
              }),
              destinationMasked: this.kms.maskIdentifier(input.rawDestination),
              status: PayoutStatus.PENDING,
              dualApprovalRequired,
            },
          ],
          { session },
        );

        const prevLedger = await this.ledgerModel
          .findOne({ captainUuid: input.captainUuid })
          .sort({ createdAt: -1 })
          .session(session)
          .lean();
        const prevEntryHash = prevLedger?.entryHash ?? 'GENESIS';
        const ledgerUuid = uuidv4();
        const entryHash = this.kms.sha256(
          `${prevEntryHash}|${ledgerUuid}|${input.captainUuid}|DEBIT_PAYOUT|${(reqCents / 100).toFixed(2)}|${input.idempotencyKey}`,
        );

        await this.ledgerModel.create(
          [
            {
              ledgerUuid,
              idempotencyKey: input.idempotencyKey,
              captainUuid: input.captainUuid,
              entryType: 'DEBIT_PAYOUT',
              amountInr: this.fromCents(reqCents),
              balanceAfterInr: this.fromCents(nextAvail),
              referenceUuid: payoutUuid,
              prevEntryHash,
              entryHash,
            },
          ],
          { session },
        );

        await this.auditModel.create(
          [
            {
              auditUuid: uuidv4(),
              actorUuid: input.captainUuid,
              actorRole: 'CAPTAIN',
              action: 'PAYOUT_REQUESTED_TX',
              collectionName: 'captain_payouts',
              targetUuid: payoutUuid,
              diffSummary: { amountInr: (reqCents / 100).toFixed(2), dualApprovalRequired },
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.kafka.publish('captain.payment.updated', input.captainUuid, {
      captainUuid: input.captainUuid,
      payoutUuid,
      amountInr: (reqCents / 100).toFixed(2),
    });

    return {
      payoutUuid,
      amountInr: (reqCents / 100).toFixed(2),
      dualApprovalRequired,
      status: PayoutStatus.PENDING,
    };
  }

  async getWalletSummary(captainUuid: string) {
    const wallet = await this.walletModel.findOne({ captainUuid }).lean();
    if (!wallet) throw new NotFoundException('Wallet not found.');
    return {
      captainUuid: wallet.captainUuid,
      currency: wallet.currency,
      availableBalanceInr: String(wallet.availableBalanceInr),
      pendingSettlementInr: String(wallet.pendingSettlementInr),
      cashCollectedTotalInr: String(wallet.cashCollectedTotalInr),
      digitalEarningsTotalInr: String(wallet.digitalEarningsTotalInr),
      platformChargesTotalInr: String(wallet.platformChargesTotalInr),
    };
  }

  async activateVerifiedSubscription(input: {
    captainUuid: string;
    planCode: 'FREE' | 'DAILY_PRO' | 'MONTHLY_PRO';
    amountInr: string;
    gatewayOrderId: string;
    gatewayPaymentId: string;
    serverVerified: boolean;
    explicitRenewalConsent: boolean;
  }) {
    if (!input.serverVerified) {
      throw new BadRequestException('Server payment verification required.');
    }
    if (!input.explicitRenewalConsent && input.planCode !== 'FREE') {
      throw new BadRequestException('Explicit Captain consent required.');
    }
    const user = await this.userModel.findOne({ captainUuid: input.captainUuid });
    if (!user) throw new NotFoundException('Captain not found.');

    const durationDays =
      input.planCode === 'MONTHLY_PRO' ? 30 : input.planCode === 'DAILY_PRO' ? 1 : 3650;
    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);

    return this.subscriptionModel.create({
      subscriptionUuid: uuidv4(),
      captainUserId: user._id,
      captainUuid: input.captainUuid,
      planCode: input.planCode,
      amountInr: Types.Decimal128.fromString(Number.parseFloat(input.amountInr).toFixed(2)),
      gatewayOrderId: input.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      serverVerified: true,
      explicitRenewalConsent: input.explicitRenewalConsent,
      status: 'ACTIVE',
      startsAt,
      expiresAt,
    });
  }
}
