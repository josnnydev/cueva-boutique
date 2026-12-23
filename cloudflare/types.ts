export type AssetsBinding = {
  fetch(input: Request | string | URL): Promise<Response>;
};

export type PagesContext = {
  request: Request;
  env?: {
    ASSETS?: AssetsBinding;
    [name: string]: unknown;
  };
  params?: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
  next?: (input?: Request | string, init?: RequestInit) => Promise<Response>;
};
