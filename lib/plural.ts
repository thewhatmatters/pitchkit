const rules = new Intl.PluralRules("en-US");

/** The noun for a count: plural("like", "likes", 1) → "like"; 0 and 2 → "likes". */
export const plural = (one: string, many: string, n: number): string => (rules.select(n) === "one" ? one : many);

/** A count and its noun: countLabel("1", 1, "comment", "comments") → "1 comment". */
export const countLabel = (shown: string, n: number, one: string, many: string): string => `${shown} ${plural(one, many, n)}`;
