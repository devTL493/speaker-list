import { Extension, type Editor } from "@tiptap/core";

export const listIndentAttribute = {
  default: 0,
  parseHTML: (element: HTMLElement) => Number(element.getAttribute("data-indent")) || 0,
  renderHTML: (attributes: { indent?: number }) => attributes.indent
    ? { "data-indent": attributes.indent, style: `margin-left: ${attributes.indent * 1.5}em` }
    : {},
};

export function indentNotesList(editor: Editor, direction: 1 | -1): boolean {
  const list = ["taskList", "bulletList", "orderedList"].find(name => editor.isActive(name));
  if (!list) return false;
  const current = Number(editor.getAttributes(list).indent) || 0;
  if (direction === -1 && current > 0) {
    return editor.commands.updateAttributes(list, { indent: current - 1 });
  }
  const item = list === "taskList" ? "taskItem" : "listItem";
  const nested = direction === 1
    ? editor.commands.sinkListItem(item)
    : editor.commands.liftListItem(item);
  if (nested) return true;
  return editor.commands.updateAttributes(list, { indent: Math.max(0, current + direction) });
}

export const NotesListKeyboard = Extension.create({
  name: "notesListKeyboard",
  priority: 1100,
  addKeyboardShortcuts() {
    return {
      Tab: () => indentNotesList(this.editor, 1),
      "Shift-Tab": () => indentNotesList(this.editor, -1),
    };
  },
});