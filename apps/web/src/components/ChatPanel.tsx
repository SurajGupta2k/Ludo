import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../lib/types';

export const QUICK_PHRASES = ['Good luck!', 'Nice move!', 'Oops!', 'Well played!', 'Hurry up 😄'];
export const EMOTES = ['😀', '😂', '😮', '🔥', '👏', '🎲'];

interface Props {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

export default function ChatPanel({ messages, onSend, disabled }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  return (
    <div className="chat-panel card">
      <h3>Chat</h3>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && <p className="muted">Say hello 👋</p>}
        {messages.map((m, i) => (
          <p key={`${m.at}-${i}`} className="chat-msg">
            <strong>{m.name}:</strong> {m.text}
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
          <button key={e} type="button" className="btn btn-chip" disabled={disabled} aria-label={`Send ${e}`} onClick={() => onSend(e)}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
