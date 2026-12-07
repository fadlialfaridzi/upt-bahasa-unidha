import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiDataDiri } from '../src/services/data-diri-toefl.service.js';

const dataValid = {
  nama_lengkap: 'Siti Aminah',
  nik: '1234567890123456',
  tempat_lahir: 'Padang',
  tanggal_lahir: '1995-04-12',
  jenis_kelamin: 'P',
  no_hp: '+628123456789',
  nim: '2311523003',
  program_studi: 'Sastra Inggris',
};

test('validasiDataDiri accepts complete civitas data and normalizes strings', () => {
  const result = validasiDataDiri({ ...dataValid, nama_lengkap: '  Siti Aminah  ' }, 'mahasiswa');
  assert.deepEqual(result.errors, {});
  assert.equal(result.data.nama_lengkap, 'Siti Aminah');
  assert.equal(result.data.tanggal_lahir.toISOString().slice(0, 10), '1995-04-12');
});

test('validasiDataDiri makes student identity fields optional for general participants', () => {
  const { nim, program_studi, ...umum } = dataValid;
  const result = validasiDataDiri(umum, 'umum');
  assert.deepEqual(result.errors, {});
  assert.equal(result.data.program_studi, null);
  assert.equal(Object.hasOwn(result.data, 'nim'), false);
});

test('validasiDataDiri rejects malformed identity and impossible birth dates', () => {
  const result = validasiDataDiri({
    ...dataValid,
    nik: '123',
    tanggal_lahir: '2001-02-31',
    no_hp: 'abc',
    nim: '1',
  }, 'mahasiswa');
  assert.ok(result.errors.nik);
  assert.ok(result.errors.tanggal_lahir);
  assert.ok(result.errors.no_hp);
  assert.ok(result.errors.nim);
});
