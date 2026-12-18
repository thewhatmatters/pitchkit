/** What the rail, the phone strip and the kit menu show about the kit (built once in OwnerShell). */
export type ShellKitStatus = "live" | "reading" | "offline";

export type ShellKit = {
  handle: string;
  /** Display name, else `@handle`. */
  name: string;
  avatarUrl: string | undefined;
  /** `@noor.eats · Austin, Texas` */
  subline: string;
  status: ShellKitStatus;
  sentence: string;
  followers: number;
  typicalReach: number | null;
  engagementRate: number | null;
  /** Up to three recent kit posts (decorative thumbnails). */
  posts: string[];
  /** Absolute kit URL (copied and shared). */
  kitUrl: string;
  /** `pitchkit.app/k/noor.eats` (shown). */
  kitHost: string;
  kitPath: string;
  themeLabel: string;
  planLabel: string;
};
