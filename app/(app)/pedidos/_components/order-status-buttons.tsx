"use client";

import { useState, useTransition } from "react";
import { updateOrderStatusAction, type OrderStatus } from "../actions";

const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["dispatched", "cancelled"],
  dispatched: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Marcar despachado",
  dispatched: "Marcar completado",
  completed: "Completado",
  cancelled: "Cancelar",
};

export function OrderStatusButtons({
  orderId,
  status,
}: {
  orderId: string;
  status: OrderStatus;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const nextStatuses = NEXT_STATUSES[status];

  if (nextStatuses.length === 0) {
    return null;
  }

  function handleClick(nextStatus: OrderStatus) {
    setError(null);
    startTransition(async () => {
      const result = await updateOrderStatusAction(orderId, nextStatus);
      if (result.error) {
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {nextStatuses.map((nextStatus) => (
        <button
          key={nextStatus}
          type="button"
          disabled={isPending}
          onClick={() => handleClick(nextStatus)}
          className={
            nextStatus === "cancelled"
              ? "rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              : "rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          }
        >
          {STATUS_LABELS[nextStatus]}
        </button>
      ))}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
