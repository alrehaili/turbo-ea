/**
 * The inspector of one entity or table, in tabs: what it is, its attributes,
 * its keys, its relationships, and where it is linked. Every edit is a
 * semantic command. The tabs stay mounted, so a draft or a search survives
 * switching between them.
 *
 * A table read from a catalog (``observed``) keeps its structure as the source
 * reported it: those controls are off and the panel says why. What the model
 * adds — descriptions, logical types, links — stays editable. The server
 * enforces the same rule.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router";
import Alert from "@mui/material/Alert";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmAttribute, DmContent, DmKey, DmLinkSuggestion, DmOp } from "@/types";
import AttributeRow from "./AttributeRow";
import CommitField from "./CommitField";
import CrossModelLinkDialog from "./CrossModelLinkDialog";
import { linkSpecFor, outgoingLinks } from "./crossModelLinks";
import { elementPath } from "./elementLink";
import InventoryAttributes, { compareAttributes, type InventoryAttribute } from "./InventoryAttributes";
import KeyDialog from "./KeyDialog";
import { relationshipsReferencing } from "./keyRefs";
import LinkCardDialog from "./LinkCardDialog";
import { EntitySuggestions } from "./LinkSuggestions";
import TraceabilityChain from "./TraceabilityChain";

export const EDITOR_SECTIONS = ["overview", "attributes", "keys", "relationships", "traceability"] as const;
export type EditorSection = (typeof EDITOR_SECTIONS)[number];

interface Props {
  content: DmContent;
  entityId: string;
  readOnly: boolean;
  onRun: (ops: DmOp[]) => Promise<boolean> | void;
  onDirtyChange?: (dirty: boolean) => void;
  onAddRelationship: (childEntityId: string) => void;
  /** The open tab, when the caller keeps it (across entities, or from a finding). */
  section?: EditorSection;
  onSection?: (section: EditorSection) => void;
  /** The working draft's id, for what is read about the entity elsewhere. */
  modelId?: string;
  /** The model records what a catalog reported: source tables keep their structure. */
  observed?: boolean;
  /** Elements of other models that name the same inventory card. */
  suggestions?: DmLinkSuggestion[];
  /** The entity's relationships, listed by the workspace. */
  relationships?: ReactNode;
}

/** The inventory type whose cards carry attributes of their own. */
const ATTRIBUTE_CARD_TYPE = "DataObject";

