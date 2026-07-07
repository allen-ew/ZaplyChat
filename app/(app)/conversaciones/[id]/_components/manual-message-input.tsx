"use client";

import { useActionState, useEffect, useState } from "react";
import {
  sendManualMessage,
  type SendManualMessageState,
} from "../../actions";

type Props = {
  conversationId: string;
  botActive: boolean;
};

async function sendAction(
  _prevState: SendManualMessageState,
  formData: FormData
): Promise<SendManualMessageState> {
  const conversationId = formData.get("conversation_id") as string;
  const content = formData.get("content") as string;
  return sendManualMessage(conversationId, content);
}

export function ManualMessageInput({ conversationId, botActive }: Props) {
  const [state, formAction, pending] = useActionState(sendAction, {});
  const [content, setContent] = useState("");

  useEffect(() => {
    if (state?.success) {
      setContent("");
    }
  }, [state]);

  if (botActive) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-sm text-slate-500">
          Desactivá el bot para escribir manualmente.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="conversation_id" value={conversationId} />
      <textarea
        name="content"
        required
        rows={2}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
        placeholder="Escribí un mensaje para el cliente..."
      />

      {state?.error && (
        <p className="text-sm text-red-600" role="alert">
          {state.error}
        </p>
      )}

      {state?.success && (
        <p className="text-sm text-emerald-700" role="status">
          Mensaje enviado.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-emerald-700 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
      >
        {pending ? "Enviando..." : "Enviar"}
      </button>
    </form>
  );
}
