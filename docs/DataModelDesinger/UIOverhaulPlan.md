# Data Model Designer — UI/UX overhaul plan

Status: all six steps built on 2026-12-12 (v2.67.2 → v2.69.0). Written 2026-12-12 from the code on `main` (v2.67.1).
The live import bug turned out to be a second race: the content read (which only returns entities placed on the view) ran before the boxes were saved; fixed in v2.68.0.
Goal (user decision): make the designer look and work like the BPM process editor (`features/bpm/BpmnModeler.tsx`), and fix the four problems seen live.

## 1. What the code shows today

| Problem seen live | Likely cause in the code |
|---|---|
| Entity boxes overlap | `gridPosition` (`inventoryImport.ts:125`) uses a fixed 260 px row height, but a box grows with its attributes, so tall boxes run into the next row. `freeSpot` (`DataModelWorkspace.tsx:126`) treats every box as 60 px tall. Neither reads the real box size. |
| Attribute names cut off ("BOM Comp…") | The right panel is 420 px wide, and the attribute table gives fixed widths to four other columns (48 + 104 + 48 + 92 px, `EntityEditor.tsx:144-153`), leaving the name about 100 px. |
| Connection dots don't say what they do | `EntityNode.tsx:19`: 7 px dots at 60 % opacity, with no tooltip, no hover state and no hint. |
| New relationship missing until a reload | **Hypothesis to confirm first:** the edge points at a handle on an FK attribute row that the same command just created. React Flow drops an edge whose handle isn't registered yet ("couldn't create edge for source handle") and doesn't retry until the node's internals are re-measured. Nothing calls `useUpdateNodeInternals`. A reload measures everything, which matches what was seen. |

What the BPM editor does that the designer doesn't:
- A compact toolbar of **icon buttons with tooltips**, in groups split by dividers (back · title · undo/redo · zoom in/out/fit · export/import · panel toggle). The designer uses text buttons and chips.
- A **properties panel you can collapse**, with its open/closed state remembered per user (`PANEL_PREF_KEY`). The designer's 420 px panel is always open.
- A **palette** for creating things on the canvas. The designer only has the toolbar "Add entity".
- One flat style throughout: a canvas with a thin outline, and hover feedback on shapes.

`@dagrejs/dagre` is already a dependency, so automatic layout needs no new library.

## 2. Plan, in order

Each step ships on its own with tests (CLAUDE.md), English strings only, then `/translate`.

### Step 1 — Fix the relationship refresh bug (do first: it's a real defect)
1. Write a test first: apply a relationship that creates a new FK attribute, then assert the edge is in the DOM without a reload. It should fail on today's code.
2. Fix: after `content` reloads, call `useUpdateNodeInternals` for every node whose visible rows changed. A fallback, if the test points elsewhere, is to wait one frame before setting the edges.
3. If the test passes on today's code, the hypothesis is wrong: reproduce on live with the browser console open before changing anything.

### Step 2 — No overlapping boxes
1. Add a pure helper `layout.ts` that runs dagre on the entities and relationships, using each box's **real height** (its header plus its visible rows, the same numbers `EntityNode` renders with).
2. Add an **Auto-arrange** toolbar button: lay out the whole view and save it with one `patchView` call (layout only, so it goes neither in the undo history nor into the semantic history).
3. Import from inventory: place the imported entities with the same helper, beside the boxes already there, instead of on the fixed grid.
4. `freeSpot`: check for collisions with real box sizes (React Flow's measured node size) instead of 60 px.
5. Tests: unit tests for `layout.ts` (no two boxes intersect; the result is deterministic), and a workspace test where an import of 5 tall entities produces no overlaps.

### Step 3 — Side panel and attribute table
1. Make the panel resizable (a drag handle between the canvas and the panel, width remembered per user) and collapsible like the BPM one (toggle in the toolbar, state in localStorage).
2. The attribute table: the name column takes the remaining space with `minWidth: 160`, the actions column shrinks to an overflow menu (⋮), and a long name wraps or shows a tooltip, never cuts silently.
3. Tests: the name cell shows the full text in its tooltip, and the panel toggle persists.

### Step 4 — BPM-style toolbar and canvas
1. Rebuild the top bar to match `BpmnModeler`: back arrow, model name, status chips kept small, then icon groups with tooltips: undo/redo | zoom in/out/fit | auto-arrange | add entity, import from inventory | validate | panel toggle; Publish stays a contained button at the end.
2. Remove the "POC" badge: the designer is in production now.
3. Add a small **palette** on the left edge of the canvas (like bpmn.io): Add entity, then click or drag onto the canvas to place it where it is dropped.
4. Keyboard shortcuts: Ctrl+Z / Ctrl+Y, Delete for the selected relationship, and F for fit view.

### Step 5 — Make connecting obvious
1. Handles stay hidden until you hover a box, then show as larger dots (10 px) with a tooltip: "Drag to another entity to create a relationship".
2. While dragging, highlight the boxes you can drop on, and draw the line being dragged with the relationship style.
3. A one-time hint on the canvas the first time a model has two or more entities and no relationships.

### Step 6 — Visual polish of the entity box
Header bar in the data-object layer colour from `tokens.ts`, PK/FK icons in the margin, the type in a muted column, a clear selected state, and the same corner radius and shadow as BPMN shapes. Check dark mode and Arabic (RTL text inside the boxes, an LTR canvas).

## 3. Not in this overhaul
Workspace transfer, audit events, per-model access and the user manual stay steps 2–5 of the production follow-up order in `nextWorkPC.md`. The user manual page will need new screenshots after this overhaul, so it waits for it anyway.

## 4. How to check it
- Vitest for every helper and component touched, per step.
- Live check per step on the demo data: import 10+ cards → no overlap; draw a relationship → it shows at once; a long attribute name shows in full; dark mode and Arabic.
- Tests are deferred by user preference ([no test time]); any step shipped without them is marked "not verified" in its commit and in CHANGELOG notes.
