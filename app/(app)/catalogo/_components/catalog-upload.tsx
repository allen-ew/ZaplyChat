"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadSimple } from "@phosphor-icons/react";

type UploadResult = {
  imported: number;
  errors: { row: number; reason: string }[];
};

type UploadState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "done"; result: UploadResult }
  | { status: "error"; message: string };

export default function CatalogUpload() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<UploadState>({ status: "idle" });

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setState({ status: "uploading" });

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/catalog/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setState({
          status: "error",
          message: body?.error ?? "No se pudo subir el catálogo.",
        });
        return;
      }

      const result: UploadResult = await response.json();
      setState({ status: "done", result });
      router.refresh();
    } catch {
      setState({ status: "error", message: "No se pudo subir el catálogo." });
    } finally {
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  const uploading = state.status === "uploading";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-700">Subir catálogo</p>
          <p className="mt-1 text-xs text-slate-500">
            Archivo Excel (.xlsx o .xls) con columnas: id_producto, Producto,
            P. Venta, Existencias, Categoria, Marca, Referencia, Unidad de
            Medida, codigo_barras. Las filas &quot;***&quot; (presentaciones
            como blister o unidad) se agrupan automáticamente bajo su
            producto base.
          </p>
        </div>

        <label
          className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 ${
            uploading ? "pointer-events-none opacity-60" : ""
          }`}
        >
          <UploadSimple className="size-4" />
          {uploading ? "Subiendo..." : "Subir catálogo"}
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleFileChange}
            disabled={uploading}
          />
        </label>
      </div>

      {state.status === "error" && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}

      {state.status === "done" && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-emerald-600" role="status">
            {state.result.imported} producto(s) cargado(s) correctamente.
          </p>
          {state.result.errors.length > 0 && (
            <div className="rounded-md bg-red-50 p-3">
              <p className="text-sm font-medium text-red-700">
                {state.result.errors.length} fila(s) con errores:
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-red-600">
                {state.result.errors.map((e) => (
                  <li key={e.row}>
                    Fila {e.row}: {e.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
