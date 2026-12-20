import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type {
  LateRsvpCommitMode,
  LateRsvpDelta,
  WorkflowType,
} from '../../../shared/domain/types';
import {
  createDocumentClient,
  deriveExecutionId,
  isTransactionConditionError,
  sha256Hex,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import {
  errorResponse,
  getAuthorizedPlannerId,
  getHeaderInsensitive,
  jsonResponse,
  parseJsonBody,
  type AuthorizedHttpEvent,
} from '../lib/http';
import {
  isValidIdempotencyKey,
  isValidWeddingId,
  validateAutoSeatBody,
  validateLateRsvpBody,
} from '../lib/validation';

export interface ApiWorkflowsDependencies {
  readonly getRepo: () => ShaadiSimRepository;
  readonly getSfnClient: () => SFNClient;
  readonly autoSeatStateMachineArn: () => string;
  readonly lateRsvpStateMachineArn: () => string;
}

function buildDeterministicExecutionArn(
  stateMachineArn: string,
  executionName: string,
): string {
  // arn:aws:states:region:account:stateMachine:Name -> arn:aws:states:region:account:execution:Name:execName
  return `${stateMachineArn.replace(':stateMachine:', ':execution:')}:${executionName}`;
}

function isExecutionAlreadyExistsError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { name?: string }).name === 'ExecutionAlreadyExists';
}

