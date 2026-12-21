import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NestMiddleware,
  PipeTransform,
} from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { RedisClusterService } from '../cache/redis-cluster.service';
import { KmsEnvelopeService } from './kms-envelope.service';

const FORBIDDEN_NOSQL_OPERATORS = new Set([
  '$where',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$ne',
  '$in',
  '$nin',
  '$regex',
  '$expr',
  '$function',
  '__proto__',
  'constructor',
  'prototype',
]);

const FORBIDDEN_SECRET_FIELDS = new Set([
  'upipin',
  'cardcvv',
  'cvv',
  'bankingpassword',
  'pin',
  'rawaadhaar',
  'aadhaar',
]);

export function assertCleanInput(obj: unknown, path = 'body'): void {
  if (obj === null || obj === undefined) return;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => assertCleanInput(item, `${path}[${i}]`));
    return;
  }
  if (typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      if (
        FORBIDDEN_NOSQL_OPERATORS.has(key) ||
        key.startsWith('$') ||
        key.includes('\0')
      ) {
        throw new BadRequestException(
          `SECURITY BLOCK: Disallowed query operator/key "${key}" at ${path}.`,
        );
      }
      if (FORBIDDEN_SECRET_FIELDS.has(lower)) {
        throw new BadRequestException(
          `DATA PROTECTION BLOCK: Prohibited credential field "${key}" cannot be transmitted.`,
        );
      }
      assertCleanInput(val, `${path}.${key}`);
    }
  }
}

@Injectable()
export class NoSqlSanitizationPipe implements PipeTransform {
  transform(value: unknown) {
    assertCleanInput(value);
    return value;
  }
}

export function assertSafeOutboundUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Invalid callback URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new ForbiddenException('SSRF BLOCK: Only HTTPS outbound URLs allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.internal')
  ) {
    throw new ForbiddenException(
      `SSRF BLOCK: Private or internal host "${host}" is forbidden.`,
    );
  }
}

@Injectable()
export class ApiHardeningMiddleware implements NestMiddleware {
  constructor(private readonly redis: RedisClusterService) {}

  private async bumpWindowCounter(key: string): Promise<number> {
    const count = Number((await this.redis.get(key)) ?? '0') + 1;
    await this.redis.set(key, String(count), 65);
    return count;
  }

  async use(req: Request, res: Response, next: NextFunction) {
    if ((req as any).__ridsHardeningApplied) {
      return next();
    }
    (req as any).__ridsHardeningApplied = true;

    const contentLen = Number(req.headers['content-length'] ?? 0);
    if (contentLen > 1_048_576) {
      throw new BadRequestException('Payload exceeds 1 MB limit.');
    }

    assertCleanInput(req.query, 'query');
    assertCleanInput(req.params, 'params');
    assertCleanInput(req.body, 'body');

    const ip = req.ip || 'unknown';
    const windowBucket = Math.floor(Date.now() / 60_000);
    const rateKey = `rl:${ip}:${windowBucket}`;
    const limit = Number(process.env.CAPTAIN_RATE_LIMIT_PER_MIN ?? 300);
    const count = await this.bumpWindowCounter(rateKey);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - count)));
    if (count > limit) {
      throw new HttpException(
        'Rate limit exceeded. Too many requests.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const requestPath = req.originalUrl || req.url || '';
    if (
      req.method === 'POST' &&
      /(auth\/send-otp|driver\/auth\/send-otp|captain-platform\/auth\/otp\/request)/i.test(
        requestPath,
      )
    ) {
      const otpIpLimit = Number(process.env.OTP_RATE_LIMIT_PER_IP_MIN ?? 25);
      const otpIpCount = await this.bumpWindowCounter(
        `otp:ip:${ip}:${windowBucket}`,
      );
      if (otpIpCount > otpIpLimit) {
        throw new HttpException(
          'OTP rate limit exceeded for this IP. Please wait 60 seconds.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const rawPhone =
        req.body && typeof req.body === 'object'
          ? (req.body as Record<string, unknown>).phone
          : undefined;
      if (typeof rawPhone === 'string' && rawPhone.trim().length > 0) {
        const normalizedPhone =
          rawPhone.replace(/\D/g, '').slice(-10) || rawPhone.trim();
        const otpPhoneLimit = Number(
          process.env.OTP_RATE_LIMIT_PER_PHONE_MIN ?? 5,
        );
        const otpPhoneCount = await this.bumpWindowCounter(
          `otp:phone:${normalizedPhone}:${windowBucket}`,
        );
        if (otpPhoneCount > otpPhoneLimit) {
          throw new HttpException(
            'Too many OTP requests for this phone number. Please wait 60 seconds.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const nonce = req.headers['x-replay-nonce'] as string | undefined;
    if (nonce && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const acquired = await this.redis.acquireLock(`nonce:${nonce}`, 300);
      if (!acquired) {
        throw new ForbiddenException(
          'ANTI-REPLAY BLOCK: Duplicate request nonce detected.',
        );
      }
    }

    next();
  }
}

@Catch()
export class SecureErrorFilter implements ExceptionFilter {
  constructor(private readonly kms: KmsEnvelopeService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = 'Internal security or processing error.';
    if (exception instanceof HttpException) {
      const resp = exception.getResponse();
      message =
        typeof resp === 'string'
          ? resp
          : String((resp as Record<string, unknown>).message ?? exception.message);
    }

    response.status(status).json({
      statusCode: status,
      error: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_REJECTED',
      message: this.kms.sanitizeForLogs(message),
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
