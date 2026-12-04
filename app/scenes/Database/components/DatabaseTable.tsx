import type { DragEndEvent } from "@dnd-kit/core";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useDndMonitor,
  useSensors,
} from "@dnd-kit/core";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  restrictToHorizontalAxis,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { observer } from "mobx-react";
import { CollapsedIcon, OpenIcon, PlusIcon } from "outline-icons";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import styled, { css } from "styled-components";
import { s } from "@shared/styles";
import type {
  DataView,
  DataViewSort,
  DataViewSummaries,
  Property,
  PropertyOption,
  SummaryAggregation,
} from "@shared/types";
import { PropertyType } from "@shared/types";
import { errToString } from "@shared/utils/error";
import { TITLE_COLUMN_ID } from "@shared/utils/properties";
import type Document from "~/models/Document";
import PropertyValueEditor from "~/components/DocumentProperties/PropertyValueEditor";
import Flex from "~/components/Flex";
import NudeButton from "~/components/NudeButton";
import usePolicy from "~/hooks/usePolicy";
import { isCoarsePointer } from "~/utils/touch";
import DatabaseAddProperty from "./DatabaseAddProperty";
import DatabasePropertyMenu from "./DatabasePropertyMenu";
import DatabaseRowMenu from "./DatabaseRowMenu";
import DatabaseSummaryRow from "./DatabaseSummaryRow";
import RowTitleInput from "./RowTitleInput";

type Props = {
  /**
   * Whether the table is shown without any way to change it, whatever the
   * reader is otherwise allowed to do — an embedded view can be protected
   * from editing by the document that holds it.
   */
  readOnly?: boolean;
  /** The documents to render as rows, in order. */
  rows: Document[];
  /** The properties to render as columns, in order. */
  properties: Property[];
  /** The position of the title column among the visible columns. */
  titleIndex: number;
  /** The display name of the title column; undefined means "Title". */
  titleName?: string;
  /** The database being shown, whose schema the columns come from. */
  databaseId: string;
  /** Callback renaming the title column; absent when not allowed. */
  onRenameTitle?: (name: string) => void;
  /** Callback persisting a column's width; absent when not allowed. */
  onResizeColumn?: (columnId: string, width: number) => void;
  /** Callback persisting a column's text wrapping; absent when not allowed. */
  onToggleWrapColumn?: (columnId: string, wrap: boolean) => void;
  /** The active sort, reflected in the column headers. */
  sort?: DataViewSort;
  /** Callback when a sort direction is chosen for a property; null clears. */
  onSetSort: (propertyId: string, direction: "asc" | "desc" | null) => void;
  /** Whether a filter is currently applied, to phrase the empty state. */
  hasFilter: boolean;
  /** Callback to create a new row; absent when the user cannot create rows. */
  onNewRow?: () => void;
  /** The id of a freshly created row whose title is being typed inline. */
  newRowId?: string;
  /** Callback when the inline title editing of a new row has finished. */
  onNewRowDone: () => void;
  /** All property names in the schema, to derive unique names when adding. */
  schemaNames: string[];
  /** Callback to append a property to the schema; absent when not allowed. */
  onAddProperty?: (property: Property) => Promise<void>;
  /** Callback opening the full schema editor, for property types (Relation,
   * Rollup) that need configuration the quick-add menu can't offer. */
  onOpenSchemaEditor?: () => void;
  /** Callback merging updates into a property; absent when not allowed. */
  onUpdateProperty?: (propertyId: string, updates: Partial<Property>) => void;
  /** Callback hiding a property from the active view. */
  onHideProperty: (propertyId: string) => void;
  /** Callback removing a property from the schema. */
  onDeleteProperty: (propertyId: string) => void;
  /** Callback moving a column to the position of another; absent when not allowed. */
  onMoveProperty?: (propertyId: string, overPropertyId: string) => void;
  /** Callback moving a row to the position of another; absent when not allowed. */
  onMoveRow?: (documentId: string, overDocumentId: string) => void;
  /** Callback deleting a row; absent when the user may not delete rows. */
  onDeleteRow?: (document: Document) => void;
  /** Indent depth by row id, for rows nested under another row. */
  rowDepths: ReadonlyMap<string, number>;
  /** Ids of rows that have sub-items, shown with a disclosure toggle. */
  parentRowIds: ReadonlySet<string>;
  /** Ids of rows whose sub-items are currently shown. */
  expandedRowIds: ReadonlySet<string>;
  /** The rows whose open sub-item list ends after a given row, innermost
   * first — each gets a button to add one more sub-item. */
  listEndsAfter: ReadonlyMap<string, Document[]>;
  /** Callback toggling a row's sub-items open or closed. */
  onToggleRowExpand: (rowId: string) => void;
  /** Callback creating a sub-item under a row; absent when not allowed. */
  onAddSubItem?: (parent: Document) => void;
  /** The property-visibility toggle to render beside the add button. */
  propertiesToggle?: React.ReactNode;
  /** The active view, holding each column's chosen summary. */
  view?: DataView;
  /** The computed summary values, keyed by property id. */
  summaries?: DataViewSummaries;
  /** Whether the user may change which summaries are shown. */
  canEditSummaries: boolean;
  /** Callback when a column's summary is changed; null clears it. */
  onChangeSummary: (
    propertyId: string,
    summary: SummaryAggregation | null
  ) => void;
  /** Callback opening the row peek panel; when provided the Open button uses
   * it instead of navigating to the row's own page. */
  onPeekOpen?: (documentId: string) => void;
};

/**
 * Renders the documents of a database as a table: rows are documents, columns
 * are the properties from the database's data schema. Cells are editable in
 * place, clicking a column header opens the property's settings menu, a
 * trailing "+" adds new properties and a footer row adds new rows. Rows and
 * columns can be reordered by dragging their grips.
 */
