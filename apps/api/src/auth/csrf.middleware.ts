import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { DomainError } from '../common/domain-error.js';
import { CsrfService } from './csrf.service.js';

@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  constructor(@Inject(CsrfService) private readonly csrf: CsrfService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    this.csrf.protect(request, response, (error?: unknown) => {
      if (error !== undefined) {
        next(new DomainError('CSRF_INVALID', 'CSRF token недействителен', 403));
        return;
      }
      next();
    });
  }
}
