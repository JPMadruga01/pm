"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, MessageSquare, Send, X, XCircle } from "lucide-react";
import type { Column } from "./board";

export type ChatOperation =
  | { op: "rename_column"; column_id: number; name: string }
  | { op: "add_card"; column_id: number; title: string; details?: string }
  | { op: "edit_card"; card_id: number; title?: string; details?: string }
  | { op: "delete_card"; card_id: number }
  | { op: "move_card"; card_id: number; column_id: number; position: number };

export type ChatStatus = "pending" | "applied" | "rejected";

export type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  operations: ChatOperation[] | null;
  status: ChatStatus | null;
  created_at: string;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${url} failed: ${res.status}`);
  return res.json();
}

export const getChatHistory = () => request<ChatMessage[]>("/api/chat");

export const sendChatMessage = (message: string) =>
  request<ChatMessage>("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });

export const applyProposal = (id: number) =>
  request<{ columns: Column[] }>(`/api/chat/proposals/${id}/apply`, { method: "POST" });

export const rejectProposal = (id: number) =>
  request<ChatMessage>(`/api/chat/proposals/${id}/reject`, { method: "POST" });

function cardName(columns: Column[], cardId: number): string {
  for (const column of columns) {
    const card = column.cards.find((item) => item.id === cardId);
    if (card) return `"${card.title}"`;
  }
  return `card #${cardId}`;
}

function columnName(columns: Column[], columnId: number): string {
  return columns.find((column) => column.id === columnId)?.name ?? `column #${columnId}`;
}

export function describeOperation(operation: ChatOperation, columns: Column[]): string {
  switch (operation.op) {
    case "rename_column":
      return `Rename ${columnName(columns, operation.column_id)} to ${operation.name}`;
    case "add_card":
      return `Add "${operation.title}" to ${columnName(columns, operation.column_id)}`;
    case "edit_card":
      return `Edit ${cardName(columns, operation.card_id)}${
        operation.title ? ` to "${operation.title}"` : ""
      }`;
    case "delete_card":
      return `Delete ${cardName(columns, operation.card_id)}`;
    case "move_card":
      return `Move ${cardName(columns, operation.card_id)} to ${columnName(
        columns,
        operation.column_id,
      )} at position ${operation.position + 1}`;
  }
}

type ChatSidebarProps = {
  columns: Column[];
  onClose: () => void;
  onBoardChanged: () => void | Promise<void>;
};

export function ChatSidebar({ columns, onClose, onBoardChanged }: ChatSidebarProps) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setMessages(await getChatHistory());
  }, []);

  useEffect(() => {
    getChatHistory()
      .then(setMessages)
      .catch(() => setError("Could not load chat history"));
  }, []);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    setError(null);
    setLoading(true);
    setPendingText(text);
    try {
      await sendChatMessage(text);
      await load();
    } catch {
      setError("The assistant could not respond. Try again.");
      await load().catch(() => undefined);
    } finally {
      setPendingText(null);
      setLoading(false);
    }
  };

  const resolve = async (id: number, action: "apply" | "reject") => {
    setBusyId(id);
    setError(null);
    try {
      if (action === "apply") {
        await applyProposal(id);
        await onBoardChanged();
      } else {
        await rejectProposal(id);
      }
      await load();
    } catch {
      setError(
        action === "apply"
          ? "Could not apply this proposal."
          : "Could not reject this proposal.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const visible = messages ?? [];

  return (
    <aside className="chat-sidebar" aria-label="AI Assistant">
      <div className="chat-head">
        <h2 className="flex items-center gap-2">
          <MessageSquare size={18} /> AI Assistant
        </h2>
        <button className="icon-button" type="button" aria-label="Close chat" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="chat-messages" aria-live="polite">
        {messages === null && !error && <p className="chat-hint">Loading chat...</p>}
        {messages !== null && visible.length === 0 && (
          <p className="chat-hint">Ask the assistant to add, edit, move or delete cards.</p>
        )}
        {visible.map((message) => (
          <div
            key={message.id}
            role="group"
            className={`chat-message ${message.role}`}
            aria-label={message.role === "user" ? "Your message" : "Assistant message"}
          >
            <p>{message.content}</p>
            {message.operations && message.operations.length > 0 && (
              <div className="chat-proposal">
                <span className="chat-proposal-title">Proposed changes</span>
                <ul>
                  {message.operations.map((operation, index) => (
                    <li key={index}>{describeOperation(operation, columns)}</li>
                  ))}
                </ul>
                {message.status === "pending" ? (
                  <div className="chat-actions">
                    <button
                      className="primary"
                      type="button"
                      disabled={busyId === message.id}
                      onClick={() => resolve(message.id, "apply")}
                    >
                      <Check size={16} /> Apply changes
                    </button>
                    <button
                      className="cancel"
                      type="button"
                      disabled={busyId === message.id}
                      onClick={() => resolve(message.id, "reject")}
                    >
                      <XCircle size={16} /> Reject
                    </button>
                  </div>
                ) : (
                  <span className={`chat-status ${message.status}`}>
                    {message.status === "applied" ? "Applied" : "Rejected"}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
        {pendingText && (
          <div role="group" className="chat-message user" aria-label="Your message">
            <p>{pendingText}</p>
          </div>
        )}
        {loading && <p className="chat-hint">Thinking...</p>}
      </div>
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          aria-label="Chat message"
          placeholder="Ask the assistant..."
          rows={2}
          value={input}
          disabled={loading}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <button
          className="primary"
          type="submit"
          aria-label="Send message"
          disabled={loading || !input.trim()}
        >
          <Send size={17} />
        </button>
      </form>
    </aside>
  );
}
