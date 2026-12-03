import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../ui/Icon.jsx';
import Modal from '../ui/Modal.jsx';
import { skalaNilaiPelatihan, statusEvaluasi } from '../../config/pelatihan.js';
import {
  TOEFL_RAW_LIMITS,
  hitungSkorToeflDariRaw,
  konversiRawToefl,
  parseRawScore,
} from '../../config/toeflConversion.js';

const toStr = (v) => (v === null || v === undefined ? '' : String(v));

function parseSkorAngka(raw, skala = { min: 0, maks: 100 }) {
  if (raw === '' || raw === null || raw === undefined) return { ok: true, nilai: null };
  const n = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(n) || n < skala.min || n > skala.maks) return { ok: false, nilai: null };
  return { ok: true, nilai: Math.round(n * 100) / 100 };
}

function evalToeflRaw(rawL, rawS, rawR) {
  const l = parseRawScore(rawL, 'listening');
  const s = parseRawScore(rawS, 'structure');
  const r = parseRawScore(rawR, 'reading');
  const semuaKosong = l.empty && s.empty && r.empty;
  const semuaTerisi = l.ok && s.ok && r.ok && !l.empty && !s.empty && !r.empty;
  const hasil = semuaTerisi
    ? hitungSkorToeflDariRaw({ raw_listening: l.nilai, raw_structure: s.nilai, raw_reading: r.nilai })
    : null;
  const valid = semuaKosong || (semuaTerisi && hasil?.skor_toefl !== null);
  return { l, s, r, semuaKosong, semuaTerisi, hasil, valid };
}