export function createApiWorkflowsHandler(deps: ApiWorkflowsDependencies) {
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

    const idempotencyKey = getHeaderInsensitive(event.headers, 'idempotency-key');
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return errorResponse(
        400,
        'MISSING_IDEMPOTENCY_KEY',
        'Header "Idempotency-Key" (8-128 alphanumeric/hyphen/underscore chars) is required.',
      );
    }

    const rawPath = event.rawPath ?? event.requestContext.http.path;
    const workflowType: WorkflowType | null = rawPath.endsWith('/auto-seat')
      ? 'AUTO_SEAT'
      : rawPath.endsWith('/late-rsvp')
        ? 'LATE_RSVP'
        : null;

    if (!workflowType) {
      return errorResponse(404, 'UNKNOWN_WORKFLOW', 'Unsupported workflow route.');
    }

    const parsed = parseJsonBody<unknown>(event);
    if (!parsed.ok) {
      return errorResponse(400, 'INVALID_BODY', parsed.error);
    }

    let seed: number;
    let atHour: number;
    let requestedBaseVersion: number | null = null;
    let commitMode: LateRsvpCommitMode = 'auto';
    let delta: LateRsvpDelta | undefined;

    if (workflowType === 'AUTO_SEAT') {
      const validated = validateAutoSeatBody(parsed.data);
      if (!validated.ok) {
        return errorResponse(400, 'VALIDATION_ERROR', validated.error);
      }
      seed = validated.value.seed;
      atHour = validated.value.atHour;
    } else {
      const validated = validateLateRsvpBody(parsed.data);
      if (!validated.ok) {
        return errorResponse(400, 'VALIDATION_ERROR', validated.error);
      }
      seed = validated.value.seed;
      atHour = validated.value.atHour;
      requestedBaseVersion = validated.value.baseVersion;
      commitMode = validated.value.commitMode;
      delta = {
        addGuests: validated.value.addGuests,
        ...(validated.value.removeGuestIds
          ? { removeGuestIds: validated.value.removeGuestIds }
          : {}),
      };
    }

    const repo = deps.getRepo();
    const meta = await repo.getWeddingMeta(weddingId, true);
    if (!meta) {
      return errorResponse(404, 'WEDDING_NOT_FOUND', `Wedding "${weddingId}" not found.`);
    }
    if (meta.ownerId !== plannerId) {
      return errorResponse(
        403,
        'FORBIDDEN',
        'You do not have permission to run workflows on this wedding.',
      );
    }

    const requestHash = sha256Hex(
      JSON.stringify({
        workflowType,
        weddingId,
        seed,
        atHour,
        baseVersion: requestedBaseVersion,
        commitMode,
        delta,
      }),
    );

    const stateMachineArn =
      workflowType === 'AUTO_SEAT'
        ? deps.autoSeatStateMachineArn()
        : deps.lateRsvpStateMachineArn();

    // Check existing idempotency claim BEFORE checking stale baseVersion so legitimate replays succeed
    const existingClaim = await repo.getIdempotencyRecord(weddingId, idempotencyKey);
    if (existingClaim) {
      if (existingClaim.ownerId !== plannerId) {
        return errorResponse(403, 'FORBIDDEN', 'Idempotency key belongs to another session.');
      }
      if (existingClaim.requestHash !== requestHash) {
        return errorResponse(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'This Idempotency-Key was already used with a different request payload.',
        );
      }
      const existingExec = await repo.getExecutionRecord(
        weddingId,
        existingClaim.executionId,
        true,
      );
      if (existingExec && existingExec.status !== 'STARTING') {
        return jsonResponse(
          existingExec.status === 'RUNNING' ? 202 : 200,
          {
            executionId: existingExec.executionId,
            executionArn: existingExec.executionArn,
            workflowType: existingExec.workflowType,
            status: existingExec.status,
            resultPlanVersion: existingExec.resultPlanVersion,
            idempotentReplay: true,
          },
        );
      }
      if (existingExec && existingExec.status === 'STARTING') {
        // Resume Phase 2 dispatch cleanly without creating a duplicate workflow
        return dispatchStepFunction({
          repo,
          sfn: deps.getSfnClient(),
          stateMachineArn,
          weddingId,
          plannerId,
          executionId: existingExec.executionId,
          idempotencyKey,
          workflowType,
          expectedBaseVersion: existingExec.expectedBaseVersion,
          expectedWeddingRevision: existingExec.expectedWeddingRevision,
          seed: existingExec.seed,
          atHour: existingExec.atHour,
          commitMode: existingExec.commitMode ?? 'auto',
        });
      }
    }

    if (
      workflowType === 'LATE_RSVP' &&
      requestedBaseVersion !== null &&
      meta.activePlanVersion !== requestedBaseVersion
    ) {
      return errorResponse(
        409,
        'STALE_BASE_VERSION',
        `Late RSVP requested baseVersion ${requestedBaseVersion}, but current activePlanVersion is ${meta.activePlanVersion}.`,
        { activePlanVersion: meta.activePlanVersion },
      );
    }

    const expectedBaseVersion =
      workflowType === 'LATE_RSVP' && requestedBaseVersion !== null
        ? requestedBaseVersion
        : meta.activePlanVersion;

    const executionId = deriveExecutionId(weddingId, workflowType, idempotencyKey);

    // Phase 1: Atomically claim IDEMP# + EXEC# in STARTING state
    try {
      await repo.claimWorkflowExecution({
        weddingId,
        ownerId: plannerId,
        idempotencyKey,
        requestHash,
        executionId,
        workflowType,
        expectedBaseVersion,
        expectedWeddingRevision: meta.weddingRevision,
        seed,
        atHour,
        commitMode,
        delta,
      });
    } catch (error) {
      if (isTransactionConditionError(error)) {
        const raced = await repo.getIdempotencyRecord(weddingId, idempotencyKey);
        if (raced && raced.requestHash === requestHash) {
          const racedExec = await repo.getExecutionRecord(
            weddingId,
            raced.executionId,
            true,
          );
          if (racedExec) {
            return jsonResponse(202, {
              executionId: racedExec.executionId,
              executionArn: racedExec.executionArn,
              workflowType: racedExec.workflowType,
              status: racedExec.status,
              idempotentReplay: true,
            });
          }
        }
        return errorResponse(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Duplicate idempotency claim conflict.',
        );
      }
      console.error('Failed to claim workflow execution:', error);
      return errorResponse(500, 'CLAIM_FAILED', 'Failed to initialize workflow execution.');
    }

    // Phase 2: Start deterministic Step Functions Standard execution
    return dispatchStepFunction({
      repo,
      sfn: deps.getSfnClient(),
      stateMachineArn,
      weddingId,
      plannerId,
      executionId,
      idempotencyKey,
      workflowType,
      expectedBaseVersion,
      expectedWeddingRevision: meta.weddingRevision,
      seed,
      atHour,
      commitMode,
    });
  };
}

