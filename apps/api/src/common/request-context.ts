import type { Request } from 'express';

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
}

export function requireRequestAuth(request: Request): AuthenticatedUser {
  if (request.auth === undefined) {
    throw new Error('Authentication guard did not populate the request context');
  }
  return request.auth;
}

declare module 'express' {
  interface Request {
    requestId: string;
    auth?: AuthenticatedUser;
  }
}

export {};
