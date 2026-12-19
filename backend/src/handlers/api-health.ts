import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { jsonResponse } from '../lib/http';

export function createApiHealthHandler(region: string = process.env.AWS_REGION ?? 'ap-south-1') {
  return async (): Promise<APIGatewayProxyStructuredResultV2> => {
    return jsonResponse(200, {
      status: 'ok',
      service: 'shaadisim-api',
      region,
      timestamp: new Date().toISOString(),
    });
  };
}

export const handler = createApiHealthHandler();
