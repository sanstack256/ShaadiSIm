import crypto from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {
  ConstraintViolation,
  EvaluationResult,
  Guest,
  HallZone,
  LateRsvpCommitMode,
  LateRsvpDelta,
  MoveRecord,
  PersistedPlanRecord,
  RepairOption,
  RepairStrategyAuditEntry,
  SeatingPlan,
  SeatingTable,
  WorkflowExecutionRecord,
  WorkflowFailureCategory,
  WorkflowType,
} from '../../../shared/domain/types';

export interface WeddingMetaItem {
  readonly PK: string;
  readonly SK: 'META';
  readonly weddingId: string;
  readonly ownerId: string;
  readonly name: string;
  readonly tables: readonly SeatingTable[];
  readonly zones: readonly HallZone[];
  readonly activePlanVersion: number;
  readonly weddingRevision: number;
  readonly updatedAt: string;
}

export interface WeddingGuestsItem {
  readonly PK: string;
  readonly SK: 'GUESTS';
  readonly weddingId: string;
  readonly ownerId: string;
  readonly guests: readonly Guest[];
  readonly guestCount: number;
  readonly weddingRevision: number;
  readonly updatedAt: string;
}

export interface IdempotencyItem {
  readonly PK: string;
  readonly SK: string;
  readonly ownerId: string;
  readonly requestHash: string;
  readonly executionId: string;
  readonly restoredPlanVersion?: number;
  readonly restoredFromVersion?: number;
  readonly expiresAt: number;
}

export interface ExecutionItem extends WorkflowExecutionRecord {
  readonly PK: string;
  readonly SK: string;
  readonly ownerId: string;
  readonly seed: number;
  readonly atHour: number;
  readonly delta?: LateRsvpDelta;
}

export interface StagingCandidateItem {
  readonly PK: string;
  readonly SK: string;
  readonly executionId: string;
  readonly plan: SeatingPlan;
  readonly diff?: readonly MoveRecord[];
  readonly existingMovedCount?: number;
  readonly options?: readonly RepairOption[];
  readonly strategyAudit?: readonly RepairStrategyAuditEntry[];
  readonly updatedGuests?: readonly Guest[];
  readonly expiresAt: number;
}

export interface StagingEvaluationItem {
  readonly PK: string;
  readonly SK: string;
  readonly executionId: string;
  readonly evaluation: EvaluationResult;
  readonly expiresAt: number;
}

export interface PlanItem extends PersistedPlanRecord {
  readonly PK: string;
  readonly SK: string;
  readonly ownerId: string;
  readonly guestSnapshot?: readonly Guest[];
}

export function createDocumentClient(): DynamoDBDocumentClient {
  const client = new DynamoDBClient({});
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export function weddingPk(weddingId: string): string {
  return `WEDDING#${weddingId}`;
}

export function planSk(version: number): string {
  return `PLAN#v${String(version).padStart(6, '0')}`;
}

export function execSk(executionId: string): string {
  return `EXEC#${executionId}`;
}

export function idempSk(idempotencyKey: string): string {
  return `IDEMP#${idempotencyKey}`;
}

export function candidateSk(executionId: string, candidateKey?: string): string {
  return candidateKey
    ? `CANDIDATE#${executionId}#${candidateKey}`
    : `CANDIDATE#${executionId}`;
}

export function evalSk(executionId: string): string {
  return `EVAL#${executionId}`;
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function deriveExecutionId(
  weddingId: string,
  workflowType: WorkflowType,
  idempotencyKey: string,
): string {
  const digest = sha256Hex(`${weddingId}:${workflowType}:${idempotencyKey}`).slice(0, 32);
  return `exec_${digest}`;
}

export function deriveClientRequestToken(executionId: string): string {
  return sha256Hex(`commit:${executionId}`).slice(0, 36);
}

function ttlHoursFromNow(hours: number): number {
  return Math.floor(Date.now() / 1000) + hours * 3600;
}

export function isTransactionConditionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; CancellationReasons?: Array<{ Code?: string }> };
  if (err.name === 'ConditionalCheckFailedException') return true;
  if (err.name === 'TransactionCanceledException') {
    return (
      err.CancellationReasons?.some((r) => r.Code === 'ConditionalCheckFailed') ??
      true
    );
  }
  return false;
}

export class ShaadiSimRepository {
  readonly docClient: DynamoDBDocumentClient;
  readonly tableName: string;