function DatabaseTable({
  readOnly = false,
  rows,
  properties,
  titleIndex,
  titleName,
  databaseId,
  onRenameTitle,
  onResizeColumn,
  onToggleWrapColumn,
  sort,
  onSetSort,
  hasFilter,
  onNewRow,
  newRowId,
  onNewRowDone,
  schemaNames,
  onAddProperty,
  onOpenSchemaEditor,
  onUpdateProperty,
  onHideProperty,
  onDeleteProperty,
  onMoveProperty,
  onMoveRow,
  onDeleteRow,
  rowDepths,
  parentRowIds,
  expandedRowIds,
  listEndsAfter,
  onToggleRowExpand,
  onAddSubItem,
  propertiesToggle,
  view,
  summaries,
  canEditSummaries,
  onChangeSummary,
  onPeekOpen,
}: Props) {
  const { t } = useTranslation();
  const hasControlsColumn =
    !!onAddProperty || !!propertiesToggle || !!onDeleteRow;
  const hasGripColumn = !!onMoveRow;

  // Virtualizer: only render rows that are within (or near) the viewport.
  // We need the distance from the top of the document to the tbody so the
  // virtualizer can convert scroll position to row indices.
  //
  // tbodyTop is re-measured whenever any element on the page changes size
  // (e.g. images load, the editor collapses) so the virtualizer always has
  // an accurate scroll margin and never renders the wrong rows.
  const tbodyRef = React.useRef<HTMLTableSectionElement>(null);
  const [tbodyTop, setTbodyTop] = React.useState(0);
  React.useLayoutEffect(() => {
    const measure = () => {
      if (tbodyRef.current) {
        setTbodyTop(
          tbodyRef.current.getBoundingClientRect().top + window.scrollY
        );
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  // row reordering needs every row in the DOM, so small tables, which are
  // the only ones that can be reordered, render in full
  const isVirtualized = rows.length > VIRTUALIZE_THRESHOLD;
  const rowVirtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => ROW_HEIGHT,
    scrollMargin: tbodyTop,
    overscan: 5,
    enabled: isVirtualized,
  });
  const columnCount =
    properties.length +
    1 +
    (hasControlsColumn ? 1 : 0) +
    (hasGripColumn ? 1 : 0);

  // widths preview locally while a resize drag is in progress; the width is
  // written to the view's column entry once, when the pointer is released
  const [draftWidths, setDraftWidths] = React.useState<Record<string, number>>(
    {}
  );

  const widthFor = (columnId: string): number | undefined =>
    draftWidths[columnId] ??
    view?.columns.find((column) => column.propertyId === columnId)?.width;

  // columns wrap their content only when the view says so, so a table of long
  // values stays scannable by default
  const wrappedColumnIds = React.useMemo(
    () =>
      new Set(
        (view?.columns ?? [])
          .filter((column) => column.wrap)
          .map((column) => column.propertyId)
      ),
    [view?.columns]
  );

  const handleResizeDraft = React.useCallback(
    (columnId: string, width: number) => {
      setDraftWidths((current) => ({ ...current, [columnId]: width }));
    },
    []
  );

  const handleResizeCommit = React.useCallback(
    (columnId: string, width: number) => {
      setDraftWidths((current) => ({ ...current, [columnId]: width }));
      onResizeColumn?.(columnId, width);
    },
    [onResizeColumn]
  );

  const sensors = useSensors(
    // a small distance so a plain click still reaches the header menu
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleColumnDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onMoveProperty?.(String(active.id), String(over.id));
    }
  };

  const handleRowDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onMoveRow?.(String(active.id), String(over.id));
    }
  };

  // the title column sits among the property columns at the view's chosen
  // position, dragging and resizing like any of them
  const columnIds = properties.map((property) => property.id);
  columnIds.splice(titleIndex, 0, TITLE_COLUMN_ID);

  const headerCells = properties.map((property) => (
    <DatabaseTableHeader
      key={property.id}
      databaseId={databaseId}
      property={property}
      sort={sort}
      onSetSort={onSetSort}
      onUpdateProperty={onUpdateProperty}
      onHideProperty={onHideProperty}
      onDeleteProperty={onDeleteProperty}
      isSortable={!!onMoveProperty}
      width={widthFor(property.id)}
      onResizeDraft={onResizeColumn ? handleResizeDraft : undefined}
      onResizeCommit={onResizeColumn ? handleResizeCommit : undefined}
      wrap={wrappedColumnIds.has(property.id)}
      onToggleWrap={
        onToggleWrapColumn
          ? (wrap: boolean) => onToggleWrapColumn(property.id, wrap)
          : undefined
      }
    />
  ));
  headerCells.splice(
    titleIndex,
    0,
    <DatabaseTableTitleHeader
      key={TITLE_COLUMN_ID}
      databaseId={databaseId}
      name={titleName}
      onRename={onRenameTitle}
      sort={sort}
      onSetSort={onSetSort}
      isSortable={!!onMoveProperty}
      width={widthFor(TITLE_COLUMN_ID)}
      onResizeDraft={onResizeColumn ? handleResizeDraft : undefined}
      onResizeCommit={onResizeColumn ? handleResizeCommit : undefined}
      wrap={wrappedColumnIds.has(TITLE_COLUMN_ID)}
      onToggleWrap={
        onToggleWrapColumn
          ? (wrap: boolean) => onToggleWrapColumn(TITLE_COLUMN_ID, wrap)
          : undefined
      }
    />
  );

  const header = (
    <tr>
      {hasGripColumn && <GripHeaderCell as="th" />}
      {headerCells}
      {hasControlsColumn && (
        <ControlsCell as="th">
          <Flex align="center" gap={2}>
            {onAddProperty && (
              <DatabaseAddProperty
                databaseId={databaseId}
                existingNames={schemaNames}
                onAdd={onAddProperty}
                onOpenSchemaEditor={onOpenSchemaEditor}
              />
            )}
            {propertiesToggle}
          </Flex>
        </ControlsCell>
      )}
    </tr>
  );

  const virtualItems = isVirtualized ? rowVirtualizer.getVirtualItems() : [];
  const renderedRows = isVirtualized
    ? virtualItems.map((virtualRow) => rows[virtualRow.index])
    : rows;
  // item offsets include the scroll margin but the total size does not, so
  // the margin is taken off the offsets before comparing them with it
  const { scrollMargin } = rowVirtualizer.options;
  const paddingTop =
    virtualItems.length > 0
      ? Math.max(0, virtualItems[0].start - scrollMargin)
      : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? Math.max(
          0,
          rowVirtualizer.getTotalSize() -
            (virtualItems[virtualItems.length - 1].end - scrollMargin)
        )
      : 0;

  const body = (
    <tbody ref={tbodyRef}>
      {paddingTop > 0 && (
        <tr>
          <td style={{ height: paddingTop }} colSpan={columnCount} />
        </tr>
      )}
      {renderedRows.map((document) => {
        if (!document) {
          return null;
        }
        return (
          <React.Fragment key={document.id}>
            <DatabaseTableRow
              readOnly={readOnly}
              document={document}
              properties={properties}
              titleIndex={titleIndex}
              isEditingTitle={document.id === newRowId}
              onTitleDone={onNewRowDone}
              hasControlsColumn={hasControlsColumn}
              isSortable={hasGripColumn}
              onDelete={onDeleteRow}
              depth={rowDepths.get(document.id) ?? 0}
              hasSubItems={parentRowIds.has(document.id)}
              isExpanded={expandedRowIds.has(document.id)}
              onToggleExpand={onToggleRowExpand}
              onAddSubItem={onAddSubItem}
              wrappedColumnIds={wrappedColumnIds}
              onPeekOpen={onPeekOpen}
            />
            {/* an open sub-item list gets its own footer button, so sub-items
                can be added one after another without reaching for a menu */}
            {onAddSubItem &&
              listEndsAfter.get(document.id)?.map((parent) => (
                <tr key={`add-${parent.id}`}>
                  <NewRowCell colSpan={columnCount}>
                    <NewRowButton
                      type="button"
                      onClick={() => onAddSubItem(parent)}
                      width="100%"
                      height={32}
                      style={{
                        paddingLeft: ((rowDepths.get(parent.id) ?? 0) + 1) * 20,
                      }}
                    >
                      <PlusIcon size={18} />
                      {t("New sub-item")}
                    </NewRowButton>
                  </NewRowCell>
                </tr>
              ))}
          </React.Fragment>
        );
      })}
      {paddingBottom > 0 && (
        <tr>
          <td style={{ height: paddingBottom }} colSpan={columnCount} />
        </tr>
      )}
      {rows.length === 0 && (
        <tr>
          <EmptyCell colSpan={columnCount}>
            <EmptyCellHeading>
              {hasFilter ? t("No matching rows") : t("No rows yet")}
            </EmptyCellHeading>
            <EmptyCellBody>
              {hasFilter
                ? t("Try adjusting or clearing the active filter.")
                : !onNewRow
                  ? t("This database has no rows.")
                  : t("Add a row to get started.")}
            </EmptyCellBody>
          </EmptyCell>
        </tr>
      )}
      {onNewRow && (
        <tr>
          <NewRowCell colSpan={columnCount}>
            <NewRowButton
              type="button"
              onClick={onNewRow}
              width="100%"
              height={32}
            >
              <PlusIcon size={18} />
              {t("New row")}
            </NewRowButton>
          </NewRowCell>
        </tr>
      )}
    </tbody>
  );

  // fixed table layout sizes columns from the header row alone, so content
  // can never stop a column from being resized narrow. That requires the
  // table's own width to be the sum of its column widths — stretched to the
  // container when the columns do not fill it, with the trailing controls
  // column absorbing the difference.
  const totalWidth =
    (hasGripColumn
      ? isCoarsePointer()
        ? TOUCH_GRIP_COLUMN_WIDTH
        : GRIP_COLUMN_WIDTH
      : 0) +
    (hasControlsColumn ? CONTROLS_COLUMN_WIDTH : 0) +
    columnIds.reduce((sum, id) => {
      const stored = widthFor(id);
      if (stored) {
        return sum + stored;
      }
      if (id === TITLE_COLUMN_ID) {
        return sum + DEFAULT_TITLE_WIDTH;
      }
      const prop = properties.find((p) => p.id === id);
      return (
        sum +
        (prop?.type === PropertyType.Relation
          ? DEFAULT_RELATION_COLUMN_WIDTH
          : DEFAULT_COLUMN_WIDTH)
      );
    }, 0);

  return (
    <ScrollContainer>
      {/* the marker keeps the editor's own table styling off this one when a
          database is rendered inside a document — see shared/editor Styles */}
      <Grid data-database style={{ width: totalWidth, minWidth: "100%" }}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToHorizontalAxis]}
          onDragEnd={handleColumnDragEnd}
        >
          <SortableContext
            items={columnIds}
            strategy={horizontalListSortingStrategy}
          >
            <thead>{header}</thead>
          </SortableContext>
        </DndContext>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={handleRowDragEnd}
        >
          <SortableContext
            items={rows.map((document) => document.id)}
            strategy={verticalListSortingStrategy}
          >
            {body}
          </SortableContext>
        </DndContext>
        <tfoot>
          <DatabaseSummaryRow
            properties={properties}
            titleIndex={titleIndex}
            view={view}
            summaries={summaries}
            canEdit={canEditSummaries}
            onChange={onChangeSummary}
            hasControlsColumn={hasControlsColumn}
            hasGripColumn={hasGripColumn}
          />
        </tfoot>
      </Grid>
    </ScrollContainer>
  );
}

