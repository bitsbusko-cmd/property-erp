import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  hashPassword,
  totpCode,
  verifyPassword,
  verifyTotp,
} from '../../src/server/lib/crypto';

describe('hasła', () => {
  it('weryfikuje poprawne i odrzuca błędne hasło', async () => {
    const h = await hashPassword('tajne-haslo-123');
    expect(h.startsWith('pbkdf2-sha256$100000$')).toBe(true);
    expect(await verifyPassword('tajne-haslo-123', h)).toBe(true);
    expect(await verifyPassword('inne-haslo-123', h)).toBe(false);
  });
  it('odrzuca uszkodzony zapis', async () => {
    expect(await verifyPassword('x', 'md5$abc')).toBe(false);
  });
});

describe('TOTP (RFC 6238)', () => {
  // Wektor testowy z RFC 6238, dodatek B (SHA-1, sekret "12345678901234567890").
  const secret = base32Encode(new TextEncoder().encode('12345678901234567890'));

  it('koduje i dekoduje base32', () => {
    expect(new TextDecoder().decode(base32Decode(secret))).toBe('12345678901234567890');
  });
  it('zgadza się z wektorami RFC', async () => {
    expect(await totpCode(secret, Math.floor(59 / 30))).toBe('287082');
    expect(await totpCode(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(await totpCode(secret, Math.floor(1234567890 / 30))).toBe('005924');
  });
  it('akceptuje sąsiedni krok i odrzuca odległy', async () => {
    const t = 1234567890_000;
    const step = Math.floor(t / 30_000);
    expect(await verifyTotp(secret, await totpCode(secret, step - 1), t)).toBe(step - 1);
    expect(await verifyTotp(secret, await totpCode(secret, step - 3), t)).toBeNull();
    expect(await verifyTotp(secret, 'abcdef', t)).toBeNull();
  });
});
