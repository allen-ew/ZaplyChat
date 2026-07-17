"use client";

import { useActionState } from "react";
import { ChatCircleDots } from "@phosphor-icons/react";
import {
  respondClarification,
  type RespondClarificationState,
} from "../../actions";

type Props = {
  clarificationId: string;
  productQuery: string;
  createdAt: string;
  timeoutMinutes: number;
};

async function respondAction(
  _prevState: RespondClarificationState,
  formData: FormData
): Promise<RespondClarificationState> {
  const clarificationId = formData.get("clarification_id") as string;
  const humanResponse = formData.get("human_response") as string;
  return respondClarification(clarificationId, humanResponse);
}

function minutesSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
}

export default function ClarificationPanel({
  clarificationId,
  productQuery,
  createdAt,
  timeoutMinutes,
}: Props) {
  const [state, formAction, pending] = useActionState(respondAction, {});
  const elapsed = minutesSince(createdAt);
  const isOverdue = elapsed >= timeoutMinutes;

  if (state?.success) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <p className="text-sm text-emerald-700" role="status">
          Respuesta enviada al cliente.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-center gap-2 text-amber-800">
        <ChatCircleDots className="size-5" />
        <p className="text-sm font-medium">El agente necesita tu ayuda</p>
      </div>

      <p className="text-sm text-slate-700">{productQuery}</p>

      <p className={`text-xs ${isOverdue ? "text-red-600" : "text-slate-500"}`}>
        {isOverdue
          ? `Esperando hace ${elapsed} min (venció el timeout de ${timeoutMinutes} min)`
          : `Esperando hace ${elapsed} min`}
      </p>

      <form action={formAction} className="space-y-2">
        <input type="hidden" name="clarification_id" value={clarificationId} />
        <textarea
          name="human_response"
          required
          rows={3}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
          placeholder="Ej: sí, tenemos 8 unidades disponibles"
        />

        {state?.error && (
          <p className="text-sm text-red-600" role="alert">
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-slate-900 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
        >
          {pending ? "Enviando..." : "Responder"}
        </button>
      </form>
    </div>
  );
}
