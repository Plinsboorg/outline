/** The kinds of node in a navigation tree. */
export enum NavigationNodeType {
  Collection = "collection",
  Document = "document",
  UserMembership = "userMembership",
  GroupMembership = "groupMembership",
}

/** A node in a navigation tree, such as a collection's document structure. */
export type NavigationNode = {
  id: string;
  title: string;
  url: string;
  emoji?: string;
  icon?: string;
  color?: string;
  children: NavigationNode[];
  isDraft?: boolean;
  collectionId?: string;
  /**
   * Set when the node is a row of a database, so a tree can tell rows from
   * ordinary child documents without loading either.
   */
  databaseId?: string;
  type?: NavigationNodeType;
  parent?: NavigationNode | null;
  depth?: number;
};

/** The sort order of documents in a collection. */
export type CollectionSort = {
  field: string;
  direction: "asc" | "desc";
};
