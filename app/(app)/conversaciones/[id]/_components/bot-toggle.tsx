"use client";

import { useState, useTransition } from "react";
import { Robot } from "@phosphor-icons/react";
import { setBotActive } from "../../actions";

type Props = {
  conversationId: string;
  initialActive: boolean;
};

export function BotToggle({ conversationId, initialActive }: Props) {
  // Resincroniza `active` cuando `initialActive` cambia entre renders (ej.
  // otra pestaña tocó el toggle y el server re-fetch trajo un valor nuevo)
  // sin desmontar el componente. Ajustar estado durante el render en vez de
  // en un useEffect evita el render en cascada extra (patrón documentado en
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  const [prevInitialActive, setPrevInitialActive] = useState(initialActive);
  const [active, setActive] = useState(initialActive);
  if (initialActive !== prevInitialActive) {
    setPrevInitialActive(initialActive);
    setActive(initialActive);
  }

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleChange(next: boolean) {
    setError(null);
    setActive(next);
    startTransition(async () => {
      try {
        const result = await setBotActive(conversationId, next);
        if (result.error) {
          setActive(!next);
          setError(result.error);
        }
      } catch {
        setActive(!next);
        setError("No se pudo actualizar el estado del bot.");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <Robot className="size-4" weight={active ? "fill" : "regular"} />
        Bot activo
        <input
          type="checkbox"
          role="switch"
          checked={active}
          disabled={isPending}
          onChange={(e) => handleChange(e.target.checked)}
          className="size-4 accent-slate-900 disabled:opacity-60"
        />
      </label>
      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
