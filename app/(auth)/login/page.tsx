"use client";

import { useActionState } from "react";
import { EnvelopeSimple, Lock } from "@phosphor-icons/react";
import { login } from "./actions";

type LoginState = { error?: string };

async function loginAction(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const result = await login(formData);
  return result ?? {};
}

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, {});

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        action={formAction}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
      >
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-semibold text-slate-900">
            Droguería Turquesa
          </h1>
          <p className="text-sm text-slate-500">Panel de staff</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="email" className="text-sm font-medium text-slate-700">
            Email
          </label>
          <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
            <EnvelopeSimple className="size-4 text-slate-400" />
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="w-full text-sm outline-none"
              placeholder="staff@drogueriaturquesa.com"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="password"
            className="text-sm font-medium text-slate-700"
          >
            Contraseña
          </label>
          <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
            <Lock className="size-4 text-slate-400" />
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className="w-full text-sm outline-none"
              placeholder="••••••••"
            />
          </div>
        </div>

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
          {pending ? "Ingresando..." : "Ingresar"}
        </button>
      </form>
    </main>
  );
}
