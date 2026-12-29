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

/** A domain (EA layer) with the building blocks a person can collect data for. */
export interface CollectorDomain {
  key: string;
  label: string;
  types: { key: string; label: string }[];
}

/** Adds every building block of the domain, or removes them when all are chosen. */
export function toggleDomain(domain: CollectorDomain, chosen: string[]): string[] {
  const own = domain.types.map((type) => type.key);
  const others = chosen.filter((key) => !own.includes(key));
  return own.every((key) => chosen.includes(key)) ? others : [...others, ...own];
}

/**
 * The file name with the domain or building block in it, so that collectors
 * sent to several people can be told apart. A mixed choice keeps the name.
 */
export function collectorFileName(
  name: string,
  domains: CollectorDomain[],
  chosen: string[],
): string {
  const wanted = new Set(chosen);
  const domain = domains.find(
    (d) => d.types.length === wanted.size && d.types.every((type) => wanted.has(type.key)),
  );
  const single =
    wanted.size === 1 ? domains.flatMap((d) => d.types).find((type) => wanted.has(type.key)) : null;
  const label = (single ?? domain)?.label.replace(/[\\/:*?"<>|\s]+/g, "_");
  return label ? name.replace(/(\.xlsx)?$/, `_${label}.xlsx`) : name;
}

/** One problem, with every row it was found on. */
export interface IssueGroup {
  issue: WorkbookIssue;
  rows: number[];
  text: string;
}

/**
 * The issues with the same problem in the same column as one entry. A problem
 * that only follows from another row comes last: correcting that row solves it.
 */
export function groupIssues(issues: WorkbookIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  for (const issue of issues) {
    const text = issueText(issue);
    const key = JSON.stringify([issue.level, issue.file, issue.sheet, issue.column?.en, text]);
    const group = groups.get(key) ?? { issue, rows: [], text };
    if (issue.row != null) group.rows.push(issue.row);
    groups.set(key, group);
  }
  const weight = ({ issue }: IssueGroup) =>
    issue.level !== "error" ? 2 : issue.code === "card_row_failed" ? 1 : 0;
  return [...groups.values()].sort((a, b) => weight(a) - weight(b));
}
