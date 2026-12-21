import { BadRequestException, HttpException, HttpStatus, Logger } from '@nestjs/common';

export interface Fast2SmsDispatchInput {
  apiKey: string;
  route: 'q' | 'otp' | 'dlt';
  senderId: string;
  templateId: string;
  phone: string;
  otp: string;
  ttlSeconds: number;
  appLabel: 'CUSTOMER' | 'CAPTAIN';
  logger: Logger;
}

async function postFast2Sms(
  apiKey: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; statusCode?: number; message?: unknown }> {
  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    return?: boolean;
    status_code?: number;
    message?: unknown;
  };

  return {
    ok: res.ok && data.return === true,
    statusCode: data.status_code ?? res.status,
    message: data.message,
  };
}

export async function dispatchFast2SmsOtp(
  input: Fast2SmsDispatchInput,
): Promise<void> {
  if (!input.apiKey) {
    throw new BadRequestException(
      `Fast2SMS API key is not configured for ${input.appLabel}`,
    );
  }

  const mobile10 = input.phone.replace(/^\+91/, '');
  const ttlMinutes = Math.max(1, Math.ceil(input.ttlSeconds / 60));
  const brandName =
    input.appLabel === 'CAPTAIN' ? 'RIDS CAPTAIN' : 'RIDS';
  const quickPayload = {
    route: 'q',
    message: `Your ${brandName} verification OTP is ${input.otp}. Valid for ${ttlMinutes} minutes. Do not share with anyone.`,
    numbers: mobile10,
  };

  let payload: Record<string, unknown> = quickPayload;
  if (input.route === 'dlt') {
    if (!input.templateId) {
      throw new BadRequestException(
        'FAST2SMS_TEMPLATE_ID is required for DLT route',
      );
    }
    payload = {
      route: 'dlt',
      sender_id: input.senderId,
      message: input.templateId,
      variables_values: input.otp,
      numbers: mobile10,
    };
  } else if (input.route === 'otp') {
    payload = {
      route: 'otp',
      variables_values: input.otp,
      numbers: mobile10,
    };
  }

  let result = await postFast2Sms(input.apiKey, payload);
  if (!result.ok && input.route === 'otp' && result.statusCode === 996) {
    input.logger.warn(
      `[${input.appLabel}] Fast2SMS otp route requires website verification (996); falling back to Quick SMS (q)`,
    );
    result = await postFast2Sms(input.apiKey, quickPayload);
  }

  if (!result.ok) {
    input.logger.error(
      `[${input.appLabel}] Fast2SMS dispatch failed (status=${result.statusCode}): ${JSON.stringify(result.message)}`,
    );
    throw new HttpException(
      'Failed to dispatch OTP via Fast2SMS',
      HttpStatus.BAD_GATEWAY,
    );
  }

  input.logger.log(`[OTP FAST2SMS - ${input.appLabel}] Dispatched to ${input.phone}`);
}
