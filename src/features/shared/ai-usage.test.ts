import { expect, it, vi } from 'vitest';
import { meterAIResponse } from '../../../supabase/functions/_shared/ai-usage';
it('records backend usage without changing the reply or exposing accounting', async () => {
  const record = vi.fn();
  const payload = JSON.stringify({ reply: '你好', usage: { total_tokens: 12 } });
  const response = meterAIResponse(new Response(payload, { headers: { 'content-type': 'application/json' } }), { app: 'carecnc', task: 'chat-chat' }, Date.now(), record);
  expect(await response.text()).toBe(payload);
  expect(record).toHaveBeenCalledOnce();
  expect(record.mock.calls[0]?.[0]).toMatchObject({ event: 'ai_usage', app: 'carecnc', task: 'chat-chat', completed: true, provider_usage: { total_tokens: 12 }, output_bytes: new TextEncoder().encode(payload).length });
  expect(record.mock.calls[0]?.[0]).not.toHaveProperty('credits');
  expect(record.mock.calls[0]?.[0]).not.toHaveProperty('reply');
});
it('records binary audio with the same schema and does not invent token usage', async () => {
  const record = vi.fn();
  const response = meterAIResponse(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } }), { app: 'notchsafety', task: 'chat-voice' }, Date.now(), record);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  expect(record.mock.calls[0]?.[0]).toMatchObject({ app: 'notchsafety', task: 'chat-voice', output_bytes: 3 });
  expect(record.mock.calls[0]?.[0]).not.toHaveProperty('provider_usage');
});