/**
 * One column header: the property name, opening the property settings menu on
 * click, with a grip along the top edge to drag the column to a new position.
 */
/**
 * Open state of a column's settings menu. The column's grip is shown while the
 * menu is open, so on a touch screen it can be found and grabbed; the menu
 * closes once that column starts being dragged.
 *
 * @param columnId The id of the column the menu belongs to.
 * @returns Whether the menu is open, and a setter for it.
 */
function useColumnMenuState(
  columnId: string
): [boolean, (open: boolean) => void] {
  const [isOpen, setOpen] = React.useState(false);
  useDndMonitor({
    onDragStart: ({ active }) => {
      if (active.id === columnId) {
        setOpen(false);
      }
    },
  });
  return [isOpen, setOpen];
}

function DatabaseTableHeader({
  databaseId,
  property,
  sort,
  onSetSort,
  onUpdateProperty,
  onHideProperty,
  onDeleteProperty,
  isSortable,
  width,
  onResizeDraft,
  onResizeCommit,
  wrap,
  onToggleWrap,
}: {
  databaseId: string;
  property: Property;
  sort?: DataViewSort;
  onSetSort: (propertyId: string, direction: "asc" | "desc" | null) => void;
  onUpdateProperty?: (propertyId: string, updates: Partial<Property>) => void;
  onHideProperty: (propertyId: string) => void;
  onDeleteProperty: (propertyId: string) => void;
  isSortable: boolean;
  width?: number;
  onResizeDraft?: (columnId: string, width: number) => void;
  onResizeCommit?: (columnId: string, width: number) => void;
  wrap: boolean;
  onToggleWrap?: (wrap: boolean) => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging,
    index,
    activeIndex,
    overIndex,
  } = useSortable({ id: property.id, disabled: !isSortable });
  const [isMenuOpen, setMenuOpen] = useColumnMenuState(property.id);

  // columns do not slide out of the way while dragging — the insertion point
  // is shown as a line on the edge of the column being dropped onto instead
  const isDropTarget = activeIndex !== -1 && overIndex === index && !isDragging;
  const dropSide = isDropTarget
    ? activeIndex > index
      ? "left"
      : "right"
    : undefined;

  const headerContent = (
    <>
      {property.name}
      {sort?.propertyId === property.id
        ? sort.direction === "asc"
          ? " ↑"
          : " ↓"
        : ""}
    </>
  );

  return (
    <HeaderCell
      as="th"
      ref={setNodeRef}
      $flush={!!onUpdateProperty}
      $dragging={isDragging}
      $dropSide={dropSide}
      $defaultWidth={
        property.type === PropertyType.Relation
          ? DEFAULT_RELATION_COLUMN_WIDTH
          : undefined
      }
      style={columnWidthStyle(width)}
    >
      {isSortable && (
        <ColumnGrip
          {...attributes}
          {...listeners}
          data-column-grip
          $menuOpen={isMenuOpen || isDragging}
          aria-label={t("Reorder column")}
          onClick={(ev: React.MouseEvent) => ev.stopPropagation()}
        />
      )}
      {onResizeDraft && onResizeCommit && (
        <ColumnResizeHandle
          columnId={property.id}
          onDraft={onResizeDraft}
          onCommit={onResizeCommit}
        />
      )}
      {onUpdateProperty ? (
        <DatabasePropertyMenu
          databaseId={databaseId}
          property={property}
          sort={sort}
          onRename={(name) => onUpdateProperty(property.id, { name })}
          onSetSort={(direction) => onSetSort(property.id, direction)}
          onHide={() => onHideProperty(property.id)}
          onChangeOptions={(options: PropertyOption[]) =>
            onUpdateProperty(property.id, { options })
          }
          onChangeConfig={(config) => onUpdateProperty(property.id, { config })}
          wrap={wrap}
          onToggleWrap={onToggleWrap}
          onDelete={() => onDeleteProperty(property.id)}
          open={isMenuOpen}
          onOpenChange={setMenuOpen}
        >
          {headerContent}
        </DatabasePropertyMenu>
      ) : (
        headerContent
      )}
    </HeaderCell>
  );
}

