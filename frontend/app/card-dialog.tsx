import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { addCard, deleteCard, editCard, type Card, type Column } from "./board";

export type DialogState =
  | { type: "add"; columnId?: number }
  | { type: "edit"; card: Card; columnId: number }
  | { type: "delete"; card: Card };

type Props = {
  state: DialogState;
  columns: Column[];
  onDone: () => void;
  onClose: () => void;
};

export function CardDialog({ state, columns, onDone, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = state.type === "delete" ? state.card : state.type === "edit" ? state.card : null;
  const [title, setTitle] = useState(card?.title ?? "");
  const [details, setDetails] = useState(card?.details ?? "");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      if (state.type === "add") {
        const data = new FormData(event.currentTarget);
        await addCard(Number(data.get("column")), { title, details });
      } else if (state.type === "edit") {
        await editCard(state.card.id, { title, details });
      } else {
        await deleteCard(state.card.id);
      }
      dialog.current?.close();
      onDone();
    } finally {
      setPending(false);
    }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="dialog-title">
      <form className="flex flex-col gap-5" onSubmit={submit}>
        <div className="flex items-center justify-between">
          <h2 id="dialog-title">
            {state.type === "add" ? "New card" : state.type === "edit" ? "Edit card" : "Delete card?"}
          </h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        {state.type === "delete" ? (
          <p>“{state.card.title}” will be removed from the board. This cannot be undone.</p>
        ) : (
          <>
            <label>
              Title
              <input
                required
                placeholder="Card title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              Details
              <textarea
                rows={3}
                placeholder="Add details (optional)"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
              />
            </label>
            {state.type === "add" && (
              <label>
                Column
                <select name="column" defaultValue={state.columnId}>
                  {columns.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <div className="flex justify-end gap-3">
          <button className="cancel" type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          {state.type === "delete" ? (
            <button className="primary danger" disabled={pending}>
              Delete card
            </button>
          ) : (
            <button className="primary" disabled={!title.trim() || pending}>
              {state.type === "add" ? "Add card" : "Save changes"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
