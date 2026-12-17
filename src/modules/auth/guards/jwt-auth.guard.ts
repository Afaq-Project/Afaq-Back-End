import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard as NestAuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '@common/decorators';

@Injectable()
export class JwtAuthGuard extends NestAuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    return super.canActivate(context) as Promise<boolean> | boolean;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handleRequest(err: unknown, user: unknown, info: unknown): any {
    if (err || !user) {
      const infoErr = info as { name?: string; message?: string } | undefined;
      const parsedErr = err as { response?: { code?: string } } | undefined;

      if (infoErr && infoErr.name === 'TokenExpiredError') {
        throw new UnauthorizedException({
          message: 'Token expired',
          code: 'AUTH_TOKEN_EXPIRED',
        });
      }
      if (
        infoErr &&
        (infoErr.name === 'JsonWebTokenError' ||
          (infoErr.message && infoErr.message !== 'No auth token'))
      ) {
        throw new UnauthorizedException({
          message: 'Invalid token',
          code: 'AUTH_TOKEN_INVALID',
        });
      }
      if (parsedErr && parsedErr.response && parsedErr.response.code) {
        throw err;
      }
      throw new UnauthorizedException({
        message: 'Missing token',
        code: 'AUTH_TOKEN_MISSING',
      });
    }
    return user;
  }
}
