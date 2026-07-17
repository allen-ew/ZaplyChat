type Message = {
  id: string;
  direction: string;
  sender: string;
  content: string | null;
  created_at: string;
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function bubbleClasses(message: Message): string {
  if (message.direction === "inbound") {
    return "self-start bg-slate-100 text-slate-900";
  }
  if (message.sender === "human") {
    return "self-end bg-emerald-600 text-white";
  }
  return "self-end bg-sky-600 text-white";
}

export function MessageList({ messages }: { messages: Message[] }) {
  if (messages.length === 0) {
    return <p className="text-sm text-slate-500">Todavía no hay mensajes.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {messages.map((message) => (
        <div
          key={message.id}
          className={`flex max-w-[75%] flex-col gap-1 rounded-xl px-3 py-2 text-sm ${bubbleClasses(message)}`}
        >
          {message.direction === "outbound" && message.sender === "human" && (
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-100">
              Staff
            </span>
          )}
          <p className="whitespace-pre-wrap">{message.content}</p>
          <span className="text-right text-[10px] opacity-70">
            {formatTime(message.created_at)}
          </span>
        </div>
      ))}
    </div>
  );
}