async function dispatchStepFunction(params: {
  repo: ShaadiSimRepository;
  sfn: SFNClient;
  stateMachineArn: string;
  weddingId: string;
  plannerId: string;
  executionId: string;
  idempotencyKey: string;
  workflowType: WorkflowType;
  expectedBaseVersion: number;
  expectedWeddingRevision: number;
  seed: number;
  atHour: number;
  commitMode: LateRsvpCommitMode;
}): Promise<APIGatewayProxyStructuredResultV2> {
  // Compact pointer-only input (< 5 KiB) to avoid Step Functions 256 KiB payload limits
  const workflowInput = {
    weddingId: params.weddingId,
    ownerId: params.plannerId,
    executionId: params.executionId,
    workflowType: params.workflowType,
    expectedBaseVersion: params.expectedBaseVersion,
    expectedWeddingRevision: params.expectedWeddingRevision,
    seed: params.seed,
    atHour: params.atHour,
    commitMode: params.commitMode,
  };

  try {
    const started = await params.sfn.send(
      new StartExecutionCommand({
        stateMachineArn: params.stateMachineArn,
        name: params.executionId,
        input: JSON.stringify(workflowInput),
      }),
    );

    const executionArn =
      started.executionArn ??
      buildDeterministicExecutionArn(params.stateMachineArn, params.executionId);

    await params.repo.markExecutionRunning(
      params.weddingId,
      params.executionId,
      executionArn,
    );

    return jsonResponse(202, {
      executionId: params.executionId,
      executionArn,
      workflowType: params.workflowType,
      status: 'RUNNING',
    });
  } catch (error) {
    if (isExecutionAlreadyExistsError(error)) {
      const executionArn = buildDeterministicExecutionArn(
        params.stateMachineArn,
        params.executionId,
      );
      await params.repo.markExecutionRunning(
        params.weddingId,
        params.executionId,
        executionArn,
      );
      const current = await params.repo.getExecutionRecord(
        params.weddingId,
        params.executionId,
        true,
      );
      return jsonResponse(202, {
        executionId: params.executionId,
        executionArn: current?.executionArn ?? executionArn,
        workflowType: params.workflowType,
        status: current?.status ?? 'RUNNING',
        idempotentReplay: true,
      });
    }

    // Compensating rollback so EXEC# is never stuck STARTING and IDEMP# does not lock retries
    const message =
      error instanceof Error ? error.message : 'Step Functions StartExecution failed.';
    console.error('StartExecution failed, rolling back dispatch claim:', error);
    await params.repo.rollbackFailedDispatch({
      weddingId: params.weddingId,
      executionId: params.executionId,
      idempotencyKey: params.idempotencyKey,
      errorMessage: message,
    });

    return errorResponse(
      503,
      'WORKFLOW_DISPATCH_FAILED',
      'Unable to start seating workflow right now. Please retry.',
      undefined,
      { 'Retry-After': '2' },
    );
  }
}

let cachedRepo: ShaadiSimRepository | null = null;
let cachedSfn: SFNClient | null = null;

export const handler = createApiWorkflowsHandler({
  getRepo: () => {
    const tableName = process.env.TABLE_NAME;
    if (!tableName) throw new Error('TABLE_NAME is not set.');
    cachedRepo ??= new ShaadiSimRepository(createDocumentClient(), tableName);
    return cachedRepo;
  },
  getSfnClient: () => {
    cachedSfn ??= new SFNClient({});
    return cachedSfn;
  },
  autoSeatStateMachineArn: () => {
    const arn = process.env.AUTO_SEAT_STATE_MACHINE_ARN;
    if (!arn) throw new Error('AUTO_SEAT_STATE_MACHINE_ARN is not set.');
    return arn;
  },
  lateRsvpStateMachineArn: () => {
    const arn = process.env.LATE_RSVP_STATE_MACHINE_ARN;
    if (!arn) throw new Error('LATE_RSVP_STATE_MACHINE_ARN is not set.');
    return arn;
  },
});
