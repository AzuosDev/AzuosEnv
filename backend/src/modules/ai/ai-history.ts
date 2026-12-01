import { AiMessage } from './ai-provider';

/**
 * Keeps only the turns the provider accepts.
 *
 * The history window cuts the conversation at a fixed number of messages, and the
 * cut can land between the assistant that asked for a tool and the answer of that
 * tool. Both halves are invalid on their own: the provider replies 400 and the
 * whole conversation stops working. A turn that died mid-stream leaves the same
 * orphan behind. So every tool call without its answer, every answer without its
 * call and every empty assistant turn is dropped before the request.
 */
export function usableHistory(messages: AiMessage[]): AiMessage[] {
  const answered = new Set(
    messages
      .filter((message) => message.role === 'tool' && message.toolCallId)
      .map((message) => message.toolCallId),
  );
  const asked = new Set<string>();
  const kept: AiMessage[] = [];

  for (const message of messages) {
    if (message.role === 'assistant' && message.toolCalls?.length) {
      const calls = message.toolCalls.filter((call) => answered.has(call.id));

      for (const call of calls) {
        asked.add(call.id);
      }

      if (calls.length > 0) {
        kept.push({ ...message, toolCalls: calls });
      } else if (message.content.trim().length > 0) {
        kept.push({ role: message.role, content: message.content });
      }

      continue;
    }

    if (message.role === 'tool') {
      if (message.toolCallId && asked.has(message.toolCallId)) {
        kept.push(message);
      }

      continue;
    }

    // An assistant turn with no text and no tool call carries nothing and only
    // shows up when a stream failed halfway.
    if (message.role === 'assistant' && message.content.trim().length === 0) {
      continue;
    }

    kept.push(message);
  }

  return kept;
}
