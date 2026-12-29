/** What the data collection pages share. */
import { useTranslation } from "react-i18next";
import { api } from "@/api/client";
import type { ActionField } from "@/features/govorg-reports/ActionDialog";
import { saveBlob } from "@/lib/fileDownload";

/** The fields of a round, empty or filled with the one being changed. */
export function useRoundFields() {
  const { t } = useTranslation("admin");
  return (round?: { name: string; due_date?: string; message: string | null }): ActionField[] => [
    { key: "name", kind: "text", label: t("dataCollection.name"), required: true, initial: round?.name },
    { key: "due_date", kind: "date", label: t("dataCollection.dueDate"), required: true, initial: round?.due_date },
    { key: "message", kind: "long", label: t("dataCollection.message"), initial: round?.message ?? undefined },
  ];
}

/** The file name with the department in it, so files are told apart. */
export function departmentFileName(name: string, department: string): string {
  const label = department.replace(/[\\/:*?"<>|\s]+/g, "_");
  return name.replace(/(\.xlsx)?$/, `_${label}.xlsx`);
}

/** Downloads the file of one assignment, named after its department. */
export async function downloadDepartmentFile(
  id: string,
  department: string,
  lang: string,
  costs = false,
): Promise<void> {
  const res = await api.getRaw(
    `/data-collection/assignments/${id}/file?lang=${lang}&include_costs=${costs}`,
  );
  const name = /filename="?([^"]+)"?/.exec(res.headers.get("Content-Disposition") ?? "");
  saveBlob(await res.blob(), departmentFileName(name?.[1] ?? "govorg_collector.xlsx", department));
}

/** Downloads the file a department handed in, under its own name. */
export async function downloadReturnedFile(id: string, name: string): Promise<void> {
  const res = await api.getRaw(`/data-collection/assignments/${id}/returned`);
  saveBlob(await res.blob(), name);
}

/** Hands in the filled file of an assignment. */
export function returnFile(id: string, file: File): Promise<unknown> {
  return api.upload(`/data-collection/assignments/${id}/return`, file);
}
