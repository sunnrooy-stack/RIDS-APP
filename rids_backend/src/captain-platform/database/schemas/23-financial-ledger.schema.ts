import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type FinancialLedgerDocument = HydratedDocument<FinancialLedger>;

@Schema({ collection: 'financial_ledger', timestamps: { createdAt: true, updatedAt: false } })
export class FinancialLedger {
  @Prop({ type: String, required: true, unique: true })
  ledgerUuid!: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  idempotencyKey!: string;

  @Prop({ type: String, required: true, index: true })
  captainUuid!: string;

  @Prop({
    type: String,
    enum: ['CREDIT_EARNING', 'DEBIT_PLATFORM_FEE', 'DEBIT_PAYOUT', 'CREDIT_REFUND', 'DEBIT_SUBSCRIPTION'],
    required: true,
  })
  entryType!: string;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  amountInr!: Types.Decimal128;

  @Prop({ type: SchemaTypes.Decimal128, required: true })
  balanceAfterInr!: Types.Decimal128;

  @Prop({ type: String, required: true })
  referenceUuid!: string;

  @Prop({ type: String, required: true })
  prevEntryHash!: string;

  @Prop({ type: String, required: true, unique: true })
  entryHash!: string;
}

export const FinancialLedgerSchema = SchemaFactory.createForClass(FinancialLedger);
FinancialLedgerSchema.index({ captainUuid: 1, createdAt: -1 });

for (const hook of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany'] as const) {
  FinancialLedgerSchema.pre(hook, function () {
    throw new Error('IMMUTABILITY VIOLATION: financial_ledger is append-only.');
  });
}
