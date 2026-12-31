import Box from "@mui/material/Box";

/**
 * A relation read as one phrase, "supports Business Capability": the verb and
 * the card type at its other end. The space between them is a character, not a
 * margin, so the words stay apart when they are copied, searched or read aloud
 * (UX-06). The phrase is isolated from what stands beside it but keeps the
 * page's direction: an English name inside an Arabic phrase follows the Arabic
 * verb, and an all-English phrase still reads left to right.
 *
 * `muted` is the part in the secondary colour.
 */
export default function RelationPhrase({
  verb,
  typeName,
  muted = "type",
}: {
  verb: string;
  typeName?: string;
  muted?: "type" | "verb";
}) {
  const quiet = { color: "text.secondary", fontWeight: "fontWeightMedium" } as const;
  return (
    <Box component="span" sx={{ unicodeBidi: "isolate" }}>
      {muted === "verb" ? (
        <Box component="span" sx={quiet}>
          {verb}
        </Box>
      ) : (
        verb
      )}
      {typeName && (
        <>
          {" "}
          {muted === "type" ? (
            <Box component="span" sx={quiet}>
              {typeName}
            </Box>
          ) : (
            typeName
          )}
        </>
      )}
    </Box>
  );
}
