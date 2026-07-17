"use client";

import { useActionState } from "react";
import { Key, Phone, ShieldCheck, WebhooksLogo } from "@phosphor-icons/react";
import { saveWhatsappConfig, type SaveWhatsappConfigState } from "../actions";

type Props = {
  hasConfig: boolean;
};

async function saveAction(
  _prevState: SaveWhatsappConfigState,
  formData: FormData
): Promise<SaveWhatsappConfigState> {
  return saveWhatsappConfig(formData);
}

export default function IntegracionesForm({ hasConfig }: Props) {
  const [state, formAction, pending] = useActionState(saveAction, {});

  return (
    <form
      action={formAction}
      className="w-full max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="space-y-1">
        <label
          htmlFor="phone_number_id"
          className="text-sm font-medium text-slate-700"
        >
          Phone Number ID
        </label>
        <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
          <Phone className="size-4 text-slate-400" />
          <input
            id="phone_number_id"
            name="phone_number_id"
            type="text"
            required
            className="w-full text-sm outline-none"
            placeholder="123456789012345"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="waba_id" className="text-sm font-medium text-slate-700">
          WhatsApp Business Account ID
        </label>
        <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
          <WebhooksLogo className="size-4 text-slate-400" />
          <input
            id="waba_id"
            name="waba_id"
            type="text"
            required
            className="w-full text-sm outline-none"
            placeholder="987654321098765"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="access_token"
          className="text-sm font-medium text-slate-700"
        >
          Access Token
        </label>
        <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
          <Key className="size-4 text-slate-400" />
          <input
            id="access_token"
            name="access_token"
            type="password"
            required
            className="w-full text-sm outline-none"
            placeholder={hasConfig ? "••••••••••••••••" : "EAAxxxxxxxxxxxx"}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="app_secret" className="text-sm font-medium text-slate-700">
          App Secret
        </label>
        <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
          <ShieldCheck className="size-4 text-slate-400" />
          <input
            id="app_secret"
            name="app_secret"
            type="password"
            required
            className="w-full text-sm outline-none"
            placeholder={hasConfig ? "••••••••••••••••" : "a1b2c3d4e5f6"}
          />
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="verify_token"
          className="text-sm font-medium text-slate-700"
        >
          Verify Token
        </label>
        <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
          <ShieldCheck className="size-4 text-slate-400" />
          <input
            id="verify_token"
            name="verify_token"
            type="text"
            required
            className="w-full text-sm outline-none"
            placeholder="mi-token-secreto"
          />
        </div>
      </div>

      {state?.error && (
        <p className="text-sm text-red-600" role="alert">
          {state.error}
        </p>
      )}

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
