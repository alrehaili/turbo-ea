interface Props {
  icon: string;
  size?: number;
  color?: string;
  className?: string;
  style?: React.CSSProperties;
  /**
   * For an arrow that means "back" or "go on": it points the other way in a
   * right-to-left language (`rtl.css`). Not for one that already swaps its icon
   * by language, nor for an arrow whose direction is data.
   */
  mirrorInRtl?: boolean;
}

export default function MaterialSymbol({
  icon,
  size = 24,
  color,
  className,
  style,
  mirrorInRtl = false,
}: Props) {
  return (
    <span
      className={`material-symbols-outlined ${mirrorInRtl ? "mirror-in-rtl " : ""}${className || ""}`}
      style={{ fontSize: size, color, userSelect: "none", ...style }}
    >
      {icon}
    </span>
  );
}
