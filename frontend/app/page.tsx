"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEndEvent, DragOverEvent } from "@dnd-kit/react";
import {
  DragDropProvider,
  KeyboardSensor,
  PointerSensor,
  useDragOperation,
  useDroppable,
} from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { move } from "@dnd-kit/helpers";
import {
  Circle,
  CircleCheck,
  CircleDashed,
  CircleFadingArrowUp,
  Columns3,
  Eye,
  GripVertical,
  Layers,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { getMe, logout, type User } from "./api";
import { getBoard, laneClass, moveCard, renameColumn, type Card, type Column } from "./board";
import { CardDialog, type DialogState } from "./card-dialog";
import { ChatSidebar } from "./chat";
import { Login } from "./login";

const icons = [CircleDashed, Circle, CircleFadingArrowUp, Eye, CircleCheck];

const cardKey = (id: number) => `card-${id}`;

function moveCards(columns: Column[], event: DragOverEvent | DragEndEvent): Column[] {
  const { source, target } = event.operation;
  if (!source || !target || ("canceled" in event && event.canceled)) return columns;
  const sourceId = String(source.id);
  const targetId = String(target.id);
  const cardId = Number(sourceId.replace("card-", ""));
  const sourceColumn = columns.find((column) => column.cards.some((card) => card.id === cardId));
  if (!sourceColumn) return columns;

  // Dropping on a column (not on a card): same column is a no-op, other columns append.
  const targetColumn = columns.find((column) => String(column.id) === targetId);
  if (targetColumn) {
    if (targetColumn.id === sourceColumn.id) return columns;
    const card = sourceColumn.cards.find((item) => item.id === cardId)!;
    return columns.map((column) => {
      if (column.id === sourceColumn.id) {
        return { ...column, cards: column.cards.filter((item) => item.id !== cardId) };
      }
      if (column.id === targetColumn.id) {
        return { ...column, cards: [...column.cards, card] };
      }
      return column;
    });
  }

  const items = Object.fromEntries(
    columns.map((column) => [String(column.id), column.cards.map((card) => cardKey(card.id))]),
  );
  const next = move(items, event);
  if (next === items) return columns;
  const cards = new Map(columns.flatMap((column) => column.cards).map((card) => [cardKey(card.id), card]));
  return columns.map((column) => ({
    ...column,
    cards: next[String(column.id)].map((id) => cards.get(String(id))!),
  }));
}

// Each horizontal arrow press moves exactly one column, including the gap.
const sensors = [
  PointerSensor,
  KeyboardSensor.configure({
    offset: {
      get x() {
        const [first, second] = document.querySelectorAll<HTMLElement>(".lane");
        return second.offsetLeft - first.offsetLeft;
      },
      y: 0,
    },
  }),
];

function ColumnTitle({
  column,
  onRename,
}: {
  column: Column;
  onRename: (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  if (!editing) {
    return (
      <button
        ref={button}
        type="button"
        className="column-title flex min-w-0 flex-1 items-center gap-2"
        aria-label={`Rename ${column.name}`}
        onClick={() => setEditing(true)}
      >
        <span className="truncate">{column.name}</span>
        <span className="count">{column.cards.length}</span>
        <Pencil className="ml-auto shrink-0" size={15} />
      </button>
    );
  }

  return (
    <input
      autoFocus
      className="rename min-w-0 flex-1"
      aria-label="Column name"
      defaultValue={column.name}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => {
        const name = event.target.value.trim();
        if (name && name !== column.name) onRename(name);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.value = column.name;
        if (event.key === "Enter" || event.key === "Escape") {
          event.currentTarget.blur();
          requestAnimationFrame(() => button.current?.focus());
        }
      }}
    />
  );
}

function TaskCard({
  card,
  index,
  columnId,
  onEdit,
  onDelete,
}: {
  card: Card;
  index: number;
  columnId: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { ref, isDragging } = useSortable({
    id: cardKey(card.id),
    index,
    group: String(columnId),
    type: "card",
  });

  return (
    <article
      ref={ref}
      className="task relative"
      data-dragging={isDragging}
      aria-label={card.title}
      tabIndex={0}
    >
      <GripVertical className="grip" size={17} aria-hidden />
      <h3>{card.title}</h3>
      {card.details && <p>{card.details}</p>}
      <button
        className="edit icon-button"
        type="button"
        aria-label={`Edit ${card.title}`}
        onClick={onEdit}
      >
        <Pencil size={15} />
      </button>
      <button
        className="delete icon-button"
        type="button"
        aria-label={`Delete ${card.title}`}
        onClick={onDelete}
      >
        <Trash2 size={15} />
      </button>
    </article>
  );
}

type BoardColumnProps = {
  column: Column;
  index: number;
  onRename: (name: string) => void;
  openDialog: (dialog: DialogState) => void;
};

function BoardColumn({ column, index, onRename, openDialog }: BoardColumnProps) {
  const { ref, isDropTarget } = useDroppable({
    id: String(column.id),
    accept: "card",
    collisionPriority: 1,
  });
  const { target } = useDragOperation();
  const targetId = String(target?.id ?? "");
  const targetInColumn =
    targetId === String(column.id) ||
    column.cards.some((card) => cardKey(card.id) === targetId);
  const Icon = icons[index];
  return (
    <section
      ref={ref}
      aria-label={column.name}
      className={`lane ${laneClass(index)}`}
      data-target={isDropTarget || targetInColumn}
    >
      <h2 className="flex items-center gap-2.5">
        <Icon className="status shrink-0" size={19} strokeWidth={2.4} />
        <ColumnTitle column={column} onRename={onRename} />
      </h2>
      <div className="flex flex-col gap-3">
        {column.cards.map((card, cardIndex) => (
          <TaskCard
            key={card.id}
            card={card}
            index={cardIndex}
            columnId={column.id}
            onEdit={() => openDialog({ type: "edit", card, columnId: column.id })}
            onDelete={() => openDialog({ type: "delete", card })}
          />
        ))}
        <button
          type="button"
          className="add flex items-center justify-center gap-1.5"
          aria-label={`Add card to ${column.name}`}
          onClick={() => openDialog({ type: "add", columnId: column.id })}
        >
          <Plus size={17} /> Add card
        </button>
      </div>
    </section>
  );
}

export default function Home() {
  const [columns, setColumns] = useState<Column[] | null>(null);
  const startColumns = useRef<Column[] | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [user, setUser] = useState<User | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    setColumns(await getBoard());
  }, []);

  useEffect(() => {
    getMe().then(setUser);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) refresh();
  }, [user, refresh]);

  if (user === undefined) return null;
  if (user === null) return <Login onLogin={setUser} />;
  if (!columns) return null;

  const count = columns.reduce((total, column) => total + column.cards.length, 0);

  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="brand flex items-center gap-2.5">Kanban</div>
          <div className="flex items-center gap-3">
            <button
              className="cancel"
              onClick={async () => {
                await logout();
                setUser(null);
                setColumns(null);
              }}
            >
              Sign out
            </button>
            <button className="cancel" onClick={() => setChatOpen(true)}>
              <MessageSquare size={17} /> AI Assistant
            </button>
            <button className="primary" onClick={() => setDialog({ type: "add" })}>
              <Plus size={19} /> New card
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="banner flex flex-col justify-center">
          <h1>Product Launch</h1>
          <div className="summary flex items-center">
            <Columns3 size={16} /> {columns.length} columns
            <span aria-hidden />
            <Layers size={17} /> {count} {count === 1 ? "card" : "cards"}
          </div>
        </div>
        <DragDropProvider
          sensors={sensors}
          onDragStart={() => {
            startColumns.current = columns;
          }}
          onDragOver={(event) => {
            setColumns((current) => (current ? moveCards(current, event) : current));
          }}
          onDragEnd={(event) => {
            const previous = startColumns.current;
            startColumns.current = null;
            if (event.canceled) {
              setColumns(previous);
              return;
            }
            const { source, target } = event.operation;
            if (!source || !target || !previous) return;
            const next = moveCards(previous, event);
            setColumns(next);
            if (next === previous) return;
            const cardId = Number(String(source.id).replace("card-", ""));
            const column = next.find((item) =>
              item.cards.some((card) => card.id === cardId),
            )!;
            const position = column.cards.findIndex((card) => card.id === cardId);
            moveCard(cardId, column.id, position).then(refresh);
          }}
        >
          <div className="board grid grid-cols-5">
            {columns.map((column, index) => (
              <BoardColumn
                key={column.id}
                column={column}
                index={index}
                onRename={async (name) => {
                  await renameColumn(column.id, name);
                  await refresh();
                }}
                openDialog={setDialog}
              />
            ))}
          </div>
        </DragDropProvider>
      </main>
      {dialog && (
        <CardDialog
          state={dialog}
          columns={columns}
          onDone={refresh}
          onClose={() => setDialog(null)}
        />
      )}
      {chatOpen && (
        <ChatSidebar
          columns={columns}
          onClose={() => setChatOpen(false)}
          onBoardChanged={refresh}
        />
      )}
    </>
  );
}
