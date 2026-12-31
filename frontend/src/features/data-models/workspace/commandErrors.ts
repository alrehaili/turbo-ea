/** Reading a data-model API error: its machine code and a sentence for a person. */
import { ApiError } from "@/api/client";
import type { DmFinding } from "@/types";

export function errorCode(err: unknown): string | undefined {
  if (err instanceof ApiError && err.detail && typeof err.detail === "object") {
    return (err.detail as { code?: string }).code;
  }
  return undefined;
}

export function errorText(err: unknown): string {
  if (err instanceof ApiError && err.detail && typeof err.detail === "object") {
    const d = err.detail as { message?: string; findings?: DmFinding[] };
    const first = d.findings?.find((f) => f.severity === "error");
    return first ? `${d.message ?? ""} — ${first.message}` : (d.message ?? err.message);
  }
  return err instanceof Error ? err.message : String(err);
}

/** The refusals a person meets in normal work, said in their language; any other keeps the server's words. */
const TRANSLATED = new Set(["DM_OBSERVED_LOCKED"]);

export function translatedError(err: unknown, t: (key: string) => string): string {
  const code = errorCode(err);
  return code && TRANSLATED.has(code) ? t(`dataModels.error.${code}`) : errorText(err);
}
