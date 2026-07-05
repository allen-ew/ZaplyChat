import { createClient } from "@/lib/supabase/server";
import ClarificationPanel from "./_components/clarification-panel";

type Props = { params: Promise<{ id: string }> };

export default async function ConversacionDetallePage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();

  const [clarificationResult, agentConfigResult] = await Promise.all([
    supabase
      .from("human_clarification_requests")
      .select("id, product_query, created_at")
      .eq("conversation_id", id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("agent_config")
      .select("clarification_timeout_minutes")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  const clarification = clarificationResult.data;
  const timeoutMinutes = agentConfigResult.data?.clarification_timeout_minutes ?? 3;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Conversación</h1>
        <p className="mt-1 text-sm text-slate-500">ID: {id}</p>
      </div>

      {clarification && (
        <ClarificationPanel
          clarificationId={clarification.id}
          productQuery={clarification.product_query}
          createdAt={clarification.created_at}
          timeoutMinutes={timeoutMinutes}
        />
      )}
    </div>
  );
}
