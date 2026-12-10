import type { ContentfulStatusCode } from 'hono/utils/http-status';

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const unauthorized = (msg = 'Zaloguj się, aby kontynuować.') =>
  new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = 'Brak uprawnień do tej operacji.') => new HttpError(403, 'forbidden', msg);
export const notFound = (msg = 'Nie znaleziono.') => new HttpError(404, 'not_found', msg);
export const badRequest = (code: string, msg: string) => new HttpError(400, code, msg);
export const conflict = (code: string, msg: string) => new HttpError(409, code, msg);
