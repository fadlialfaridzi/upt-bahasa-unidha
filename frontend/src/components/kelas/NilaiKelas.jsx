// Tab Nilai Evaluasi Peserta di Ruang Kelas (Dosen / Admin)
// Pelatihan bersifat opsional (persiapan tes TOEFL seperti les/bimbel), sehingga tidak ada
// indikator Lulus atau Tidak lulus. Nilai pre-test & post-test (nilai akhir) hanya untuk
// memantau perkembangan kemampuan peserta selama mengikuti pelatihan.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../ui/Icon.jsx';
import Modal from '../ui/Modal.jsx';
import Pagination from '../ui/Pagination.jsx';
import { EmptyState } from '../dashboard/Widgets.jsx';
import { Meter } from '../dashboard/Pelatihan.jsx';
import { skalaNilaiPelatihan, statusEvaluasi } from '../../config/pelatihan.js';
import {
  TOEFL_RAW_LIMITS,
  hitungSkorToeflDariRaw,
  konversiRawToefl,
  parseRawScore,
} from '../../config/toeflConversion.js';
import { getFotoProfilUrl } from '../../utils/profil.js';

const inisialNama = (nama = '') => nama.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

function AvatarPeserta({ nama = '', foto = null }) {
  const [gagal, setGagal] = useState(false);
  const src = foto ? getFotoProfilUrl(foto) : '';
  useEffect(() => { setGagal(false); }, [src]);
  if (src && !gagal) {
    return (
      <span className="avatar" style={{ width: 32, height: 32, padding: 0, overflow: 'hidden', flexShrink: 0 }}>
        <img src={src} alt={nama} onError={() => setGagal(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </span>
    );
  }
  return <span className="avatar" style={{ width: 32, height: 32, fontSize: '0.75rem', flexShrink: 0 }}>{inisialNama(nama)}</span>;
}

const toStr = (v) => (v === null || v === undefined ? '' : String(v));

function parseSkor(raw, skala = { min: 0, maks: 100 }) {
  if (raw === '' || raw === null || raw === undefined) return { ok: true, nilai: null };
  const n = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(n) || n < skala.min || n > skala.maks) return { ok: false, nilai: null };
  return { ok: true, nilai: Math.round(n * 100) / 100 };
}

function hitungRincianDraft(rawL, rawS, rawR) {
  const l = parseRawScore(rawL, 'listening');
  const s = parseRawScore(rawS, 'structure');
  const r = parseRawScore(rawR, 'reading');
  if (!l.ok || !s.ok || !r.ok || l.empty || s.empty || r.empty) return null;
  const h = hitungSkorToeflDariRaw({ raw_listening: l.nilai, raw_structure: s.nilai, raw_reading: r.nilai });
  if (h.skor_toefl === null) return null;
  return {
    raw_listening: l.nilai,
    raw_structure: s.nilai,
    raw_reading: r.nilai,
    nilai_listening: h.nilai_listening,
    nilai_structure: h.nilai_structure,
    nilai_reading: h.nilai_reading,
    final_score: h.skor_toefl,
  };
}

function ModalInputToefl({ peserta, jenis, awal, onTerapkan, onClose }) {
  const [rawL, setRawL] = useState(toStr(awal.raw_listening));
  const [rawS, setRawS] = useState(toStr(awal.raw_structure));
  const [rawR, setRawR] = useState(toStr(awal.raw_reading));

  const pL = parseRawScore(rawL, 'listening');
  const pS = parseRawScore(rawS, 'structure');
  const pR = parseRawScore(rawR, 'reading');

  const cL = pL.ok && !pL.empty ? konversiRawToefl('listening', pL.nilai) : null;
  const cS = pS.ok && !pS.empty ? konversiRawToefl('structure', pS.nilai) : null;
  const cR = pR.ok && !pR.empty ? konversiRawToefl('reading', pR.nilai) : null;

  const semuaKosong = pL.empty && pS.empty && pR.empty;
  const semuaTerisi = pL.ok && pS.ok && pR.ok && !pL.empty && !pS.empty && !pR.empty;
  const hasil = semuaTerisi
    ? hitungSkorToeflDariRaw({ raw_listening: pL.nilai, raw_structure: pS.nilai, raw_reading: pR.nilai })
    : null;
  const bisaSimpan = semuaKosong || Boolean(hasil?.skor_toefl !== null);

  const labelJenis = jenis === 'pre' ? 'Pre-test' : 'Post-test';

  const kirim = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!bisaSimpan) return;
    if (semuaKosong) {
      onTerapkan({ raw_listening: '', raw_structure: '', raw_reading: '', final_score: '' });
    } else {
      onTerapkan({
        raw_listening: String(pL.nilai),
        raw_structure: String(pS.nilai),
        raw_reading: String(pR.nilai),
        final_score: String(hasil.skor_toefl),
      });
    }
    onClose();
  };

  const rows = [
    { key: 'listening', label: TOEFL_RAW_LIMITS.listening.label, max: 50, val: rawL, set: setRawL, parsed: pL, conv: cL },
    { key: 'structure', label: TOEFL_RAW_LIMITS.structure.label, max: 40, val: rawS, set: setRawS, parsed: pS, conv: cS },
    { key: 'reading', label: TOEFL_RAW_LIMITS.reading.label, max: 50, val: rawR, set: setRawR, parsed: pR, conv: cR },
  ];

  return (
    <Modal
      title={`Input Skor ${labelJenis} TOEFL`}
      subtitle={`${peserta.nama_lengkap}${peserta.nim ? ` · ${peserta.nim}` : ''}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => { setRawL(''); setRawS(''); setRawR(''); }}
          >
            Kosongkan
          </button>
          <button type="button" className="btn btn-outline" onClick={onClose}>Batal</button>
          <button type="button" className="btn btn-primary" onClick={kirim} disabled={!bisaSimpan}>
            <Icon name="check" size={15} /> Terapkan skor
          </button>
        </>
      }
    >
      <div>
        <p className="field-hint" style={{ marginTop: 0, marginBottom: 12 }}>
          Masukkan jumlah jawaban benar (<strong>Raw Score</strong>). Nilai <strong>Converted</strong> dan <strong>Final Score</strong> dihitung otomatis sesuai tabel konversi resmi UPT Bahasa.
        </p>
        <div className="toefl-modal-table-wrap">
          <table className="toefl-modal-table">
            <thead>
              <tr>
                <th>Section</th>
                <th className="num">Raw (Benar)</th>
                <th className="num">Converted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    <strong>{row.label}</strong>
                    <span className="cell-sub">0–{row.max} soal benar</span>
                  </td>
                  <td className="num">
                    <input
                      type="number"
                      min={0}
                      max={row.max}
                      step={1}
                      className={`input input-plain nilai-input${!row.parsed.ok ? ' is-invalid' : ''}`}
                      placeholder={`0–${row.max}`}
                      value={row.val}
                      onChange={(e) => row.set(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                    />
                    {!row.parsed.ok && <span className="nilai-input-hint is-err">{row.parsed.error}</span>}
                  </td>
                  <td className="num">
                    <strong className="toefl-conv-val">{row.conv ?? '—'}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}><strong>FINAL SCORE</strong></td>
                <td className="num">
                  <strong className="toefl-final-val">{hasil ? hasil.skor_toefl : '—'}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {!semuaKosong && !semuaTerisi && (
          <p className="field-error" style={{ marginTop: 10 }}>
            Lengkapi ketiga bagian (Listening, Structure, dan Reading) atau kosongkan ketiganya.
          </p>
        )}
      </div>
    </Modal>
  );
}

const rataRata = (arr) => {
  if (!arr.length) return null;
  return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;
};

const fmtAngka = (n) => (n === null || n === undefined ? '—' : String(n).replace('.', ','));

export default function NilaiKelas({ idKelas, onTersimpan }) {
  const [detail, setDetail] = useState(null);
  const [draft, setDraft] = useState({});
  const [terpilih, setTerpilih] = useState(() => new Set());
  const [cari, setCari] = useState('');
  const [filterTab, setFilterTab] = useState('semua');
  const [urutan, setUrutan] = useState('nama');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unduhBusy, setUnduhBusy] = useState(false);
  const [gagal, setGagal] = useState(false);
  const [modalToefl, setModalToefl] = useState(null); // { peserta, jenis: 'pre'|'post' }

  const inisialisasiDraft = useCallback((pesertaList) => {
    const awal = {};
    for (const p of pesertaList) {
      awal[p.id_pendaftaran] = {
        nilai_pretest: toStr(p.nilai_pretest),
        nilai_akhir: toStr(p.nilai_akhir),
        pre_raw_listening: toStr(p.pre_raw_listening),
        pre_raw_structure: toStr(p.pre_raw_structure),
        pre_raw_reading: toStr(p.pre_raw_reading),
        post_raw_listening: toStr(p.post_raw_listening),
        post_raw_structure: toStr(p.post_raw_structure),
        post_raw_reading: toStr(p.post_raw_reading),
      };
    }
    setDraft(awal);
    setTerpilih(new Set());
  }, []);

  const loadDetail = useCallback(async () => {
    if (!idKelas) return;
    setLoading(true);
    setGagal(false);
    try {
      const res = await api.get(`/dosen/nilai/${idKelas}`);
      const d = res.data.data;
      setDetail(d);
      inisialisasiDraft(d.peserta);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat data nilai kelas');
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, [idKelas, inisialisasiDraft]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    setPage(1);
  }, [cari, filterTab, urutan, idKelas]);

  const skala = useMemo(
    () => detail?.skala || skalaNilaiPelatihan(detail?.kelas?.jenis_pelatihan),
    [detail],
  );
  const modeToefl = skala.mode === 'toefl';

  const berubahIds = useMemo(() => {
    if (!detail) return new Set();
    const s = new Set();
    for (const p of detail.peserta) {
      const d = draft[p.id_pendaftaran];
      if (!d) continue;
      if (modeToefl) {
        const rawBerubah = d.pre_raw_listening !== toStr(p.pre_raw_listening)
          || d.pre_raw_structure !== toStr(p.pre_raw_structure)
          || d.pre_raw_reading !== toStr(p.pre_raw_reading)
          || d.post_raw_listening !== toStr(p.post_raw_listening)
          || d.post_raw_structure !== toStr(p.post_raw_structure)
          || d.post_raw_reading !== toStr(p.post_raw_reading)
          || d.nilai_pretest !== toStr(p.nilai_pretest)
          || d.nilai_akhir !== toStr(p.nilai_akhir);
        if (rawBerubah) s.add(p.id_pendaftaran);
        continue;
      }
      const preSekarang = parseSkor(d.nilai_pretest, skala);
      const akhirSekarang = parseSkor(d.nilai_akhir, skala);
      const preBerubah = !preSekarang.ok ? d.nilai_pretest !== toStr(p.nilai_pretest) : preSekarang.nilai !== p.nilai_pretest;
      const akhirBerubah = !akhirSekarang.ok ? d.nilai_akhir !== toStr(p.nilai_akhir) : akhirSekarang.nilai !== p.nilai_akhir;
      if (preBerubah || akhirBerubah) {
        s.add(p.id_pendaftaran);
      }
    }
    return s;
  }, [detail, draft, skala, modeToefl]);

  useEffect(() => {
    if (berubahIds.size === 0) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [berubahIds.size]);

  const ringkasanLive = useMemo(() => {
    if (!detail) return null;
    let lengkap = 0;
    let belum_lengkap = 0;
    let meningkat = 0;
    const preList = [];
    const akhirList = [];
    const selisihList = [];

    for (const p of detail.peserta) {
      const d = draft[p.id_pendaftaran];
      const pre = parseSkor(d?.nilai_pretest ?? p.nilai_pretest, skala);
      const akhir = parseSkor(d?.nilai_akhir ?? p.nilai_akhir, skala);
      const adaPre = pre.ok && pre.nilai !== null;
      const adaAkhir = akhir.ok && akhir.nilai !== null;

      if (adaPre) preList.push(pre.nilai);
      if (adaAkhir) akhirList.push(akhir.nilai);

      if (adaPre && adaAkhir) {
        lengkap += 1;
        const delta = Math.round((akhir.nilai - pre.nilai) * 100) / 100;
        selisihList.push(delta);
        if (delta > 0) meningkat += 1;
      } else {
        belum_lengkap += 1;
      }
    }

    return {
      total: detail.peserta.length,
      lengkap,
      belum_lengkap,
      meningkat,
      rerata_pretest: rataRata(preList),
      rerata_akhir: rataRata(akhirList),
      rerata_selisih: rataRata(selisihList),
      nilai_tertinggi: akhirList.length ? Math.max(...akhirList) : null,
      nilai_terendah: akhirList.length ? Math.min(...akhirList) : null,
    };
  }, [detail, draft, skala]);

  const pesertaTampil = useMemo(() => {
    if (!detail) return [];
    const q = cari.trim().toLowerCase();
    const hasil = detail.peserta.filter((p) => {
      const d = draft[p.id_pendaftaran];
      const pre = parseSkor(d?.nilai_pretest ?? p.nilai_pretest, skala);
      const akhir = parseSkor(d?.nilai_akhir ?? p.nilai_akhir, skala);
      const sudahLengkap = pre.ok && pre.nilai !== null && akhir.ok && akhir.nilai !== null;

      if (filterTab === 'lengkap' && !sudahLengkap) return false;
      if (filterTab === 'belum_lengkap' && sudahLengkap) return false;

      if (!q) return true;
      return (
        p.nama_lengkap.toLowerCase().includes(q) ||
        (p.nim && p.nim.toLowerCase().includes(q)) ||
        (p.program_studi && p.program_studi.toLowerCase().includes(q))
      );
    });

    const salinan = [...hasil];
    salinan.sort((a, b) => {
      if (urutan === 'nilai_tinggi' || urutan === 'nilai_rendah') {
        const na = parseSkor(draft[a.id_pendaftaran]?.nilai_akhir, skala).nilai;
        const nb = parseSkor(draft[b.id_pendaftaran]?.nilai_akhir, skala).nilai;
        if (na === null && nb === null) return a.nama_lengkap.localeCompare(b.nama_lengkap);
        if (na === null) return 1;
        if (nb === null) return -1;
        return urutan === 'nilai_tinggi' ? nb - na : na - nb;
      }
      if (urutan === 'peningkatan_tinggi') {
        const preA = parseSkor(draft[a.id_pendaftaran]?.nilai_pretest, skala).nilai;
        const akhA = parseSkor(draft[a.id_pendaftaran]?.nilai_akhir, skala).nilai;
        const preB = parseSkor(draft[b.id_pendaftaran]?.nilai_pretest, skala).nilai;
        const akhB = parseSkor(draft[b.id_pendaftaran]?.nilai_akhir, skala).nilai;
        const da = preA !== null && akhA !== null ? akhA - preA : null;
        const db = preB !== null && akhB !== null ? akhB - preB : null;
        if (da === null && db === null) return a.nama_lengkap.localeCompare(b.nama_lengkap);
        if (da === null) return 1;
        if (db === null) return -1;
        return db - da;
      }
      return a.nama_lengkap.localeCompare(b.nama_lengkap);
    });
    return salinan;
  }, [detail, draft, cari, filterTab, urutan, skala]);

  const updateField = (p, field, value) => {
    setDraft((prev) => {
      const cur = prev[p.id_pendaftaran] || {
        nilai_pretest: toStr(p.nilai_pretest),
        nilai_akhir: toStr(p.nilai_akhir),
      };
      return {
        ...prev,
        [p.id_pendaftaran]: { ...cur, [field]: value },
      };
    });
  };

  const centang = (id) => setTerpilih((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const pesertaHalaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return pesertaTampil.slice(start, start + pageSize);
  }, [pesertaTampil, page, pageSize]);

  const semuaTampilTerpilih = pesertaHalaman.length > 0 && pesertaHalaman.every((p) => terpilih.has(p.id_pendaftaran));
  const sebagianTampilTerpilih = pesertaHalaman.some((p) => terpilih.has(p.id_pendaftaran)) && !semuaTampilTerpilih;

  const centangSemuaTampil = () => {
    setTerpilih((prev) => {
      const next = new Set(prev);
      if (semuaTampilTerpilih) {
        for (const p of pesertaHalaman) next.delete(p.id_pendaftaran);
      } else {
        for (const p of pesertaHalaman) next.add(p.id_pendaftaran);
      }
      return next;
    });
  };

  const kosongkanTerpilih = () => {
    if (!detail || terpilih.size === 0) return;
    setDraft((prev) => {
      const next = { ...prev };
      for (const p of detail.peserta) {
        if (!terpilih.has(p.id_pendaftaran)) continue;
        next[p.id_pendaftaran] = {
          nilai_pretest: '',
          nilai_akhir: '',
          pre_raw_listening: '',
          pre_raw_structure: '',
          pre_raw_reading: '',
          post_raw_listening: '',
          post_raw_structure: '',
          post_raw_reading: '',
        };
      }
      return next;
    });
    setTerpilih(new Set());
  };

  const unduhPdf = async () => {
    if (!detail) return;
    if (berubahIds.size > 0) {
      toast.info('Simpan perubahan nilai terlebih dahulu agar laporan PDF menampilkan data terbaru.');
      return;
    }
    setUnduhBusy(true);
    try {
      const res = await api.get(`/dosen/nilai/${idKelas}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const slug = detail.kelas.nama_kelas.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kelas';
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-nilai-${slug}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh laporan nilai');
    } finally {
      setUnduhBusy(false);
    }
  };

  const resetDraft = () => {
    if (!detail) return;
    inisialisasiDraft(detail.peserta);
  };

  const simpan = async (e) => {
    if (e) e.preventDefault();
    if (!detail || berubahIds.size === 0) return;

    const payload = [];
    for (const p of detail.peserta) {
      if (!berubahIds.has(p.id_pendaftaran)) continue;
      const d = draft[p.id_pendaftaran];
      if (modeToefl) {
        payload.push({
          id_pendaftaran: p.id_pendaftaran,
          pre_raw_listening: d.pre_raw_listening === '' ? null : Number(d.pre_raw_listening),
          pre_raw_structure: d.pre_raw_structure === '' ? null : Number(d.pre_raw_structure),
          pre_raw_reading: d.pre_raw_reading === '' ? null : Number(d.pre_raw_reading),
          post_raw_listening: d.post_raw_listening === '' ? null : Number(d.post_raw_listening),
          post_raw_structure: d.post_raw_structure === '' ? null : Number(d.post_raw_structure),
          post_raw_reading: d.post_raw_reading === '' ? null : Number(d.post_raw_reading),
        });
      } else {
        const pretest = parseSkor(d.nilai_pretest, skala);
        const akhir = parseSkor(d.nilai_akhir, skala);
        if (!pretest.ok || !akhir.ok) {
          toast.error(`Nilai ${p.nama_lengkap} harus berupa angka antara ${skala.min} sampai ${skala.maks}`);
          return;
        }
        payload.push({
          id_pendaftaran: p.id_pendaftaran,
          nilai_pretest: pretest.nilai,
          nilai_akhir: akhir.nilai,
        });
      }
    }

    setSaving(true);
    try {
      const res = await api.put(`/dosen/nilai/${idKelas}`, { nilai: payload });
      toast.success(res.data.message);
      if (res.data.data) {
        setDetail(res.data.data);
        inisialisasiDraft(res.data.data.peserta);
      } else {
        await loadDetail();
      }
      if (onTersimpan) onTersimpan();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan nilai');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !detail) {
    return <p className="table-message">Memuat data evaluasi peserta...</p>;
  }

  if (gagal && !detail) {
    return (
      <div className="table-message">
        <p>Gagal memuat data nilai kelas.</p>
        <button type="button" className="btn btn-soft btn-sm" onClick={loadDetail}>Coba lagi</button>
      </div>
    );
  }

  if (!detail || !ringkasanLive) return null;
  const kelasDibatalkan = detail.kelas.status === 'dibatalkan';
  const terkunci = saving || kelasDibatalkan;

  return (
    <>
      <form className="panel" onSubmit={simpan}>
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Evaluasi nilai peserta</h2>
            <p className="panel-sub">
              {kelasDibatalkan
                ? 'Kelas dibatalkan — pengisian nilai dinonaktifkan.'
                : 'Catat nilai pre-test (awal) dan post-test (nilai akhir) untuk memantau perkembangan kemampuan peserta'}
            </p>
          </div>
          <div className="action-group">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={unduhPdf}
              disabled={detail.peserta.length === 0 || unduhBusy || saving}
            >
              <Icon name="download" size={15} /> {unduhBusy ? 'Menyiapkan PDF...' : 'Unduh Laporan (PDF)'}
            </button>
          </div>
        </header>

        {/* Statistik Evaluasi Kelas (Pre-test vs Post-test & Rentang) */}
        <div className="nilai-stat-strip">
          <div className="nilai-stat-box">
            <span>Rerata Pre-test</span>
            <strong>{fmtAngka(ringkasanLive.rerata_pretest)}</strong>
            <small>Nilai awal sebelum pelatihan</small>
          </div>
          <div className="nilai-stat-box">
            <span>Rerata Nilai Akhir</span>
            <strong>{fmtAngka(ringkasanLive.rerata_akhir)}</strong>
            <small>Nilai evaluasi akhir (post-test)</small>
          </div>
          <div className="nilai-stat-box">
            <span>Rerata Peningkatan (Δ)</span>
            <strong
              style={{
                color:
                  ringkasanLive.rerata_selisih > 0
                    ? 'var(--success)'
                    : ringkasanLive.rerata_selisih < 0
                      ? 'var(--danger)'
                      : undefined,
              }}
            >
              {ringkasanLive.rerata_selisih === null
                ? '—'
                : `${ringkasanLive.rerata_selisih > 0 ? '+' : ''}${fmtAngka(ringkasanLive.rerata_selisih)}`}
            </strong>
            <small>Selisih post-test vs pre-test</small>
          </div>
          <div className="nilai-stat-box">
            <span>Rentang Nilai Akhir</span>
            <strong>
              {ringkasanLive.nilai_terendah === null
                ? '—'
                : `${fmtAngka(ringkasanLive.nilai_terendah)} – ${fmtAngka(ringkasanLive.nilai_tertinggi)}`}
            </strong>
            <small>Terendah s.d. tertinggi</small>
          </div>
        </div>

        {/* Filter Tab, Pencarian & Pengurutan */}
        <div className="nilai-toolbar">
          <div className="tabs" role="tablist" aria-label="Filter status evaluasi peserta">
            {[
              { id: 'semua', label: 'Semua', count: ringkasanLive.total },
              { id: 'lengkap', label: 'Lengkap', count: ringkasanLive.lengkap },
              { id: 'belum_lengkap', label: 'Belum lengkap', count: ringkasanLive.belum_lengkap },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filterTab === t.id}
                className={`tab${filterTab === t.id ? ' active' : ''}`}
                onClick={() => setFilterTab(t.id)}
              >
                {t.label}
                <span className="tab-count">{t.count}</span>
              </button>
            ))}
          </div>

          <div className="nilai-toolbar-kanan">
            <div className="input-wrap nilai-search">
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari nama, NIM, atau prodi..."
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                aria-label="Cari peserta"
              />
            </div>
            <select
              className="input input-plain select"
              value={urutan}
              onChange={(e) => setUrutan(e.target.value)}
              aria-label="Urutkan peserta"
            >
              <option value="nama">Urut: Nama (A–Z)</option>
              <option value="nilai_tinggi">Urut: Nilai akhir tertinggi</option>
              <option value="nilai_rendah">Urut: Nilai akhir terendah</option>
              <option value="peningkatan_tinggi">Urut: Peningkatan (Δ) tertinggi</option>
            </select>
          </div>
        </div>

        {/* Bilah Aksi Massal */}
        {terpilih.size > 0 && (
          <div className="bulk-bar presensi-massal">
            <span><strong>{terpilih.size}</strong> peserta dipilih</span>
            <div className="bulk-bar-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={kosongkanTerpilih} disabled={saving}>
                Kosongkan nilai terpilih
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setTerpilih(new Set())} disabled={saving}>
                Batal pilih
              </button>
            </div>
          </div>
        )}

        {detail.peserta.length === 0 ? (
          <EmptyState
            icon="users"
            title="Belum ada peserta terverifikasi"
            text="Peserta muncul setelah pembayaran pendaftarannya diverifikasi oleh admin."
          />
        ) : pesertaTampil.length === 0 ? (
          <EmptyState
            icon="search"
            title="Tidak ada peserta yang cocok"
            text="Coba ubah tab filter atau kata kunci pencarian."
          />
        ) : (
          <>
            <div className="table-wrap presensi-table-wrap">
              <table className="table presensi-table">
                <thead>
                  <tr>
                    <th className="col-pilih">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua peserta di halaman ini"
                        checked={semuaTampilTerpilih}
                        ref={(el) => { if (el) el.indeterminate = sebagianTampilTerpilih; }}
                        onChange={centangSemuaTampil}
                        disabled={saving}
                      />
                    </th>
                    <th>Peserta</th>
                    <th>Pre-test ({skala.label})</th>
                    <th>Post-test ({skala.label})</th>
                    <th>Perkembangan (Δ)</th>
                    <th>Status penilaian</th>
                  </tr>
                </thead>
                <tbody>
                  {pesertaHalaman.map((p) => {
                    const d = draft[p.id_pendaftaran] || {
                      nilai_pretest: toStr(p.nilai_pretest),
                      nilai_akhir: toStr(p.nilai_akhir),
                      pre_raw_listening: toStr(p.pre_raw_listening),
                      pre_raw_structure: toStr(p.pre_raw_structure),
                      pre_raw_reading: toStr(p.pre_raw_reading),
                      post_raw_listening: toStr(p.post_raw_listening),
                      post_raw_structure: toStr(p.post_raw_structure),
                      post_raw_reading: toStr(p.post_raw_reading),
                    };
                    const berubah = berubahIds.has(p.id_pendaftaran);
                    const dipilih = terpilih.has(p.id_pendaftaran);
                    const rincianPre = modeToefl ? hitungRincianDraft(d.pre_raw_listening, d.pre_raw_structure, d.pre_raw_reading) : null;
                    const rincianPost = modeToefl ? hitungRincianDraft(d.post_raw_listening, d.post_raw_structure, d.post_raw_reading) : null;
                    const preParsed = parseSkor(d.nilai_pretest, skala);
                    const akhirParsed = parseSkor(d.nilai_akhir, skala);
                    const selisih = preParsed.ok && akhirParsed.ok && preParsed.nilai !== null && akhirParsed.nilai !== null
                      ? Math.round((akhirParsed.nilai - preParsed.nilai) * 100) / 100
                      : null;
                    const stEval = statusEvaluasi(preParsed.nilai, akhirParsed.nilai);

                    return (
                      <tr
                        key={p.id_pendaftaran}
                        className={`${berubah ? 'is-berubah' : ''}${dipilih ? ' is-dipilih' : ''}`}
                      >
                        <td className="col-pilih">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${p.nama_lengkap}`}
                            checked={dipilih}
                            onChange={() => centang(p.id_pendaftaran)}
                            disabled={terkunci}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <AvatarPeserta nama={p.nama_lengkap} foto={p.foto_profil} />
                            <div style={{ minWidth: 0 }}>
                              <p className="cell-title">{p.nama_lengkap}</p>
                              <p className="cell-sub">
                                {[p.nim, p.program_studi].filter(Boolean).join(' · ') || 'Peserta umum'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td>
                          {modeToefl ? (
                            <div className="toefl-cell-box">
                              <div className="toefl-cell-top">
                                <strong>{preParsed.nilai !== null ? fmtAngka(preParsed.nilai) : '—'}</strong>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => setModalToefl({ peserta: p, jenis: 'pre' })}
                                  disabled={terkunci}
                                >
                                  {rincianPre || preParsed.nilai !== null ? 'Ubah' : 'Isi'}
                                </button>
                              </div>
                              {rincianPre && (
                                <span className="toefl-cell-sub">
                                  L:{rincianPre.nilai_listening} · S:{rincianPre.nilai_structure} · R:{rincianPre.nilai_reading}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="nilai-input-cell">
                              <input
                                type="number"
                                min={skala.min}
                                max={skala.maks}
                                step={skala.step}
                                className={`input input-plain nilai-input${!preParsed.ok ? ' is-invalid' : ''}`}
                                placeholder={skala.label}
                                aria-label={`Nilai pre-test ${p.nama_lengkap}`}
                                value={d.nilai_pretest}
                                onChange={(e) => updateField(p, 'nilai_pretest', e.target.value)}
                                onWheel={(e) => e.currentTarget.blur()}
                                disabled={terkunci}
                              />
                              {!preParsed.ok && <span className="nilai-input-hint is-err">Isi {skala.label}</span>}
                            </div>
                          )}
                        </td>
                        <td>
                          {modeToefl ? (
                            <div className="toefl-cell-box">
                              <div className="toefl-cell-top">
                                <strong>{akhirParsed.nilai !== null ? fmtAngka(akhirParsed.nilai) : '—'}</strong>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => setModalToefl({ peserta: p, jenis: 'post' })}
                                  disabled={terkunci}
                                >
                                  {rincianPost || akhirParsed.nilai !== null ? 'Ubah' : 'Isi'}
                                </button>
                              </div>
                              {rincianPost && (
                                <span className="toefl-cell-sub">
                                  L:{rincianPost.nilai_listening} · S:{rincianPost.nilai_structure} · R:{rincianPost.nilai_reading}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="nilai-input-cell">
                              <input
                                type="number"
                                min={skala.min}
                                max={skala.maks}
                                step={skala.step}
                                className={`input input-plain nilai-input${!akhirParsed.ok ? ' is-invalid' : ''}`}
                                placeholder={skala.label}
                                aria-label={`Nilai akhir ${p.nama_lengkap}`}
                                value={d.nilai_akhir}
                                onChange={(e) => updateField(p, 'nilai_akhir', e.target.value)}
                                onWheel={(e) => e.currentTarget.blur()}
                                disabled={terkunci}
                              />
                              {!akhirParsed.ok && <span className="nilai-input-hint is-err">Isi {skala.label}</span>}
                            </div>
                          )}
                        </td>
                        <td className="nowrap">
                          {selisih === null ? (
                            <span className="cell-sub">—</span>
                          ) : (
                            <span className={`nilai-selisih ${selisih > 0 ? 'is-naik' : selisih < 0 ? 'is-turun' : 'is-tetap'}`}>
                              {selisih > 0 ? `+${fmtAngka(selisih)}` : selisih < 0 ? fmtAngka(selisih) : '0'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${stEval.badge}`}>
                            {stEval.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="presensi-pagination-wrap">
              <Pagination
                total={pesertaTampil.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>

            {!kelasDibatalkan && (
              <footer className="presensi-simpan">
                <span>
                  {berubahIds.size > 0 ? `${berubahIds.size} perubahan nilai peserta belum disimpan` : ''}
                </span>
                <div className="action-group">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={resetDraft}
                    disabled={saving || berubahIds.size === 0}
                  >
                    Batalkan
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={saving || berubahIds.size === 0}
                  >
                    <Icon name="check" size={15} /> {saving ? 'Menyimpan...' : 'Simpan perubahan'}
                  </button>
                </div>
              </footer>
            )}
          </>
        )}
      </form>

      {modalToefl && (
        <ModalInputToefl
          peserta={modalToefl.peserta}
          jenis={modalToefl.jenis}
          awal={(() => {
            const cur = draft[modalToefl.peserta.id_pendaftaran] || {};
            return modalToefl.jenis === 'pre'
              ? { raw_listening: cur.pre_raw_listening, raw_structure: cur.pre_raw_structure, raw_reading: cur.pre_raw_reading }
              : { raw_listening: cur.post_raw_listening, raw_structure: cur.post_raw_structure, raw_reading: cur.post_raw_reading };
          })()}
          onTerapkan={(val) => {
            const idP = modalToefl.peserta.id_pendaftaran;
            setDraft((prev) => {
              const cur = prev[idP] || {};
              if (modalToefl.jenis === 'pre') {
                return {
                  ...prev,
                  [idP]: {
                    ...cur,
                    pre_raw_listening: val.raw_listening,
                    pre_raw_structure: val.raw_structure,
                    pre_raw_reading: val.raw_reading,
                    nilai_pretest: val.final_score,
                  },
                };
              }
              return {
                ...prev,
                [idP]: {
                  ...cur,
                  post_raw_listening: val.raw_listening,
                  post_raw_structure: val.raw_structure,
                  post_raw_reading: val.raw_reading,
                  nilai_akhir: val.final_score,
                },
              };
            });
          }}
          onClose={() => setModalToefl(null)}
        />
      )}
    </>
  );
}
