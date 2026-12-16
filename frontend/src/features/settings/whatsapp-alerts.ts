/** Mínimo e máximo de dígitos de um número em E.164 (sem o `+`). */
const MIN_DIGITS = 8;
const MAX_DIGITS = 15;

/**
 * O que o usuário digita vira E.164 para a API: só os dígitos, com `+` na
 * frente. Vazio limpa o número e desliga os avisos.
 */
export function normalizeAlertPhone(value: string): string {
  const digits = value.replace(/\D/g, '');

  return digits === '' ? '' : `+${digits}`;
}

/** Vazio é válido (desliga); fora disso, um E.164 plausível. */
export function isAlertPhoneValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');

  return (
    digits === '' ||
    (digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS && !digits.startsWith('0'))
  );
}

/** O banco guarda só dígitos; o campo mostra com `+` para ficar claro que é E.164. */
export function alertPhoneField(stored: string | null | undefined): string {
  return stored ? normalizeAlertPhone(stored) : '';
}
