"use client";

import { useActionState } from "react";
import { saveAgentConfig, type SaveAgentConfigState } from "../actions";
import AlertBanner from "../../_components/alert-banner";

type Props = {
  systemPrompt: string;
  tone: string;
  handoffMessage: string;
  waitMessage: string;
  clarificationTimeoutMinutes: number;
  businessInfoJson: string;
};

async function saveAction(
  _prevState: SaveAgentConfigState,
  formData: FormData
): Promise<SaveAgentConfigState> {
  return saveAgentConfig(formData);
}

export default function AgentConfigForm({
  systemPrompt,
  tone,
  handoffMessage,
  waitMessage,
  clarificationTimeoutMinutes,
  businessInfoJson,
}: Props) {
  const [state, formAction, pending] = useActionState(saveAction, {});

  return (
    <form
      action={formAction}
      className="w-full max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="space-y-1">
        <label htmlFor="system_prompt" className="text-sm font-medium text-slate-700">
          Prompt del sistema
        </label>
        <textarea
          id="system_prompt"
          name="system_prompt"
          required
          rows={10}
          defaultValue={systemPrompt}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="tone" className="text-sm font-medium text-slate-700">
          Tono
        </label>
        <input
          id="tone"
          name="tone"
          type="text"
          required
          defaultValue={tone}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
          placeholder="amable y profesional"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="handoff_message" className="text-sm font-medium text-slate-700">
          Mensaje de handoff
        </label>
        <textarea
          id="handoff_message"
          name="handoff_message"
          required
          rows={2}
          defaultValue={handoffMessage}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="wait_message" className="text-sm font-medium text-slate-700">
          Mensaje de espera
        </label>
        <textarea
          id="wait_message"
          name="wait_message"
          required
          rows={2}
          defaultValue={waitMessage}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="clarification_timeout_minutes"
          className="text-sm font-medium text-slate-700"
        >
          Timeout de clarificación (minutos)
        </label>
        <input
          id="clarification_timeout_minutes"
          name="clarification_timeout_minutes"
          type="number"
          min={1}
          step={1}
          required
          defaultValue={clarificationTimeoutMinutes}
          className="w-40 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="business_info" className="text-sm font-medium text-slate-700">
          Información del negocio (JSON)
        </label>
        <textarea
          id="business_info"
          name="business_info"
          required
          rows={8}
          defaultValue={businessInfoJson}
          spellCheck={false}
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs outline-none"
        />
      </div>

      {state?.error && <AlertBanner>{state.error}</AlertBanner>}

      {state?.success && (
        <p className="text-sm text-emerald-600" role="status">
          Configuración guardada correctamente.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-slate-900 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
      >
        {pending ? "Guardando..." : "Guardar configuración"}
      </button>
    </form>
  );
}
