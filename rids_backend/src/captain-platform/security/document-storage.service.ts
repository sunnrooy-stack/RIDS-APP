import { ForbiddenException, Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { loadCaptainPlatformConfig } from '../config/captain-db.config';

export interface SignedDocTokenPayload {
  documentUuid: string;
  captainUuid: string;
  viewerUuid: string;
  viewerRole: string;
  exp: number;
}

@Injectable()
export class CaptainDocumentStorageService {
  private readonly cfg = loadCaptainPlatformConfig();

  buildPrivateObjectKey(captainUuid: string, docType: string, ext = 'enc'): string {
    const safeType = docType.toLowerCase().replace(/[^a-z0-9_]/g, '');
    const suffix = crypto.randomBytes(8).toString('hex');
    return `gs://${this.cfg.privateDocsBucket}/captains/${captainUuid}/${safeType}/${suffix}.${ext}`;
  }

  signPrivateDocumentUrl(params: {
    documentUuid: string;
    captainUuid: string;
    viewerUuid: string;
    viewerRole: string;
    ttlSeconds?: number;
  }): { signedUrl: string; expiresAt: string } {
    const ttl = Math.min(params.ttlSeconds ?? this.cfg.docUrlTtlSeconds, 300);
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const payload: SignedDocTokenPayload = { ...params, exp };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.cfg.docSigningSecret)
      .update(encoded)
      .digest('base64url');
    return {
      signedUrl: `/api/v1/captain-platform/documents/${params.documentUuid}/stream?token=${encoded}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verifySignedToken(
    token: string,
    expectedDocumentUuid: string,
  ): SignedDocTokenPayload {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) {
      throw new ForbiddenException('Malformed document access token.');
    }
    const expectedSig = crypto
      .createHmac('sha256', this.cfg.docSigningSecret)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenException('Invalid document signature.');
    }

    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedDocTokenPayload;

    if (payload.documentUuid !== expectedDocumentUuid) {
      throw new ForbiddenException('Document token mismatch.');
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      throw new ForbiddenException('Signed document URL has expired.');
    }
    return payload;
  }
}
