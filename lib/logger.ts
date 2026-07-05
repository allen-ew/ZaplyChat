export function log(event: string, fields: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...fields, ts: new Date().toISOString() }));
}