/** Estimated height of a single data row (single-line, no wrap). */
const ROW_HEIGHT = 37;

/**
 * Row drag-to-reorder uses verticalListSortingStrategy which requires all
 * items to be in the DOM. Above this threshold rows are virtualized so
 * reordering is disabled — manually sorting hundreds of rows is impractical.
 */
export const VIRTUALIZE_THRESHOLD = 50;

/** The width every column may be resized down to but not below. */
const MIN_COLUMN_WIDTH = 27;

/** The width of a property column with no stored width. */
const DEFAULT_COLUMN_WIDTH = 140;

/** The width of a relation column with no stored width — wider to fit chips. */
const DEFAULT_RELATION_COLUMN_WIDTH = 260;

/** The width of the title column with no stored width. */
const DEFAULT_TITLE_WIDTH = 220;

/** The width of the leading row-grip column. */
const GRIP_COLUMN_WIDTH = 20;

/** The width of the row-grip column on touch screens, where the grip is
 * always shown and must be large enough to grab with a finger. */
const TOUCH_GRIP_COLUMN_WIDTH = 36;

/** The base width of the trailing controls column, which also absorbs any
 * width left over when the columns do not fill the container. */
const CONTROLS_COLUMN_WIDTH = 60;

/** Splices the title cell into a row's property cells at the title's index. */
function cellsWithTitle(
  cells: React.ReactNode[],
  titleIndex: number,
  titleCell: React.ReactNode
): React.ReactNode[] {
  const result = [...cells];
  result.splice(titleIndex, 0, titleCell);
  return result;
}

/** Builds the inline style pinning a column to its stored width, if any. */
function columnWidthStyle(width?: number): React.CSSProperties | undefined {
  return width ? { width, minWidth: width, maxWidth: width } : undefined;
}

/**
 * The title column's header. The title is not a schema property but its
 * column drags and resizes like one, and clicking the header opens the same
 * settings menu as a property column, reduced to rename and sort.
 */
