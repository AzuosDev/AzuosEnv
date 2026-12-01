import {
  argBoolean,
  argDate,
  argInteger,
  argLimit,
  argObject,
  argText,
  argTexts,
  matchKey,
} from './ai-tool-shapes';

describe('Argumentos das ferramentas da IA', () => {
  it('só aceita objeto como argumento', () => {
    expect(argObject('{"a":1}')).toEqual({ a: 1 });
    expect(argObject('[1,2]')).toEqual({});
    expect(argObject('nada')).toEqual({});
    expect(argObject('')).toEqual({});
  });

  it('normaliza texto e lista de referências', () => {
    expect(argText('  AZD-1 ')).toBe('AZD-1');
    expect(argText('   ')).toBeUndefined();
    expect(argText(7)).toBeUndefined();
    expect(argTexts('AZD-1')).toEqual(['AZD-1']);
    expect(argTexts(['AZD-1', '', 3, ' AZD-2'])).toEqual(['AZD-1', 'AZD-2']);
  });

  it('aceita só data que o modelo realmente calculou', () => {
    expect(argDate('2026-12-10T12:00:00.000Z')).toBe('2026-12-10T12:00:00.000Z');
    expect(argDate(null)).toBeNull();
    expect(argDate('amanhã')).toBeUndefined();
    expect(argDate(undefined)).toBeUndefined();
  });

  it('limita a quantidade de itens e converte número e booleano', () => {
    expect(argLimit(5, 20)).toBe(5);
    expect(argLimit(900, 20)).toBe(20);
    expect(argLimit('x', 20)).toBe(20);
    expect(argInteger('12')).toBe(12);
    expect(argInteger('doze')).toBeUndefined();
    expect(argBoolean('true')).toBe(true);
    expect(argBoolean('talvez')).toBeUndefined();
  });

  it('compara nomes sem acento e sem caixa', () => {
    expect(matchKey(' Concluído ')).toBe('concluido');
    expect(matchKey('Usuário Teste')).toBe('usuario teste');
  });
});
