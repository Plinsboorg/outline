import { DatabaseIcon, DocumentIcon, ShapesIcon } from "outline-icons";
import { cloneDeep } from "es-toolkit/compat";
import { observer } from "mobx-react";
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import Icon from "@shared/components/Icon";
import type { MenuItem } from "@shared/editor/types";
import { TeamPreference } from "@shared/types";
import { ProsemirrorHelper } from "@shared/utils/ProsemirrorHelper";
import { errToString } from "@shared/utils/error";
import { TextHelper } from "@shared/utils/TextHelper";
import useCurrentTeam from "~/hooks/useCurrentTeam";
import useCurrentUser from "~/hooks/useCurrentUser";
import useStores from "~/hooks/useStores";
import getMenuItems from "../menus/block";
import { useEditor } from "./EditorContext";
import type { Props as SuggestionsMenuProps } from "./SuggestionsMenu";
import SuggestionsMenu from "./SuggestionsMenu";
import SuggestionsMenuItem from "./SuggestionsMenuItem";

/**
 * Hook that returns a template menu item with children for inserting template
 * content into the editor, or undefined if no templates are available.
 *
 * @param isActive whether the block menu is open, templates load when it is.
 */
function useTemplateMenuItem(isActive: boolean): MenuItem | undefined {
  const { t } = useTranslation();
  const user = useCurrentUser({ rejectOnEmpty: false });
  const { documents, templates: templatesStore } = useStores();
  const editor = useEditor();
  const documentId = editor.props.id;
  const document = documentId ? documents.get(documentId) : undefined;
  const collectionId = document?.collectionId;

  useEffect(() => {
    if (isActive && user) {
      void templatesStore.fetchAllIfNeeded();
    }
  }, [isActive, user, templatesStore]);

  return useMemo(() => {
    if (!user) {
      return undefined;
    }

    const allTemplates = templatesStore.published.filter(
      (template) => !!template.data
    );
    const hasTemplates = allTemplates.some(
      (template) =>
        template.isWorkspaceTemplate || template.collectionId === collectionId
    );

    if (!hasTemplates) {
      return undefined;
    }

    const toMenuItem = (template: (typeof allTemplates)[0]): MenuItem => ({
      name: "noop",
      title: TextHelper.replaceTemplateVariables(template.displayTitle, user),
      icon: template.icon ? (
        <Icon
          value={template.icon}
          initial={template.initial}
          color={template.color ?? undefined}
        />
      ) : (
        <DocumentIcon />
      ),
      keywords: template.displayTitle,
      onClick: () => {
        const data = cloneDeep(template.data);
        ProsemirrorHelper.replaceTemplateVariables(data, user);
        editor.insertContent(data);
      },
    });

    const children = (): MenuItem[] => {
      const collectionTemplates = allTemplates.filter(
        (template) =>
          !template.isWorkspaceTemplate &&
          template.collectionId === collectionId
      );
      const workspaceTemplates = allTemplates.filter(
        (tmpl) => tmpl.isWorkspaceTemplate
      );

      const items: MenuItem[] = collectionTemplates.map(toMenuItem);

      if (collectionTemplates.length && workspaceTemplates.length) {
        items.push({ name: "separator" });
      }

      if (workspaceTemplates.length) {
        for (const template of workspaceTemplates) {
          items.push(toMenuItem(template));
        }
      }

      return items;
    };

    return {
      name: "noop",
      title: t("Templates"),
      icon: <ShapesIcon />,
      keywords: "template",
      children,
    } satisfies MenuItem;
  }, [user, templatesStore.published, collectionId, editor, t]);
}

/**
 * Hook that returns a database menu item with children for inserting an
 * inline database block. Always includes a "New database" option when the
 * feature is enabled — it creates a database under the current document and
 * embeds it in place — plus a child per existing database.
 *
 * Returns undefined only when the feature is disabled for the team.
 */
function useDatabaseMenuItem(): MenuItem | undefined {
  const { t } = useTranslation();
  const team = useCurrentTeam({ rejectOnEmpty: false });
  const { databases, documents, ui } = useStores();
  const editor = useEditor();
  const documentId = editor.props.id;
  const document = documentId ? documents.get(documentId) : undefined;

  const handleCreateDatabase = useCallback(async () => {
    // the new database lives under the document being edited, so it moves
    // and is shared with it. Drafts cannot have children, and editors outside
    // a document such as a collection overview have none, so those fall back
    // to the root of the collection in view.
    const parentDocumentId =
      document && !document.isDraft ? document.id : undefined;
    const collectionId = parentDocumentId
      ? undefined
      : (document?.collectionId ?? ui.activeCollectionId);

    if (!parentDocumentId && !collectionId) {
      toast.error(t("Publish the document to add a database to it"));
      return;
    }

    try {
      const database = await databases.create({
        collectionId: collectionId ?? undefined,
        parentDocumentId,
        name: t("Untitled database"),
      });
      // embed a view of it where the menu was opened
      editor.commands.database({ databaseId: database.id });
    } catch (err) {
      toast.error(errToString(err));
    }
  }, [databases, document, editor, ui, t]);

  return useMemo(() => {
    if (!team?.getPreference(TeamPreference.DocumentDatabases)) {
      return undefined;
    }

    const available = databases.orderedData;

    return {
      name: "noop",
      title: t("Database"),
      icon: <DatabaseIcon />,
      keywords: "database table rows",
      children: [
        {
          name: "noop",
          title: t("New database"),
          icon: <DatabaseIcon />,
          keywords: "new create database",
          onClick: handleCreateDatabase,
        },
        ...available.map((database) => ({
          name: "database",
          title: database.name,
          icon: <DatabaseIcon />,
          keywords: database.name,
          attrs: { databaseId: database.id },
        })),
      ],
    } satisfies MenuItem;
  }, [team, databases.orderedData, handleCreateDatabase, t]);
}

type Props = Omit<SuggestionsMenuProps, "renderMenuItem" | "items"> &
  Required<Pick<SuggestionsMenuProps, "embeds">>;

function BlockMenu(props: Props) {
  const { t } = useTranslation();
  const { elementRef } = useEditor();
  const templateMenuItem = useTemplateMenuItem(props.isActive);
  const databaseMenuItem = useDatabaseMenuItem();

  const items = useMemo(() => {
    const baseItems = getMenuItems(t, elementRef);
    const extraItems = [templateMenuItem, databaseMenuItem].filter(
      (item): item is MenuItem => item !== undefined
    );

    if (extraItems.length === 0) {
      return baseItems;
    }

    return [...baseItems, { name: "separator" } as MenuItem, ...extraItems];
  }, [t, elementRef, templateMenuItem, databaseMenuItem]);

  const renderMenuItem = useCallback<SuggestionsMenuProps["renderMenuItem"]>(
    (item, _index, options) => (
      <SuggestionsMenuItem
        {...options}
        icon={item.icon}
        title={item.title}
        shortcut={item.shortcut}
        disclosure={options.disclosure}
      />
    ),
    []
  );

  return (
    <SuggestionsMenu
      {...props}
      filterable
      trigger="/"
      renderMenuItem={renderMenuItem}
      items={items}
    />
  );
}

export default observer(BlockMenu);
