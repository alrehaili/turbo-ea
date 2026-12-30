/**
 * The icon of an attribute section, from what its name says it holds, so the
 * sections of a card can be told apart at a glance. The name is the stored
 * English one: it is the same whatever language the reader uses. A name no rule
 * knows, such as an administrator's own section, keeps the general icon.
 */
const RULES: readonly (readonly [RegExp, string])[] = [
  [/reference model/i, "schema"],
  [/cost|fees/i, "payments"],
  [/timeline|date/i, "event"],
  [/assessment/i, "speed"],
  [/measurement|indicator/i, "monitoring"],
  [/access|channel/i, "devices"],
  [/connection|exchange/i, "sync_alt"],
  [/resilience|recovery/i, "restore"],
  [/beneficiar|team|participant/i, "groups"],
  [/classification & handling|security/i, "shield"],
  [/support|operation|delivery/i, "settings_suggest"],
  [/technical|specification/i, "memory"],
  [/rules|validity|contract|licens/i, "gavel"],
  [/quality|ownership/i, "verified_user"],
  [/source|storage/i, "database"],
  [/improvement|value/i, "trending_up"],
  [/scope|deliverable/i, "checklist"],
  [/autonomy|control/i, "smart_toy"],
  [/information|details|core|classification/i, "info"],
];

export const DEFAULT_SECTION_ICON = "tune";

export function sectionIcon(name: string): string {
  return RULES.find(([rule]) => rule.test(name))?.[1] ?? DEFAULT_SECTION_ICON;
}
