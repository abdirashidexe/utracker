/**
 * Map API and network failures to localized, next-step copy.
 * Screens should not show raw server English or developer tunnel messages.
 */
import type { TFunction } from "i18next";
import { ApiError } from "./client";

export function userFacingError(err: unknown, t: TFunction, kind: "join" | "generic" = "generic"): string {
  if (err instanceof ApiError) {
    if (err.status === 0 || err.status >= 500) return t("common.noNetwork");
    if (kind === "join") {
      if (err.status === 429) return t("join.throttled");
      if (err.status === 400) return t("join.badFormat");
      if (err.status === 404) return t("join.badCode");
    }
    if (err.status === 409) return t("group.leaveNeedColeader");
    return t("common.error");
  }
  return t("common.noNetwork");
}
