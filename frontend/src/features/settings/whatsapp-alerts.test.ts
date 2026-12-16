import { describe, expect, it } from 'vitest';
import { alertPhoneField, isAlertPhoneValid, normalizeAlertPhone } from './whatsapp-alerts';

describe('whatsapp-alerts', () => {
  it('tira a máscara e devolve E.164', () => {
    expect(normalizeAlertPhone('+55 (85) 98888-0001')).toBe('+5585988880001');
    expect(normalizeAlertPhone('85988880001')).toBe('+85988880001');
  });

  it('string vazia continua vazia: é assim que o aviso desliga', () => {
    expect(normalizeAlertPhone('')).toBe('');
    expect(normalizeAlertPhone('   ')).toBe('');
    expect(isAlertPhoneValid('')).toBe(true);
  });

  it('recusa número curto demais, longo demais ou começando em zero', () => {
    expect(isAlertPhoneValid('1234')).toBe(false);
    expect(isAlertPhoneValid('0123456789')).toBe(false);
    expect(isAlertPhoneValid('1234567890123456')).toBe(false);
    expect(isAlertPhoneValid('+55 85 98888-0001')).toBe(true);
  });

  it('mostra o que está gravado com o + na frente', () => {
    expect(alertPhoneField('5585988880001')).toBe('+5585988880001');
    expect(alertPhoneField('')).toBe('');
    expect(alertPhoneField(null)).toBe('');
  });
});
