import { formatDateTime as formatTime } from "@/lib/utils/format";
import { IMAGE_CONTENT_PREFIX } from "@/lib/constants";
import { MessageMedia } from "./message-media";

// Escapa los corchetes de IMAGE_CONTENT_PREFIX para usarlo como regex literal.
const IMAGE_PREFIX_REGEX = new RegExp(
  `^${IMAGE_CONTENT_PREFIX.replace(/[[\]]/g, "\\$&")}\\s?`
);

type Message = {
  id: string;
  direction: string;
  sender: string;
  content: string | null;
  media_url: string | null;
  created_at: string;
};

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
          {message.media_url && <MessageMedia path={message.media_url} />}
          {(() => {
            const text = message.content?.replace(IMAGE_PREFIX_REGEX, "") ?? "";
            return text ? <p className="whitespace-pre-wrap">{text}</p> : null;
          })()}
          <span className="text-right text-[10px] opacity-70">
            {formatTime(message.created_at)}
          </span>
        </div>
      ))}
    </div>
  );
}
