import crypto from 'node:crypto';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

export const SESSION_ISSUER = 'shaadisim-api';
export const SESSION_AUDIENCE = 'shaadisim-web';
export const SESSION_TTL_SECONDS = 7200; // 2 hours
const CLOCK_SKEW_SECONDS = 30;
const KEY_CACHE_TTL_MS = 5 * 60 * 1000;
const PLANNER_ID_REGEX = /^pln_[a-f0-9]{32}$/;

export interface SessionJwtClaims {
  readonly iss: string;
  readonly aud: string;
  readonly sub: string;
  readonly jti: string;
  readonly iat: number;
  readonly exp: number;
}

export interface SignedSessionResult {
  readonly token: string;
  readonly plannerId: string;
  readonly jti: string;
  readonly expiresAt: string;
  readonly expiresInSeconds: number;
}

export interface TokenVerificationResult {
  readonly valid: boolean;
  readonly claims?: SessionJwtClaims;
  readonly reason?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(segment: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    return null;
  }
  const padded = segment.padEnd(segment.length + ((4 - (segment.length % 4)) % 4), '=');
  const b64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64');
}

export function generatePlannerId(): string {
  return `pln_${crypto.randomBytes(16).toString('hex')}`;
}

export function signSessionToken(
  plannerId: string,
  signingKey: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): SignedSessionResult {
  if (!PLANNER_ID_REGEX.test(plannerId)) {
    throw new Error('Invalid server-generated plannerId format.');
  }
  if (signingKey.length < 32) {
    throw new Error('Session signing key must be at least 32 characters.');
  }

  const jti = crypto.randomUUID();
  const header = { alg: 'HS256', typ: 'JWT' };
  const claims: SessionJwtClaims = {
    iss: SESSION_ISSUER,
    aud: SESSION_AUDIENCE,
    sub: plannerId,
    jti,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(signingInput)
    .digest();

  return {
    token: `${signingInput}.${base64UrlEncode(signature)}`,
    plannerId,
    jti,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    expiresInSeconds: SESSION_TTL_SECONDS,
  };
}

export function verifySessionToken(
  token: string,
  signingKeys: readonly string[],
  nowSec: number = Math.floor(Date.now() / 1000),
): TokenVerificationResult {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Malformed JWT structure.' };
  }

  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) {
    return { valid: false, reason: 'Missing JWT segment.' };
  }

  const headerBuf = base64UrlDecode(encodedHeader);
  const payloadBuf = base64UrlDecode(encodedPayload);
  const providedSig = base64UrlDecode(encodedSig);
  if (!headerBuf || !payloadBuf || !providedSig) {
    return { valid: false, reason: 'Invalid base64url encoding.' };
  }

  let header: { alg?: unknown; typ?: unknown };
  let payload: Partial<SessionJwtClaims>;
  try {
    header = JSON.parse(headerBuf.toString('utf8')) as {
      alg?: unknown;
      typ?: unknown;
    };
    payload = JSON.parse(payloadBuf.toString('utf8')) as Partial<SessionJwtClaims>;
  } catch {
    return { valid: false, reason: 'Invalid JWT JSON payload.' };
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    return { valid: false, reason: 'Unsupported JWT algorithm or type.' };
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  let signatureMatched = false;

  for (const key of signingKeys) {
    if (!key) continue;
    const expectedSig = crypto
      .createHmac('sha256', key)
      .update(signingInput)
      .digest();
    if (
      expectedSig.length === providedSig.length &&
      crypto.timingSafeEqual(expectedSig, providedSig)
    ) {
      signatureMatched = true;
      break;
    }
  }

  if (!signatureMatched) {
    return { valid: false, reason: 'Invalid JWT signature.' };
  }

  if (payload.iss !== SESSION_ISSUER || payload.aud !== SESSION_AUDIENCE) {
    return { valid: false, reason: 'Invalid issuer or audience.' };
  }

  if (typeof payload.sub !== 'string' || !PLANNER_ID_REGEX.test(payload.sub)) {
    return { valid: false, reason: 'Invalid subject claim.' };
  }

  if (typeof payload.jti !== 'string' || payload.jti.length < 8) {
    return { valid: false, reason: 'Invalid jti claim.' };
  }

  if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number') {
    return { valid: false, reason: 'Missing numeric iat/exp claims.' };
  }

  if (payload.iat > nowSec + CLOCK_SKEW_SECONDS) {
    return { valid: false, reason: 'Token issued in the future.' };
  }

  if (payload.exp <= nowSec - CLOCK_SKEW_SECONDS) {
    return { valid: false, reason: 'Token expired.' };
  }

  return {
    valid: true,
    claims: {
      iss: payload.iss,
      aud: payload.aud,
      sub: payload.sub,
      jti: payload.jti,
      iat: payload.iat,
      exp: payload.exp,
    },
  };
}

interface KeyCacheEntry {
  readonly keys: readonly string[];
  readonly expiresAtMs: number;
}

let cachedKeys: KeyCacheEntry | null = null;

export function clearSigningKeyCache(): void {
  cachedKeys = null;
}

export async function loadSigningKeys(
  ssmClient: SSMClient,
  primaryParamName: string,
  previousParamName?: string,
): Promise<readonly string[]> {
  const nowMs = Date.now();
  if (cachedKeys && cachedKeys.expiresAtMs > nowMs) {
    return cachedKeys.keys;
  }

  const primaryRes = await ssmClient.send(
    new GetParameterCommand({
      Name: primaryParamName,
      WithDecryption: true,
    }),
  );
  const primaryValue = primaryRes.Parameter?.Value?.trim();
  if (!primaryValue || primaryValue.length < 32) {
    throw new Error(
      `SSM signing key "${primaryParamName}" is missing or shorter than 32 characters.`,
    );
  }

  const keys: string[] = [primaryValue];

  if (previousParamName) {
    try {
      const prevRes = await ssmClient.send(
        new GetParameterCommand({
          Name: previousParamName,
          WithDecryption: true,
        }),
      );
      const prevValue = prevRes.Parameter?.Value?.trim();
      if (prevValue && prevValue.length >= 32) {
        keys.push(prevValue);
      }
    } catch {
      // Optional previous key may not exist when no rotation is active
    }
  }

  cachedKeys = {
    keys,
    expiresAtMs: nowMs + KEY_CACHE_TTL_MS,
  };

  return keys;
}