function DatabaseTableTitleHeader({
  databaseId,
  name,
  onRename,
  sort,
  onSetSort,
  isSortable,
  width,
  onResizeDraft,
  onResizeCommit,
  wrap,
  onToggleWrap,
}: {
  databaseId: string;
  name?: string;
  onRename?: (name: string) => void;
  sort?: DataViewSort;
  onSetSort: (propertyId: string, direction: "asc" | "desc" | null) => void;
  isSortable: boolean;
  width?: number;
  onResizeDraft?: (columnId: string, width: number) => void;
  onResizeCommit?: (columnId: string, width: number) => void;
  wrap: boolean;
  onToggleWrap?: (wrap: boolean) => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging,
    index,
    activeIndex,
    overIndex,
  } = useSortable({ id: TITLE_COLUMN_ID, disabled: !isSortable });
  const [isMenuOpen, setMenuOpen] = useColumnMenuState(TITLE_COLUMN_ID);

  const isDropTarget = activeIndex !== -1 && overIndex === index && !isDragging;
  const dropSide = isDropTarget
    ? activeIndex > index
      ? "left"
      : "right"
    : undefined;

  const label = name || t("Title");
  // the menu reads name/type from a property, so the title masquerades as a
  // text property under its sentinel id
  const titleProperty: Property = {
    id: TITLE_COLUMN_ID,
    name: label,
    type: PropertyType.Text,
  };

  const headerContent = (
    <>
      {label}
      {sort?.propertyId === TITLE_COLUMN_ID
        ? sort.direction === "asc"
          ? " ↑"
          : " ↓"
        : ""}
    </>
  );

  return (
    <HeaderCell
      as="th"
      ref={setNodeRef}
      $defaultWidth={width ? undefined : DEFAULT_TITLE_WIDTH}
      $flush={!!onRename}
      $dragging={isDragging}
      $dropSide={dropSide}
      style={columnWidthStyle(width)}
    >
      {isSortable && (
        <ColumnGrip
          {...attributes}
          {...listeners}
          data-column-grip
          $menuOpen={isMenuOpen || isDragging}
          aria-label={t("Reorder column")}
          onClick={(ev: React.MouseEvent) => ev.stopPropagation()}
        />
      )}
      {onResizeDraft && onResizeCommit && (
        <ColumnResizeHandle
          columnId={TITLE_COLUMN_ID}
          onDraft={onResizeDraft}
          onCommit={onResizeCommit}
        />
      )}
      {onRename ? (
        <DatabasePropertyMenu
          databaseId={databaseId}
          property={titleProperty}
          sort={sort}
          onRename={onRename}
          onSetSort={(direction) => onSetSort(TITLE_COLUMN_ID, direction)}
          wrap={wrap}
          onToggleWrap={onToggleWrap}
          open={isMenuOpen}
          onOpenChange={setMenuOpen}
        >
          {headerContent}
        </DatabasePropertyMenu>
      ) : (
        headerContent
      )}
    </HeaderCell>
  );
}

/**
 * The draggable right edge of a header cell. Dragging previews the width on
 * the column and persists it once the pointer is released.
 */
function ColumnResizeHandle({
  columnId,
  onDraft,
  onCommit,
}: {
  columnId: string;
  onDraft: (columnId: string, width: number) => void;
  onCommit: (columnId: string, width: number) => void;
}) {
  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const handle = ev.currentTarget;
    const cell = handle.closest("th");
    if (!cell) {
      return;
    }
    const startX = ev.clientX;
    const startWidth = cell.getBoundingClientRect().width;
    let width = Math.round(startWidth);

    const handleMove = (event: PointerEvent) => {
      width = Math.max(
        MIN_COLUMN_WIDTH,
        Math.round(startWidth + event.clientX - startX)
      );
      onDraft(columnId, width);
    };
    const handleUp = () => {
      handle.removeEventListener("pointermove", handleMove);
      handle.removeEventListener("pointerup", handleUp);
      handle.removeEventListener("pointercancel", handleUp);
      if (width !== Math.round(startWidth)) {
        onCommit(columnId, width);
      }
    };
    handle.setPointerCapture(ev.pointerId);
    handle.addEventListener("pointermove", handleMove);
    handle.addEventListener("pointerup", handleUp);
    handle.addEventListener("pointercancel", handleUp);
  };

  return <ResizeGrip onPointerDown={handlePointerDown} aria-hidden />;
}

/**
 * A single property cell in a table row. Isolated as its own observer so that
 * only the cell whose value changed re-renders, not the whole row.
 */
const TableCell = observer(function TableCell_({
  document,
  property,
  canEditRow,
  wrap,
}: {
  document: Document;
  property: Property;
  canEditRow: boolean;
  wrap: boolean;
}) {
  const handleChange = React.useCallback(
    async (value: Parameters<Document["setProperty"]>[1]) => {
      try {
        await document.setProperty(property.id, value);
      } catch (error) {
        toast.error(errToString(error));
      }
    },
    [document, property.id]
  );

  return (
    <Cell $wrap={wrap}>
      <PropertyValueEditor
        property={property}
        value={document.propertyValue(property.id)}
        onChange={handleChange}
        readOnly={!canEditRow}
        documentId={document.id}
        wrap={wrap}
      />
    </Cell>
  );
});

/**
 * A row's cells, held apart from the row element itself.
 *
 * Every sortable row re-renders each time the dragged row crosses another,
 * because crossing changes the transform each row carries. Only that transform
 * changes, but rendering a row also renders a property editor per column, the
 * title and the row menu — thirty rows of that on each crossing is what made
 * the drag stutter. Splitting them lets the row element take its new transform
 * while the cells, which the drag does not touch, are skipped.
 *
 * Still an observer, so the cells react to their own document as before.
 */
