/**
 * What the tests of the GovOrg reports share: the answers of the server for a
 * fictional workspace (`fixtures/govorgReports.json`), and readers that turn a
 * page into plain text, so a test states what a person sees.
 */
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import type { ReactNode } from "react";
import type { ExportSheet, ReportExportData } from "@/features/reports/reportExport";
import i18n from "@/i18n";
import type { CardType, RelationType } from "@/types";
import { mockApi } from "./apiMock";
import payloads from "./fixtures/govorgReports.json";
import { withMetamodel } from "./hooks";

type Payloads = typeof payloads;

/** A copy a test may change. */
export function payload<K extends keyof Payloads>(key: K): Payloads[K] {
  return structuredClone(payloads[key]);
}

/** The metamodel of the workspace the answers come from. */
export function withGovorgMetamodel(): void {
  withMetamodel(payloads.types as unknown as CardType[], payloads.relationTypes as unknown as RelationType[]);
}

export function serveReport(name: keyof Payloads, answer: unknown = payload(name)): void {
  const path = `/reports/govorg/${name}`;
  mockApi.on("get", new RegExp(`^${path}(\\?|$)`), answer);
}

/** Stands in for the report frame: shows its parts and keeps the export. */
export const frame: { build: (() => ReportExportData) | undefined } = { build: undefined };
export function reportShellModule() {
  return {
    default: (p: {
      title: string;
      description?: ReactNode;
      loading?: boolean;
      error?: Error | string | null;
      toolbar?: ReactNode;
      children?: ReactNode;
      disableExport?: boolean;
      buildExportData?: () => ReportExportData;
    }) => {
      frame.build = p.disableExport ? undefined : p.buildExportData;
      return (
        <main aria-label={p.title}>
          {p.description && <p>{p.description}</p>}
          {p.toolbar}
          {p.error ? (
            <div role="alert">{typeof p.error === "string" ? p.error : p.error.message}</div>
          ) : p.loading ? (
            <div role="progressbar" />
          ) : (
            p.children
          )}
        </main>
      );
    },
  };
}

/** Each figure as `label: value (help)`. */
export function metricCardModule() {
  return {
    default: (p: { label: string; value: ReactNode; subtitle?: string }) => (
      <div data-testid="metric">
        {p.label}: {p.value}
        {p.subtitle && ` (${p.subtitle})`}
      </div>
    ),
  };
}

export const metrics = (): string[] => screen.queryAllByTestId("metric").map((m) => m.textContent ?? "");

/** Every table as its rows of cell texts, the header first. */
export function tables(): string[][][] {
  return screen
    .queryAllByRole("table")
    .map((table) =>
      within(table)
        .getAllByRole("row")
        .map((row) => [...row.children].map((cell) => cell.textContent ?? "")),
    );
}

/** The exported sheets, each as its name and rows of texts. */
export function exported(): Record<string, string[][]> {
  const data = frame.build?.();
  const rows = (s: ExportSheet) => [
    s.columns.map((c) => c.label),
    ...s.rows.map((r) => s.columns.map((c) => String(r[c.key] ?? ""))),
  ];
  return Object.fromEntries((data?.sheets ?? []).map((s) => [s.name, rows(s)]));
}

/** The text of a GovOrg report string, as the page shows it. */
export const say = (key: string, options?: Record<string, unknown>): string => String(i18n.t(`reports:govorg.${key}`, options));

/** A field by its label, with or without the mark of a required one. */
export const field = (label: string): HTMLElement =>
  screen.getByLabelText((text) => text.replace(/\s*\*$/, "") === label);

/** Opens a select and picks one of its options by name. */
export async function choose(user: UserEvent, label: string, option: string): Promise<void> {
  await user.click(field(label));
  await user.click(await screen.findByRole("option", { name: option }));
}

/** The accessible name of a button, with or without the text of an icon in front. */
export const named = (label: string) => (name: string) => name === label || (name.endsWith(label) && /^[a-z0-9_]+ ?$/.test(name.slice(0, -label.length)));

export const press = (user: UserEvent, label: string): Promise<void> => user.click(screen.getByRole("button", { name: named(label) }));

/** Stand-ins for the two pickers: one button that picks a fixed card or person. */
export function cardPickerModule() {
  return {
    default: (p: { label?: string; types?: string; value?: { name: string } | null; onChange: (v: unknown) => void; disabled?: boolean }) => (
      <button type="button" disabled={p.disabled} title={p.value?.name} onClick={() => p.onChange({ id: "picked-card", name: "Picked card", type: p.types })}>
        {`pick ${p.label}`}
      </button>
    ),
  };
}
export function userPickerModule() {
  return {
    default: (p: { label?: string; value: { id: string; display_name: string }[]; onChange: (v: unknown[]) => void }) => (
      <button type="button" onClick={() => p.onChange([{ id: "earlier-person" }, { id: "picked-person", display_name: "Picked person" }])}>
        {`pick ${p.label}`}
      </button>
    ),
  };
}
