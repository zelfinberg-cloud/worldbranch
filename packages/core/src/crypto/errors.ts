/** Error raised for any protocol-level violation. The code is stable and machine-readable. */
export class WbError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "WbError";
    this.code = code;
  }
}
