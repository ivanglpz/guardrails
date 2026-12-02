export type Result<T, E> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; error: E }>;

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export function map<T, U, E>(result: Result<T, E>, transform: (value: T) => U): Result<U, E> {
  return result.ok ? ok(transform(result.value)) : result;
}

export function andThen<T, U, E>(result: Result<T, E>, next: (value: T) => Result<U, E>): Result<U, E> {
  return result.ok ? next(result.value) : result;
}

export function collect<T, E>(results: readonly Result<T, E>[]): Result<readonly T[], E> {
  const [failed] = results.flatMap((result) => (result.ok ? [] : [result]));
  if (failed !== undefined) return failed;
  return ok(results.flatMap((result) => (result.ok ? [result.value] : [])));
}

export function valueOr<T, E>(result: Result<T, E>, fallback: T): T {
  return result.ok ? result.value : fallback;
}

export function fromThrowing<T, E>(attempt: () => T, onError: (cause: unknown) => E): Result<T, E> {
  try {
    return ok(attempt());
  } catch (cause) {
    return err(onError(cause));
  }
}
