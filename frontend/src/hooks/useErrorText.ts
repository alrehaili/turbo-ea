import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";

/** The error in the reader's language when the rule behind it has a text. */
export function useErrorText() {
  const { t } = useTranslation("reports");
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : String(error);
    const detail = error instanceof ApiError ? (error.detail as { code?: string } | null) : null;
    return detail?.code ? t(`govorg.error.${detail.code}`, { defaultValue: message }) : message;
  };
}
