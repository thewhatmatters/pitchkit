/**
 * Same column names as DATA.md / db/*.sql.
 * Stub seed and live Graph write these types. Do not add bio, rates, geo, DMs.
 */

export const USER_COLUMNS = [
  "id",
  "ig_user_id",
  "handle",
  "name",
  "avatar_r2_key",
  "followers",
  "media_count",
  "token_encrypted",
  "refresh_encrypted",
  "token_expires_at",
  "connected_at",
  "disconnected_at",
  "consent_index",
  "ig_account_type",
  "disclosure_version",
] as const;

export const MEDIA_COLUMNS = [
  "id",
  "user_id",
  "ig_media_id",
  "permalink",
  "posted_at",
  "media_type",
  "product_type",
  "caption",
  "r2_key",
  "like_count",
  "comments_count",
  "reach",
  "saves",
  "shares",
  "impressions",
  "fetched_at",
  "insights_fetched_at",
  "hidden_from_kit_at",
] as const;

export type MediaType = "IMAGE" | "VIDEO" | "CAROUSEL";

export type User = {
  id: string;
  ig_user_id: string;
  handle: string;
  name: string;
  avatar_r2_key: string | null;
  followers: number;
  media_count: number;
  token_encrypted: string | null;
  refresh_encrypted: string | null;
  token_expires_at: string | null;
  connected_at: string;
  disconnected_at: string | null;
  consent_index: boolean;
  ig_account_type: string | null;
  disclosure_version: number;
  /**
   * Switch Instagram (db/020): set on a parked kit row — an Instagram account the
   * email account `parked_by` disconnected and then replaced. Never shown, never
   * polled; reconnecting that Instagram moves it back. Absent/null on live rows.
   * Not in USER_COLUMNS (the seed and Graph never write it).
   */
  parked_by?: string | null;
  /**
   * Instagram app-scoped user ID (`/me` `id`, db/023). Meta's deletion and
   * deauthorize callbacks may name the user by it. Optional: absent before db/023
   * and for creators who haven't connected or refreshed since. Not in
   * USER_COLUMNS: written by its own tolerant UPDATE (`setIgAppScopedId`).
   */
  ig_app_scoped_id?: string | null;
};

export type Media = {
  id: string;
  user_id: string;
  ig_media_id: string;
  permalink: string;
  posted_at: string;
  media_type: MediaType;
  product_type: string | null;
  caption: string | null;
  r2_key: string;
  like_count: number;
  comments_count: number;
  reach: number | null;
  saves: number | null;
  shares: number | null;
  impressions: number | null;
  fetched_at: string;
  insights_fetched_at: string | null;
  /** NULL = on the public kit. ISO timestamptz = hidden from /k/[handle]. */
  hidden_from_kit_at: string | null;
};

/** Empty until the first consented rollup. No identifying columns. */
export type WeeklyCount = Record<string, never>;

/**
 * The only `User` fields client components get. Server pages pass
 * `toClientUser(user)`, never the row: `token_encrypted`, `refresh_encrypted`,
 * `token_expires_at`, `ig_user_id`, `consent_index` and the user id stay on
 * the server (anything handed to a `"use client"` component is serialized to
 * the browser).
 */
export const CLIENT_USER_FIELDS = [
  "handle",
  "name",
  "avatar_r2_key",
  "followers",
  "connected_at",
  "disconnected_at",
  "ig_account_type",
] as const;

export type ClientUser = Pick<User, (typeof CLIENT_USER_FIELDS)[number]>;

export function toClientUser(user: ClientUser): ClientUser {
  return {
    handle: user.handle,
    name: user.name,
    avatar_r2_key: user.avatar_r2_key,
    followers: user.followers,
    connected_at: user.connected_at,
    disconnected_at: user.disconnected_at,
    ig_account_type: user.ig_account_type,
  };
}
