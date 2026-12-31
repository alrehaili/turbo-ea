import { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import type { DiagramSummary } from "@/types";
import { repairDiagramXml } from "./diagramXmlRepair";
import { diagramPreviewSvg } from "./xmlPreview";

interface Props {
  diagram: Pick<DiagramSummary, "id" | "name" | "thumbnail" | "updated_at">;
}

const svgUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/**
 * The picture of a diagram in the gallery: the thumbnail DrawIO wrote on the
 * last save, or one drawn from the diagram's own file when there is none. The
 * file is read only once the card comes into view.
 */
export default function DiagramThumbnail({ diagram }: Props) {
  const { id, name, thumbnail, updated_at: version } = diagram;
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (thumbnail || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      setInView(true);
      observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [thumbnail]);

  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      if (thumbnail || !inView) return;
      try {
        const full = await api.get<{ data?: { xml?: string } }>(`/diagrams/${id}`, { signal });
        const svg = diagramPreviewSvg(repairDiagramXml(full.data?.xml ?? ""));
        if (isCurrent()) setPreview(svg ? svgUri(svg) : null);
      } catch {
        // The card keeps its icon; everything else on it still works.
      }
    },
    [id, version, thumbnail, inView],
  );

  const src = thumbnail ? (thumbnail.startsWith("data:") ? thumbnail : svgUri(thumbnail)) : preview;
  return (
    <Box
      ref={ref}
      sx={{
        height: 140,
        // Clear of the star and the menu, which sit in the two upper corners.
        py: 1,
        px: 5,
        overflow: "hidden",
        // Diagrams are drawn on white paper, in the dark theme too.
        bgcolor: src ? "common.white" : "action.hover",
        color: "action.disabled",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", colorScheme: "light" }}
        />
      ) : (
        <MaterialSymbol icon="schema" size={36} />
      )}
    </Box>
  );
}
