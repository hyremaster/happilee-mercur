import { TFunction } from "i18next";

/** Initials for an avatar: first letters of the first two words. */
export const initialsOf = (label: string) =>
  label
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("") || "?";

/** "First Last" or the email. */
export const memberName = (member?: {
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
} | null) => {
  const name = [member?.first_name, member?.last_name].filter(Boolean).join(" ").trim();
  return name || member?.email || "";
};

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "Online now", "2 hours ago", "Yesterday", "12 days ago", or null. */
export const lastSeenText = (t: TFunction, value?: string | Date | null): string | null => {
  if (!value) return null;
  const ago = Date.now() - new Date(value).getTime();
  if (ago < 10 * MIN) return t("team.lastSeen.now");
  if (ago < HOUR) return t("team.lastSeen.minutes", { count: Math.round(ago / MIN) });
  if (ago < DAY) return t("team.lastSeen.hours", { count: Math.round(ago / HOUR) });
  if (ago < 2 * DAY) return t("team.lastSeen.yesterday");
  return t("team.lastSeen.days", { count: Math.floor(ago / DAY) });
};

/** Seen more than 7 days ago. */
export const isInactive = (value?: string | Date | null) =>
  !!value && Date.now() - new Date(value).getTime() > 7 * DAY;

const AVATAR_TONES = [
  "bg-ui-tag-blue-bg text-ui-tag-blue-text",
  "bg-ui-tag-green-bg text-ui-tag-green-text",
  "bg-ui-tag-purple-bg text-ui-tag-purple-text",
  "bg-ui-tag-orange-bg text-ui-tag-orange-text",
  "bg-ui-tag-red-bg text-ui-tag-red-text",
];

/** A stable avatar colour for a person. */
export const avatarTone = (seed: string) => {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
};
