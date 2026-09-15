import type { ApiErrorBody } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: ApiErrorBody["detail"] | null;

  constructor(status: number, message: string, detail: ApiErrorBody["detail"] | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}
