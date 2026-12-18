"use client";

import type { ReactNode } from "react";
import { Button, Card, cardBodyTextClasses, cardTitleClasses } from "@/components/wmds";

export function PageCard({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card variant="outlined" shape="rounded" padding="none" className="col-span-full">
      <Card.Header>
        <h1 className={cardTitleClasses}>{title}</h1>
      </Card.Header>
      <Card.Body>
        <div className="flex flex-col gap-4 p-3">
          {typeof children === "string" ? (
            <p className={cardBodyTextClasses}>{children}</p>
          ) : (
            children
          )}
        </div>
      </Card.Body>
      {footer ? <Card.Footer>{footer}</Card.Footer> : null}
    </Card>
  );
}

export function PageCopy({ children }: { children: ReactNode }) {
  return <p className={cardBodyTextClasses}>{children}</p>;
}

/** A headed section inside a legal PageCard (privacy, terms). */
export function PageSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={cardTitleClasses}>{title}</h2>
      {children}
    </section>
  );
}

/** A plain bullet list in card body text. */
export function PageList({ items }: { items: ReactNode[] }) {
  return (
    <ul className={`${cardBodyTextClasses} flex list-disc flex-col gap-1 pl-5`}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className={cardTitleClasses}>{children}</h1>;
}

export function PageButton({
  children,
  role = "secondary",
}: {
  children: ReactNode;
  role?: "primary" | "secondary" | "ghost" | "destructive";
}) {
  return (
    <Button type="submit" role={role}>
      {children}
    </Button>
  );
}
