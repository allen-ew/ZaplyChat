import { createClient } from "@/lib/supabase/server";
import IntegracionesForm from "./_components/integraciones-form";
import { getWhatsappConfigExists } from "@/lib/repositories/whatsapp-config.repository";

export default async function IntegracionesPage() {
  const supabase = await createClient();
  const { data } = await getWhatsappConfigExists(supabase);

  const hasConfig = Boolean(data);
  const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/webhooks/whatsapp`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Integraciones</h1>
        <p className="mt-1 text-sm text-slate-500">
          Conexión con WhatsApp Cloud API.
        </p>
      </div>

      <div className="max-w-lg rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-medium text-slate-700">URL del webhook</p>
        <p className="mt-1 break-all rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {webhookUrl}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Configurala en el panel de desarrolladores de Meta junto con el
          Verify Token que definas abajo.
        </p>
      </div>

      <IntegracionesForm hasConfig={hasConfig} />
    </div>
  );
}
