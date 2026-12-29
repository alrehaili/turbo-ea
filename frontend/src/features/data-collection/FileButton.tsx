/** Chooses an Excel file from the computer and hands it on. */
import { useRef } from "react";
import Button from "@mui/material/Button";
import MaterialSymbol from "@/components/MaterialSymbol";

interface Props {
  label: string;
  /** Named beside the label for a screen reader. */
  department: string;
  disabled?: boolean;
  variant?: "contained" | "outlined" | "text";
  onFile: (file: File) => void;
}

export default function FileButton({ label, department, disabled, variant = "outlined", onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const name = `${label}: ${department}`;
  return (
    <>
      <Button
        size="small"
        variant={variant}
        disabled={disabled}
        aria-label={name}
        startIcon={<MaterialSymbol icon="upload_file" size={18} />}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        hidden
        data-testid={`file-${department}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same file can be chosen again after it was corrected.
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}
