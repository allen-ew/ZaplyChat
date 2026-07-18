import { createClient } from "@/lib/supabase/server";
import { getAgentConfigForEdit } from "@/lib/repositories/agent-config.repository";
import { log } from "@/lib/logger";
import AgentConfigForm from "./_components/agent-config-form";
import AlertBanner from "../_components/alert-banner";

export default async function ConfiguracionPage() {
  const supabase = await createClient();
  const { data: config, error } = await getAgentConfigForEdit(supabase);

  if (error) {
    log("agent_config_fetch_error", { message: error.message });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Configuración</h1>
        <p className="mt-1 text-sm text-slate-500">Ajustes del agente y del negocio.</p>
      </div>

      {error && (
        <AlertBanner>
          No se pudo cargar la configuración. Intentá de nuevo o revisá tu conexión o permisos.
        </AlertBanner>
      )}

      {!error && !config && (
        <AlertBanner>
          No existe la fila de configuración del agente (agent_config, id=1). Contactá a soporte.
        </AlertBanner>
      )}

      {config && (
        <AgentConfigForm
          systemPrompt={config.system_prompt}
          tone={config.tone}
          handoffMessage={config.handoff_message ?? ""}
          waitMessage={config.wait_message ?? ""}
          clarificationTimeoutMinutes={config.clarification_timeout_minutes}
          businessInfoJson={JSON.stringify(config.business_info ?? {}, null, 2)}
        />
      )}
    </div>
  );
}
