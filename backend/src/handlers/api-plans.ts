import { DescribeExecutionCommand, SFNClient } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import {
  createDocumentClient,
  ShaadiSimRepository,
} from '../lib/dynamodb';
import {
  errorResponse,
  getAuthorizedPlannerId,
  jsonResponse,
  type AuthorizedHttpEvent,
} from '../lib/http';
import { isValidWeddingId } from '../lib/validation';

const STALE_STARTING_THRESHOLD_MS = 30_000;

export interface ApiPlansDependencies {
  readonly getRepo: () => ShaadiSimRepository;
  readonly getSfnClient: () => SFNClient;
  readonly autoSeatStateMachineArn: () => string;
  readonly lateRsvpStateMachineArn: () => string;
  readonly nowMs?: () => number;
}

function deriveExecutionArn(
  stateMachineArn: string,
  executionId: string,
): string {
  return `${stateMachineArn.replace(':stateMachine:', ':execution:')}:${executionId}`;
}

export function createApiPlansHandler(deps: ApiPlansDependencies) {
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

    const repo = deps.getRepo();
    const meta = await repo.getWeddingMeta(weddingId);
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

    const rawPath = event.rawPath ?? event.requestContext.http.path;

    // GET /weddings/{weddingId}/executions/{executionId}
    const executionId = event.pathParameters?.executionId;
    if (executionId) {
      const exec = await repo.getExecutionRecord(weddingId, executionId, true);
      if (!exec) {
        return errorResponse(
          404,
          'EXECUTION_NOT_FOUND',
          `Execution "${executionId}" not found.`,
        );
      }
      if (exec.ownerId !== plannerId) {
        return errorResponse(403, 'FORBIDDEN', 'Execution belongs to another session.');
      }

      let resolvedExec = exec;

      // Self-heal stale STARTING (>30s) or RUNNING executions whose SFN run terminated unexpectedly
      if (exec.status === 'STARTING' || exec.status === 'RUNNING') {
        const now = deps.nowMs ? deps.nowMs() : Date.now();
        const startedMs = Date.parse(exec.startedAt);
        const shouldCheckSfn =
          exec.status === 'RUNNING' ||
          (exec.status === 'STARTING' &&
            Number.isFinite(startedMs) &&
            now - startedMs > STALE_STARTING_THRESHOLD_MS);

        if (shouldCheckSfn) {
          const smArn =
            exec.workflowType === 'AUTO_SEAT'
              ? deps.autoSeatStateMachineArn()
              : deps.lateRsvpStateMachineArn();
          const executionArn =
            exec.executionArn ?? deriveExecutionArn(smArn, exec.executionId);

          try {
            const desc = await deps.getSfnClient().send(
              new DescribeExecutionCommand({ executionArn }),
            );

            if (
              desc.status === 'FAILED' ||
              desc.status === 'TIMED_OUT' ||
              desc.status === 'ABORTED'
            ) {
              await repo.markExecutionTerminal({
                weddingId,
                executionId: exec.executionId,
                status: 'FAILED',
                failureCategory: 'ORCHESTRATION_TERMINATED',
                error:
                  desc.cause ??
                  desc.error ??
                  `Step Functions execution ended with status ${desc.status}.`,
              });
              const refreshed = await repo.getExecutionRecord(
                weddingId,
                exec.executionId,
                true,
              );
              if (refreshed) resolvedExec = refreshed;
            } else if (exec.status === 'STARTING' && desc.status === 'RUNNING') {
              await repo.markExecutionRunning(
                weddingId,
                exec.executionId,
                executionArn,
              );
              const refreshed = await repo.getExecutionRecord(
                weddingId,
                exec.executionId,
                true,
              );
              if (refreshed) resolvedExec = refreshed;
            }
          } catch (error) {
            const errName = (error as { name?: string })?.name;
            if (
              errName === 'ExecutionDoesNotExist' &&
              exec.status === 'STARTING'
            ) {
              await repo.markExecutionTerminal({
                weddingId,
                executionId: exec.executionId,
                status: 'FAILED',
                failureCategory: 'DISPATCH_TIMEOUT',
                error:
                  'Workflow dispatch never reached Step Functions before timeout. Safe to retry.',
              });
              const refreshed = await repo.getExecutionRecord(
                weddingId,
                exec.executionId,
                true,
              );
              if (refreshed) resolvedExec = refreshed;
            }
          }
        }
      }

      let planPayload: Record<string, unknown> | undefined;
      if (
        resolvedExec.status === 'SUCCEEDED' &&
        resolvedExec.resultPlanVersion
      ) {
        const persisted = await repo.getPlanVersion(
          weddingId,
          resolvedExec.resultPlanVersion,
        );
        if (persisted) {
          planPayload = {
            plan: persisted.plan,
            evaluation: persisted.evaluation,
            diff: persisted.diff,
            existingMovedCount: persisted.existingMovedCount,
            options: persisted.options,
          };
        }
      }

      return jsonResponse(200, {
        executionId: resolvedExec.executionId,
        executionArn: resolvedExec.executionArn,
        weddingId: resolvedExec.weddingId,
        workflowType: resolvedExec.workflowType,
        status: resolvedExec.status,
        failureCategory: resolvedExec.failureCategory,
        currentStep: resolvedExec.currentStep,
        resultPlanVersion: resolvedExec.resultPlanVersion,
        violations: resolvedExec.violations,
        diagnostics: resolvedExec.diagnostics,
        error: resolvedExec.error,
        startedAt: resolvedExec.startedAt,
        completedAt: resolvedExec.completedAt,
        ...(planPayload ?? {}),
      });
    }

    // GET /weddings/{weddingId}/plans/latest
    if (rawPath.endsWith('/plans/latest')) {
      const latest = await repo.getLatestPlan(weddingId);
      if (!latest) {
        return errorResponse(
          404,
          'PLAN_NOT_FOUND',
          `No seating plan exists yet for wedding "${weddingId}".`,
        );
      }
      return jsonResponse(200, {
        weddingId: latest.weddingId,
        plan: latest.plan,
        parentVersion: latest.parentVersion,
        executionId: latest.executionId,
        evaluation: latest.evaluation,
        diff: latest.diff,
        existingMovedCount: latest.existingMovedCount,
        options: latest.options,
        createdAt: latest.createdAt,
      });
    }

    // GET /weddings/{weddingId}/plans/{version}
    const versionParam = event.pathParameters?.version;
    if (versionParam) {
      const versionNum = Number(versionParam);
      if (!Number.isInteger(versionNum) || versionNum < 1) {
        return errorResponse(
          400,
          'INVALID_VERSION',
          'Plan version must be a positive integer.',
        );
      }
      const planItem = await repo.getPlanVersion(weddingId, versionNum);
      if (!planItem) {
        return errorResponse(
          404,
          'PLAN_NOT_FOUND',
          `Plan version ${versionNum} not found for wedding "${weddingId}".`,
        );
      }
      return jsonResponse(200, {
        weddingId: planItem.weddingId,
        plan: planItem.plan,
        parentVersion: planItem.parentVersion,
        executionId: planItem.executionId,
        evaluation: planItem.evaluation,
        diff: planItem.diff,
        existingMovedCount: planItem.existingMovedCount,
        options: planItem.options,
        createdAt: planItem.createdAt,
      });
    }

    return errorResponse(404, 'ROUTE_NOT_FOUND', 'Unsupported plans route.');
  };
}

let cachedRepo: ShaadiSimRepository | null = null;
let cachedSfn: SFNClient | null = null;

export const handler = createApiPlansHandler({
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
  autoSeatStateMachineArn: () => process.env.AUTO_SEAT_STATE_MACHINE_ARN ?? '',
  lateRsvpStateMachineArn: () => process.env.LATE_RSVP_STATE_MACHINE_ARN ?? '',
});
