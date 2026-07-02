type Props = { params: Promise<{ id: string }> };

export default async function ConversacionDetallePage({ params }: Props) {
  const { id } = await params;

  return (
    <div>
      <h1 className="text-2xl font-semibold text-slate-900">Conversación</h1>
      <p className="mt-1 text-sm text-slate-500">ID: {id}</p>
    </div>
  );
}
