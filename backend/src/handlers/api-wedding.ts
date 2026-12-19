import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import {
  createDocumentClient,
  isTransactionConditionError,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import {
  errorResponse,
  getAuthorizedPlannerId,
  jsonResponse,
  parseJsonBody,
  type AuthorizedHttpEvent,
} from '../lib/http';
import { isValidWeddingId, validatePutWeddingBody } from '../lib/validation';

export function createApiWeddingHandler(getRepo: () => ShaadiSimRepository) {
  return async (
    event: AuthorizedHttpEvent,
  ): Promise<APIGatewayProxyStructuredResultV2> => {
    const plannerId = getAuthorizedPlannerId(event);
    if (!plannerId) {
      return errorResponse(401, 'UNAUTHORIZED', 'Valid planner session required.');
    }

    const weddingId = event.pathParameters?.weddingId;
    if (!isValidWeddingId(weddingId)) {
      return errorResponse(400, 'INVALID_WEDDING_ID', 'Invalid weddingId path parameter.');
    }

    const repo = getRepo();
    const method = event.requestContext.http.method.toUpperCase();

    if (method === 'GET') {
      const [meta, guestsItem] = await Promise.all([
        repo.getWeddingMeta(weddingId),
        repo.getWeddingGuests(weddingId),
      ]);

      if (!meta) {
        return errorResponse(404, 'WEDDING_NOT_FOUND', `Wedding "${weddingId}" not found.`);
      }
      if (meta.ownerId !== plannerId) {
        return errorResponse(
          403,
          'FORBIDDEN',
          'You do not have access to this wedding.',
        );
      }

      return jsonResponse(200, {
        weddingId: meta.weddingId,
        name: meta.name,
        tables: meta.tables,
        zones: meta.zones,
        guests: guestsItem?.guests ?? [],
        activePlanVersion: meta.activePlanVersion,
        weddingRevision: meta.weddingRevision,
        updatedAt: meta.updatedAt,
      });
    }

    if (method === 'PUT') {
      const parsed = parseJsonBody<unknown>(event);
      if (!parsed.ok) {
        return errorResponse(400, 'INVALID_BODY', parsed.error);
      }

      const validated = validatePutWeddingBody(parsed.data);
      if (!validated.ok) {
        return errorResponse(400, 'VALIDATION_ERROR', validated.error);
      }

      const existingMeta = await repo.getWeddingMeta(weddingId, true);
      if (existingMeta) {
        if (existingMeta.ownerId !== plannerId) {
          return errorResponse(
            403,
            'FORBIDDEN',
            'You do not have permission to modify this wedding.',
          );
        }
        if (existingMeta.weddingRevision !== validated.value.expectedRevision) {
          return errorResponse(
            409,
            'REVISION_CONFLICT',
            `Expected revision ${validated.value.expectedRevision}, but current wedding revision is ${existingMeta.weddingRevision}.`,
            { currentRevision: existingMeta.weddingRevision },
          );
        }
      } else if (validated.value.expectedRevision !== 0) {
        return errorResponse(
          409,
          'REVISION_CONFLICT',
          'Wedding does not exist yet; use expectedRevision: 0 to create it.',
          { currentRevision: 0 },
        );
      }

      try {
        const saved = await repo.saveWedding({
          weddingId,
          ownerId: plannerId,
          name: validated.value.name,
          tables: validated.value.tables,
          zones: validated.value.zones,
          guests: validated.value.guests,
          expectedRevision: validated.value.expectedRevision,
          existingActivePlanVersion: existingMeta?.activePlanVersion ?? 0,
        });

        return jsonResponse(200, {
          weddingId,
          weddingRevision: saved.weddingRevision,
          activePlanVersion: existingMeta?.activePlanVersion ?? 0,
          guestCount: validated.value.guests.length,
          tableCount: validated.value.tables.length,
          updatedAt: saved.updatedAt,
        });
      } catch (error) {
        if (isTransactionConditionError(error)) {
          const latest = await repo.getWeddingMeta(weddingId, true);
          return errorResponse(
            409,
            'REVISION_CONFLICT',
            'Concurrent update detected on this wedding. Reload and retry.',
            { currentRevision: latest?.weddingRevision ?? 0 },
          );
        }
        console.error('Failed to persist wedding:', error);
        return errorResponse(500, 'PERSIST_FAILED', 'Failed to save wedding.');
      }
    }

    return errorResponse(405, 'METHOD_NOT_ALLOWED', `Method ${method} is not supported.`);
  };
}

let cachedRepo: ShaadiSimRepository | null = null;

export const handler = createApiWeddingHandler(() => {
  const tableName = process.env.TABLE_NAME;
  if (!tableName) {
    throw new Error('TABLE_NAME environment variable is not set.');
  }
  cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
  return cachedRepo;
});
