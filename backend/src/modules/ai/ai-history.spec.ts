import { usableHistory } from './ai-history';
import { AiMessage } from './ai-provider';

const ask = (id: string, content = ''): AiMessage => ({
  role: 'assistant',
  content,
  toolCalls: [{ id, name: 'my_tasks', arguments: '{}' }],
});

const answer = (id: string): AiMessage => ({
  role: 'tool',
  content: '{"total":1}',
  toolCallId: id,
});

describe('Histórico enviado ao provedor', () => {
  it('mantém o par completo de chamada e resultado', () => {
    const messages: AiMessage[] = [
      { role: 'user', content: 'Resumo da semana' },
      ask('call_1'),
      answer('call_1'),
      { role: 'assistant', content: 'Você tem 1 tarefa.' },
    ];

    expect(usableHistory(messages)).toEqual(messages);
  });

  it('descarta o resultado cujo pedido ficou fora da janela', () => {
    const kept = usableHistory([
      answer('call_1'),
      { role: 'user', content: 'E agora?' },
      ask('call_2'),
      answer('call_2'),
    ]);

    expect(kept.map((message) => message.role)).toEqual(['user', 'assistant', 'tool']);
  });

  it('descarta o pedido que nunca recebeu resultado e guarda o texto dele', () => {
    const kept = usableHistory([
      { role: 'user', content: 'Crie a tarefa' },
      ask('call_1', 'Vou criar agora.'),
      { role: 'user', content: 'Tente de novo' },
    ]);

    expect(kept).toEqual([
      { role: 'user', content: 'Crie a tarefa' },
      { role: 'assistant', content: 'Vou criar agora.' },
      { role: 'user', content: 'Tente de novo' },
    ]);
  });

  it('mantém só as chamadas respondidas quando o turno pediu duas ferramentas', () => {
    const kept = usableHistory([
      { role: 'user', content: 'Quem está sobrecarregado?' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'call_1', name: 'workload', arguments: '{}' },
          { id: 'call_2', name: 'list_members', arguments: '{}' },
        ],
      },
      answer('call_2'),
    ]);

    expect(kept[1].toolCalls).toEqual([{ id: 'call_2', name: 'list_members', arguments: '{}' }]);
    expect(kept).toHaveLength(3);
  });

  it('joga fora o turno vazio que sobra de um stream interrompido', () => {
    const kept = usableHistory([
      { role: 'user', content: 'Olá' },
      { role: 'assistant', content: '' },
    ]);

    expect(kept).toEqual([{ role: 'user', content: 'Olá' }]);
  });
});