const DatabaseTableRowCells = observer(function DatabaseTableRowCells_({
  document,
  properties,
  titleIndex,
  wrappedColumnIds,
  canEditRow,
  isEditingTitle,
  onTitleDone,
  depth,
  hasSubItems,
  isExpanded,
  onToggleExpand,
  hasControlsColumn,
  onDelete,
  onAddSubItem,
  onPeekOpen,
}: {
  document: Document;
  properties: Property[];
  titleIndex: number;
  wrappedColumnIds: ReadonlySet<string>;
  canEditRow: boolean;
  isEditingTitle: boolean;
  onTitleDone: () => void;
  depth: number;
  hasSubItems: boolean;
  isExpanded: boolean;
  onToggleExpand: (rowId: string) => void;
  hasControlsColumn: boolean;
  onDelete?: (document: Document) => void;
  onAddSubItem?: (parent: Document) => void;
  onPeekOpen?: (documentId: string) => void;
}) {
  const { t } = useTranslation();
  const [isRenaming, setIsRenaming] = React.useState(false);

  const handleTitleDone = React.useCallback(() => {
    setIsRenaming(false);
    onTitleDone();
  }, [onTitleDone]);

  return (
    <>
      {cellsWithTitle(
        properties.map((property) => (
          <TableCell
            key={property.id}
            document={document}
            property={property}
            canEditRow={canEditRow}
            wrap={wrappedColumnIds.has(property.id)}
          />
        )),
        titleIndex,
        <TitleCell
          key={TITLE_COLUMN_ID}
          $wrap={wrappedColumnIds.has(TITLE_COLUMN_ID)}
        >
          <TitleContent style={{ paddingLeft: depth * 20 }}>
            {hasSubItems && (
              <DisclosureButton
                type="button"
                onClick={() => onToggleExpand(document.id)}
                aria-expanded={isExpanded}
                aria-label={isExpanded ? t("Collapse") : t("Expand")}
                $expanded={isExpanded}
              >
                <CollapsedIcon size={18} />
              </DisclosureButton>
            )}
            {isEditingTitle || isRenaming ? (
              <TitleInputPadding>
                <RowTitleInput document={document} onDone={handleTitleDone} />
              </TitleInputPadding>
            ) : (
              <>
                {canEditRow ? (
                  // clicking the title renames the row in place, the way a
                  // cell of any other column is edited; the row's page is
                  // opened by the button beside it
                  <TitleText
                    type="button"
                    onClick={() => setIsRenaming(true)}
                    $wrap={wrappedColumnIds.has(TITLE_COLUMN_ID)}
                  >
                    {document.titleWithDefault}
                  </TitleText>
                ) : (
                  <TitleLink
                    to={document.path}
                    $wrap={wrappedColumnIds.has(TITLE_COLUMN_ID)}
                  >
                    {document.titleWithDefault}
                  </TitleLink>
                )}
                {onPeekOpen ? (
                  <OpenButton
                    type="button"
                    onClick={() => onPeekOpen(document.id)}
                    aria-label={t("Open")}
                  >
                    <OpenIcon size={16} />
                    <OpenLabel>{t("Open")}</OpenLabel>
                  </OpenButton>
                ) : (
                  <OpenLink to={document.path} aria-label={t("Open")}>
                    <OpenIcon size={16} />
                    <OpenLabel>{t("Open")}</OpenLabel>
                  </OpenLink>
                )}
              </>
            )}
          </TitleContent>
        </TitleCell>
      )}
      {hasControlsColumn && (
        <RowControlsCell>
          {onDelete && (
            <DatabaseRowMenu
              document={document}
              onDelete={onDelete}
              onAddSubItem={onAddSubItem}
            />
          )}
        </RowControlsCell>
      )}
    </>
  );
});

const DatabaseTableRow = observer(function DatabaseTableRow_({
  readOnly,
  document,
  properties,
  titleIndex,
  isEditingTitle,
  onTitleDone,
  hasControlsColumn,
  isSortable,
  onDelete,
  depth,
  hasSubItems,
  isExpanded,
  onToggleExpand,
  onAddSubItem,
  wrappedColumnIds,
  onPeekOpen,
}: {
  readOnly: boolean;
  document: Document;
  properties: Property[];
  titleIndex: number;
  isEditingTitle: boolean;
  onTitleDone: () => void;
  hasControlsColumn: boolean;
  isSortable: boolean;
  onDelete?: (document: Document) => void;
  depth: number;
  hasSubItems: boolean;
  isExpanded: boolean;
  onToggleExpand: (rowId: string) => void;
  onAddSubItem?: (parent: Document) => void;
  wrappedColumnIds: ReadonlySet<string>;
  onPeekOpen?: (documentId: string) => void;
}) {
  const { t } = useTranslation();
  const can = usePolicy(document);
  // a row of a protected view is read through, never written through
  const canEditRow = !readOnly && can.update;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: document.id,
    disabled: !isSortable,
    // dnd-kit's layout-change animation measures a row before and after its
    // index changes and corrects the difference with a scale. Wrapped cells
    // make rows genuinely different heights, so that correction is a real
    // scaleY — it stretches the row's text — and each index change costs a
    // forced layout read plus two renders. The strategy's own translate
    // already animates the reorder, so this only drops the correction.
    animateLayoutChanges: () => false,
  });

  // on touch screens the grip is hidden until its cell is tapped, and hides
  // again on the next tap anywhere else
  const gripCellRef = React.useRef<HTMLTableCellElement>(null);
  const [isGripRevealed, setGripRevealed] = React.useState(false);

  React.useEffect(() => {
    if (!isGripRevealed) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!gripCellRef.current?.contains(event.target as Node)) {
        setGripRevealed(false);
      }
    };
    window.document.addEventListener("pointerdown", handlePointerDown);
    return () =>
      window.document.removeEventListener("pointerdown", handlePointerDown);
  }, [isGripRevealed]);

  // the grip is the row's only focusable handle, so it doubles as the row
  // selection that Delete acts on. Keydown is taken on the row rather than the
  // grip so it cannot shadow the drag sensor's own key handling, and the
  // target is checked so Delete stays harmless while a cell is being edited.
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Delete" && event.key !== "Backspace") {
      return;
    }
    if (!onDelete || !can.delete || isDragging) {
      return;
    }
    if (!(event.target as HTMLElement).hasAttribute("data-row-grip")) {
      return;
    }
    event.preventDefault();
    onDelete(document);
  };

  return (
    <Row
      ref={setNodeRef}
      // Translate, not Transform: a row is only ever displaced, never
      // resized, and emitting a scale would deform its content
      style={{ transform: CSS.Translate.toString(transform), transition }}
      $dragging={isDragging}
      $depth={depth}
      onKeyDown={handleKeyDown}
    >
      {isSortable && (
        <GripCell ref={gripCellRef} onClick={() => setGripRevealed(true)}>
          <RowGrip
            {...attributes}
            {...listeners}
            data-row-grip=""
            $revealed={isGripRevealed || isDragging}
            aria-label={t("Reorder row")}
          />
        </GripCell>
      )}
      <DatabaseTableRowCells
        document={document}
        properties={properties}
        titleIndex={titleIndex}
        wrappedColumnIds={wrappedColumnIds}
        canEditRow={canEditRow}
        isEditingTitle={isEditingTitle}
        onTitleDone={onTitleDone}
        depth={depth}
        hasSubItems={hasSubItems}
        isExpanded={isExpanded}
        onToggleExpand={onToggleExpand}
        hasControlsColumn={hasControlsColumn}
        onDelete={onDelete}
        onAddSubItem={onAddSubItem}
        onPeekOpen={onPeekOpen}
      />
    </Row>
  );
});

