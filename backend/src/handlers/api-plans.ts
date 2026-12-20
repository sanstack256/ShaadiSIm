import { createHash } from 'node:crypto';
import { DescribeExecutionCommand, SFNClient } from '@aws-sdk/client-sfn';
import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { evaluatePlan } from '../../../shared/solver';
import {
  createDocumentClient,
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
  validateCommitRepairBody,
  validateRestorePlanBody,
} from '../lib/validation';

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
    const method = event.requestContext.http.method.toUpperCase();

    // POST /weddings/{weddingId}/executions/{executionId}/commit
    const executionId = event.pathParameters?.executionId;
    if (executionId && method === 'POST' && rawPath.endsWith('/commit')) {
      const startedAt = Date.now();
      const idempotencyKey = getHeaderInsensitive(event.headers, 'idempotency-key');
      if (!isValidIdempotencyKey(idempotencyKey)) {
        return errorResponse(
          400,
          'MISSING_IDEMPOTENCY_KEY',
          'Header "Idempotency-Key" (8-128 alphanumeric/hyphen/underscore chars) is required.',
        );
      }

      const parsed = parseJsonBody<unknown>(event);
      if (!parsed.ok) {
        return errorResponse(400, 'INVALID_BODY', parsed.error);
      }
      const validated = validateCommitRepairBody(parsed.data);
      if (!validated.ok) {
        return errorResponse(400, 'VALIDATION_ERROR', validated.error);
      }
      const { optionId, expectedBaseVersion, expectedWeddingRevision } = validated.value;

      const [freshMeta, guestsItem, exec] = await Promise.all([
        repo.getWeddingMeta(weddingId, true),
        repo.getWeddingGuests(weddingId, true),
        repo.getExecutionRecord(weddingId, executionId, true),
      ]);

      if (!freshMeta || !guestsItem) {
        return errorResponse(404, 'WEDDING_NOT_FOUND', `Wedding "${weddingId}" not found.`);
      }
      if (!exec) {
        return errorResponse(
          404,
          'EXECUTION_NOT_FOUND',
          `Execution "${executionId}" not found.`,
        );
      }
      if (exec.ownerId !== plannerId || freshMeta.ownerId !== plannerId) {
        return errorResponse(403, 'FORBIDDEN', 'Execution belongs to another session.');
      }
      if (exec.workflowType !== 'LATE_RSVP') {
        return errorResponse(
          400,
          'INVALID_WORKFLOW_TYPE',
          'Option selection commit is only supported for LATE_RSVP executions.',
        );
      }

      // Idempotent replay check: same option already committed for this execution
      if (exec.status === 'SUCCEEDED' && exec.resultPlanVersion) {
        if (!exec.selectedOptionId || exec.selectedOptionId === optionId) {
          return jsonResponse(200, {
            committed: true,
            executionId: exec.executionId,
            optionId: exec.selectedOptionId ?? optionId,
            planVersion: exec.resultPlanVersion,
            idempotentReplay: true,
          });
        }
        return errorResponse(
          409,
          'EXECUTION_ALREADY_COMMITTED',
          `Execution "${executionId}" already committed option "${exec.selectedOptionId}" as plan v${exec.resultPlanVersion}.`,
        );
      }

      if (exec.status !== 'AWAITING_SELECTION') {
        return errorResponse(
          409,
          'EXECUTION_NOT_READY',
          `Execution "${executionId}" is in status "${exec.status}" and cannot be committed.`,
        );
      }

      if (
        exec.expectedBaseVersion !== expectedBaseVersion ||
        exec.expectedWeddingRevision !== expectedWeddingRevision ||
        freshMeta.activePlanVersion !== expectedBaseVersion ||
        freshMeta.weddingRevision !== expectedWeddingRevision
      ) {
        return errorResponse(
          409,
          'STALE_BASE_VERSION',
          `Plan has changed since this repair was generated (current v${freshMeta.activePlanVersion} rev ${freshMeta.weddingRevision}; repair based on v${exec.expectedBaseVersion} rev ${exec.expectedWeddingRevision}). Refresh before committing.`,
          {
            activePlanVersion: freshMeta.activePlanVersion,
            weddingRevision: freshMeta.weddingRevision,
          },
        );
      }

      const candidate = await repo.getStagingCandidate(weddingId, executionId);
      if (!candidate || !candidate.options || candidate.options.length === 0) {
        return errorResponse(
          404,
          'CANDIDATE_NOT_FOUND',
          `Staged repair alternatives for execution "${executionId}" were not found or expired.`,
        );
      }

      const selectedOption = candidate.options.find((opt) => opt.optionId === optionId);
      if (!selectedOption) {
        return errorResponse(
          400,
          'OPTION_NOT_FOUND',
          `Option "${optionId}" does not belong to execution "${executionId}".`,
        );
      }

      const targetGuests = candidate.updatedGuests ?? guestsItem.guests;
      // Independent hard-constraint validation prior to atomic commit
      const verifiedEval = evaluatePlan(
        selectedOption.plan,
        targetGuests,
        freshMeta.tables,
        freshMeta.zones,
        exec.atHour,
      );
      if (!verifiedEval.valid || verifiedEval.hardViolationCount > 0) {
        return errorResponse(
          422,
          'SELECTED_OPTION_INVALID',
          'Selected repair alternative failed independent hard-constraint verification.',
          { violations: verifiedEval.violations },
        );
      }

      const committed = await repo.commitPlanTransaction({
        weddingId,
        ownerId: plannerId,
        executionId,
        workflowType: 'LATE_RSVP',
        expectedBaseVersion,
        expectedWeddingRevision,
        plan: selectedOption.plan,
        evaluation: verifiedEval,
        selectedOptionId: selectedOption.optionId,
        diff: selectedOption.movedGuests,
        existingMovedCount: selectedOption.existingMovedCount,
        options: candidate.options,
        updatedGuests: targetGuests,
      });

      if (!committed.committed) {
        console.info(
          JSON.stringify({
            event: 'API_COMMIT_REPAIR_OPTION',
            weddingId,
            executionId,
            optionId,
            outcome: 'CONFLICT',
            durationMs: Date.now() - startedAt,
          }),
        );
        return errorResponse(
          409,
          'STALE_BASE_VERSION',
          'Concurrent plan update detected during commit. Reload the latest plan and retry.',
        );
      }

      console.info(
        JSON.stringify({
          event: 'API_COMMIT_REPAIR_OPTION',
          weddingId,
          executionId,
          optionId: selectedOption.optionId,
          strategy: selectedOption.strategy,
          planVersion: committed.planVersion,
          existingMovedCount: selectedOption.existingMovedCount,
          idempotentReplay: committed.idempotentReplay,
          outcome: 'COMMITTED',
          durationMs: Date.now() - startedAt,
        }),
      );

      return jsonResponse(200, {
        committed: true,
        executionId,
        optionId: selectedOption.optionId,
        strategy: selectedOption.strategy,
        planVersion: committed.planVersion,
        idempotentReplay: committed.idempotentReplay,
      });
    }

    // GET /weddings/{weddingId}/executions/{executionId}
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
      if (resolvedExec.status === 'AWAITING_SELECTION') {
        const staged = await repo.getStagingCandidate(weddingId, executionId);
        if (staged) {
          planPayload = {
            options: staged.options ?? [],
            strategyAudit: staged.strategyAudit ?? [],
            expectedBaseVersion: resolvedExec.expectedBaseVersion,
            expectedWeddingRevision: resolvedExec.expectedWeddingRevision,
          };
        }
      } else if (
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
        expectedBaseVersion: resolvedExec.expectedBaseVersion,
        expectedWeddingRevision: resolvedExec.expectedWeddingRevision,
        commitMode: resolvedExec.commitMode,
        selectedOptionId: resolvedExec.selectedOptionId,
        resultPlanVersion: resolvedExec.resultPlanVersion,
        violations: resolvedExec.violations,
        diagnostics: resolvedExec.diagnostics,
        error: resolvedExec.error,
        startedAt: resolvedExec.startedAt,
        completedAt: resolvedExec.completedAt,
        ...(planPayload ?? {}),
      });
    }

    // POST /weddings/{weddingId}/plans/{version}/restore
    const versionParam = event.pathParameters?.version;
    if (versionParam && method === 'POST' && rawPath.endsWith('/restore')) {
      const startedAt = Date.now();
      const sourceVersion = Number(versionParam);
      if (!Number.isInteger(sourceVersion) || sourceVersion < 1) {
        return errorResponse(
          400,
          'INVALID_VERSION',
          'Plan version to restore must be a positive integer.',
        );
      }
      const idempotencyKey = getHeaderInsensitive(event.headers, 'idempotency-key');
      if (!isValidIdempotencyKey(idempotencyKey)) {
        return errorResponse(
          400,
          'MISSING_IDEMPOTENCY_KEY',
          'Header "Idempotency-Key" (8-128 alphanumeric/hyphen/underscore chars) is required.',
        );
      }

      const parsed = parseJsonBody<unknown>(event);
      if (!parsed.ok) {
        return errorResponse(400, 'INVALID_BODY', parsed.error);
      }
      const validated = validateRestorePlanBody(parsed.data);
      if (!validated.ok) {
        return errorResponse(400, 'VALIDATION_ERROR', validated.error);
      }
      const { expectedBaseVersion, expectedWeddingRevision } = validated.value;

      const requestHash = createHash('sha256')
        .update(
          JSON.stringify({
            op: 'RESTORE_PLAN',
            weddingId,
            sourceVersion,
            expectedBaseVersion,
            expectedWeddingRevision,
          }),
        )
        .digest('hex');

      const existingIdemp = await repo.getIdempotencyRecord(
        weddingId,
        idempotencyKey,
      );
      if (existingIdemp) {
        if (
          existingIdemp.ownerId === plannerId &&
          existingIdemp.requestHash === requestHash &&
          existingIdemp.restoredPlanVersion
        ) {
          return jsonResponse(200, {
            restored: true,
            planVersion: existingIdemp.restoredPlanVersion,
            restoredFromVersion:
              existingIdemp.restoredFromVersion ?? sourceVersion,
            idempotentReplay: true,
          });
        }
        return errorResponse(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key was already used with a different request payload.',
        );
      }

      const [freshMeta, guestsItem, sourcePlanItem] = await Promise.all([
        repo.getWeddingMeta(weddingId, true),
        repo.getWeddingGuests(weddingId, true),
        repo.getPlanVersion(weddingId, sourceVersion),
      ]);

      if (!freshMeta || !guestsItem) {
        return errorResponse(404, 'WEDDING_NOT_FOUND', `Wedding "${weddingId}" not found.`);
      }
      if (!sourcePlanItem) {
        return errorResponse(
          404,
          'PLAN_NOT_FOUND',
          `Historical plan version v${sourceVersion} not found for wedding "${weddingId}".`,
        );
      }
      if (
        freshMeta.activePlanVersion !== expectedBaseVersion ||
        freshMeta.weddingRevision !== expectedWeddingRevision
      ) {
        return errorResponse(
          409,
          'STALE_BASE_VERSION',
          `Plan has changed since load (current v${freshMeta.activePlanVersion} rev ${freshMeta.weddingRevision}; expected v${expectedBaseVersion} rev ${expectedWeddingRevision}). Reload before restoring.`,
          {
            activePlanVersion: freshMeta.activePlanVersion,
            weddingRevision: freshMeta.weddingRevision,
          },
        );
      }

      // Derive compatible guest roster for the restored historical plan without fabricating records
      const seatGuestIds = Object.keys(sourcePlanItem.plan.seats);
      const restoredGuests = sourcePlanItem.guestSnapshot
        ? [...sourcePlanItem.guestSnapshot]
        : guestsItem.guests.filter((g) => Boolean(sourcePlanItem.plan.seats[g.id]));

      const restoredGuestIdSet = new Set(restoredGuests.map((g) => g.id));
      const missingGuests = seatGuestIds.filter((id) => !restoredGuestIdSet.has(id));
      if (missingGuests.length > 0) {
        return errorResponse(
          422,
          'RESTORE_INCOMPATIBLE',
          `Cannot safely restore Plan v${sourceVersion}: ${missingGuests.length} seated guest(s) no longer exist in the wedding roster.`,
        );
      }

      const clonedPlan = {
        ...sourcePlanItem.plan,
        seats: Object.fromEntries(
          Object.entries(sourcePlanItem.plan.seats).map(([gid, seat]) => [
            gid,
            { ...seat },
          ]),
        ),
        version: expectedBaseVersion + 1,
      };

      const verifiedEval = evaluatePlan(
        clonedPlan,
        restoredGuests,
        freshMeta.tables,
        freshMeta.zones,
        clonedPlan.atHour ?? 20,
      );
      if (!verifiedEval.valid || verifiedEval.hardViolationCount > 0) {
        return errorResponse(
          422,
          'RESTORE_HARD_VIOLATION',
          `Plan v${sourceVersion} fails independent hard-constraint validation against the current hall configuration and cannot be restored.`,
          { violations: verifiedEval.violations },
        );
      }

      const restoreResult = await repo.restorePlanVersionTransaction({
        weddingId,
        ownerId: plannerId,
        idempotencyKey,
        requestHash,
        sourceVersion,
        expectedBaseVersion,
        expectedWeddingRevision,
        restoredPlan: clonedPlan,
        restoredGuests,
        evaluation: verifiedEval,
      });

      if (!restoreResult.restored) {
        return errorResponse(409, 'STALE_BASE_VERSION', restoreResult.reason);
      }

      console.info(
        JSON.stringify({
          event: 'API_RESTORE_PLAN_VERSION',
          weddingId,
          sourceVersion,
          newPlanVersion: restoreResult.planVersion,
          weddingRevision: restoreResult.weddingRevision,
          idempotentReplay: restoreResult.idempotentReplay,
          score: verifiedEval.score,
          durationMs: Date.now() - startedAt,
        }),
      );

      return jsonResponse(200, {
        restored: true,
        planVersion: restoreResult.planVersion,
        weddingRevision: restoreResult.weddingRevision,
        restoredFromVersion: restoreResult.restoredFromVersion,
        idempotentReplay: restoreResult.idempotentReplay,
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
        restoredFromVersion: latest.restoredFromVersion,
        executionId: latest.executionId,
        evaluation: latest.evaluation,
        diff: latest.diff,
        existingMovedCount: latest.existingMovedCount,
        options: latest.options,
        createdAt: latest.createdAt,
      });
    }

    // GET /weddings/{weddingId}/plans/{version}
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
        restoredFromVersion: planItem.restoredFromVersion,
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
