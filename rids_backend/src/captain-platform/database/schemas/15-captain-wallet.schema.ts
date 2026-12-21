import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type CaptainWalletDocument = HydratedDocument<CaptainWallet>;

@Schema({ collection: 'captain_wallets', timestamps: true })
export class CaptainWallet {
  @Prop({ type: Types.ObjectId, ref: 'CaptainUser', required: true, unique: true })
  captainUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true, index: true })
  captainUuid!: string;

  @Prop({ type: String, default: 'INR', immutable: true })
  currency!: string;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  availableBalanceInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  pendingSettlementInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  cashCollectedTotalInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  digitalEarningsTotalInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, default: () => Types.Decimal128.fromString('0.00') })
  platformChargesTotalInr!: Types.Decimal128;

  @Prop({ type: Boolean, default: false })
  payoutHold!: boolean;
}

export const CaptainWalletSchema = SchemaFactory.createForClass(CaptainWallet);
