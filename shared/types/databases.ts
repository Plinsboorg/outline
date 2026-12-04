export enum PropertyType {
  Text = "text",
  Number = "number",
  Select = "select",
  MultiSelect = "multiSelect",
  Checkbox = "checkbox",
  Date = "date",
  Url = "url",
  Person = "person",
  Image = "image",
  Relation = "relation",
  Rollup = "rollup",
}

/** Aggregations available to rollup properties. */
export enum RollupAggregation {
  Count = "count",
  Sum = "sum",
  Avg = "avg",
  Min = "min",
  Max = "max",
}

/** A selectable option for select and multiSelect properties. */
export type PropertyOption = {
  /** Stable identifier — values reference this id, so renaming an option is safe. */
  id: string;
  /** Display name of the option. */
  name: string;
  /** Display color of the option, in hex format. */
  color?: string;
};

/** Additional per-type configuration for a property. */
export type PropertyConfig = {
  /** Whether date properties include a time component. */
  dateIncludesTime?: boolean;
  /**
   * Whether a number property is assigned automatically: each new row gets
   * the next number, counting up from 1. Auto-numbered values are read-only.
   */
  autoNumber?: boolean;
  /** A prefix shown before auto-numbered values, e.g. "HW-" for HW-1. */
  autoNumberPrefix?: string;
  /** The number auto-numbering starts counting from; defaults to 1. */
  autoNumberStart?: number;
  /** The database a relation property references rows from. */
  targetDatabaseId?: string;
  /**
   * The id of the mirroring relation property on the target database. When set
   * the relation is bidirectional: writing one side updates the other. The
   * mirror property is created and removed by the server.
   */
  inversePropertyId?: string;
  /**
   * Restricts which rows a relation property may reference to those matching a
   * saved view on the target database. Unset means any row.
   */
  limitToViewId?: string;
  /** Whether a relation property may reference more than one row. */
  allowMultiple?: boolean;
  /** The relation property a rollup aggregates across. */
  relationPropertyId?: string;
  /** The property on the related documents a rollup aggregates; unused for count. */
  rollupPropertyId?: string;
  /** The aggregation a rollup applies. */
  rollupAggregation?: RollupAggregation;
};

/** Definition of a typed document property, stored in a database's data schema. */
export type Property = {
  /** Stable identifier (UUID) — values are keyed by this id, so renaming a property is safe. */
  id: string;
  /** Display name of the property. */
  name: string;
  /** The type of values this property holds. */
  type: PropertyType;
  /** Options for select and multiSelect properties. */
  options?: PropertyOption[];
  /** Additional per-type configuration. */
  config?: PropertyConfig;
};

/**
 * A single property value on a document. The runtime type depends on the
 * property definition: text/select/date/url/person store strings, image the
 * URL of an uploaded attachment, number
 * stores a number, checkbox a boolean, and multiSelect an array of option ids.
 */
export type PropertyValue = string | number | boolean | string[] | null;

/** Property values on a document, keyed by property id. */
export type DocumentProperties = Record<string, PropertyValue>;

export enum FilterOperator {
  Is = "is",
  IsNot = "isNot",
  Contains = "contains",
  DoesNotContain = "doesNotContain",
  IsEmpty = "isEmpty",
  IsNotEmpty = "isNotEmpty",
  Gt = "gt",
  Gte = "gte",
  Lt = "lt",
  Lte = "lte",
  Before = "before",
  After = "after",
  On = "on",
}

/** A single filter condition on a property within a database view. */
export type FilterCondition = {
  /** The property id the condition applies to. */
  propertyId: string;
  /** The comparison operator. */
  operator: FilterOperator;
  /** The comparison value; unused for isEmpty / isNotEmpty. */
  value?: PropertyValue;
};

/** A group of filter conditions combined with a conjunction; groups may nest. */
export type FilterGroup = {
  conjunction: "and" | "or";
  conditions: (FilterCondition | FilterGroup)[];
};

export enum DataViewType {
  Table = "table",
  Board = "board",
  List = "list",
  Gallery = "gallery",
}

/**
 * Aggregations a table view can display in a column's footer, computed over
 * every row matching the view's filter — not only the loaded page.
 */
export enum SummaryAggregation {
  Count = "count",
  Filled = "filled",
  Empty = "empty",
  Unique = "unique",
  Sum = "sum",
  Avg = "avg",
  Min = "min",
  Max = "max",
}

/** Display configuration for one property column in a database view. */
export type DataViewColumn = {
  /** The property id this column renders. */
  propertyId: string;
  /** Column width in pixels. */
  width?: number;
  /** Whether the column is visible. */
  visible: boolean;
  /**
   * Whether cell content wraps onto as many lines as it needs. Unset means the
   * content stays on a single line, clipped to the column width.
   */
  wrap?: boolean;
  /** Aggregation shown in the column footer; unset means no summary. */
  summary?: SummaryAggregation;
};

/** A computed column summary, keyed by property id. */
export type DataViewSummaries = Record<string, number | null>;

/** A sort level in a database view. */
export type DataViewSort = {
  /** The property id to sort by. */
  propertyId: string;
  direction: "asc" | "desc";
};

/**
 * A saved database view over the rows of a database — a query (filter +
 * sorts) plus display configuration. A database may hold any number of views,
 * including several of the same type. Views store no data; they read live
 * from document properties.
 */
export type DataView = {
  /** Stable identifier (UUID). */
  id: string;
  /** Display name of the view. */
  name: string;
  /** The view layout type. */
  type: DataViewType;
  /** Columns to display, in order. */
  columns: DataViewColumn[];
  /** Sort levels, applied in order. */
  sorts: DataViewSort[];
  /** Optional filter applied to rows. */
  filter?: FilterGroup;
  /**
   * Property id to group rows by. Used by board views, where each option of
   * the referenced property becomes a column. Only select and multiSelect
   * properties are groupable; multiSelect rows are grouped by their first
   * option.
   */
  groupBy?: string;
};

/**
 * A patch on a saved data view, applied where the view is rendered rather
 * than stored on the view itself. Lets one place a view is shown — an
 * embedded database block, say — differ from the saved view it reads without
 * changing it for everywhere else. Every field is optional; an absent field
 * follows the view, so a later change to the view still reaches the embed.
 */
export type DataViewOverride = {
  /** Per-column settings layered over the view's own, keyed by property id. */
  columns?: DataViewColumnOverride[];
  /** The order columns are shown in, by property id; unnamed columns follow. */
  columnOrder?: string[];
  /** Sort levels replacing the view's own; an empty array means unsorted. */
  sorts?: DataViewSort[];
  /**
   * A filter narrowing the view's own, rather than replacing it — the rows
   * shown are those matching both. Null is the same as absent.
   */
  filter?: FilterGroup | null;
  /** Property id to group by; null groups by nothing, absent follows the view. */
  groupBy?: string | null;
};

/** The settings of a single column a view override may change. */
export type DataViewColumnOverride = {
  /** The property id the column renders, or "title" for the title column. */
  propertyId: string;
  /** Column width in pixels. */
  width?: number;
  /** Whether the column is visible. */
  visible?: boolean;
  /** Whether the column's cells wrap onto as many lines as they need. */
  wrap?: boolean;
  /** Aggregation shown in the column footer; null shows none. */
  summary?: SummaryAggregation | null;
};
