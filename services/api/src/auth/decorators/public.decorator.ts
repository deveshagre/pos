import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'pos:auth:isPublic';

/** Marks a controller or route handler as publicly accessible without authentication. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
