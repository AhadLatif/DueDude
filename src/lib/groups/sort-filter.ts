export type ListSortOrder = "newest" | "oldest" | "az" | "za";

export const LIST_SORT_OPTIONS: ReadonlyArray<{
  readonly value: ListSortOrder;
  readonly label: string;
  readonly shortLabel: string;
}> = [
  { value: "newest", label: "Newest first", shortLabel: "Newest" },
  { value: "oldest", label: "Oldest first", shortLabel: "Oldest" },
  { value: "az", label: "A to Z", shortLabel: "A – Z" },
  { value: "za", label: "Z to A", shortLabel: "Z – A" },
];

export interface SortAccessors<T> {
  readonly getName: (item: T) => string;
  readonly getTimestamp: (item: T) => number;
  readonly getId: (item: T) => string;
}

/**
 * Normalizes a Date, ISO string, or undefined timestamp into epoch milliseconds for sorting.
 */
export function toEpochMs(value: Date | string | undefined | null): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Pure, deterministic sorter shared across Groups, Members, and Activity History feeds.
 */
export function sortItemsByOrder<T>(
  items: ReadonlyArray<T>,
  order: ListSortOrder,
  accessors: SortAccessors<T>,
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (order === "az" || order === "za") {
      const nameCompare = accessors
        .getName(a)
        .localeCompare(accessors.getName(b), undefined, {
          sensitivity: "base",
        });
      if (nameCompare !== 0) {
        return order === "az" ? nameCompare : -nameCompare;
      }
      const timeDiff = accessors.getTimestamp(b) - accessors.getTimestamp(a);
      if (timeDiff !== 0) return timeDiff;
      return accessors.getId(a).localeCompare(accessors.getId(b));
    }

    const timeA = accessors.getTimestamp(a);
    const timeB = accessors.getTimestamp(b);
    if (timeA !== timeB) {
      return order === "newest" ? timeB - timeA : timeA - timeB;
    }

    const nameCompare = accessors
      .getName(a)
      .localeCompare(accessors.getName(b), undefined, { sensitivity: "base" });
    if (nameCompare !== 0) return nameCompare;
    return accessors.getId(a).localeCompare(accessors.getId(b));
  });

  return copy;
}

/**
 * Case-insensitive substring check across one or more text fields for client-side search bars.
 */
export function matchesSearchQuery(
  fields: ReadonlyArray<string | null | undefined>,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return fields.some(
    (field) => typeof field === "string" && field.toLowerCase().includes(needle),
  );
}

