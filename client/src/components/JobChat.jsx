import React, { useState } from 'react';
import { Send, MessageSquare } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function JobChat({ booking, currentUser, onBookingUpdated }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      const res = await apiRequest(`/api/bookings/${booking._id}/messages`, {
        method: 'POST',
        body: { text },
      });
      setText('');
      onBookingUpdated?.(res.booking);
    } catch {
      // handled silently or via toast
    } finally {
      setSending(false);
    }
  }

  const messages = booking.messages || [];

  return (
    <div className="rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5">
      <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <MessageSquare className="h-3.5 w-3.5 text-pine-600" />
          <span>Live Job Chat (Saved Permanently)</span>
        </div>
        <span className="text-[11px] text-slate-500">{messages.length} messages</span>
      </div>

      <div className="mt-2.5 max-h-40 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            No messages yet. Coordinate doorstep arrival or gate instructions here.
          </p>
        ) : (
          messages.map((m) => {
            const mine = String(m.senderId) === currentUser?._id;
            return (
              <div key={m._id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs ${
                    mine
                      ? 'bg-pine-600 text-white'
                      : 'border border-[#E3E0D8] bg-white text-ink'
                  }`}
                >
                  <p className={`text-[10px] font-bold ${mine ? 'text-pine-100' : 'text-slate-500'}`}>
                    {m.senderName} ({m.senderRole})
                  </p>
                  <p className="mt-0.5">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="mt-2.5 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a real-time message..."
          className="flex-1 rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs focus:border-pine-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center gap-1 rounded-xl bg-ink px-3 py-1.5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
