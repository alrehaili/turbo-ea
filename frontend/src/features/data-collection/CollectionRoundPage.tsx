/** One collection round: the departments asked, how far each has come, and its files. */
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import ActionDialog, { type Action } from "@/features/govorg-reports/ActionDialog";
import { workbookLanguage } from "@/features/inventory/govorgWorkbook";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { useErrorText } from "@/hooks/useErrorText";
import type { CollectionAssignment, CollectionProgress, CollectionRoundDetail } from "@/types";
import AssignmentDialog from "./AssignmentDialog";
import { downloadDepartmentFile, downloadReturnedFile, returnFile, useRoundFields } from "./dataCollection";
import FileButton from "./FileButton";
import JointImportDialog from "./JointImportDialog";

export default function CollectionRoundPage() {
  const { t, i18n } = useTranslation(["admin", "common"]);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const { formatDate } = useDateFormat();
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const roundFields = useRoundFields();
  const path = `/data-collection/rounds/${id}`;
  const { data: round, error, refetch } = useApiQuery<CollectionRoundDetail>(path);
  const [action, setAction] = useState<Action | null>(null);
  const { data: progress, refetch: refetchProgress } = useApiQuery<CollectionProgress[]>(`${path}/progress`);
  const errorText = useErrorText();
  const refetchBoth = () => {
    refetch();
    refetchProgress();
  };
  const [chosen, setChosen] = useState<string[]>([]);
  const [importing, setImporting] = useState<CollectionAssignment[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [asking, setAsking] = useState<CollectionAssignment | "new" | null>(null);

  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!round) return <CircularProgress />;

  const labelOf = (key: string) => {
    const type = types.find((candidate) => candidate.key === key);
    return type ? typeLabel(type) : key;
  };
  const returned = round.assignments.filter((a) => a.status === "returned");
  const selected = returned.filter((a) => chosen.includes(a.id));
  const progressOf = new Map(progress?.map((p) => [p.assignment_id, p]));
  const attempt = async (work: () => Promise<unknown>) => {
    setFailure(null);
    try {
      await work();
    } catch (err) {
      setFailure(errorText(err));
    }
  };
  /** One step of an assignment, confirmed first. */
  const step = (a: CollectionAssignment, name: "send" | "cancel" | "close"): Action => ({
    title: t(`dataCollection.step.${name}`, { department: a.unit.name }),
    help: t(
      name === "send" && !a.contact ? "dataCollection.step.sendYourselfHelp" : `dataCollection.step.${name}Help`,
    ),
    fields: [],
    confirm: t(`dataCollection.step.${name}Confirm`),
    run: () => api.post(`/data-collection/assignments/${a.id}/${name}`),
  });
  const canExport = hasPermission(user?.permissions, "inventory.export");
  const seesCosts = hasPermission(user?.permissions, "costs.view");

  const download = (assignment: CollectionAssignment, department: string): Action => ({
    title: t("dataCollection.downloadTitle", { department }),
    help: t(seesCosts ? "dataCollection.downloadHelp" : "dataCollection.downloadHelpNoCosts"),
    confirm: t("dataCollection.download"),
    fields: [
      {
        key: "lang",
        kind: "choice",
        label: t("dataCollection.language"),
        required: true,
        initial: workbookLanguage(i18n.language),
        options: [
          { value: "en", label: "English" },
          { value: "ar", label: "العربية" },
        ],
      },
      ...(seesCosts
        ? [
            {
              key: "costs",
              kind: "choice" as const,
              label: t("dataCollection.costs"),
              required: true,
              initial: "false",
              options: [
                { value: "false", label: t("dataCollection.costsOut") },
                { value: "true", label: t("dataCollection.costsIn") },
              ],
            },
          ]
        : []),
    ],
    run: ({ lang, costs }) =>
      downloadDepartmentFile(assignment.id, department, lang ?? "en", costs === "true"),
  });

  return (
    <Box>
      <Button
        size="small"
        startIcon={<MaterialSymbol icon="arrow_back" size={18} />}
        onClick={() => navigate("/admin/data-collection")}
      >
        {t("dataCollection.title")}
      </Button>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 1 }}>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, flex: 1, minWidth: 200 }}>
          <bdi>{round.name}</bdi>
        </Typography>
        <Button
          onClick={() =>
            setAction({
              title: t("dataCollection.copyRound"),
              help: t("dataCollection.copyRoundHelp"),
              fields: roundFields({ name: round.name, message: round.message }),
              confirm: t("common:actions.create"),
              run: async (values) => {
                const made = await api.post<{ id: string; left_out: string[] }>(`${path}/copy`, values);
                setLeftOut(made.left_out);
                navigate(`/admin/data-collection/${made.id}`);
              },
            })
          }
        >
          {t("dataCollection.copyRound")}
        </Button>
        <Button
          onClick={() =>
            setAction({
              title: t("dataCollection.editRound"),
              fields: roundFields(round),
              run: (values) => api.patch(path, values),
            })
          }
        >
          {t("common:actions.edit")}
        </Button>
        <Button
          color="error"
          onClick={() =>
            setAction({
              title: t("dataCollection.deleteRound"),
              help: t("dataCollection.deleteRoundHelp", { name: round.name }),
              fields: [],
              confirm: t("common:actions.delete"),
              run: async () => {
                await api.delete(path);
                navigate("/admin/data-collection");
              },
            })
          }
        >
          {t("common:actions.delete")}
        </Button>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={() => setAsking("new")}
        >
          {t("dataCollection.addDepartment")}
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary">
        {t("dataCollection.due", { date: formatDate(round.due_date) })}
      </Typography>
      {round.message && (
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>
          <LinkifiedText text={round.message} />
        </Typography>
      )}
      {leftOut.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }} onClose={() => setLeftOut([])}>
          {t("dataCollection.leftOut", { departments: leftOut.join(", ") })}
        </Alert>
      )}
      {failure && (
        <Alert severity="error" sx={{ mt: 2 }} onClose={() => setFailure(null)}>
          {failure}
        </Alert>
      )}
      {returned.length > 0 && (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 2 }}>
          <Button
            variant="contained"
            startIcon={<MaterialSymbol icon="move_to_inbox" size={18} />}
            disabled={selected.length === 0}
            onClick={() => setImporting(selected)}
          >
            {t("dataCollection.importSelected", { count: selected.length })}
          </Button>
          <Typography variant="body2" color="text.secondary">
            {t("dataCollection.importSelectedHelp")}
          </Typography>
        </Box>
      )}
      {round.assignments.length === 0 ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t("dataCollection.noAssignments")}
        </Alert>
      ) : (
        <TableContainer sx={{ mt: 2 }}>
          <Table size="small" aria-label={t("dataCollection.departments")}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  {returned.length > 0 && (
                    <Checkbox
                      checked={selected.length === returned.length}
                      indeterminate={selected.length > 0 && selected.length < returned.length}
                      onChange={(e) => setChosen(e.target.checked ? returned.map((a) => a.id) : [])}
                      slotProps={{ input: { "aria-label": t("dataCollection.selectAll") } }}
                    />
                  )}
                </TableCell>
                <TableCell>{t("dataCollection.department")}</TableCell>
                <TableCell>{t("dataCollection.blocks")}</TableCell>
                <TableCell>{t("dataCollection.content")}</TableCell>
                <TableCell>{t("dataCollection.contact")}</TableCell>
                <TableCell>{t("dataCollection.statusLabel")}</TableCell>
                <TableCell>{t("dataCollection.imported")}</TableCell>
                <TableCell>
                  <Tooltip title={t("dataCollection.progressHelp")}>
                    <span>{t("dataCollection.progress")}</span>
                  </Tooltip>
                </TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {round.assignments.map((a) => {
                const department = a.unit.name;
                const draft = a.status === "draft";
                const own = progressOf.get(a.id);
                return (
                  <TableRow key={a.id}>
                    <TableCell padding="checkbox">
                      {a.status === "returned" && (
                        <Checkbox
                          checked={chosen.includes(a.id)}
                          onChange={(e) =>
                            setChosen((ids) =>
                              e.target.checked ? [...ids, a.id] : ids.filter((other) => other !== a.id),
                            )
                          }
                          slotProps={{ input: { "aria-label": t("dataCollection.select", { department }) } }}
                        />
                      )}
                    </TableCell>
                    <TableCell component="th" scope="row">
                      <bdi>{department}</bdi>
                    </TableCell>
                    <TableCell>{a.type_keys.map(labelOf).join(", ")}</TableCell>
                    <TableCell>
                      {t(a.content === "blank" ? "dataCollection.contentBlank" : "dataCollection.contentCurrent")}
                    </TableCell>
                    <TableCell>
                      {a.contact?.display_name ?? a.contact_name ?? t("dataCollection.noContact")}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={t(`dataCollection.status.${a.status}`)} />
                      {a.days_late > 0 && (
                        <Chip
                          size="small"
                          color="error"
                          sx={{ marginInlineStart: 0.5 }}
                          label={t("dataCollection.late", { count: a.days_late })}
                        />
                      )}
                      {a.file_name && (
                        <Button
                          size="small"
                          sx={{ display: "block", textTransform: "none" }}
                          onClick={() => void attempt(() => downloadReturnedFile(a.id, a.file_name ?? ""))}
                        >
                          <bdi>{a.file_name}</bdi>
                        </Button>
                      )}
                    </TableCell>
                    <TableCell>
                      {a.created !== null &&
                        t("dataCollection.importedCounts", { created: a.created, updated: a.updated ?? 0 })}
                    </TableCell>
                    <TableCell>
                      {own &&
                        t("dataCollection.progressCounts", {
                          cards: own.cards,
                          drafts: own.drafts,
                          submitted: own.submitted,
                          ready: own.ready,
                        })}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {(a.status === "sent" || a.status === "returned") && (
                        <FileButton
                          label={t(a.file_name ? "dataCollection.replaceFile" : "dataCollection.uploadFile")}
                          department={department}
                          variant="text"
                          onFile={(file) =>
                            void attempt(async () => {
                              await returnFile(a.id, file);
                              refetch();
                            })
                          }
                        />
                      )}
                      {canExport && !["closed", "cancelled"].includes(a.status) && (
                        <RowAction
                          icon="download"
                          label={t("dataCollection.downloadTitle", { department })}
                          onClick={() => setAction(download(a, department))}
                        />
                      )}
                      {a.status === "returned" && (
                        <RowAction
                          icon="undo"
                          label={t("dataCollection.step.sendBack", { department })}
                          onClick={() =>
                            setAction({
                              title: t("dataCollection.step.sendBack", { department }),
                              help: t("dataCollection.step.sendBackHelp"),
                              fields: [
                                { key: "comment", kind: "long", label: t("dataCollection.step.comment"), required: true },
                              ],
                              confirm: t("dataCollection.step.sendBackConfirm"),
                              run: (values) => api.post(`/data-collection/assignments/${a.id}/send-back`, values),
                            })
                          }
                        />
                      )}
                      {(a.status === "sent" || a.status === "returned") && (
                        <RowAction
                          icon="cancel"
                          label={t("dataCollection.step.cancel", { department })}
                          onClick={() => setAction(step(a, "cancel"))}
                        />
                      )}
                      {a.status === "imported" && (
                        <RowAction
                          icon="task_alt"
                          label={t("dataCollection.step.close", { department })}
                          onClick={() => setAction(step(a, "close"))}
                        />
                      )}
                      {draft && (
                        <>
                          <RowAction
                            icon="send"
                            label={t("dataCollection.step.send", { department })}
                            onClick={() => setAction(step(a, "send"))}
                          />
                          <RowAction
                            icon="edit"
                            label={t("dataCollection.editAssignment", { department })}
                            onClick={() => setAsking(a)}
                          />
                          <RowAction
                            icon="delete"
                            label={t("dataCollection.removeAssignment", { department })}
                            onClick={() =>
                              setAction({
                                title: t("dataCollection.removeAssignment", { department }),
                                help: t("dataCollection.removeAssignmentHelp"),
                                fields: [],
                                confirm: t("common:actions.delete"),
                                run: () => api.delete(`/data-collection/assignments/${a.id}`),
                              })
                            }
                          />
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {action && <ActionDialog action={action} onClose={() => setAction(null)} onDone={refetch} />}
      {importing && (
        <JointImportDialog
          roundId={round.id}
          assignments={importing}
          onClose={() => setImporting(null)}
          onImported={() => {
            setChosen([]);
            refetchBoth();
          }}
        />
      )}
      {asking && (
        <AssignmentDialog
          roundId={round.id}
          assignment={asking === "new" ? undefined : asking}
          ownable={round.ownable_types}
          onClose={() => setAsking(null)}
          onSaved={refetchBoth}
        />
      )}
    </Box>
  );
}

function RowAction({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" aria-label={label} onClick={onClick}>
        <MaterialSymbol icon={icon} size={20} />
      </IconButton>
    </Tooltip>
  );
}
