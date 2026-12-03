import { observer } from "mobx-react";
import { CloseIcon } from "outline-icons";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import styled from "styled-components";
import breakpoint from "styled-components-breakpoint";
import { depths, s } from "@shared/styles";
import type Document from "~/models/Document";
import DocumentProperties from "~/components/DocumentProperties";
import NudeButton from "~/components/NudeButton";
import { Portal } from "~/components/Portal";
import { fadeInAndSlideLeft } from "~/styles/animations";

interface Props {
  /** The row document to display in the panel. */
  document: Document;
  /** Callback to close the panel. */
  onClose: () => void;
}

/**
 * A slide-in panel on the right side of the database view that shows a row's
 * title and properties without navigating away from the database. Closes on
 * Escape or when the backdrop is clicked.
 */
function RowPeekPanel({ document, onClose }: Props) {
  const { t } = useTranslation();

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <Portal>
      <Backdrop onClick={onClose}>
        <Panel onClick={(e) => e.stopPropagation()}>
          <Header>
            <Title>{document.titleWithDefault}</Title>
            <Actions>
              <OpenFullPage to={document.path}>
                {t("Open full page")} →
              </OpenFullPage>
              <CloseButton onClick={onClose} aria-label={t("Close")} size={36}>
                <CloseIcon size={24} />
              </CloseButton>
            </Actions>
          </Header>
          <Body>
            <DocumentProperties document={document} variant="panel" />
          </Body>
        </Panel>
      </Backdrop>
    </Portal>
  );
}

// above the app header and sidebars, which would otherwise cover the
// panel's own header on small screens
const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: ${depths.overlay};
  background: rgba(0, 0, 0, 0.4);

  ${breakpoint("tablet")`
    background: transparent;
  `};
`;

// a full-screen sheet on phones, a side panel from tablet width up
const Panel = styled.div`
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
  background: ${s("background")};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: ${fadeInAndSlideLeft} 150ms ease-out;

  ${breakpoint("tablet")`
    left: auto;
    width: 380px;
    max-width: 90vw;
    border-left: 1px solid ${s("divider")};
    box-shadow: -4px 0 24px rgba(0, 0, 0, 0.08);
  `};
`;

const CloseButton = styled(NudeButton)`
  flex-shrink: 0;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 12px 12px 20px;
  min-height: 60px;
  border-bottom: 1px solid ${s("divider")};
  flex-shrink: 0;
`;

const Title = styled.h2`
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: ${s("text")};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`;

const OpenFullPage = styled(Link)`
  font-size: 13px;
  color: ${s("textSecondary")};
  white-space: nowrap;

  &:hover {
    color: ${s("text")};
    text-decoration: underline;
  }
`;

const Body = styled.div`
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 8px 20px 24px;
`;

export default observer(RowPeekPanel);
