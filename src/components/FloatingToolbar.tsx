import type { ReactNode } from "react";
import { indentNotesList } from "@/lib/notesLists";
import { Editor, useEditorState } from "@tiptap/react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Bold,
  Italic,
  IndentIncrease,
  IndentDecrease,
  List,
  ListChecks,
  ListOrdered,
  Strikethrough,
  Underline,
} from "lucide-react";

interface FloatingToolbarProps {
  editor: Editor;
}

interface FormatButtonProps {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function FormatButton({ label, active = false, onClick, children }: FormatButtonProps) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon"
      className="h-9 w-9 sm:h-8 sm:w-8"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

export function FloatingToolbar({ editor }: FloatingToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      taskList: editor.isActive("taskList"),
      fontFamily: editor.getAttributes("textStyle").fontFamily || "default",
      fontSize: editor.getAttributes("textStyle").fontSize || "default",
      lineHeight: editor.getAttributes("textStyle").lineHeight || "default",
      bulletStyle: editor.getAttributes("bulletList").listStyleType || "disc",
      orderedStyle: editor.getAttributes("orderedList").listStyleType || "decimal",
    }),
  });

  const setFontFamily = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "default") chain.unsetFontFamily().run();
    else chain.setFontFamily(value).run();
  };

  const setFontSize = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "default") chain.unsetFontSize().run();
    else chain.setFontSize(value).run();
  };

  const setLineHeight = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "default") chain.unsetLineHeight().run();
    else chain.setLineHeight(value).run();
  };

  const setBulletStyle = (listStyleType: string) => {
    const chain = editor.chain().focus();
    if (!editor.isActive("bulletList")) chain.toggleBulletList();
    chain.updateAttributes("bulletList", { listStyleType }).run();
  };

  const setOrderedStyle = (listStyleType: string) => {
    const chain = editor.chain().focus();
    if (!editor.isActive("orderedList")) chain.toggleOrderedList();
    chain.updateAttributes("orderedList", { listStyleType }).run();
  };

  return (
    <div
      role="toolbar"
      aria-label="Notizen formatieren"
      className="sticky top-0 z-20 flex flex-wrap items-center gap-1 border-b bg-card/95 p-2 backdrop-blur"
    >
      <Select value={state.fontFamily} onValueChange={setFontFamily}>
        <SelectTrigger className="h-9 w-[122px] text-xs sm:h-8" aria-label="Schriftart">
          <SelectValue placeholder="Schriftart" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Standard</SelectItem>
          <SelectItem value="Arial">Arial</SelectItem>
          <SelectItem value="Georgia">Georgia</SelectItem>
          <SelectItem value="Verdana">Verdana</SelectItem>
          <SelectItem value="Courier New">Courier New</SelectItem>
        </SelectContent>
      </Select>

      <Select value={state.fontSize} onValueChange={setFontSize}>
        <SelectTrigger className="h-9 w-[96px] text-xs sm:h-8" aria-label="Schriftgröße">
          <SelectValue placeholder="Größe" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Standard</SelectItem>
          <SelectItem value="12px">12 px</SelectItem>
          <SelectItem value="14px">14 px</SelectItem>
          <SelectItem value="16px">16 px</SelectItem>
          <SelectItem value="20px">20 px</SelectItem>
          <SelectItem value="24px">24 px</SelectItem>
          <SelectItem value="32px">32 px</SelectItem>
        </SelectContent>
      </Select>

      <Select value={state.lineHeight} onValueChange={setLineHeight}>
        <SelectTrigger className="h-9 w-[118px] text-xs sm:h-8" aria-label="Zeilenabstand">
          <SelectValue placeholder="Abstand" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Standardabstand</SelectItem>
          <SelectItem value="1">Zeilenabstand 1</SelectItem>
          <SelectItem value="1.5">Zeilenabstand 1,5</SelectItem>
          <SelectItem value="2">Zeilenabstand 2</SelectItem>
          <SelectItem value="2.5">Zeilenabstand 2,5</SelectItem>
        </SelectContent>
      </Select>

      <div className="mx-1 hidden h-6 w-px bg-border sm:block" />

      <FormatButton
        label="Fett"
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="h-4 w-4" />
      </FormatButton>
      <FormatButton
        label="Kursiv"
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="h-4 w-4" />
      </FormatButton>
      <FormatButton
        label="Unterstreichen"
        active={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline className="h-4 w-4" />
      </FormatButton>
      <FormatButton
        label="Durchstreichen"
        active={state.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className="h-4 w-4" />
      </FormatButton>

      <div className="mx-1 hidden h-6 w-px bg-border sm:block" />

      <FormatButton
        label="Aufzählung"
        active={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="h-4 w-4" />
      </FormatButton>
      <Select value={state.bulletStyle} onValueChange={setBulletStyle}>
        <SelectTrigger className="h-9 w-[112px] text-xs sm:h-8" aria-label="Aufzählungsstil">
          <SelectValue placeholder="Punkte" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="disc">● Gefüllt</SelectItem>
          <SelectItem value="circle">○ Kreise</SelectItem>
          <SelectItem value="square">■ Quadrate</SelectItem>
        </SelectContent>
      </Select>

      <FormatButton
        label="Nummerierte Liste"
        active={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="h-4 w-4" />
      </FormatButton>
      <Select value={state.orderedStyle} onValueChange={setOrderedStyle}>
        <SelectTrigger className="h-9 w-[116px] text-xs sm:h-8" aria-label="Nummerierungsstil">
          <SelectValue placeholder="Nummerierung" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="decimal">1, 2, 3</SelectItem>
          <SelectItem value="lower-alpha">a, b, c</SelectItem>
          <SelectItem value="upper-alpha">A, B, C</SelectItem>
          <SelectItem value="lower-roman">i, ii, iii</SelectItem>
          <SelectItem value="upper-roman">I, II, III</SelectItem>
        </SelectContent>
      </Select>

      <FormatButton
        label="Checkliste"
        active={state.taskList}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ListChecks className="h-4 w-4" />
      </FormatButton>
      <FormatButton label="Einrücken (Tab)" onClick={() => {
        editor.commands.focus();
        indentNotesList(editor, 1);
      }}>
        <IndentIncrease className="h-4 w-4" />
      </FormatButton>
      <FormatButton label="Ausrücken (Umschalt+Tab)" onClick={() => {
        editor.commands.focus();
        indentNotesList(editor, -1);
      }}>
        <IndentDecrease className="h-4 w-4" />
      </FormatButton>
    </div>
  );
}