export default function EntityEditor({
  content,
  entityId,
  readOnly,
  onRun,
  onAddRelationship,
  onDirtyChange,
  section: controlled,
  onSection,
  modelId,
  observed = false,
  suggestions = [],
  relationships,
}: Props) {
  const { t } = useTranslation("diagrams");
  const physical = content.kind === "physical";
  const label = (logical: string, physicalKey: string) => t(physical ? `dataModels.physicalUi.${physicalKey}` : `dataModels.${logical}`);
  const [own, setOwn] = useState<EditorSection>("attributes");
  const section = controlled ?? own;
  const setSection = (next: EditorSection) => {
    setOwn(next);
    onSection?.(next);
  };
  const [inventory, setInventory] = useState<InventoryAttribute[] | null>(null);
  const [linking, setLinking] = useState(false);
  const [crossLinking, setCrossLinking] = useState(false);
  const linkSpec = linkSpecFor(content.kind);
  const [dirtyFields, setDirtyFields] = useState<Record<string, boolean>>({});
  const markDirty = useCallback((field: string, dirty: boolean) => {
    setDirtyFields((current) => current[field] === dirty ? current : { ...current, [field]: dirty });
  }, []);
  const dirty = Object.values(dirtyFields).some(Boolean);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const [attributeQuery, setAttributeQuery] = useState("");
  /** The row whose ⋮ menu is open. */
  const [rowMenu, setRowMenu] = useState<{ anchor: HTMLElement; attribute: DmAttribute; index: number } | null>(null);
  /** The alternate key being created (``"new"``) or edited. */
  const [keyEditing, setKeyEditing] = useState<DmKey | "new" | null>(null);
  const foreignKeys = useMemo(
    () => new Set(content.relationships.flatMap((rel) => rel.fk.map((pair) => pair.child_attribute_id))),
    [content.relationships],
  );
  const entity = content.entities.find((e) => e.id === entityId);
  if (!entity) return null;
  /** Its structure is the source's word, not this model's. */
  const locked = observed && !!entity.source_ref;
  const attrs: DmAttribute[] = content.attributes
    .filter((a) => a.entity_id === entityId)
    .sort((a, b) => a.ordinal - b.ordinal);
  const pk = content.keys.find((k) => k.entity_id === entityId && k.kind === "primary");
  const pkSet = new Set(pk?.members ?? []);

  const togglePk = (aid: string) => {
    const next = attrs.map((a) => a.id).filter((id) => (id === aid ? !pkSet.has(id) : pkSet.has(id)));
    if (next.length === 0 && pk) onRun([{ op: "key.delete", id: pk.id }]);
    else
      onRun([
        {
          op: "key.set",
          ...(pk ? { id: pk.id } : {}),
          entity_id: entityId,
          kind: "primary",
          name: pk?.name ?? `PK_${entity.name}`,
          members: next,
        },
      ]);
  };

  const addAttribute = () =>
    onRun([
      {
        op: "attribute.create",
        entity_id: entityId,
        name: t(physical ? "dataModels.physicalUi.newColumnName" : "dataModels.newAttributeName", { n: attrs.length + 1 }),
        logical_type: "text",
        nullable: true,
      },
    ]);

  const move = (a: DmAttribute, delta: number) =>
    onRun([{ op: "attribute.move", id: a.id, ordinal: a.ordinal + delta }]);

  const rowAction = (act: () => void) => {
    setRowMenu(null);
    act();
  };

  const traces = content.traces.filter((tr) => tr.entity_id === entityId);
  const attrName = (id: string) => content.attributes.find((a) => a.id === id)?.name ?? "";
  const alternateKeys = content.keys.filter((k) => k.entity_id === entityId && k.kind === "alternate");
  const alternateMembers = new Set(alternateKeys.flatMap((k) => k.members));
  const needle = attributeQuery.trim().toLocaleLowerCase();
  const inventoryCard = traces.find((tr) => tr.card?.type === ATTRIBUTE_CARD_TYPE);
  const matches = inventory ? compareAttributes(attrs, inventory).matches : null;
  const mine = suggestions.filter((s) => s.entity_id === entityId);
  const outgoing = outgoingLinks(content, entityId);
  const relationshipCount = content.relationships.filter(
    (rel) => rel.child_entity_id === entityId || rel.parent_entity_id === entityId,
  ).length;
  const counts: Partial<Record<EditorSection, number>> = {
    attributes: attrs.length,
  };
  const tabLabel = (id: EditorSection) =>
    id === "attributes" && physical ? t("dataModels.physicalUi.columns") : t(`dataModels.section.${id}`);
  /** A tab's panel: mounted always, shown when open. */
  const panel = (id: EditorSection, children: ReactNode) => (
    <Box
      role="tabpanel"
      id={`dm-panel-${id}`}
      aria-labelledby={`dm-tab-${id}`}
      hidden={section !== id}
      sx={{ display: section === id ? "flex" : "none", flexDirection: "column", gap: 1.5, p: 1.5 }}
    >
      {children}
    </Box>
  );
  return (
    <Box sx={{ display: "flex", flexDirection: "column" }}>
      <Stack spacing={1} sx={{ p: 1.5, pb: 1 }}>
        <CommitField
          onDirtyChange={(d) => markDirty("entity", d)}
          value={entity.name}
          label={label("entityName", "tableName")}
          disabled={readOnly || locked}
          showFullValue
          onCommit={(name) => onRun([{ op: "entity.update", id: entityId, name }])}
        />
        {locked && (
          <Alert severity="info" icon={<MaterialSymbol icon="lock" size={18} />} data-testid="dm-observed-note" sx={{ py: 0 }}>
            {t("dataModels.observedNote.table")}
          </Alert>
        )}
        {dirty && <Alert severity="info" sx={{ py: 0 }}>{t("dataModels.erdEditing.draftHelp")}</Alert>}
      </Stack>
      <Tabs
        value={section}
        onChange={(_, next: EditorSection) => setSection(next)}
        variant="scrollable"
        scrollButtons={false}
        aria-label={t("dataModels.section.label", { name: entity.name })}
        sx={{ minHeight: 40, borderBottom: 1, borderColor: "divider", position: "sticky", top: 0, zIndex: 3, bgcolor: "background.paper" }}
      >
        {EDITOR_SECTIONS.map((id) => (
          <Tab
            key={id}
            value={id}
            id={`dm-tab-${id}`}
            aria-controls={`dm-panel-${id}`}
            sx={{ minHeight: 40, minWidth: 0, px: 1, fontSize: "0.8125rem", textTransform: "none" }}
            label={
              id === "traceability" && mine.length ? (
                <Badge variant="dot" color="info">{tabLabel(id)}</Badge>
              ) : counts[id] === undefined ? (
                tabLabel(id)
              ) : (
                `${tabLabel(id)} (${counts[id]})`
              )
            }
          />
        ))}
      </Tabs>
      {panel(
        "overview",
        <>
          <CommitField
            outlined
            optional
            multiline
            label={t("common:labels.description")}
            value={entity.definition ?? ""}
            disabled={readOnly}
            onDirtyChange={(d) => markDirty("definition", d)}
            onCommit={(v) => onRun([{ op: "entity.update", id: entityId, definition: v || null }])}
          />
          {physical && (
            <CommitField
              outlined
              optional
              code
              label={t("dataModels.physicalUi.schema")}
              value={entity.namespace ?? ""}
              disabled={readOnly || locked}
              onDirtyChange={(d) => markDirty("namespace", d)}
              onCommit={(v) => onRun([{ op: "entity.update", id: entityId, namespace: v || null }])}
            />
          )}
          {entity.source_ref?.fqn && (
            <Box>
              <Typography variant="caption" color="text.secondary" component="div">{t("dataModels.physicalUi.source")}</Typography>
              <Typography variant="body2" dir="ltr" sx={{ overflowWrap: "anywhere", textAlign: "start" }}>{entity.source_ref.fqn}</Typography>
            </Box>
          )}
          <Typography variant="body2" color="text.secondary">
            {traces.length
              ? t("dataModels.inventoryLinked", { names: traces.map((tr) => tr.card?.name).filter(Boolean).join(t("dataModels.list.separator")) })
              : t("dataModels.noTraces")}
          </Typography>
          <Box>
            <Tooltip title={label("deleteEntityHint", "deleteTableHint")}>
              <span>
                <Button
                  size="small"
                  color="error"
                  disabled={readOnly || dirty}
                  startIcon={<span aria-hidden="true"><MaterialSymbol icon="delete" size={16} /></span>}
                  onClick={() => onRun([{ op: "entity.delete", id: entityId, cascade: true }])}
                >
                  {label("deleteEntity", "deleteTable")}
                </Button>
              </span>
            </Tooltip>
          </Box>
        </>,
      )}
      {panel(
        "attributes",
        <>
          <TextField
            size="small"
            label={label("erdEditing.findAttribute", "findColumn")}
            value={attributeQuery}
            onChange={(e) => setAttributeQuery(e.target.value)}
          />
          <Table
            size="small"
            aria-label={t(physical ? "dataModels.physicalUi.columnsOf" : "dataModels.attributesOf", { name: entity.name })}
            sx={{ tableLayout: "fixed", "& th, & td": { px: 0.5, py: 0.5 } }}
          >
            <TableHead>
              <TableRow>
                <TableCell align="center" sx={{ width: 36 }}>
                  {/* Same abbreviation as the canvas badge; the full name is the tooltip. */}
                  <abbr title={t("dataModels.badge.PK")}>PK</abbr>
                </TableCell>
                <TableCell>{label("attribute", "column")}</TableCell>
                <TableCell sx={{ width: 108 }}>{label("type", "logicalType")}</TableCell>
                <TableCell align="center" sx={{ width: 60 }}>{t("dataModels.erdEditing.nullable")}</TableCell>
                <TableCell sx={{ width: 60 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {attrs.map((a, i) => (
                <AttributeRow
                  key={a.id}
                  attribute={a}
                  physical={physical}
                  locked={locked}
                  readOnly={readOnly}
                  dirty={dirty}
                  hidden={!!needle && !a.name.toLocaleLowerCase().includes(needle)}
                  inPrimaryKey={pkSet.has(a.id)}
                  inAlternateKey={alternateMembers.has(a.id)}
                  foreignKey={foreignKeys.has(a.id)}
                  match={matches?.[a.id]}
                  onTogglePk={() => togglePk(a.id)}
                  onMenu={(anchor) => setRowMenu({ anchor, attribute: a, index: i })}
                  onRun={onRun}
                  onDirty={markDirty}
                />
              ))}
            </TableBody>
          </Table>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button size="small" disabled={readOnly || dirty || locked} startIcon={<span aria-hidden="true"><MaterialSymbol icon="add" size={16} /></span>} onClick={addAttribute}>
              {label("addAttribute", "addColumn")}
            </Button>
          </Stack>
          {modelId && !readOnly && inventoryCard && (
            <InventoryAttributes
              modelId={modelId}
              entityId={entityId}
              cardId={inventoryCard.card_id}
              attributes={attrs}
              inventory={inventory}
              onLoaded={setInventory}
              canAdd={!dirty && !locked}
              onRun={onRun}
            />
          )}
          <Typography variant="caption" color="text.secondary">
            {t(physical ? "dataModels.physicalUi.typeHelp" : "dataModels.erdEditing.saveHelp")}
          </Typography>
        </>,
      )}
      <Menu
        open={rowMenu !== null}
        anchorEl={rowMenu?.anchor}
        onClose={() => setRowMenu(null)}
        slotProps={{ list: { dense: true } }}
      >
        {rowMenu && [
          <MenuItem key="up" disabled={rowMenu.index === 0} onClick={() => rowAction(() => move(rowMenu.attribute, -1))}>
            <ListItemIcon>
              <MaterialSymbol icon="arrow_upward" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.moveUp")}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="down"
            disabled={rowMenu.index === attrs.length - 1}
            onClick={() => rowAction(() => move(rowMenu.attribute, 1))}
          >
            <ListItemIcon>
              <MaterialSymbol icon="arrow_downward" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.moveDown")}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="delete"
            sx={{ color: "error.main" }}
            onClick={() => rowAction(() => onRun([{ op: "attribute.delete", id: rowMenu.attribute.id }]))}
          >
            <ListItemIcon sx={{ color: "inherit" }}>
              <MaterialSymbol icon="delete" size={18} />
            </ListItemIcon>
            <ListItemText>{label("deleteAttribute", "deleteColumn")}</ListItemText>
          </MenuItem>,
        ]}
      </Menu>
      {panel(
        "keys",
        <>
          <Box>
            <Typography variant="overline">{t("dataModels.badge.PK")}</Typography>
            <Typography variant="body2" color={pk ? "text.primary" : "text.secondary"} dir="auto">
              {pk ? `${pk.name} (${pk.members.map(attrName).join(", ")})` : t("dataModels.noPrimaryKey")}
            </Typography>
            {!locked && !readOnly && (
              <Button size="small" onClick={() => setSection("attributes")}>{t("dataModels.choosePrimaryKey")}</Button>
            )}
          </Box>
      <Box>
        <Stack direction="row" alignItems="center">
          <Typography variant="overline" sx={{ flex: 1 }} id={`dm-ak-${entityId}`}>
            {t("dataModels.alternateKeys")}
          </Typography>
          <Button
            size="small"
            disabled={readOnly || attrs.length === 0 || locked}
            startIcon={<span aria-hidden="true"><MaterialSymbol icon="add" size={16} /></span>}
            onClick={() => setKeyEditing("new")}
          >
            {t("dataModels.addAlternateKey")}
          </Button>
        </Stack>
        {alternateKeys.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.noAlternateKeys")}
          </Typography>
        )}
        <Stack component="ul" aria-labelledby={`dm-ak-${entityId}`} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {alternateKeys.map((k) => {
            const usedBy = relationshipsReferencing(content, k.id);
            return (
              <Stack component="li" key={k.id} direction="row" alignItems="center" spacing={0.5}>
                <MaterialSymbol icon="key" size={16} />
                <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap dir="auto">
                  {k.name} ({k.members.map(attrName).join(", ")})
                </Typography>
                <IconButton
                  size="small"
                  disabled={readOnly || dirty}
                  aria-label={t("dataModels.editKey", { name: k.name })}
                  onClick={() => setKeyEditing(k)}
                >
                  <MaterialSymbol icon="edit" size={16} />
                </IconButton>
                <Tooltip
                  title={
                    usedBy.length
                      ? t("dataModels.keyInUse", { names: usedBy.map((r) => r.name).join(", ") })
                      : t("dataModels.deleteKey", { name: k.name })
                  }
                >
                  <span>
                    <IconButton
                      size="small"
                      disabled={readOnly || dirty || usedBy.length > 0 || locked}
                      aria-label={t("dataModels.deleteKey", { name: k.name })}
                      onClick={() => onRun([{ op: "key.delete", id: k.id }])}
                    >
                      <MaterialSymbol icon="delete" size={16} />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            );
          })}
        </Stack>
      </Box>
        </>,
      )}
      {keyEditing && (
        <KeyDialog
          content={content}
          entityId={entityId}
          keyToEdit={keyEditing === "new" ? undefined : keyEditing}
          readOnly={readOnly}
          onClose={() => setKeyEditing(null)}
          onApply={(ops) => {
            onRun(ops);
            setKeyEditing(null);
          }}
        />
      )}
      {panel(
        "relationships",
        <>
          <Box>
            <Button size="small" disabled={readOnly || dirty || locked} startIcon={<span aria-hidden="true"><MaterialSymbol icon="conversion_path" size={16} /></span>} onClick={() => onAddRelationship(entityId)}>
              {t("dataModels.addRelationship")}
            </Button>
          </Box>
          {relationshipCount === 0 && (
            <Typography variant="body2" color="text.secondary">{t("dataModels.noRelationshipsOf")}</Typography>
          )}
          {relationships}
        </>,
      )}
      {panel(
        "traceability",
        <>
          <EntitySuggestions suggestions={mine} disabled={readOnly || dirty} onRun={onRun} />
      <Box>
        <Stack direction="row" alignItems="center">
          <Typography variant="overline" sx={{ flex: 1 }}>
            {t("dataModels.traces")}
          </Typography>
          <Button size="small" disabled={readOnly || dirty} startIcon={<span aria-hidden="true"><MaterialSymbol icon="add_link" size={16} /></span>} onClick={() => setLinking(true)}>
            {t("dataModels.linkToCard")}
          </Button>
        </Stack>
        {traces.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t("dataModels.noTraces")}
          </Typography>
        )}
        {traces.map((tr) => (
          <Stack key={tr.id} direction="row" alignItems="center" spacing={0.5}>
            <MaterialSymbol icon="link" size={16} />
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              <Link component={RouterLink} to={`/cards/${tr.card_id}`} dir="auto">
                {tr.card?.name}
              </Link>
              {" · "}
              {t(`dataModels.traceKind.${tr.mapping_kind}`, { defaultValue: tr.mapping_kind })}
            </Typography>
            <IconButton
              size="small"
              disabled={readOnly || dirty}
              aria-label={t("dataModels.unlinkCard", { name: tr.card?.name ?? "" })}
              onClick={() => onRun([{ op: "trace.delete", id: tr.id }])}
            >
              <MaterialSymbol icon="link_off" size={16} />
            </IconButton>
          </Stack>
        ))}
      </Box>
      {linkSpec && (
        <Box data-testid="dm-cross-model-links">
          <Stack direction="row" alignItems="center">
            <Typography variant="overline" sx={{ flex: 1 }}>
              {t("dataModels.setup.entityLinks")}
            </Typography>
            <Button
              size="small"
              disabled={readOnly || dirty}
              startIcon={<span aria-hidden="true"><MaterialSymbol icon="account_tree" size={16} /></span>}
              onClick={() => setCrossLinking(true)}
            >
              {t(`dataModels.crossLinks.add.${linkSpec.kind}`)}
            </Button>
          </Stack>
          {outgoing.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {t(`dataModels.crossLinks.none.${linkSpec.kind}`)}
            </Typography>
          )}
          {outgoing.map((lk) => {
            const name = lk.to_entity_name ?? t("dataModels.setup.missingEntity");
            const to = elementPath(lk.to_model_id, lk.to_entity_id, lk.to_revision_number);
            return (
              <Stack key={lk.id} direction="row" alignItems="center" spacing={0.5}>
                <MaterialSymbol icon="account_tree" size={16} />
                <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                  {t(`dataModels.setup.${lk.kind}`)}{" "}
                  <Link component={RouterLink} to={to} dir="auto">
                    {name}
                  </Link>
                  {lk.to_model?.name && <>{" · "}<bdi>{lk.to_model.name}</bdi></>}
                  {lk.to_revision_number
                    ? ` · ${t("dataModels.crossLinks.pinRevision", { number: lk.to_revision_number })}`
                    : ""}
                </Typography>
                <IconButton
                  size="small"
                  disabled={readOnly || dirty}
                  aria-label={t("dataModels.crossLinks.remove", { name })}
                  onClick={() => onRun([{ op: "link.delete", id: lk.id }])}
                >
                  <MaterialSymbol icon="link_off" size={16} />
                </IconButton>
              </Stack>
            );
          })}
        </Box>
      )}
          {modelId && section === "traceability" && (
            <Box>
              <Typography variant="overline">{t("dataModels.trace.title")}</Typography>
              <TraceabilityChain
                modelId={modelId}
                revision={content.revision}
                kind={content.kind}
                entityId={entityId}
                entityName={entity.name}
                cards={traces.flatMap((tr) => (tr.card ? [{ id: tr.card.id, name: tr.card.name }] : []))}
              />
            </Box>
          )}
        </>,
      )}
      {crossLinking && linkSpec && (
        <CrossModelLinkDialog
          open
          content={content}
          entityId={entityId}
          spec={linkSpec}
          onClose={() => setCrossLinking(false)}
          onApply={(ops) => {
            onRun(ops);
            setCrossLinking(false);
          }}
        />
      )}
      {linking && (
        <LinkCardDialog
          open
          entityId={entityId}
          linkedCardIds={traces.map((tr) => tr.card_id)}
          onClose={() => setLinking(false)}
          onApply={(ops) => {
            onRun(ops);
            setLinking(false);
          }}
        />
      )}
    </Box>
  );
}
