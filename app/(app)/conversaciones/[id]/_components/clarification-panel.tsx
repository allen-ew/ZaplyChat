"use client";

import { useActionState } from "react";
import { ChatCircleDots } from "@phosphor-icons/react";
import {
  dismissClarification,
  respondClarification,
  type DismissClarificationState,
  type RespondClarificationState,
} from "../../actions";
import type { ClarificationStatus } from "@/lib/types/clarification";
import AlertBanner from "../../../_components/alert-banner";

type Props = {
  clarificationId: string;
  conversationId: string;
  productQuery: string;
  createdAt: string;
  timeoutMinutes: number;
  status: ClarificationStatus;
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
  conversationId,
  productQuery,
  createdAt,
  timeoutMinutes,
  status,
}: Props) {
  const [state, formAction, pending] = useActionState(respondAction, {});
  const [dismissState, dismissAction, dismissPending] = useActionState(
    async (
      _prevState: DismissClarificationState,
      _formData: FormData
    ): Promise<DismissClarificationState> => dismissClarification(clarificationId, conversationId),
    {}
  );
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

  if (dismissState?.success) {
    return null;
  }

  switch (status) {
    case "timeout":
      return (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertBanner>
            Esta consulta venció — podés retomar la conversación manualmente.
          </AlertBanner>

          {dismissState?.error && <AlertBanner>{dismissState.error}</AlertBanner>}

          <form action={dismissAction}>
            <button
              type="submit"
              disabled={dismissPending}
              className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
            >
              {dismissPending ? "Descartando..." : "Descartar"}
            </button>
          </form>
        </div>
      );
    case "answered":
      return (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm text-emerald-700" role="status">
            Esta consulta ya fue respondida.
          </p>
        </div>
      );
    case "pending":
      break;
    default: {
      const exhaustiveCheck: never = status;
      throw new Error(`Estado de clarificación no manejado: ${exhaustiveCheck}`);
    }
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

        {state?.error && <AlertBanner>{state.error}</AlertBanner>}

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
