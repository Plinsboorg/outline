import { observer } from "mobx-react";
import * as React from "react";
import { toast } from "sonner";
import styled from "styled-components";
import { s } from "@shared/styles";
import type { PropertyValue } from "@shared/types";
import { PropertyType, TeamPreference } from "@shared/types";
import { errToString } from "@shared/utils/error";
import type Document from "~/models/Document";
import Text from "~/components/Text";
import useCurrentTeam from "~/hooks/useCurrentTeam";
import usePolicy from "~/hooks/usePolicy";
import useStores from "~/hooks/useStores";
import PropertyValueEditor from "./PropertyValueEditor";

type Props = {
  /** The document whose properties to display and edit. */
  document: Document;
  /** Where the fields are shown: at the top of the row's own page, or in a
   * side panel, which spaces them out as a list of its own. */
  variant?: "page" | "panel";
};

/**
 * A panel of typed property fields shown at the top of a document when it is
 * a row of a database. Edits persist through documents.update.
 */
function DocumentProperties({ document, variant = "page" }: Props) {
  const team = useCurrentTeam();
  const { databases, users } = useStores();
  const can = usePolicy(document);

  const database = document.databaseId
    ? databases.get(document.databaseId)
    : undefined;
  const schema = database?.dataSchema;

  React.useEffect(() => {
    if (document.databaseId && !database) {
      void databases.fetch(document.databaseId).catch(() => {
        // the row's database is inaccessible — the panel stays hidden
      });
    }
  }, [databases, document.databaseId, database]);

  const hasPersonProperty = !!schema?.some(
    (property) => property.type === PropertyType.Person
  );

  React.useEffect(() => {
    if (hasPersonProperty && !users.isLoaded) {
      void users.fetchPage({ limit: 100 });
    }
  }, [hasPersonProperty, users]);

  if (!team.getPreference(TeamPreference.DocumentDatabases)) {
    return null;
  }

  if (!schema || schema.length === 0) {
    return null;
  }

  const handleChange = async (
    propertyId: string,
    value: PropertyValue | null
  ) => {
    try {
      await document.setProperty(propertyId, value);
    } catch (error) {
      toast.error(errToString(error));
    }
  };

  const isPanel = variant === "panel";

  return (
    <Panel $panel={isPanel}>
      {schema.map((property) => (
        <Row key={property.id} $panel={isPanel}>
          <Name type="secondary" ellipsis $panel={isPanel}>
            {property.name}
          </Name>
          <Value>
            <PropertyValueEditor
              property={property}
              value={document.propertyValue(property.id)}
              onChange={(value) => handleChange(property.id, value)}
              readOnly={!can.update}
              documentId={document.id}
              // the row's own page has the space to show values in full, so
              // nothing here is clipped to one line
              wrap
            />
          </Value>
        </Row>
      ))}
    </Panel>
  );
}

const Panel = styled.div<{ $panel: boolean }>`
  ${(props) =>
    props.$panel
      ? ""
      : `
    margin: -16px 0 20px;
    padding-bottom: 12px;
  `}
  border-bottom: ${(props) => (props.$panel ? "0" : "1px solid")};
  border-color: ${s("divider")};
`;

const Row = styled.div<{ $panel: boolean }>`
  display: flex;
  /* values grow downwards when they wrap, so the name stays beside the first
     line of its value rather than floating in the middle of a tall field */
  align-items: flex-start;
  min-height: ${(props) => (props.$panel ? 48 : 32)}px;
  gap: ${(props) => (props.$panel ? 16 : 8)}px;
  padding: ${(props) => (props.$panel ? "8px 0" : "0")};

  & + & {
    border-top: ${(props) => (props.$panel ? "1px solid" : "0")};
    border-color: ${s("divider")};
  }
`;

const Name = styled(Text)<{ $panel: boolean }>`
  flex-shrink: 0;
  width: ${(props) => (props.$panel ? 120 : 140)}px;
  font-size: 14px;
  padding-top: 6px;
`;

const Value = styled.div`
  flex-grow: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  padding: 2px 0;
  overflow-wrap: anywhere;
`;

export default observer(DocumentProperties);
