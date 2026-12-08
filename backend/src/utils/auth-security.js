import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

export const generateOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const hashOtp = (code, secret) => {
  if (!secret) throw new Error('JWT_SECRET wajib dikonfigurasi untuk membuat OTP');
  return createHmac('sha256', secret).update(String(code)).digest('hex');
};

export const verifyOtp = (code, record, secret) => {
  const submitted = String(code ?? '');
  if (!/^\d{6}$/.test(submitted)) return false;

  if (record?.kode_hash) {
    const storedHash = String(record.kode_hash);
    if (!/^[a-f0-9]{64}$/i.test(storedHash) || !secret) return false;
    const expected = Buffer.from(hashOtp(submitted, secret), 'hex');
    const actual = Buffer.from(storedHash, 'hex');
    return timingSafeEqual(expected, actual);
  }

  const legacyCode = String(record?.kode ?? '');
  if (!/^\d{6}$/.test(legacyCode)) return false;
  const expected = Buffer.from(submitted);
  const actual = Buffer.from(legacyCode);
  return timingSafeEqual(expected, actual);
};
