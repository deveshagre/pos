import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { type AuthorizationContext, type AuthorizationRequest } from '../authorization.types';

/** Extracts the resolved organization/outlet `AuthorizationContext` attached by `AuthorizationGuard`. */
export const CurrentAuthContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthorizationContext | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthorizationRequest>();
    return request.authContext;
  },
);
