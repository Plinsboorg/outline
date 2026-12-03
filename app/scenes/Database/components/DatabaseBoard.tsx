import type { DragEndEvent } from "@dnd-kit/core";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { observer } from "mobx-react";
import { PlusIcon } from "outline-icons";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import styled from "styled-components";
import { PropertyChip } from "@shared/components/PropertyChip";
import { s } from "@shared/styles";
import PropertyValueLabel from "@shared/editor/components/PropertyValueLabel";
import type { Property, PropertyOption, PropertyValue } from "@shared/types";
import { PropertyType } from "@shared/types";
import { errToString } from "@shared/utils/error";
import {
  groupByProperty,
  groupOptionIdForValue,
} from "@shared/utils/properties";
import { sanitizeImageSrc } from "@shared/utils/urls";
import type Document from "~/models/Document";
import NudeButton from "~/components/NudeButton";
import usePolicy from "~/hooks/usePolicy";
import DatabaseEmptyState from "./DatabaseEmptyState";
import DatabaseRowMenu from "./DatabaseRowMenu";
import RowTitleInput from "./RowTitleInput";

type Props = {
  /**
   * Whether the board is shown without any way to change it, whatever the
   * reader is otherwise allowed to do.
   */
  readOnly?: boolean;
  /** The documents to render as cards, in order. */
  rows: Document[];
  /** The properties to display on cards, in order. */
  properties: Property[];
  /** The groupable property whose options form the board columns. */
  groupByProperty: Property;
  /** Callback to create a new row, optionally preset to a column's option;
   * absent when the user cannot create rows. */
  onNewRow?: (group?: { propertyId: string; value: PropertyValue }) => void;
  /** The id of a freshly created row whose title is being typed inline. */
  newRowId?: string;
  /** Callback when the inline title editing of a new row has finished. */
  onNewRowDone: () => void;
  /** Whether an active filter reduces the row set (affects empty state text). */
  hasFilter?: boolean;
  /** Callback deleting a row; absent when the user may not delete rows. */
  onDeleteRow?: (document: Document) => void;
  /** Callback opening the row peek panel instead of navigating to the row page. */
  onPeekOpen?: (documentId: string) => void;
};

const EMPTY_COLUMN_ID = "__none__";

/**
 * Renders the documents of a database collection as a kanban board grouped
 * by a select or multiSelect property: each option is a column, plus a
 * "No value" column. Dragging a card between columns updates the document's
 * group property value.
 */
function DatabaseBoard({
  readOnly = false,
  rows,
  properties,
  groupByProperty: property,
  hasFilter = false,
  onNewRow,
  newRowId,
  onNewRowDone,
  onDeleteRow,
  onPeekOpen,
}: Props) {
  const { t } = useTranslation();

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 4,
      },
    })
  );

  const groups = groupByProperty(rows, property, (document) =>
    document.propertyValue(property.id)
  );

  const handleDragEnd = React.useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over) {
        return;
      }
      const document = rows.find((row) => row.id === active.id);
      if (!document) {
        return;
      }
      const optionId = over.id === EMPTY_COLUMN_ID ? null : String(over.id);
      let value: PropertyValue = optionId;
      if (property.type === PropertyType.MultiSelect) {
        // moving a card swaps only its group option — the first known option,
        // which determines the column — and keeps the other selected options
        const current = document.propertyValue(property.id);
        const others = (Array.isArray(current) ? current : []).filter(
          (item) =>
            item !== optionId &&
            item !== groupOptionIdForValue(property, current)
        );
        value = optionId === null ? null : [optionId, ...others];
      }
      try {
        await document.setProperty(property.id, value);
      } catch (error) {
        toast.error(errToString(error));
      }
    },
    [rows, property]
  );

  // the columns hold the only way to add a card, so they stay on screen for
  // an empty board whenever rows can be created
  if (rows.length === 0 && !onNewRow) {
    return <DatabaseEmptyState hasFilter={hasFilter} />;
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <Columns>
        {groups.map((group) => (
          <BoardColumn
            key={group.option?.id ?? EMPTY_COLUMN_ID}
            readOnly={readOnly}
            option={group.option}
            documents={group.items}
            properties={properties}
            groupByProperty={property}
            emptyLabel={t("No value")}
            onNewRow={onNewRow}
            newRowId={newRowId}
            onNewRowDone={onNewRowDone}
            onDeleteRow={onDeleteRow}
            onPeekOpen={onPeekOpen}
          />
        ))}
      </Columns>
    </DndContext>
  );
}

const BoardColumn = observer(function BoardColumn_({
  readOnly,
  option,
  documents,
  properties,
  groupByProperty: property,
  emptyLabel,
  onNewRow,
  newRowId,
  onNewRowDone,
  onDeleteRow,
  onPeekOpen,
}: {
  readOnly: boolean;
  option: PropertyOption | null;
  documents: Document[];
  properties: Property[];
  groupByProperty: Property;
  emptyLabel: string;
  onNewRow?: (group?: { propertyId: string; value: PropertyValue }) => void;
  newRowId?: string;
  onNewRowDone: () => void;
  onDeleteRow?: (document: Document) => void;
  onPeekOpen?: (documentId: string) => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: option?.id ?? EMPTY_COLUMN_ID,
  });

  const handleNewRow = React.useCallback(() => {
    if (!onNewRow) {
      return;
    }
    const value: PropertyValue = option
      ? property.type === PropertyType.MultiSelect
        ? [option.id]
        : option.id
      : null;
    onNewRow({ propertyId: property.id, value });
  }, [onNewRow, option, property]);

  return (
    <Column ref={setNodeRef} $isOver={isOver}>
      <ColumnHeader>
        {option ? (
          <Chip $color={option.color}>{option.name}</Chip>
        ) : (
          <EmptyChip>{emptyLabel}</EmptyChip>
        )}
        <Count>{documents.length}</Count>
      </ColumnHeader>
      {documents.map((document) => (
        <BoardCard
          readOnly={readOnly}
          key={document.id}
          document={document}
          properties={properties}
          groupByProperty={property}
          isEditingTitle={document.id === newRowId}
          onTitleDone={onNewRowDone}
          onDelete={onDeleteRow}
          onPeekOpen={onPeekOpen}
        />
      ))}
      {onNewRow && (
        <NewCardButton
          type="button"
          onClick={handleNewRow}
          width="100%"
          height={28}
        >
          <PlusIcon size={16} />
          {t("New row")}
        </NewCardButton>
      )}
    </Column>
  );
});

