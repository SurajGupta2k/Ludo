import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../lib/types';

export const QUICK_PHRASES = ['Good luck!', 'Nice move!', 'Oops!', 'Well played!', 'Hurry up 😄'];
export const EMOTES = ['😀', '😂', '😮', '🔥', '👏', '🎲'];

/** Matches CHAT_MAX_LENGTH in apps/server/src/server.ts. */
export const CHAT_MAX_LENGTH = 80;

interface Props {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

export default function ChatPanel({ messages, onSend, disabled }: Props) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const sendDraft = () => {
    const text = draft.trim().slice(0, CHAT_MAX_LENGTH);
    if (!text || disabled) return;
    onSend(text);
    setDraft('');
  };

  return (
    <div className="chat-panel card">
      <h3>Table talk</h3>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && <p className="muted chat-empty">Say hello to the table.</p>}
        {messages.map((m, i) => (
          <p key={`${m.at}-${i}`} className="chat-msg">
            <strong>{m.name}</strong>
            <span>{m.text}</span>
          </p>
        ))}
      </div>
      <div className="chat-quick">
        {QUICK_PHRASES.map((p) => (
          <button key={p} type="button" className="btn btn-chip" disabled={disabled} onClick={() => onSend(p)}>
            {p}
          </button>
        ))}
        {EMOTES.map((e) => (
          <button key={e} type="button" className="btn btn-chip btn-emote" disabled={disabled} aria-label={`Send ${e}`} onClick={() => onSend(e)}>
            {e}
          </button>
        ))}
      </div>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); sendDraft(); }}>
        <label className="sr-only" htmlFor="chat-input">Type a message</label>
        <input
          id="chat-input"
          className="chat-input"
          type="text"
          value={draft}
          maxLength={CHAT_MAX_LENGTH}
          disabled={disabled}
          placeholder={disabled ? 'Reconnecting…' : 'Type a message…'}
          autoComplete="off"
          enterKeyHint="send"
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-chat-send"
          disabled={disabled || draft.trim().length === 0}>
          Send
        </button>
      </form>
      {draft.length >= CHAT_MAX_LENGTH - 15 && (
        <span className="chat-count" aria-live="polite">{draft.length}/{CHAT_MAX_LENGTH}</span>
      )}
    </div>
  );
}
