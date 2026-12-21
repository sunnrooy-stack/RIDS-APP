import { ForbiddenException, Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';

export interface KeyAccessAuditEvent {
  operation: 'WRAP_DEK' | 'UNWRAP_DEK' | 'ROTATE_KEK';
  keyId: string;
  actorUuid: string;
  purpose: string;
  timestamp: string;
}

@Injectable()
export class KmsEnvelopeService {
  private readonly cfg = loadCaptainPlatformConfig();
  private readonly masterKeys = new Map<string, Buffer>();
  private activeKeyId = 'kek_v1';
  private readonly blindKey: Buffer;
  private readonly keyAccessLogBuffer: KeyAccessAuditEvent[] = [];

  constructor() {
    this.masterKeys.set('kek_v1', Buffer.from(this.cfg.dataEncryptionKeyHex, 'hex'));
    const v2Hex = process.env.CAPTAIN_KEK_V2_HEX;
    if (v2Hex && Buffer.from(v2Hex, 'hex').length === 32) {
      this.masterKeys.set('kek_v2', Buffer.from(v2Hex, 'hex'));
      this.activeKeyId = process.env.CAPTAIN_ACTIVE_KEK_ID ?? 'kek_v2';
    }
    this.blindKey = Buffer.from(this.cfg.blindIndexKeyHex, 'hex');
  }

  rotateMasterKey(newKeyId: string, newKeyHex: string): { activeKeyId: string } {
    const buf = Buffer.from(newKeyHex, 'hex');
    if (buf.length !== 32) {
      throw new Error('Rotated KEK must be a 64-character hex string.');
    }
    this.masterKeys.set(newKeyId, buf);
    this.activeKeyId = newKeyId;
    this.keyAccessLogBuffer.push({
      operation: 'ROTATE_KEK',
      keyId: newKeyId,
      actorUuid: 'KMS_KEY_ROTATION_POLICY',
      purpose: 'KEK_VERSION_ROTATED',
      timestamp: new Date().toISOString(),
    });
    return { activeKeyId: this.activeKeyId };
  }

  getActiveKeyId(): string {
    return this.activeKeyId;
  }

  getKeyAccessLogs(): KeyAccessAuditEvent[] {
    return [...this.keyAccessLogBuffer];
  }

  encrypt(
    plaintext: string,
    context: { actorUuid?: string; purpose?: string } = {},
  ): string {
    const kek = this.masterKeys.get(this.activeKeyId);
    if (!kek) throw new Error(`Active KEK "${this.activeKeyId}" unavailable.`);

    const dek = crypto.randomBytes(32);
    const dataIv = crypto.randomBytes(12);
    const dataCipher = crypto.createCipheriv('aes-256-gcm', dek, dataIv);
    const ciphertext = Buffer.concat([
      dataCipher.update(plaintext, 'utf8'),
      dataCipher.final(),
    ]);
    const dataTag = dataCipher.getAuthTag();

    const dekIv = crypto.randomBytes(12);
    const dekCipher = crypto.createCipheriv('aes-256-gcm', kek, dekIv);
    const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const dekTag = dekCipher.getAuthTag();

    this.keyAccessLogBuffer.push({
      operation: 'WRAP_DEK',
      keyId: this.activeKeyId,
      actorUuid: context.actorUuid ?? 'SYSTEM',
      purpose: context.purpose ?? 'FIELD_ENCRYPTION',
      timestamp: new Date().toISOString(),
    });
    if (this.keyAccessLogBuffer.length > 500) this.keyAccessLogBuffer.shift();

    return [
      'v2',
      this.activeKeyId,
      wrappedDek.toString('base64url'),
      dekIv.toString('base64url'),
      dekTag.toString('base64url'),
      dataIv.toString('base64url'),
      dataTag.toString('base64url'),
      ciphertext.toString('base64url'),
    ].join(':');
  }

  decrypt(
    envelope: string,
    context: { actorUuid?: string; actorRoles?: string[]; purpose?: string } = {},
  ): string {
    if (
      context.actorRoles &&
      context.actorRoles.includes('CUSTOMER') &&
      !context.actorRoles.includes('SUPER_ADMIN')
    ) {
      throw new ForbiddenException(
        'DECRYPTION DENIED: Customer role forbidden from unwrapping Captain PII.',
      );
    }

    const parts = envelope.split(':');
    if (parts[0] === 'v2' && parts.length === 8) {
      const [, keyId, wrappedB64, dekIvB64, dekTagB64, dataIvB64, dataTagB64, dataB64] =
        parts;
      const kek = this.masterKeys.get(keyId);
      if (!kek) throw new Error(`KMS Key "${keyId}" not found.`);

      const dekDecipher = crypto.createDecipheriv(
        'aes-256-gcm',
        kek,
        Buffer.from(dekIvB64, 'base64url'),
      );
      dekDecipher.setAuthTag(Buffer.from(dekTagB64, 'base64url'));
      const dek = Buffer.concat([
        dekDecipher.update(Buffer.from(wrappedB64, 'base64url')),
        dekDecipher.final(),
      ]);

      const dataDecipher = crypto.createDecipheriv(
        'aes-256-gcm',
        dek,
        Buffer.from(dataIvB64, 'base64url'),
      );
      dataDecipher.setAuthTag(Buffer.from(dataTagB64, 'base64url'));
      const plain = Buffer.concat([
        dataDecipher.update(Buffer.from(dataB64, 'base64url')),
        dataDecipher.final(),
      ]);

      this.keyAccessLogBuffer.push({
        operation: 'UNWRAP_DEK',
        keyId,
        actorUuid: context.actorUuid ?? 'SYSTEM',
        purpose: context.purpose ?? 'AUTHORIZED_READ',
        timestamp: new Date().toISOString(),
      });
      return plain.toString('utf8');
    }

    throw new Error('Invalid encrypted envelope format.');
  }

  reEncryptEnvelope(envelope: string, actorUuid = 'KEY_ROTATION_JOB'): string {
    const plaintext = this.decrypt(envelope, {
      actorUuid,
      purpose: 'KEY_ROTATION_REWRAP',
    });
    return this.encrypt(plaintext, { actorUuid, purpose: 'KEY_ROTATION_REWRAP' });
  }

  blindIndex(value: string): string {
    return crypto
      .createHmac('sha256', this.blindKey)
      .update(value.trim().toLowerCase())
      .digest('hex');
  }

  sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  generateTotp(secret: string, windowOffset = 0): string {
    const counter = Math.floor(Date.now() / 1000 / 30) + windowOffset;
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', Buffer.from(secret)).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    return String(code % 1_000_000).padStart(6, '0');
  }

  verifyTotp(secret: string, code: string): boolean {
    if (!/^\d{6}$/.test(code)) return false;
    return [-1, 0, 1].some((o) => this.generateTotp(secret, o) === code);
  }

  maskPhone(phone: string): string {
    const c = phone.replace(/\s+/g, '');
    if (c.length <= 4) return '****';
    return `${c.slice(0, 3)}${'•'.repeat(Math.max(4, c.length - 7))}${c.slice(-4)}`;
  }

  maskIdentifier(value: string): string {
    const t = value.trim();
    if (t.length <= 4) return '****';
    return `${'•'.repeat(t.length - 4)}${t.slice(-4)}`;
  }

  sanitizeForLogs(input: string): string {
    return input
      .replace(/(Bearer\s+)[A-Za-z0-9\-_.]+/gi, '$1[REDACTED_TOKEN]')
      .replace(
        /("?(?:password|otp|upiPin|cardCvv|cvv|pin|refreshToken|token|secret)"?\s*:\s*)"[^"]*"/gi,
        '$1"[REDACTED]"',
      )
      .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, '[REDACTED_ID]');
  }
}
