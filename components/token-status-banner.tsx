"use client";

import { Badge, Button, Card, cardBodyTextClasses, cardTitleClasses } from "@/components/wmds";
import { RECONNECT_INSTAGRAM_ACTION } from "@/lib/copy";
import type { TokenBanner } from "@/lib/owner-history";

/**
 * Owner-only Instagram connection banner (token_status expiring / dead).
 * Reconnect posts the same `/auth/instagram` form as Account settings.
 */
export function TokenStatusBanner({ banner }: { banner: TokenBanner | null }) {
  if (!banner) {
    return null;
  }
  return (
    <Card
      variant="outlined"
      shape="rounded"
      className="col-span-full"
      role={banner.status === "dead" ? "alert" : "status"}
      data-token-status={banner.status}
    >
      <Card.Body>
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <span>
              <Badge variant={banner.status === "dead" ? "destructive" : "warning"} emphasis="muted">
                {banner.status === "dead" ? "Not updating" : "Expires soon"}
              </Badge>
            </span>
            <h2 className={cardTitleClasses}>{banner.title}</h2>
            <p className={cardBodyTextClasses}>{banner.body}</p>
          </div>
          <form action="/auth/instagram" method="post">
            <Button type="submit" role={banner.status === "dead" ? "primary" : "secondary"} size="sm">
              {RECONNECT_INSTAGRAM_ACTION}
            </Button>
          </form>
        </div>
      </Card.Body>
    </Card>
  );
}