  constructor(docClient: DynamoDBDocumentClient, tableName: string) {
    this.docClient = docClient;
    this.tableName = tableName;
  }

  async getWeddingMeta(
    weddingId: string,
    consistentRead = false,
  ): Promise<WeddingMetaItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: 'META' },
        ConsistentRead: consistentRead,
      }),
    );
    return (res.Item as WeddingMetaItem | undefined) ?? null;
  }

  async getWeddingGuests(
    weddingId: string,
    consistentRead = false,
  ): Promise<WeddingGuestsItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: 'GUESTS' },
        ConsistentRead: consistentRead,
      }),
    );
    return (res.Item as WeddingGuestsItem | undefined) ?? null;
  }

  async saveWedding(params: {
    weddingId: string;
    ownerId: string;
    name: string;
    tables: readonly SeatingTable[];
    zones: readonly HallZone[];
    guests: readonly Guest[];
    expectedRevision: number;
    existingActivePlanVersion: number;
  }): Promise<{ weddingRevision: number; updatedAt: string }> {
    const nextRevision = params.expectedRevision + 1;
    const updatedAt = new Date().toISOString();
    const pk = weddingPk(params.weddingId);

    const metaCondition =
      params.expectedRevision === 0
        ? 'attribute_not_exists(PK)'
        : 'ownerId = :ownerId AND weddingRevision = :expectedRevision';

    const exprValues: Record<string, unknown> =
      params.expectedRevision === 0
        ? {}
        : {
            ':ownerId': params.ownerId,
            ':expectedRevision': params.expectedRevision,
          };

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pk,
                SK: 'META',
                weddingId: params.weddingId,
                ownerId: params.ownerId,
                name: params.name,
                tables: params.tables,
                zones: params.zones,
                activePlanVersion: params.existingActivePlanVersion,
                weddingRevision: nextRevision,
                updatedAt,
              } satisfies WeddingMetaItem,
              ConditionExpression: metaCondition,
              ...(Object.keys(exprValues).length > 0
                ? { ExpressionAttributeValues: exprValues }
                : {}),
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: pk,
                SK: 'GUESTS',
                weddingId: params.weddingId,
                ownerId: params.ownerId,
                guests: params.guests,
                guestCount: params.guests.length,
                weddingRevision: nextRevision,
                updatedAt,
              } satisfies WeddingGuestsItem,
              ConditionExpression: metaCondition,
              ...(Object.keys(exprValues).length > 0
                ? { ExpressionAttributeValues: exprValues }
                : {}),
            },
          },
        ],
      }),
    );

    return { weddingRevision: nextRevision, updatedAt };
  }

  async getIdempotencyRecord(
    weddingId: string,
    idempotencyKey: string,
  ): Promise<IdempotencyItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: idempSk(idempotencyKey) },
        ConsistentRead: true,
      }),
    );
    return (res.Item as IdempotencyItem | undefined) ?? null;
  }

  async getExecutionRecord(
    weddingId: string,
    executionId: string,
    consistentRead = false,
  ): Promise<ExecutionItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: execSk(executionId) },
        ConsistentRead: consistentRead,
      }),
    );
    return (res.Item as ExecutionItem | undefined) ?? null;
  }

  async claimWorkflowExecution(params: {
    weddingId: string;
    ownerId: string;
    idempotencyKey: string;
    requestHash: string;
    executionId: string;
    workflowType: WorkflowType;
    expectedBaseVersion: number;
    expectedWeddingRevision: number;
    seed: number;
    atHour: number;
    commitMode?: LateRsvpCommitMode;
    delta?: LateRsvpDelta;
  }): Promise<ExecutionItem> {
    const pk = weddingPk(params.weddingId);
    const startedAt = new Date().toISOString();
    const idempItem: IdempotencyItem = {
      PK: pk,
      SK: idempSk(params.idempotencyKey),
      ownerId: params.ownerId,
      requestHash: params.requestHash,
      executionId: params.executionId,
      expiresAt: ttlHoursFromNow(24),
    };
    const execItem: ExecutionItem = {
      PK: pk,
      SK: execSk(params.executionId),
      executionId: params.executionId,
      weddingId: params.weddingId,
      ownerId: params.ownerId,
      workflowType: params.workflowType,
      status: 'STARTING',
      currentStep: 'DISPATCHING',
      expectedBaseVersion: params.expectedBaseVersion,
      expectedWeddingRevision: params.expectedWeddingRevision,
      seed: params.seed,
      atHour: params.atHour,
      ...(params.commitMode ? { commitMode: params.commitMode } : {}),
      ...(params.delta ? { delta: params.delta } : {}),
      startedAt,
    };

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: idempItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: execItem,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ],
      }),
    );

    return execItem;
  }

  async markExecutionRunning(
    weddingId: string,
    executionId: string,
    executionArn: string,
  ): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: weddingPk(weddingId), SK: execSk(executionId) },
          UpdateExpression:
            'SET #status = :running, executionArn = :arn, currentStep = :step',
          ConditionExpression: '#status = :starting',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':running': 'RUNNING',
            ':starting': 'STARTING',
            ':arn': executionArn,
            ':step': 'QUEUED_IN_STEP_FUNCTIONS',
          },
        }),
      );
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
      // Workflow already progressed past STARTING
    }
  }

  async rollbackFailedDispatch(params: {
    weddingId: string;
    executionId: string;
    idempotencyKey: string;
    errorMessage: string;
  }): Promise<void> {
    const pk = weddingPk(params.weddingId);
    const completedAt = new Date().toISOString();
    try {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: pk, SK: execSk(params.executionId) },
                UpdateExpression:
                  'SET #status = :failed, failureCategory = :cat, #err = :err, currentStep = :step, completedAt = :now',
                ConditionExpression: '#status = :starting',
                ExpressionAttributeNames: {
                  '#status': 'status',
                  '#err': 'error',
                },
                ExpressionAttributeValues: {
                  ':failed': 'FAILED',
                  ':starting': 'STARTING',
                  ':cat': 'DISPATCH_ERROR',
                  ':err': params.errorMessage.slice(0, 500),
                  ':step': 'DISPATCH_FAILED',
                  ':now': completedAt,
                },
              },
            },
            {
              Delete: {
                TableName: this.tableName,
                Key: { PK: pk, SK: idempSk(params.idempotencyKey) },
                ConditionExpression: 'executionId = :execId',
                ExpressionAttributeValues: {
                  ':execId': params.executionId,
                },
              },
            },
          ],
        }),
      );
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
    }
  }

  async updateExecutionStep(
    weddingId: string,
    executionId: string,
    stepName: string,
  ): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: weddingPk(weddingId), SK: execSk(executionId) },
          UpdateExpression: 'SET currentStep = :step',
          ConditionExpression: '#status IN (:starting, :running)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':step': stepName,
            ':starting': 'STARTING',
            ':running': 'RUNNING',
          },
        }),
      );
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
    }
  }

  async putStagingCandidate(
    item: Omit<StagingCandidateItem, 'PK' | 'SK' | 'expiresAt'>,
    weddingId: string,
    candidateKey?: string,
  ): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...item,
          PK: weddingPk(weddingId),
          SK: candidateSk(item.executionId, candidateKey),
          expiresAt: ttlHoursFromNow(24),
        } satisfies StagingCandidateItem,
      }),
    );
  }

  async getStagingCandidate(
    weddingId: string,
    executionId: string,
    candidateKey?: string,
  ): Promise<StagingCandidateItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: weddingPk(weddingId),
          SK: candidateSk(executionId, candidateKey),
        },
        ConsistentRead: true,
      }),
    );
    return (res.Item as StagingCandidateItem | undefined) ?? null;
  }

  async putStagingEvaluation(
    weddingId: string,
    executionId: string,
    evaluation: EvaluationResult,
  ): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: weddingPk(weddingId),
          SK: evalSk(executionId),
          executionId,
          evaluation,
          expiresAt: ttlHoursFromNow(24),
        } satisfies StagingEvaluationItem,
      }),
    );
  }

  async getStagingEvaluation(
    weddingId: string,
    executionId: string,
  ): Promise<StagingEvaluationItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: evalSk(executionId) },
        ConsistentRead: true,
      }),
    );
    return (res.Item as StagingEvaluationItem | undefined) ?? null;
  }

  async markExecutionAwaitingSelection(
    weddingId: string,
    executionId: string,
  ): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: weddingPk(weddingId), SK: execSk(executionId) },
          UpdateExpression:
            'SET #status = :awaiting, currentStep = :step',
          ConditionExpression: '#status IN (:starting, :running)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':awaiting': 'AWAITING_SELECTION',
            ':starting': 'STARTING',
            ':running': 'RUNNING',
            ':step': 'AWAITING_SELECTION',
          },
        }),
      );
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
    }
  }

  async commitPlanTransaction(params: {
    weddingId: string;
    ownerId: string;
    executionId: string;
    workflowType: WorkflowType;
    expectedBaseVersion: number;
    expectedWeddingRevision: number;
    plan: SeatingPlan;
    evaluation: EvaluationResult;
    selectedOptionId?: string;
    diff?: readonly MoveRecord[];
    existingMovedCount?: number;
    options?: readonly RepairOption[];
    updatedGuests?: readonly Guest[];
  }): Promise<
    | { committed: true; planVersion: number; idempotentReplay: boolean }
    | { committed: false; conflict: true }
  > {
    const existingExec = await this.getExecutionRecord(
      params.weddingId,
      params.executionId,
      true,
    );
    if (existingExec?.status === 'SUCCEEDED' && existingExec.resultPlanVersion) {
      return {
        committed: true,
        planVersion: existingExec.resultPlanVersion,
        idempotentReplay: true,
      };
    }

    const nextVersion = params.expectedBaseVersion + 1;
    const isLateRsvp = params.workflowType === 'LATE_RSVP' && params.updatedGuests;
    const nextRevision = isLateRsvp
      ? params.expectedWeddingRevision + 1
      : params.expectedWeddingRevision;
    const now = new Date().toISOString();
    const pk = weddingPk(params.weddingId);

    const planRecord: PlanItem = {
      PK: pk,
      SK: planSk(nextVersion),
      weddingId: params.weddingId,
      ownerId: params.ownerId,
      plan: {
        ...params.plan,
        version: nextVersion,
      },
      parentVersion: params.expectedBaseVersion,
      executionId: params.executionId,
      evaluation: params.evaluation,
      ...(params.diff ? { diff: params.diff } : {}),
      ...(params.existingMovedCount !== undefined
        ? { existingMovedCount: params.existingMovedCount }
        : {}),
      ...(params.options ? { options: params.options } : {}),
      ...(params.updatedGuests ? { guestSnapshot: params.updatedGuests } : {}),
      createdAt: now,
    };

    const transactItems: NonNullable<
      ConstructorParameters<typeof TransactWriteCommand>[0]['TransactItems']
    > = [
      {
        Put: {
          TableName: this.tableName,
          Item: planRecord,
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
      {
        Update: {
          TableName: this.tableName,
          Key: { PK: pk, SK: 'META' },
          UpdateExpression:
            'SET activePlanVersion = :nextVersion, weddingRevision = :nextRevision, updatedAt = :now',
          ConditionExpression:
            'ownerId = :ownerId AND activePlanVersion = :expectedBaseVersion AND weddingRevision = :expectedRevision',
          ExpressionAttributeValues: {
            ':ownerId': params.ownerId,
            ':nextVersion': nextVersion,
            ':nextRevision': nextRevision,
            ':expectedBaseVersion': params.expectedBaseVersion,
            ':expectedRevision': params.expectedWeddingRevision,
            ':now': now,
          },
        },
      },
      {
        Update: {
          TableName: this.tableName,
          Key: { PK: pk, SK: execSk(params.executionId) },
          UpdateExpression: params.selectedOptionId
            ? 'SET #status = :succeeded, resultPlanVersion = :nextVersion, selectedOptionId = :optId, currentStep = :step, completedAt = :now'
            : 'SET #status = :succeeded, resultPlanVersion = :nextVersion, currentStep = :step, completedAt = :now',
          ConditionExpression: '#status IN (:starting, :running, :awaiting)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':succeeded': 'SUCCEEDED',
            ':starting': 'STARTING',
            ':running': 'RUNNING',
            ':awaiting': 'AWAITING_SELECTION',
            ':nextVersion': nextVersion,
            ':step': 'COMPLETED',
            ':now': now,
            ...(params.selectedOptionId
              ? { ':optId': params.selectedOptionId }
              : {}),
          },
        },
      },
    ];

    if (isLateRsvp && params.updatedGuests) {
      transactItems.push({
        Put: {
          TableName: this.tableName,
          Item: {
            PK: pk,
            SK: 'GUESTS',
            weddingId: params.weddingId,
            ownerId: params.ownerId,
            guests: params.updatedGuests,
            guestCount: params.updatedGuests.length,
            weddingRevision: nextRevision,
            updatedAt: now,
          } satisfies WeddingGuestsItem,
          ConditionExpression:
            'ownerId = :ownerId AND weddingRevision = :expectedRevision',
          ExpressionAttributeValues: {
            ':ownerId': params.ownerId,
            ':expectedRevision': params.expectedWeddingRevision,
          },
        },
      });
    }

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          ClientRequestToken: deriveClientRequestToken(params.executionId),
          TransactItems: transactItems,
        }),
      );
      return {
        committed: true,
        planVersion: nextVersion,
        idempotentReplay: false,
      };
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }

      // Disambiguate idempotent retry vs. concurrent modification conflict
      const recheck = await this.getExecutionRecord(
        params.weddingId,
        params.executionId,
        true,
      );
      if (recheck?.status === 'SUCCEEDED' && recheck.resultPlanVersion) {
        return {
          committed: true,
          planVersion: recheck.resultPlanVersion,
          idempotentReplay: true,
        };
      }

      await this.markExecutionTerminal({
        weddingId: params.weddingId,
        executionId: params.executionId,
        status: 'CONFLICT',
        failureCategory: 'STALE_BASE_VERSION',
        error:
          'Another plan commit or wedding edit occurred while this workflow was running. Reload the latest plan and retry.',
      });

      return { committed: false, conflict: true };
    }
  }

  /**
   * Atomically creates a new forward plan version cloned from a historical plan
   * without mutating any existing version record. Protected by OCC + Idempotency-Key.
   */
  async restorePlanVersionTransaction(params: {
    weddingId: string;
    ownerId: string;
    idempotencyKey: string;
    requestHash: string;
    sourceVersion: number;
    expectedBaseVersion: number;
    expectedWeddingRevision: number;
    restoredPlan: SeatingPlan;
    restoredGuests: readonly Guest[];
    evaluation: EvaluationResult;
  }): Promise<
    | {
        restored: true;
        planVersion: number;
        weddingRevision: number;
        restoredFromVersion: number;
        idempotentReplay: boolean;
      }
    | { restored: false; conflict: true; reason: string }
  > {
    const existingIdemp = await this.getIdempotencyRecord(
      params.weddingId,
      params.idempotencyKey,
    );
    if (existingIdemp) {
      if (
        existingIdemp.ownerId === params.ownerId &&
        existingIdemp.requestHash === params.requestHash &&
        existingIdemp.restoredPlanVersion
      ) {
        return {
          restored: true,
          planVersion: existingIdemp.restoredPlanVersion,
          weddingRevision: params.expectedWeddingRevision + 1,
          restoredFromVersion:
            existingIdemp.restoredFromVersion ?? params.sourceVersion,
          idempotentReplay: true,
        };
      }
      return {
        restored: false,
        conflict: true,
        reason: 'Idempotency-Key was already used for a different restore request.',
      };
    }

    const nextVersion = params.expectedBaseVersion + 1;
    const nextRevision = params.expectedWeddingRevision + 1;
    const now = new Date().toISOString();
    const pk = weddingPk(params.weddingId);
    const restoreExecId = `restore_v${params.sourceVersion}_to_v${nextVersion}_${params.requestHash.slice(0, 8)}`;

    const planRecord: PlanItem = {
      PK: pk,
      SK: planSk(nextVersion),
      weddingId: params.weddingId,
      ownerId: params.ownerId,
      plan: {
        ...params.restoredPlan,
        version: nextVersion,
      },
      parentVersion: params.expectedBaseVersion,
      restoredFromVersion: params.sourceVersion,
      executionId: restoreExecId,
      evaluation: params.evaluation,
      guestSnapshot: params.restoredGuests,
      createdAt: now,
    };

    const idempRecord: IdempotencyItem = {
      PK: pk,
      SK: idempSk(params.idempotencyKey),
      ownerId: params.ownerId,
      requestHash: params.requestHash,
      executionId: restoreExecId,
      restoredPlanVersion: nextVersion,
      restoredFromVersion: params.sourceVersion,
      expiresAt: ttlHoursFromNow(24),
    };

    try {
      await this.docClient.send(
        new TransactWriteCommand({
          ClientRequestToken: deriveClientRequestToken(restoreExecId),
          TransactItems: [
            {
              Put: {
                TableName: this.tableName,
                Item: idempRecord,
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: planRecord,
                ConditionExpression: 'attribute_not_exists(PK)',
              },
            },
            {
              Update: {
                TableName: this.tableName,
                Key: { PK: pk, SK: 'META' },
                UpdateExpression:
                  'SET activePlanVersion = :nextVersion, weddingRevision = :nextRevision, updatedAt = :now',
                ConditionExpression:
                  'ownerId = :ownerId AND activePlanVersion = :expectedBaseVersion AND weddingRevision = :expectedRevision',
                ExpressionAttributeValues: {
                  ':ownerId': params.ownerId,
                  ':nextVersion': nextVersion,
                  ':nextRevision': nextRevision,
                  ':expectedBaseVersion': params.expectedBaseVersion,
                  ':expectedRevision': params.expectedWeddingRevision,
                  ':now': now,
                },
              },
            },
            {
              Put: {
                TableName: this.tableName,
                Item: {
                  PK: pk,
                  SK: 'GUESTS',
                  weddingId: params.weddingId,
                  ownerId: params.ownerId,
                  guests: params.restoredGuests,
                  guestCount: params.restoredGuests.length,
                  weddingRevision: nextRevision,
                  updatedAt: now,
                } satisfies WeddingGuestsItem,
                ConditionExpression:
                  'ownerId = :ownerId AND weddingRevision = :expectedRevision',
                ExpressionAttributeValues: {
                  ':ownerId': params.ownerId,
                  ':expectedRevision': params.expectedWeddingRevision,
                },
              },
            },
          ],
        }),
      );

      return {
        restored: true,
        planVersion: nextVersion,
        weddingRevision: nextRevision,
        restoredFromVersion: params.sourceVersion,
        idempotentReplay: false,
      };
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
      const recheck = await this.getIdempotencyRecord(
        params.weddingId,
        params.idempotencyKey,
      );
      if (
        recheck &&
        recheck.ownerId === params.ownerId &&
        recheck.requestHash === params.requestHash &&
        recheck.restoredPlanVersion
      ) {
        return {
          restored: true,
          planVersion: recheck.restoredPlanVersion,
          weddingRevision: params.expectedWeddingRevision + 1,
          restoredFromVersion:
            recheck.restoredFromVersion ?? params.sourceVersion,
          idempotentReplay: true,
        };
      }
      return {
        restored: false,
        conflict: true,
        reason:
          'Concurrent plan update detected during restore. Reload the latest plan and retry.',
      };
    }
  }

  async markExecutionTerminal(params: {
    weddingId: string;
    executionId: string;
    status: 'FAILED' | 'CONFLICT';
    failureCategory: WorkflowFailureCategory;
    error?: string;
    diagnostics?: readonly string[];
    violations?: readonly ConstraintViolation[];
  }): Promise<void> {
    const completedAt = new Date().toISOString();
    const sets = [
      '#status = :status',
      'failureCategory = :cat',
      'currentStep = :step',
      'completedAt = :now',
    ];
    const names: Record<string, string> = { '#status': 'status' };
    const values: Record<string, unknown> = {
      ':status': params.status,
      ':cat': params.failureCategory,
      ':step': params.status === 'CONFLICT' ? 'CONFLICT' : 'FAILED',
      ':now': completedAt,
      ':starting': 'STARTING',
      ':running': 'RUNNING',
      ':awaiting': 'AWAITING_SELECTION',
    };

    if (params.error) {
      names['#err'] = 'error';
      sets.push('#err = :err');
      values[':err'] = params.error.slice(0, 600);
    }
    if (params.diagnostics && params.diagnostics.length > 0) {
      names['#diagnostics'] = 'diagnostics';
      sets.push('#diagnostics = :diag');
      values[':diag'] = params.diagnostics;
    }
    if (params.violations && params.violations.length > 0) {
      names['#violations'] = 'violations';
      sets.push('#violations = :viol');
      values[':viol'] = params.violations;
    }

    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: {
            PK: weddingPk(params.weddingId),
            SK: execSk(params.executionId),
          },
          UpdateExpression: `SET ${sets.join(', ')}`,
          ConditionExpression: '#status IN (:starting, :running, :awaiting)',
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        }),
      );
    } catch (error) {
      if (!isTransactionConditionError(error)) {
        throw error;
      }
    }
  }

  async getPlanVersion(
    weddingId: string,
    version: number,
  ): Promise<PlanItem | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: weddingPk(weddingId), SK: planSk(version) },
      }),
    );
    return (res.Item as PlanItem | undefined) ?? null;
  }

  async getLatestPlan(weddingId: string): Promise<PlanItem | null> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': weddingPk(weddingId),
          ':prefix': 'PLAN#v',
        },
        ScanIndexForward: false,
        Limit: 1,
      }),
    );
    return (res.Items?.[0] as PlanItem | undefined) ?? null;
  }
}
