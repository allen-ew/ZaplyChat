import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ClarificationPanel from "./_components/clarification-panel";
import { MessageList } from "./_components/message-list";
import { MessagesRealtime } from "./_components/messages-realtime";
import { BotToggle } from "./_components/bot-toggle";
import { ManualMessageInput } from "./_components/manual-message-input";
import { getPageClarification } from "@/lib/repositories/clarifications.repository";
import { getAgentConfigTimeout } from "@/lib/repositories/agent-config.repository";
import {
  getConversationDetail,
} from "@/lib/repositories/conversations.repository";
import { getConversationMessages } from "@/lib/repositories/messages.repository";
import { log } from "@/lib/logger";
import type { ClarificationStatus } from "@/lib/types/clarification";

type Props = { params: Promise<{ id: string }> };

export default async function ConversacionDetallePage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();

  const [clarificationResult, agentConfigResult, conversationResult, messagesResult] =
    await Promise.all([
      getPageClarification(supabase, id),
      getAgentConfigTimeout(supabase),
      getConversationDetail(supabase, id),
      getConversationMessages(supabase, id),
    ]);

  const clarification = clarificationResult.data;
  const timeoutMinutes = agentConfigResult.data?.clarification_timeout_minutes ?? 3;

  if (conversationResult.error) {
    log("conversation_detail_fetch_error", {
      conversation_id: id,
      message: conversationResult.error.message,
    });
  }

  if (messagesResult.error) {
    log("conversation_messages_fetch_error", {
      conversation_id: id,
      message: messagesResult.error.message,
    });
  }

  const conversation = conversationResult.data;
  // Sin tipos generados de Supabase, el embed de una FK to-one se tipa como
  // array aunque en runtime sea un solo objeto — se toma el primero.
  const contact = Array.isArray(conversation?.contacts)
    ? conversation.contacts[0]
    : conversation?.contacts;
  const botActive = conversation?.bot_active ?? true;
  const messages = messagesResult.data ?? [];

  return (
    <div className="space-y-6">
      <MessagesRealtime conversationId={id} />

      <div className="flex items-center justify-between gap-4">
        <div>
          <Link
            href="/conversaciones"
            className="mb-1 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
          >
            ← Volver
          </Link>
          <h1 className="text-2xl font-semibold text-slate-900">
            {contact?.full_name || contact?.wa_phone || "Conversación"}
          </h1>
          {contact?.full_name && (
            <p className="mt-1 text-sm text-slate-500">{contact.wa_phone}</p>
          )}
        </div>

        <BotToggle conversationId={id} initialActive={botActive} />
      </div>

      {clarification && (
        <ClarificationPanel
          clarificationId={clarification.id}
          conversationId={id}
          productQuery={clarification.product_query}
          createdAt={clarification.created_at}
          timeoutMinutes={timeoutMinutes}
          status={clarification.status as ClarificationStatus}
        />
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <MessageList messages={messages} />
      </div>

      <ManualMessageInput conversationId={id} botActive={botActive} />
    </div>
  );
}