const ScrollContainer = styled.div`
  overflow-x: auto;
  /* the header cells' absolutely positioned grips otherwise count towards the
     page's scrollable width in Chromium, so on a phone the whole page could
     be swiped sideways past the table */
  contain: paint;
  border-top: 1px solid ${s("divider")};
`;

const Grid = styled.table`
  border-collapse: collapse;
  /* column widths come from the header row alone, so cell content cannot
     stop a column from being resized narrow */
  table-layout: fixed;
  font-size: 14px;
`;

const HeaderCell = styled.th<{
  $defaultWidth?: number;
  $flush?: boolean;
  $dragging?: boolean;
  $dropSide?: "left" | "right";
}>`
  position: relative;
  text-align: left;
  font-weight: 500;
  color: ${s("textSecondary")};
  padding: ${(props) => (props.$flush ? 0 : "8px 10px")};
  border-bottom: 1px solid ${s("divider")};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  width: ${(props) => props.$defaultWidth ?? DEFAULT_COLUMN_WIDTH}px;
  user-select: none;
  opacity: ${(props) => (props.$dragging ? 0.5 : 1)};

  &:not(:last-child) {
    border-right: 1px solid ${s("divider")};
  }

  ${(props) =>
    props.$dropSide &&
    `
    &::after {
      content: "";
      position: absolute;
      top: 0;
      bottom: 0;
      ${props.$dropSide}: 0;
      width: 2px;
      background: ${props.theme.accent};
      pointer-events: none;
      z-index: 1;
    }
  `}
`;

/**
 * The trailing controls column doubles as the table's expansion slack: the
 * table is 100% wide, so whatever width the data columns give up has to land
 * somewhere — here, rather than in a data column the user just narrowed.
 */
const ControlsCell = styled.th`
  border-bottom: 1px solid ${s("divider")};
  padding: 4px 6px;
  min-width: 60px;
  vertical-align: middle;
`;

const GripHeaderCell = styled.th`
  border-bottom: 1px solid ${s("divider")};
  width: ${GRIP_COLUMN_WIDTH}px;
  min-width: ${GRIP_COLUMN_WIDTH}px;
  padding: 0;

  @media (pointer: coarse) {
    width: ${TOUCH_GRIP_COLUMN_WIDTH}px;
    min-width: ${TOUCH_GRIP_COLUMN_WIDTH}px;
  }
`;

const Row = styled.tr<{ $dragging?: boolean; $depth?: number }>`
  background: ${(props) =>
    props.$dragging
      ? props.theme.backgroundSecondary
      : props.$depth
        ? props.theme.sidebarBackground
        : "transparent"};
  position: ${(props) => (props.$dragging ? "relative" : "static")};
  z-index: ${(props) => (props.$dragging ? 1 : "auto")};

  &:not(:last-child) td {
    border-bottom: 1px solid ${s("divider")};
  }
`;

const Cell = styled.td<{ $wrap?: boolean }>`
  padding: 2px 4px;
  overflow: hidden;

  /* wrapping changes how many lines a value takes, nothing else — cells stay
     centred in a row however tall its tallest one has made it */
  vertical-align: middle;
  white-space: ${(props) => (props.$wrap ? "pre-wrap" : "nowrap")};
  overflow-wrap: ${(props) => (props.$wrap ? "anywhere" : "normal")};

  &:not(:last-child) {
    border-right: 1px solid ${s("divider")};
  }
`;

const GripCell = styled.td`
  padding: 0;
  width: ${GRIP_COLUMN_WIDTH}px;
  min-width: ${GRIP_COLUMN_WIDTH}px;
  vertical-align: middle;

  @media (pointer: coarse) {
    width: ${TOUCH_GRIP_COLUMN_WIDTH}px;
    min-width: ${TOUCH_GRIP_COLUMN_WIDTH}px;
  }
`;

/** The trailing cell of a body row, holding that row's overflow menu. */
const RowControlsCell = styled.td`
  padding: 2px 6px;
  min-width: 60px;
  vertical-align: middle;

  /* the menu is chrome rather than data, so it stays out of the way until the
     row is pointed at or the menu itself has focus */
  opacity: 0.3;
  transition: opacity 100ms ease-in-out;

  ${Row}:hover &,
  &:focus-within {
    opacity: 1;
  }
`;

/** The shared look of a drag grip: a rounded bar that appears on hover. */
const grip = css`
  border: 0;
  padding: 0;
  border-radius: 3px;
  background: ${s("divider")};
  opacity: 0;
  transition: opacity 100ms ease-in-out;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }

  &:hover,
  &:focus-visible {
    background: ${s("text")};
    opacity: 1;
  }
`;