function SeksiToeflRaw({ judul, raw, onChange, onKosongkan, evalState, disabled }) {
  const rows = [
    { key: 'listening', label: TOEFL_RAW_LIMITS.listening.label, max: 50, val: raw.l, parsed: evalState.l },
    { key: 'structure', label: TOEFL_RAW_LIMITS.structure.label, max: 40, val: raw.s, parsed: evalState.s },
    { key: 'reading', label: TOEFL_RAW_LIMITS.reading.label, max: 50, val: raw.r, parsed: evalState.r },
  ];

  return (
    <div style={{ padding: 12, borderRadius: 8, border: '1px solid var(--line)', background: '#f8fafc' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: '0.88rem', color: 'var(--brand-900)' }}>{judul}</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {evalState.hasil?.skor_toefl !== null && evalState.hasil?.skor_toefl !== undefined && (
            <span className="badge badge-accent">Skor: {evalState.hasil.skor_toefl}</span>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onKosongkan}
            disabled={disabled}
            style={{ padding: '2px 8px', fontSize: '0.75rem' }}
          >
            Kosongkan
          </button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        {rows.map((row) => {
          const conv = row.parsed.ok && !row.parsed.empty ? konversiRawToefl(row.key, row.parsed.nilai) : null;
          return (
            <label key={row.key} className="field" style={{ margin: 0 }}>
              <span style={{ fontSize: '0.76rem' }}>{row.label} (0–{row.max})</span>
              <input
                type="number"
                min={0}
                max={row.max}
                step={1}
                className="input"
                placeholder={`0–${row.max}`}
                value={row.val}
                onChange={(e) => onChange(row.key, e.target.value)}
                disabled={disabled}
                style={!row.parsed.ok ? { borderColor: 'var(--danger)' } : undefined}
              />
              <span className="field-hint" style={{ fontSize: '0.72rem' }}>
                {!row.parsed.ok
                  ? `Harus 0–${row.max}`
                  : conv !== null
                    ? `Converted: ${conv}`
                    : '—'}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export default function ModalEvaluasiPeserta({ peserta, idKelas, jenisPelatihan, onTersimpan, onClose }) {
  const skala = useMemo(() => skalaNilaiPelatihan(jenisPelatihan), [jenisPelatihan]);
  const isToefl = skala.mode === 'toefl';

  const [preScore, setPreScore] = useState(toStr(peserta.nilai_pretest));
  const [postScore, setPostScore] = useState(toStr(peserta.nilai_akhir));

  const [preRaw, setPreRaw] = useState({
    l: toStr(peserta.pre_raw_listening),
    s: toStr(peserta.pre_raw_structure),
    r: toStr(peserta.pre_raw_reading),
  });
  const [postRaw, setPostRaw] = useState({
    l: toStr(peserta.post_raw_listening),
    s: toStr(peserta.post_raw_structure),
    r: toStr(peserta.post_raw_reading),
  });

  const [saving, setSaving] = useState(false);

  const preToefl = useMemo(() => evalToeflRaw(preRaw.l, preRaw.s, preRaw.r), [preRaw]);
  const postToefl = useMemo(() => evalToeflRaw(postRaw.l, postRaw.s, postRaw.r), [postRaw]);

  const preParsed = useMemo(() => parseSkorAngka(preScore, skala), [preScore, skala]);
  const postParsed = useMemo(() => parseSkorAngka(postScore, skala), [postScore, skala]);

  const nilaiPreLive = isToefl ? (preToefl.hasil?.skor_toefl ?? null) : preParsed.nilai;
  const nilaiPostLive = isToefl ? (postToefl.hasil?.skor_toefl ?? null) : postParsed.nilai;
  const statusLive = statusEvaluasi(nilaiPreLive, nilaiPostLive);
  const delta = nilaiPreLive !== null && nilaiPostLive !== null ? Math.round((nilaiPostLive - nilaiPreLive) * 100) / 100 : null;

  const bisaSimpan = isToefl
    ? (preToefl.valid && postToefl.valid)
    : (preParsed.ok && postParsed.ok);

  const simpan = async (e) => {
    e.preventDefault();
    if (!bisaSimpan || saving) return;

    const item = { id_pendaftaran: peserta.id_pendaftaran };
    if (isToefl) {
      item.pre_raw_listening = preToefl.semuaKosong ? null : preToefl.l.nilai;
      item.pre_raw_structure = preToefl.semuaKosong ? null : preToefl.s.nilai;
      item.pre_raw_reading = preToefl.semuaKosong ? null : preToefl.r.nilai;
      item.post_raw_listening = postToefl.semuaKosong ? null : postToefl.l.nilai;
      item.post_raw_structure = postToefl.semuaKosong ? null : postToefl.s.nilai;
      item.post_raw_reading = postToefl.semuaKosong ? null : postToefl.r.nilai;
    } else {
      item.nilai_pretest = preParsed.nilai;
      item.nilai_akhir = postParsed.nilai;
    }

    setSaving(true);
    try {
      const res = await api.put(`/dosen/nilai/${idKelas}`, { nilai: [item] });
      toast.success(res.data?.message || `Evaluasi ${peserta.nama_lengkap} disimpan`);
      if (onTersimpan) await onTersimpan();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan evaluasi peserta');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Evaluasi Peserta Individu"
      subtitle={`${peserta.nama_lengkap}${peserta.nim ? ` · ${peserta.nim}` : ''}${peserta.program_studi ? ` · ${peserta.program_studi}` : ''}`}
      size="md"
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            Batal
          </button>
          <button
            type="submit"
            form="form-evaluasi-peserta"
            className="btn btn-primary"
            disabled={!bisaSimpan || saving}
          >
            <Icon name="check" size={15} /> {saving ? 'Menyimpan...' : 'Simpan Evaluasi'}
          </button>
        </>
      }
    >
      <form id="form-evaluasi-peserta" onSubmit={simpan} style={{ display: 'grid', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 8,
            background: '#f1f5f9',
            fontSize: '0.82rem',
          }}
        >
          <span>
            Kehadiran:{' '}
            <strong>
              {peserta.kehadiran_persen !== null ? `${peserta.kehadiran_persen}% (${peserta.hadir}/${peserta.sesi_presensi} sesi)` : 'Belum ada sesi'}
            </strong>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {delta !== null && (
              <span style={{ fontWeight: 700, color: delta > 0 ? 'var(--success)' : delta < 0 ? 'var(--danger)' : 'var(--muted)' }}>
                Δ {delta > 0 ? `+${delta}` : delta}
              </span>
            )}
            <span className={`badge ${statusLive.badge}`}>{statusLive.label}</span>
          </div>
        </div>

        {isToefl ? (
          <>
            <p className="field-hint" style={{ margin: 0 }}>
              Masukkan jumlah jawaban benar (<strong>Raw Score</strong>) untuk menghitung skor konversi TOEFL otomatis.
            </p>
            <SeksiToeflRaw
              judul="Pre-test (Awal)"
              raw={preRaw}
              evalState={preToefl}
              disabled={saving}
              onChange={(k, v) => setPreRaw((prev) => ({ ...prev, [k === 'listening' ? 'l' : k === 'structure' ? 's' : 'r']: v }))}
              onKosongkan={() => setPreRaw({ l: '', s: '', r: '' })}
            />
            <SeksiToeflRaw
              judul="Post-test (Nilai Akhir)"
              raw={postRaw}
              evalState={postToefl}
              disabled={saving}
              onChange={(k, v) => setPostRaw((prev) => ({ ...prev, [k === 'listening' ? 'l' : k === 'structure' ? 's' : 'r']: v }))}
              onKosongkan={() => setPostRaw({ l: '', s: '', r: '' })}
            />
          </>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <label className="field" style={{ margin: 0 }}>
              <span>Nilai Pre-test ({skala.min}–{skala.maks})</span>
              <input
                type="number"
                min={skala.min}
                max={skala.maks}
                step="any"
                className="input"
                placeholder={`${skala.min}–${skala.maks}`}
                value={preScore}
                onChange={(e) => setPreScore(e.target.value)}
                disabled={saving}
                style={!preParsed.ok ? { borderColor: 'var(--danger)' } : undefined}
              />
              {!preParsed.ok && (
                <span className="field-hint" style={{ color: 'var(--danger)' }}>
                  Rentang nilai {skala.min}–{skala.maks}
                </span>
              )}
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span>Nilai Akhir / Post-test ({skala.min}–{skala.maks})</span>
              <input
                type="number"
                min={skala.min}
                max={skala.maks}
                step="any"
                className="input"
                placeholder={`${skala.min}–${skala.maks}`}
                value={postScore}
                onChange={(e) => setPostScore(e.target.value)}
                disabled={saving}
                style={!postParsed.ok ? { borderColor: 'var(--danger)' } : undefined}
              />
              {!postParsed.ok && (
                <span className="field-hint" style={{ color: 'var(--danger)' }}>
                  Rentang nilai {skala.min}–{skala.maks}
                </span>
              )}
            </label>
          </div>
        )}
      </form>
    </Modal>
  );
}
