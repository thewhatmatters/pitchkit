/**
 * When the sign-in page shows an error, tie it to the field: `aria-invalid` plus `aria-describedby`
 * → the alert's id. Empty when there is no error.
 */
export function fieldErrorProps(errorId: string | undefined) {
  return errorId ? { "aria-invalid": true as const, "aria-describedby": errorId } : {};
}