const RowGrip = styled.button.attrs({ type: "button" })<{
  $revealed: boolean;
}>`
  ${grip}
  display: block;
  width: 4px;
  height: 16px;
  margin: 0 auto;
  /* a drag, not a scroll of the table, when grabbed with a finger */
  touch-action: none;

  ${Row}:hover & {
    opacity: 1;
  }

  /* on touch screens there is no hover to reveal the grip: it shows once its
     cell is tapped, inside a target large enough for a finger. A tap also
     leaves a sticky :hover behind, which must not reveal it. */
  @media (pointer: coarse) {
    position: relative;
    width: ${TOUCH_GRIP_COLUMN_WIDTH}px;
    height: 36px;

    &,
    &:hover,
    &:focus-visible,
    ${Row}:hover & {
      opacity: ${(props) => (props.$revealed ? 1 : 0)};
    }

    &,
    &:hover,
    &:focus-visible {
      background: transparent;
    }

    &::before {
      content: "";
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 6px;
      height: 22px;
      border-radius: 3px;
      background: ${s("textTertiary")};
    }

    &:active::before {
      background: ${s("accent")};
    }
  }
`;

const ColumnGrip = styled.button.attrs({ type: "button" })<{
  $menuOpen: boolean;
}>`
  ${grip}
  position: absolute;
  top: 2px;
  left: 50%;
  transform: translateX(-50%);
  width: 16px;
  height: 4px;
  z-index: 2;
  /* a drag, not a scroll of the table, when grabbed with a finger */
  touch-action: none;
  opacity: ${(props) => (props.$menuOpen ? 1 : 0)};

  ${HeaderCell}:hover & {
    opacity: 1;
  }

  /* on touch screens there is no hover to reveal the grip, so it shows only
     while the column's menu is open, as a target large enough for a finger */
  @media (pointer: coarse) {
    display: ${(props) => (props.$menuOpen ? "block" : "none")};
    top: 0;
    width: 56px;
    height: 24px;
    opacity: 1;

    &,
    &:hover,
    &:focus-visible {
      background: transparent;
    }

    &::before {
      content: "";
      position: absolute;
      top: 6px;
      left: 50%;
      transform: translateX(-50%);
      width: 36px;
      height: 6px;
      border-radius: 3px;
      background: ${s("accent")};
    }
  }
`;

const TitleCell = styled(Cell)`
  padding: 0;
`;

const TitleContent = styled.div`
  display: flex;
  align-items: center;
`;

const DisclosureButton = styled(NudeButton)<{ $expanded: boolean }>`
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin-left: 4px;
  color: ${s("textSecondary")};

  svg {
    transition: transform 100ms ease;
    transform: rotate(${(props) => (props.$expanded ? "0deg" : "-90deg")});
  }

  &:hover {
    color: ${s("text")};
  }
`;

/** The invisible drag strip along a header cell's right edge for resizing. */
const ResizeGrip = styled.div`
  position: absolute;
  top: 0;
  bottom: 0;
  right: 0;
  width: 5px;
  cursor: col-resize;
  z-index: 2;
  touch-action: none;

  &:hover,
  &:active {
    background: ${s("accent")};
    opacity: 0.5;
  }
`;

const TitleInputPadding = styled.div`
  padding: 6px;
  flex-grow: 1;
`;

/** The shared look of the title, whether it renames in place or links out. */
const titleFace = css<{ $wrap?: boolean }>`
  display: block;
  flex-grow: 1;
  min-width: 0;
  color: ${s("text")};
  font-weight: 500;
  padding: 8px 10px;
  ${(props) =>
    props.$wrap
      ? css`
          overflow-wrap: anywhere;
        `
      : css`
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        `}
`;

const TitleText = styled.button<{ $wrap?: boolean }>`
  ${titleFace}
  border: 0;
  background: none;
  font-size: inherit;
  font-family: inherit;
  text-align: left;
  cursor: text;
  border-radius: 4px;

  &:hover,
  &:focus-visible {
    background: ${s("backgroundSecondary")};
  }
`;

/** Opens the row's own page; the title itself renames instead. */
const OpenLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  margin-right: 6px;
  padding: 2px 6px;
  border-radius: 4px;
  color: ${s("textSecondary")};
  font-size: 11px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: ${s("backgroundSecondary")};

  /* chrome rather than data — out of the way until the row is pointed at */
  opacity: 0;
  transition: opacity 100ms ease-in-out;

  ${Row}:hover &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    color: ${s("text")};
  }
`;

/** Same appearance as OpenLink but triggers the peek panel instead of navigating. */
const OpenButton = styled.button`
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  margin-right: 6px;
  padding: 2px 6px;
  border-radius: 4px;
  color: ${s("textSecondary")};
  font-size: 11px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: ${s("backgroundSecondary")};
  border: none;
  cursor: pointer;

  opacity: 0;
  transition: opacity 100ms ease-in-out;

  ${Row}:hover &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    color: ${s("text")};
  }
`;

/** The word beside the icon, dropped when the column is too narrow for it. */
const OpenLabel = styled.span`
  @media (max-width: 600px) {
    display: none;
  }
`;

const TitleLink = styled(Link)<{ $wrap?: boolean }>`
  ${titleFace}

  &:hover {
    text-decoration: underline;
  }
`;

const EmptyCell = styled.td`
  padding: 32px 24px;
  text-align: center;
`;

const EmptyCellHeading = styled.p`
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 500;
  color: ${s("textSecondary")};
`;

const EmptyCellBody = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${s("textTertiary")};
`;

const NewRowCell = styled.td`
  padding: 2px 4px;
`;

const NewRowButton = styled(NudeButton)`
  display: flex;
  align-items: center;
  gap: 4px;
  color: ${s("textSecondary")};
  font-size: 14px;
  padding: 0 6px;
  justify-content: flex-start;

  &:hover {
    background: ${s("backgroundSecondary")};
    color: ${s("text")};
  }
`;

export default observer(DatabaseTable);
