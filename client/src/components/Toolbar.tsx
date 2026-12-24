import { useEditorState, type Editor } from "@tiptap/react";

type BlockType = "paragraph" | "h1" | "h2" | "h3";

function Btn(props: { label: string; title: string; active?: boolean; disabled?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={`tb-btn ${props.active ? "is-active" : ""} ${props.className ?? ""}`}
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.active}
      disabled={props.disabled}
      onMouseDown={(e) => e.preventDefault()} // keep the editor selection
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}

export function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      block: (e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "paragraph") as BlockType,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  function setBlock(value: BlockType) {
    if (value === "paragraph") chain().setParagraph().run();
    else chain().setHeading({ level: Number(value[1]) as 1 | 2 | 3 }).run();
  }

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <Btn label="↶" title="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => chain().undo().run()} />
      <Btn label="↷" title="Redo (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={() => chain().redo().run()} />
      <span className="tb-sep" />
      <select
        className="tb-select"
        value={s.block}
        onChange={(e) => setBlock(e.target.value as BlockType)}
        aria-label="Text style"
      >
        <option value="paragraph">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <span className="tb-sep" />
      <Btn label="B" title="Bold (Ctrl+B)" className="tb-bold" active={s.bold} onClick={() => chain().toggleBold().run()} />
      <Btn label="I" title="Italic (Ctrl+I)" className="tb-italic" active={s.italic} onClick={() => chain().toggleItalic().run()} />
      <Btn label="U" title="Underline (Ctrl+U)" className="tb-underline" active={s.underline} onClick={() => chain().toggleUnderline().run()} />
      <Btn label="S" title="Strikethrough" className="tb-strike" active={s.strike} onClick={() => chain().toggleStrike().run()} />
      <span className="tb-sep" />
      <Btn label="• List" title="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
      <Btn label="1. List" title="Numbered list" active={s.ordered} onClick={() => chain().toggleOrderedList().run()} />
      <Btn label="❝" title="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
      <span className="tb-sep" />
      <Btn label="Clear" title="Clear formatting" onClick={() => chain().unsetAllMarks().clearNodes().run()} />
    </div>
  );
}
