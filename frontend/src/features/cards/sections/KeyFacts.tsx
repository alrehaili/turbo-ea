import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useFieldLabel } from "@/hooks/useResolveLabel";
import type { CurrencyFormatter } from "@/hooks/useCurrency";
import { FieldValue } from "@/features/cards/sections/cardDetailUtils";
import type { FieldDef } from "@/types";

/**
 * Label over value, in as many columns as fit. Read-only: the fields are
 * edited in the sections they belong to.
 */
export default function KeyFacts({
  fields,
  attributes,
  currencyFmt,
  canViewCosts = true,
  minColumnWidth = 180,
}: {
  fields: FieldDef[];
  attributes: Record<string, unknown> | null | undefined;
  currencyFmt?: CurrencyFormatter;
  canViewCosts?: boolean;
  minColumnWidth?: number;
}) {
  const fieldLabel = useFieldLabel();
  return (
    <Box
      component="dl"
      data-testid="key-facts"
      sx={{
        m: 0,
        display: "grid",
        // Never fewer than two columns: on a phone the description stays close.
        gridTemplateColumns: `repeat(auto-fill, minmax(min(${minColumnWidth}px, calc(50% - 8px)), 1fr))`,
        columnGap: 2,
        rowGap: 1.5,
      }}
    >
      {fields.map((field) => (
        <Box key={field.key} sx={{ minWidth: 0 }}>
          <Typography component="dt" variant="caption" color="text.secondary" display="block">
            {fieldLabel(field)}
          </Typography>
          <Box
            component="dd"
            // A flex row keeps an option chip at its own width. The value may get
            // narrower: the chips of a multiple select sit in a wrapper that would
            // otherwise keep their full width and run into the next column.
            sx={{
              m: 0,
              mt: 0.25,
              display: "flex",
              minWidth: 0,
              overflowWrap: "anywhere",
              "& > *": { minWidth: 0 },
            }}
          >
            <FieldValue
              field={field}
              value={attributes?.[field.key]}
              currencyFmt={currencyFmt}
              canViewCosts={canViewCosts}
            />
          </Box>
        </Box>
      ))}
    </Box>
  );
}
