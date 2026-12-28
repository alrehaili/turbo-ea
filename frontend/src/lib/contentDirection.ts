/**
 * Direction of text a person typed. A card has one name, one description and
 * one alias, in any language, so the text decides its own direction and the
 * interface language does not.
 */

/**
 * The `dir` of a text input: that of its content. An empty input takes the
 * direction of the page (`dir="auto"` alone would put the cursor on the left
 * in an Arabic interface).
 */
export function contentDir(value: string | null | undefined): "auto" | undefined {
  return value ? "auto" : undefined;
}
