import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

export const OPENWA_REMOTE_SENTINEL = 'OPENWA_REMOTE';

export interface OpenWaConfig {
  baseUrl: string;
  apiKey: string;
  appSlug?: string;
  phone: string;
  appLabel: 'CUSTOMER' | 'CAPTAIN';
  logger: Logger;
}

function buildOpenWaUrl(
  baseUrl: string,
  appSlug: string | undefined,
  action: 'send-otp' | 'verify-otp',
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const slug = (appSlug ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (slug) {
    return `${cleanBase}/api/v1/apps/${encodeURIComponent(slug)}/${action}`;
  }
  return `${cleanBase}/api/v1/${action}`;
}

export async function sendOpenWaOtp(
  input: OpenWaConfig,
): Promise<{ messageId?: string; expiresIn?: number }> {
  if (!input.baseUrl.trim() || !input.apiKey.trim()) {
    throw new BadRequestException(
      `OpenWA-OTP base URL or API key is not configured for ${input.appLabel}`,
    );
  }

  const url = buildOpenWaUrl(input.baseUrl, input.appSlug, 'send-otp');
  const phoneDigits = input.phone.replace(/^\+/, '');

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': input.apiKey.trim(),
      },
      body: JSON.stringify({ phone: phoneDigits }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    input.logger.error(
      `[${input.appLabel}] OpenWA-OTP network error: ${(err as Error).message}`,
    );
    throw new HttpException(
      'Unable to reach OpenWA-OTP gateway',
      HttpStatus.BAD_GATEWAY,
    );
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    messageId?: string;
    expiresIn?: number;
  };

  if (!res.ok || data.ok !== true) {
    input.logger.error(
      `[${input.appLabel}] OpenWA-OTP send failed (status=${res.status}): ${data.error ?? 'Unknown error'}`,
    );
    const status =
      res.status === 429
        ? HttpStatus.TOO_MANY_REQUESTS
        : res.status === 400
          ? HttpStatus.BAD_REQUEST
          : HttpStatus.BAD_GATEWAY;
    throw new HttpException(
      data.error || 'Failed to dispatch OTP via OpenWA-OTP',
      status,
    );
  }

  input.logger.log(
    `[OTP OPENWA - ${input.appLabel}] Dispatched to ${input.phone}`,
  );
  return { messageId: data.messageId, expiresIn: data.expiresIn };
}

export async function verifyOpenWaOtp(
  input: OpenWaConfig & { otp: string },
): Promise<{
  ok: boolean;
  error?: string;
  rateLimited?: boolean;
}> {
  if (!input.baseUrl.trim() || !input.apiKey.trim()) {
    throw new BadRequestException(
      `OpenWA-OTP base URL or API key is not configured for ${input.appLabel}`,
    );
  }

  const url = buildOpenWaUrl(input.baseUrl, input.appSlug, 'verify-otp');
  const phoneDigits = input.phone.replace(/^\+/, '');

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': input.apiKey.trim(),
      },
      body: JSON.stringify({ phone: phoneDigits, otp: input.otp }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    input.logger.error(
      `[${input.appLabel}] OpenWA-OTP verify network error: ${(err as Error).message}`,
    );
    throw new HttpException(
      'Unable to reach OpenWA-OTP gateway for verification',
      HttpStatus.BAD_GATEWAY,
    );
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    verified?: boolean;
    error?: string;
  };

  if (res.ok && data.ok === true && data.verified === true) {
    return { ok: true };
  }

  if (res.status === 429) {
    return {
      ok: false,
      rateLimited: true,
      error: data.error || 'Too many invalid OTP attempts.',
    };
  }

  if (res.status === 400 || (res.status === 401 && data.verified === false)) {
    return { ok: false, error: data.error || 'Invalid OTP code' };
  }

  input.logger.error(
    `[${input.appLabel}] OpenWA-OTP verify error (status=${res.status}): ${data.error ?? 'Unknown error'}`,
  );
  throw new HttpException(
    data.error || 'OpenWA-OTP verification failed',
    HttpStatus.BAD_GATEWAY,
  );
}