const BoardCard = observer(function BoardCard_({
  readOnly,
  document,
  properties,
  groupByProperty: property,
  isEditingTitle,
  onTitleDone,
  onDelete,
  onPeekOpen,
}: {
  readOnly: boolean;
  document: Document;
  properties: Property[];
  groupByProperty: Property;
  isEditingTitle: boolean;
  onTitleDone: () => void;
  onDelete?: (document: Document) => void;
  onPeekOpen?: (documentId: string) => void;
}) {
  const can = usePolicy(document);
  // a card of a protected view is read through, never written through
  const canEditRow = !readOnly && can.update;
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: document.id,
      disabled: !canEditRow || isEditingTitle,
    });
  // the first visible image property doubles as the card's cover image
  const coverProperty = properties.find(
    (item) => item.type === PropertyType.Image
  );
  const coverValue = coverProperty
    ? document.propertyValue(coverProperty.id)
    : undefined;
  const coverSrc =
    typeof coverValue === "string" ? sanitizeImageSrc(coverValue) : undefined;
  const cardProperties = properties.filter(
    (item) => item.id !== property.id && item.id !== coverProperty?.id
  );

  return (
    <Card
      ref={setNodeRef}
      $isDragging={isDragging}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
      {...listeners}
      {...attributes}
    >
      {coverSrc && (
        <CardCover src={coverSrc} alt={coverProperty?.name} draggable={false} />
      )}
      {onDelete && (
        // the whole card is the drag handle, so the menu has to keep its own
        // pointer events away from the drag sensor
        <CardMenu onPointerDown={(event) => event.stopPropagation()}>
          <DatabaseRowMenu document={document} onDelete={onDelete} />
        </CardMenu>
      )}
      {isEditingTitle ? (
        <RowTitleInput document={document} onDone={onTitleDone} />
      ) : onPeekOpen ? (
        <CardTitleButton type="button" onClick={() => onPeekOpen(document.id)}>
          {document.titleWithDefault}
        </CardTitleButton>
      ) : (
        <CardTitle to={document.path}>{document.titleWithDefault}</CardTitle>
      )}
      {cardProperties.map((item) => {
        const value = document.propertyValue(item.id);
        if (value === undefined || value === null) {
          return null;
        }
        return (
          <CardValue key={item.id}>
            <PropertyValueLabel property={item} value={value} />
          </CardValue>
        );
      })}
    </Card>
  );
});

const Columns = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  overflow-x: auto;
  padding-bottom: 12px;
`;

const Column = styled.div<{ $isOver: boolean }>`
  flex: 0 0 260px;
  min-height: 120px;
  background: ${(props) =>
    props.$isOver ? props.theme.listItemHoverBackground : "transparent"};
  border: 1px solid ${s("divider")};
  border-radius: 8px;
  padding: 8px;
`;

const ColumnHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
`;

const Chip = styled(PropertyChip)`
  font-weight: 500;
`;

const EmptyChip = styled.span`
  color: ${s("textSecondary")};
  font-size: 13px;
  font-weight: 500;
`;

const Count = styled.span`
  color: ${s("textTertiary")};
  font-size: 13px;
`;

const NewCardButton = styled(NudeButton)`
  display: flex;
  align-items: center;
  gap: 4px;
  color: ${s("textSecondary")};
  font-size: 13px;
  padding: 0 6px;
  justify-content: flex-start;

  &:hover {
    background: ${s("backgroundSecondary")};
    color: ${s("text")};
  }
`;

const Card = styled.div<{ $isDragging: boolean }>`
  background: ${s("background")};
  border: 1px solid ${s("divider")};
  border-radius: 6px;
  padding: 8px 10px;
  margin-bottom: 8px;
  opacity: ${(props) => (props.$isDragging ? 0.6 : 1)};
  position: relative;
  z-index: ${(props) => (props.$isDragging ? 2 : "auto")};
`;

/** The cover image bleeds to the card's edges, above its content. */
const CardCover = styled.img`
  display: block;
  width: calc(100% + 20px);
  height: 96px;
  object-fit: cover;
  margin: -8px -10px 6px;
  border-radius: 5px 5px 0 0;
`;

/** The card's overflow menu, kept out of the way until the card is pointed at. */
const CardMenu = styled.div`
  position: absolute;
  top: 4px;
  right: 4px;
  opacity: 0;
  transition: opacity 100ms ease-in-out;

  ${Card}:hover &,
  &:focus-within {
    opacity: 1;
  }
`;

const CardTitle = styled(Link)`
  display: block;
  color: ${s("text")};
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 4px;

  &:hover {
    text-decoration: underline;
  }
`;

const CardTitleButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  padding: 0;
  color: ${s("text")};
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 4px;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`;

const CardValue = styled.div`
  font-size: 13px;
  color: ${s("textSecondary")};
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export default observer(DatabaseBoard);
