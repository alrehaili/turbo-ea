/** The texts of a GovOrg workbook preview, in the reader's language. */
import i18n from "@/i18n";
import { relationRuleText } from "@/lib/relationRuleText";
import type { WorkbookFieldChange, WorkbookIssue, WorkbookRowChange } from "@/types";

/** A long description is recognised by its start; the workbook holds the rest. */
const MAX_VALUE = 120;

export function workbookLanguage(language: string | undefined): "en" | "ar" {
  return language?.split("-")[0] === "ar" ? "ar" : "en";
}

/** What is wrong with a cell, row or sheet. */
export function issueText(issue: WorkbookIssue): string {
  const rule = relationRuleText({ code: issue.code, params: issue.params });
  if (rule) return rule;
  const key = `inventory:workbook.issue.${issue.code}`;
  if (!i18n.exists(key)) return issue.message ?? i18n.t("inventory:workbook.issue.refused");
  const lang = workbookLanguage(i18n.language);
  const values = Object.fromEntries(
    Object.entries(issue.params).map(([name, value]) => [
      name,
      typeof value === "object" && value !== null ? (value as Record<string, string>)[lang] : value,
    ]),
  );
  // A shared service's own words say more than "refused".
  if (issue.code === "refused" && issue.message) return issue.message;
  return i18n.t(key, { ...values, interpolation: { escapeValue: false } });
}

function shown(value: unknown): string {
  if (value === null || value === undefined || value === "") return i18n.t("inventory:workbook.empty");
  const text = String(value);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text;
}

/** One changed value: "Name: Old → New", or "Name: New" on a new row. */
export function changeText(
  field: WorkbookFieldChange,
  action: WorkbookRowChange["action"],
  lang: "en" | "ar",
): string {
  return i18n.t(`inventory:workbook.value.${action}`, {
    column: field.column[lang],
    old: shown(field.old),
    new: shown(field.new),
    interpolation: { escapeValue: false },
  });
}
