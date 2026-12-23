export type ApiEvent = {
  rawUrl: string;
  path: string;
  httpMethod: string;
  headers: Record<string, string>;
  body: string | null;
  isBase64Encoded: boolean;
};

export type ApiResult = {
  statusCode: number;
  headers?: Record<string, string>;
  body?: string | null;
};

export type ApiHandler = (event: ApiEvent) => Promise<ApiResult>;
