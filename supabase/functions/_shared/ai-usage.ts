/** Backend-only measurements. Never an allowance, a debit, or prompt storage. */
export function meterAIResponse(response: Response, scope: { app: string; task: string }, startedAt: number, record: (entry: Record<string, unknown>) => void): Response {
  let bytes = 0;
  let usage: unknown;
  const isJSON = response.headers.get('content-type')?.includes('application/json');
  const isSSE = response.headers.get('content-type')?.includes('text/event-stream');
  const decoder = new TextDecoder();
  let buffer = '';
  const finish = (completed: boolean) => record({ event: 'ai_usage', ...scope, status: response.status, completed, duration_ms: Date.now() - startedAt, output_bytes: bytes, ...(usage ? { provider_usage: usage } : {}) });
  if (!response.body) { finish(true); return response; }
  const reader = response.body.getReader();
  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const part = await reader.read();
        if (part.done) {
          if (isJSON) {
            try { usage = JSON.parse(buffer)?.usage; } catch { /* no usage supplied */ }
          }
          finish(true); controller.close(); return;
        }
        bytes += part.value.byteLength;
        if (isJSON || isSSE) {
          buffer += decoder.decode(part.value, { stream: true });
          if (isSSE) {
            const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              try { const data = JSON.parse(line.slice(5)); if (data.usage) usage = data.usage; } catch { /* SSE terminator */ }
            }
          }
        }
        controller.enqueue(part.value);
      } catch (error) { finish(false); controller.error(error); }
    },
    async cancel(reason) { finish(false); await reader.cancel(reason); },
  }), { status: response.status, statusText: response.statusText, headers: response.headers });
}