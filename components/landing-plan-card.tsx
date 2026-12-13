"use client";

import type { ComponentProps } from "react";
import { Card } from "@/components/wmds";

/**
 * WMDS Card with its Body, for the landing's pricing plans. Client module because `Card.Body` is a
 * property of a client component and can't be read from a server component.
 */
export function PlanCard({ children, ...props }: ComponentProps<typeof Card>) {
  return (
    <Card {...props}>
      <Card.Body>{children}</Card.Body>
    </Card>
  );
}
