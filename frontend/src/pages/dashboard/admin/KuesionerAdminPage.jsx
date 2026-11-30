// Manajemen Instrumen Pertanyaan & Monitoring Kuesioner Pelatihan (Admin UPT)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS } from '../../../config/pelatihan.js';

const SKALA_LIKERT = [
  { skor: 1, label: 'Sangat Kurang' },
  { skor: 2, label: 'Kurang' },
  { skor: 3, label: 'Cukup' },
  { skor: 4, label: 'Baik' },
  { skor: 5, label: 'Sangat Baik' },
];

const BADGE_PREDIKAT = {
  sangat_baik: 'badge-success',
  baik: 'badge-accent',
  cukup: 'badge-warning',
  kurang: 'badge-danger',
  belum: 'badge-muted',
};

const BADGE_PERIODE = {
  dibuka: { label: 'Terbuka', badge: 'badge-success' },
  belum_dibuka: { label: 'Belum dibuka', badge: 'badge-warning' },
  ditutup: { label: 'Ditutup', badge: 'badge-muted' },
};

const fmtSkor = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2).replace('.', ','));

function PertanyaanFormModal({ target, urutanDefault, onClose, onSaved }) {
  const isEdit = Boolean(target && target.id_pertanyaan);
  const [teks, setTeks] = useState(isEdit ? target.teks_pertanyaan : '');
  const [urutan, setUrutan] = useState(isEdit ? target.urutan : urutanDefault);
  const [aktif, setAktif] = useState(isEdit ? target.aktif : true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const bersih = teks.replace(/\s+/g, ' ').trim();
    if (bersih.length < 5 || bersih.length > 255) {
      setError('Teks pertanyaan harus 5–255 karakter');
      return;
    }
    const noUrut = Number(urutan);
    if (!Number.isInteger(noUrut) || noUrut < 1 || noUrut > 100) {
      setError('Nomor urutan harus bilangan bulat 1–100');
      return;
    }

    setSaving(true);
    try {
      const payload = { teks_pertanyaan: bersih, urutan: noUrut, aktif };
      const res = isEdit
        ? await api.put(`/admin-pelatihan/kuesioner/${target.id_pertanyaan}`, payload)
        : await api.post('/admin-pelatihan/kuesioner', payload);
      toast.success(res.data.message);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan pertanyaan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? 'Ubah pertanyaan kuesioner' : 'Tambah pertanyaan kuesioner'}
      subtitle="Pertanyaan aktif akan ditampilkan dengan skala Likert 1–5 pada kuesioner evaluasi dosen di Ruang Kelas mahasiswa."
      onClose={onClose}
      busy={saving}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Batal</button>
          <button type="submit" form="form-pertanyaan-kuesioner" className="btn btn-primary" disabled={saving}>
            {saving ? 'Menyimpan...' : isEdit ? 'Simpan perubahan' : 'Tambah pertanyaan'}
          </button>
        </>
      }
    >
      <form id="form-pertanyaan-kuesioner" className="form-grid" onSubmit={submit} noValidate>
        <div className="field field-full">
          <label className="field-label" htmlFor="teks-pertanyaan">Teks instrumen pertanyaan</label>
          <textarea
            id="teks-pertanyaan"
            className="input textarea"
            rows={3}
            maxLength={255}
            placeholder="Contoh: Kemampuan dosen dalam menyampaikan materi pelatihan secara jelas dan sistematis"
            value={teks}
            onChange={(e) => { setTeks(e.target.value); setError(''); }}
            autoFocus
            disabled={saving}
          />
          {error ? (
            <span className="field-error">{error}</span>
          ) : (
            <span className="field-hint">{teks.length}/255 karakter</span>
          )}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="urutan-pertanyaan">Nomor urutan tampil</label>
          <input
            id="urutan-pertanyaan"
            type="number"
            min="1"
            max="100"
            className="input input-plain"
            value={urutan}
            onChange={(e) => setUrutan(e.target.value)}
            disabled={saving}
          />
          <span className="field-hint">Urutan dari kecil ke besar</span>
        </div>

        <div className="field">
          <span className="field-label">Status tampilan</span>
          <div className="segmented" role="radiogroup" aria-label="Status pertanyaan">
            <label className={aktif ? 'active' : ''}>
              <input
                type="radio"
                name="status_aktif"
                checked={aktif}
                onChange={() => setAktif(true)}
                disabled={saving}
              />
              Aktif (Tampil)
            </label>
            <label className={!aktif ? 'active' : ''}>
              <input
                type="radio"
                name="status_aktif"
                checked={!aktif}
                onChange={() => setAktif(false)}
                disabled={saving}
              />
              Nonaktif (Arsip)
            </label>
          </div>
          <span className="field-hint">Hanya pertanyaan aktif yang diisi peserta</span>
        </div>
      </form>
    </Modal>
  );
}

function PratinjauMahasiswaModal({ pertanyaanAktif, onClose }) {
  const [contohSkor, setContohSkor] = useState({});

  return (
    <Modal
      title="Pratinjau Kuesioner Mahasiswa"
      subtitle="Tampilan formulir evaluasi dosen yang dilihat oleh mahasiswa pada tab Kuesioner di Ruang Kelas."
      onClose={onClose}
      size="lg"
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Tutup pratinjau
        </button>
      }
    >
      {pertanyaanAktif.length === 0 ? (
        <EmptyState
          icon="alert"
          title="Belum ada pertanyaan aktif"
          text="Aktifkan minimal satu pertanyaan agar formulir kuesioner dapat diisi oleh mahasiswa."
        />
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          <ol className="kuesioner-form-pertanyaan" style={{ marginBottom: 0 }}>
            {pertanyaanAktif.map((q, idx) => {
              const nilai = contohSkor[q.id_pertanyaan] || 5;
              return (
                <li key={q.id_pertanyaan} className="kuesioner-form-item">
                  <div className="kuesioner-instrumen-judul">
                    <span className="ke-badge">{idx + 1}</span>
                    <strong>{q.teks_pertanyaan}</strong>
                  </div>
                  <div className="kuesioner-likert-group">
                    {SKALA_LIKERT.map((s) => (
                      <button
                        key={s.skor}
                        type="button"
                        className={`kuesioner-likert-btn${nilai === s.skor ? ' is-selected' : ''}`}
                        onClick={() => setContohSkor((p) => ({ ...p, [q.id_pertanyaan]: s.skor }))}
                      >
                        <strong>★ {s.skor}</strong>
                        <small>{s.label}</small>
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="field">
            <span className="field-label">Komentar, saran, atau masukan untuk dosen (opsional)</span>
            <textarea
              className="input textarea"
              rows={2}
              disabled
              placeholder="Tuliskan kesan atau masukan membangun mengenai metode pengajaran dosen..."
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

function KuesionerAdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [tab, setTabState] = useState(() => (searchParams.get('tab') === 'monitoring' ? 'monitoring' : 'instrumen'));
  const setTab = (next) => {
    setTabState(next);
    setSearchParams(next === 'monitoring' ? { tab: 'monitoring' } : {}, { replace: true });
  };
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [pageInstrumen, setPageInstrumen] = useState(1);
  const [pageSizeInstrumen, setPageSizeInstrumen] = useState(10);
  const [cariKelas, setCariKelas] = useState('');
  const [filterJenisKelas, setFilterJenisKelas] = useState('semua');
  const [filterStatusKelas, setFilterStatusKelas] = useState('semua');
  const [pageKelas, setPageKelas] = useState(1);
  const [pageSizeKelas, setPageSizeKelas] = useState(10);
  const [cariDosen, setCariDosen] = useState('');
  const [filterPredikat, setFilterPredikat] = useState('semua');
  const [pageDosen, setPageDosen] = useState(1);
  const [pageSizeDosen, setPageSizeDosen] = useState(10);
  const [unduhBusy, setUnduhBusy] = useState(false);
  const [modalForm, setModalForm] = useState(null); // null | 'baru' | objek pertanyaan
  const [pratinjau, setPratinjau] = useState(false);
  const [targetHapus, setTargetHapus] = useState(null);
  const [sibukId, setSibukId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setGagal(false);
    try {
      const res = await api.get('/admin-pelatihan/kuesioner');
      setData(res.data.data);
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pertanyaanList = data?.pertanyaan || [];
  const pertanyaanAktif = useMemo(() => pertanyaanList.filter((q) => q.aktif), [pertanyaanList]);
  const existingTexts = useMemo(
    () => new Set(pertanyaanList.map((q) => q.teks_pertanyaan.toLowerCase())),
    [pertanyaanList]
  );

  useEffect(() => {
    setPageInstrumen(1);
  }, [cari, filterStatus]);

  useEffect(() => {
    setPageKelas(1);
  }, [cariKelas, filterJenisKelas, filterStatusKelas]);

  useEffect(() => {
    setPageDosen(1);
  }, [cariDosen, filterPredikat]);

  const rekapPengajarTampil = useMemo(() => {
    const list = data?.rekap_pengajar || [];
    const q = cariDosen.trim().toLowerCase();
    return list.filter((p) => {
      if (filterPredikat !== 'semua' && p.predikat?.kode !== filterPredikat) return false;
      if (!q) return true;
      return (
        p.nama_lengkap.toLowerCase().includes(q)
        || (p.kelas || []).some((kl) => kl.toLowerCase().includes(q))
      );
    });
  }, [data, cariDosen, filterPredikat]);

  const rekapPengajarHalaman = useMemo(() => {
    const start = (pageDosen - 1) * pageSizeDosen;
    return rekapPengajarTampil.slice(start, start + pageSizeDosen);
  }, [rekapPengajarTampil, pageDosen, pageSizeDosen]);

  const pertanyaanTampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return pertanyaanList.filter((item) => {
      if (filterStatus === 'aktif' && !item.aktif) return false;
      if (filterStatus === 'nonaktif' && item.aktif) return false;
      if (!q) return true;
      return item.teks_pertanyaan.toLowerCase().includes(q);
    });
  }, [pertanyaanList, cari, filterStatus]);

  const pertanyaanHalaman = useMemo(() => {
    const start = (pageInstrumen - 1) * pageSizeInstrumen;
    return pertanyaanTampil.slice(start, start + pageSizeInstrumen);
  }, [pertanyaanTampil, pageInstrumen, pageSizeInstrumen]);

  const rekapKelasTampil = useMemo(() => {
    const list = data?.rekap_kelas || [];
    const q = cariKelas.trim().toLowerCase();
    return list.filter((k) => {
      if (filterJenisKelas !== 'semua' && k.jenis_pelatihan !== filterJenisKelas) return false;
      if (filterStatusKelas !== 'semua' && k.status !== filterStatusKelas) return false;
      if (!q) return true;
      return (
        k.nama_kelas.toLowerCase().includes(q)
        || (k.pengajar || []).some((pg) => pg.toLowerCase().includes(q))
      );
    });
  }, [data, cariKelas, filterJenisKelas, filterStatusKelas]);

  const rekapKelasHalaman = useMemo(() => {
    const start = (pageKelas - 1) * pageSizeKelas;
    return rekapKelasTampil.slice(start, start + pageSizeKelas);
  }, [rekapKelasTampil, pageKelas, pageSizeKelas]);

  const unduhRekapPdf = async () => {
    setUnduhBusy(true);
    try {
      const res = await api.get('/admin-pelatihan/kuesioner/pdf', { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rekap-kuesioner-evaluasi-upt-bahasa.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh rekap evaluasi PDF');
    } finally {
      setUnduhBusy(false);
    }
  };

  const toggleAktif = async (item) => {
    setSibukId(item.id_pertanyaan);
    try {
      const res = await api.put(`/admin-pelatihan/kuesioner/${item.id_pertanyaan}`, {
        aktif: !item.aktif,
      });
      toast.success(res.data.message);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status pertanyaan');
    } finally {
      setSibukId(null);
    }
  };

  const geserUrutan = async (index, arah) => {
    const targetIdx = index + arah;
    if (targetIdx < 0 || targetIdx >= pertanyaanList.length) return;
    const salinan = [...pertanyaanList];
    const [pindah] = salinan.splice(index, 1);
    salinan.splice(targetIdx, 0, pindah);

    const daftar = salinan.map((q, idx) => ({
      id_pertanyaan: q.id_pertanyaan,
      urutan: idx + 1,
    }));

    setSibukId(pindah.id_pertanyaan);
    try {
      await api.put('/admin-pelatihan/kuesioner/urutan', { daftar });
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui urutan');
    } finally {
      setSibukId(null);
    }
  };

  const konfirmasiHapus = async () => {
    if (!targetHapus) return;
    setSibukId(targetHapus.id_pertanyaan);
    try {
      const res = await api.delete(`/admin-pelatihan/kuesioner/${targetHapus.id_pertanyaan}`);
      toast.success(res.data.message);
      setTargetHapus(null);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus pertanyaan');
    } finally {
      setSibukId(null);
    }
  };

  const nonaktifkanDariModalHapus = async () => {
    if (!targetHapus) return;
    const item = targetHapus;
    setTargetHapus(null);
    await toggleAktif(item);
  };

  if (loading && !data) return <p className="table-message">Memuat data kuesioner pelatihan...</p>;
  if (gagal && !data) {
    return (
      <div className="table-message">
        <p>Gagal memuat manajemen kuesioner pelatihan.</p>
        <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
      </div>
    );
  }

  const { ringkasan, rekap_pengajar: rekapPengajar, rekap_kelas: rekapKelas } = data;
  const sedangFilter = Boolean(cari.trim() || filterStatus !== 'semua');

  let bobotSkor = 0;
  let totalResp = 0;
  for (const p of rekapPengajar) {
    if (p.rerata_skor !== null && p.responden > 0) {
      bobotSkor += p.rerata_skor * p.responden;
      totalResp += p.responden;
    }
  }
  const rerataGlobal = totalResp > 0 ? bobotSkor / totalResp : null;
  const kelasTerisi = rekapKelas.filter((k) => k.isian_kuesioner > 0).length;

  return (
    <>
      <PageHeader
        eyebrow="Pelatihan / Kuesioner evaluasi"
        title="Kuesioner pelatihan & instrumen evaluasi"
        subtitle={
          tab === 'instrumen'
            ? 'Kelola daftar pertanyaan kuesioner (skala Likert 1–5) yang diisi oleh mahasiswa untuk mengevaluasi dosen pengajar.'
            : 'Pantau rekapitulasi skor evaluasi dosen pengajar dan tingkat partisipasi kuesioner di setiap kelas.'
        }
        action={
          tab === 'instrumen' ? (
            <div className="action-group">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPratinjau(true)}>
                <Icon name="eye" size={16} /> Pratinjau mahasiswa
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalForm('baru')}>
                <Icon name="plus" size={16} /> Tambah pertanyaan
              </button>
            </div>
          ) : (
            <div className="action-group">
              <button type="button" className="btn btn-outline btn-sm" onClick={unduhRekapPdf} disabled={unduhBusy}>
                <Icon name="download" size={16} /> {unduhBusy ? 'Menyiapkan PDF...' : 'Unduh Rekap (PDF)'}
              </button>
            </div>
          )
        }
      />

      <div className="tabs" role="tablist" aria-label="Menu kuesioner pelatihan">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'instrumen'}
          className={`tab${tab === 'instrumen' ? ' active' : ''}`}
          onClick={() => setTab('instrumen')}
        >
          <Icon name="clipboard" size={16} /> Instrumen pertanyaan
          <span className="tab-count">{ringkasan.total_pertanyaan}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'monitoring'}
          className={`tab${tab === 'monitoring' ? ' active' : ''}`}
          onClick={() => setTab('monitoring')}
        >
          <Icon name="chart" size={16} /> Monitoring evaluasi dosen &amp; kelas
          <span className="tab-count">{ringkasan.total_isian_kuesioner}</span>
        </button>
      </div>

      {tab === 'instrumen' ? (
        <>
        <div className="nilai-stat-strip">
          <div className="nilai-stat-box">
            <span>Total Instrumen</span>
            <strong>{ringkasan.total_pertanyaan}</strong>
            <small>Butir pertanyaan kuesioner</small>
          </div>
          <div className="nilai-stat-box">
            <span>Pertanyaan Aktif</span>
            <strong>{ringkasan.pertanyaan_aktif}</strong>
            <small>Ditampilkan ke mahasiswa</small>
          </div>
          <div className="nilai-stat-box">
            <span>Nonaktif (Arsip)</span>
            <strong>{ringkasan.pertanyaan_nonaktif}</strong>
            <small>Disembunyikan dari formulir</small>
          </div>
        </div>

        <section className="panel">
          <div className="presensi-filter-bar">
            <div className="input-wrap">
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari teks pertanyaan kuesioner..."
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                aria-label="Cari pertanyaan kuesioner"
              />
            </div>
            <select
              className="input input-plain select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter status pertanyaan"
            >
              <option value="semua">Semua status ({ringkasan.total_pertanyaan})</option>
              <option value="aktif">Aktif ({ringkasan.pertanyaan_aktif})</option>
              <option value="nonaktif">Nonaktif ({ringkasan.pertanyaan_nonaktif})</option>
            </select>
          </div>

          {pertanyaanList.length === 0 ? (
            <EmptyState
              icon="clipboard"
              title="Belum ada instrumen pertanyaan"
              text='Klik "Tambah pertanyaan" untuk membuat butir pertanyaan kuesioner evaluasi pertama.'
            />
          ) : pertanyaanTampil.length === 0 ? (
            <EmptyState
              icon="search"
              title="Tidak ada pertanyaan yang cocok"
              text="Ubah kata kunci pencarian atau filter status."
            />
          ) : (
            <>
              <div className="table-wrap presensi-table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 110 }}>Urutan</th>
                      <th>Teks Pertanyaan Kuesioner</th>
                      <th>Respons &amp; Rerata</th>
                      <th>Status</th>
                      <th className="actions"><span className="sr-only">Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pertanyaanHalaman.map((q) => {
                    const idxAsli = pertanyaanList.findIndex((x) => x.id_pertanyaan === q.id_pertanyaan);
                    const sibuk = sibukId === q.id_pertanyaan;
                    return (
                      <tr key={q.id_pertanyaan} className={!q.aktif ? 'is-muted' : ''}>
                        <td className="nowrap">
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="ke-badge">{q.urutan}</span>
                            {!sedangFilter && (
                              <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
                                <button
                                  type="button"
                                  className="icon-action"
                                  style={{ width: 22, height: 18, fontSize: 10, margin: 0 }}
                                  onClick={() => geserUrutan(idxAsli, -1)}
                                  disabled={sibuk || idxAsli === 0}
                                  title="Geser ke atas"
                                  aria-label={`Geser pertanyaan ${q.urutan} ke atas`}
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  className="icon-action"
                                  style={{ width: 22, height: 18, fontSize: 10, margin: 0 }}
                                  onClick={() => geserUrutan(idxAsli, 1)}
                                  disabled={sibuk || idxAsli === pertanyaanList.length - 1}
                                  title="Geser ke bawah"
                                  aria-label={`Geser pertanyaan ${q.urutan} ke bawah`}
                                >
                                  ▼
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <p className="cell-title">{q.teks_pertanyaan}</p>
                        </td>
                        <td className="nowrap">
                          {q.jumlah_jawaban > 0 ? (
                            <div>
                              <span className="kuesioner-skor-chip">★ {fmtSkor(q.rata_rata)} / 5,00</span>
                              <p className="cell-sub" style={{ marginTop: 2 }}>{q.jumlah_jawaban} jawaban mahasiswa</p>
                            </div>
                          ) : (
                            <span className="cell-sub">Belum ada jawaban</span>
                          )}
                        </td>
                        <td className="nowrap">
                          <span className={`badge ${q.aktif ? 'badge-success' : 'badge-muted'}`}>
                            {q.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="actions nowrap">
                          <button
                            type="button"
                            className="icon-action"
                            onClick={() => setModalForm(q)}
                            disabled={sibuk}
                            aria-label={`Ubah pertanyaan ${q.urutan}`}
                            title="Ubah pertanyaan"
                          >
                            <Icon name="pencil" size={17} />
                          </button>
                          <button
                            type="button"
                            className="icon-action danger"
                            onClick={() => setTargetHapus(q)}
                            disabled={sibuk}
                            aria-label={`Hapus pertanyaan ${q.urutan}`}
                            title="Hapus pertanyaan"
                          >
                            <Icon name="trash" size={17} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="presensi-pagination-wrap">
              <Pagination
                total={pertanyaanTampil.length}
                page={pageInstrumen}
                pageSize={pageSizeInstrumen}
                onPageChange={setPageInstrumen}
                onPageSizeChange={setPageSizeInstrumen}
              />
            </div>
            </>
          )}
        </section>
        </>
      ) : (
        /* Tab 2: Monitoring Evaluasi Dosen & Status Kuesioner per Kelas (lebar penuh) */
        <>
        <div className="nilai-stat-strip">
          <div className="nilai-stat-box">
            <span>Kuesioner Terisi</span>
            <strong>{ringkasan.total_isian_kuesioner}</strong>
            <small>Total evaluasi masuk</small>
          </div>
          <div className="nilai-stat-box">
            <span>Rata-rata Skor</span>
            <strong>{fmtSkor(rerataGlobal)}</strong>
            <small>{rerataGlobal !== null ? 'Dari skala 5,00' : 'Belum ada penilaian'}</small>
          </div>
          <div className="nilai-stat-box">
            <span>Dosen Dievaluasi</span>
            <strong>{rekapPengajar.length}</strong>
            <small>Pengajar memiliki penilaian</small>
          </div>
          <div className="nilai-stat-box">
            <span>Kelas Terpantau</span>
            <strong>{rekapKelas.length}</strong>
            <small>{kelasTerisi} kelas sudah terisi</small>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 20 }}>
          <section className="panel">
            <header className="panel-head">
              <div>
                <h2 className="panel-title">Rekap evaluasi per dosen pengajar</h2>
                <p className="panel-sub">Rata-rata skor kuesioner dari seluruh kelas yang diampu</p>
              </div>
            </header>

            {rekapPengajar.length > 0 && (
              <div className="presensi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama dosen atau kelas..."
                    value={cariDosen}
                    onChange={(e) => setCariDosen(e.target.value)}
                    aria-label="Cari dosen"
                  />
                </div>
                <select
                  className="input input-plain select"
                  value={filterPredikat}
                  onChange={(e) => setFilterPredikat(e.target.value)}
                  aria-label="Filter predikat dosen"
                >
                  <option value="semua">Semua predikat ({rekapPengajar.length})</option>
                  <option value="sangat_baik">Sangat Baik</option>
                  <option value="baik">Baik</option>
                  <option value="cukup">Cukup</option>
                  <option value="kurang">Perlu Peningkatan</option>
                </select>
              </div>
            )}

            {rekapPengajar.length === 0 ? (
              <EmptyState
                icon="award"
                title="Belum ada kuesioner yang masuk"
                text="Rekapitulasi nilai evaluasi per dosen akan muncul setelah mahasiswa mengisi kuesioner di Ruang Kelas."
              />
            ) : rekapPengajarTampil.length === 0 ? (
              <EmptyState icon="search" title="Dosen tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter predikat." />
            ) : (
              <>
                <div className="table-wrap presensi-table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Dosen Pengajar</th>
                        <th className="nowrap">Jumlah Kelas</th>
                        <th>Responden</th>
                        <th style={{ width: 170 }}>Kepuasan</th>
                        <th className="num nowrap">Rerata &amp; Predikat</th>
                        <th className="num nowrap">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rekapPengajarHalaman.map((p) => (
                        <tr key={p.id_pengajar}>
                          <td>
                            <p className="cell-title">{p.nama_lengkap}</p>
                            <p className="cell-sub">{p.komentar} masukan tertulis</p>
                          </td>
                          <td className="nowrap" title={p.kelas.join(', ')}>
                            <strong>{p.kelas.length}</strong> kelas
                          </td>
                          <td className="nowrap">
                            <strong>{p.responden}</strong> isian
                          </td>
                          <td>
                            <Meter value={p.persen_kepuasan ?? 0} max={100} label={`Kepuasan ${p.nama_lengkap}`} />
                            <span className="cell-sub">{p.persen_kepuasan ?? 0}%</span>
                          </td>
                          <td className="num nowrap">
                            <strong>{fmtSkor(p.rerata_skor)}</strong>{' '}
                            <span className="cell-sub">/ 5</span>{' '}
                            <span className={`badge ${BADGE_PREDIKAT[p.predikat?.kode] || 'badge-muted'}`}>
                              {p.predikat?.label}
                            </span>
                          </td>
                          <td className="num nowrap">
                            <Link
                              to={`/dashboard/admin/kuesioner/pengajar/${p.id_pengajar}`}
                              className="btn btn-outline btn-sm"
                            >
                              <Icon name="eye" size={15} /> Detail
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="presensi-pagination-wrap">
                  <Pagination
                    total={rekapPengajarTampil.length}
                    page={pageDosen}
                    pageSize={pageSizeDosen}
                    onPageChange={setPageDosen}
                    onPageSizeChange={setPageSizeDosen}
                  />
                </div>
              </>
            )}
          </section>

          <section className="panel">
            <header className="panel-head">
              <div>
                <h2 className="panel-title">Rekap kuesioner per kelas</h2>
                <p className="panel-sub">Peserta wajib mengisi kuesioner sebelum dapat melihat nilai post-test</p>
              </div>
            </header>

            {rekapKelas.length > 0 && (
              <div className="presensi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama kelas atau dosen..."
                    value={cariKelas}
                    onChange={(e) => setCariKelas(e.target.value)}
                    aria-label="Cari kelas"
                  />
                </div>
                <select
                  className="input input-plain select"
                  value={filterJenisKelas}
                  onChange={(e) => setFilterJenisKelas(e.target.value)}
                  aria-label="Filter jenis pelatihan"
                >
                  <option value="semua">Semua jenis</option>
                  {Object.entries(JENIS_PELATIHAN).map(([kode, label]) => (
                    <option key={kode} value={kode}>{label}</option>
                  ))}
                </select>
                <select
                  className="input input-plain select"
                  value={filterStatusKelas}
                  onChange={(e) => setFilterStatusKelas(e.target.value)}
                  aria-label="Filter status kelas"
                >
                  <option value="semua">Semua status ({rekapKelas.length})</option>
                  <option value="berjalan">Berjalan</option>
                  <option value="selesai">Selesai</option>
                  <option value="dibuka">Dibuka</option>
                  <option value="ditutup">Ditutup</option>
                </select>
              </div>
            )}

            {rekapKelas.length === 0 ? (
              <EmptyState icon="book" title="Belum ada kelas aktif" />
            ) : rekapKelasTampil.length === 0 ? (
              <EmptyState icon="search" title="Kelas tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter." />
            ) : (
              <>
                <div className="table-wrap presensi-table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Kelas</th>
                        <th>Dosen Pengampu</th>
                        <th>Partisipasi</th>
                        <th>Rerata Skor</th>
                        <th className="num nowrap">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rekapKelasHalaman.map((k) => {
                        const stKelas = STATUS_KELAS[k.status];
                        return (
                          <tr key={k.id_kelas}>
                            <td>
                              <p className="cell-title">{k.nama_kelas}</p>
                              <p className="cell-sub">
                                {JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]}{' '}
                                {stKelas && <span className={`badge ${stKelas.badge}`}>{stKelas.label}</span>}
                              </p>
                            </td>
                            <td>
                              <p className="cell-title">{k.pengajar?.length ? k.pengajar.join(', ') : 'Belum dijadwalkan'}</p>
                            </td>
                            <td className="nowrap">
                              <strong>{k.isian_kuesioner}</strong> isian{' '}
                              <span className="cell-sub">({k.partisipasi_persen ?? 0}%)</span>
                              <p className="cell-sub">{k.peserta} peserta aktif</p>
                            </td>
                            <td className="nowrap">
                              {k.rerata_skor !== null ? (
                                <span className="kuesioner-skor-chip">★ {fmtSkor(k.rerata_skor)}</span>
                              ) : (
                                <span className="cell-sub">—</span>
                              )}
                            </td>
                            <td className="num nowrap">
                              <Link
                                to={`/dashboard/admin/kuesioner/kelas/${k.id_kelas}`}
                                className="btn btn-outline btn-sm"
                              >
                                <Icon name="eye" size={15} /> Detail
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="presensi-pagination-wrap">
                  <Pagination
                    total={rekapKelasTampil.length}
                    page={pageKelas}
                    pageSize={pageSizeKelas}
                    onPageChange={setPageKelas}
                    onPageSizeChange={setPageSizeKelas}
                  />
                </div>
              </>
            )}
          </section>
        </div>
        </>
      )}

      {modalForm && (
        <PertanyaanFormModal
          target={modalForm === 'baru' ? null : modalForm}
          urutanDefault={pertanyaanList.length + 1}
          onClose={() => setModalForm(null)}
          onSaved={() => {
            setModalForm(null);
            load();
          }}
        />
      )}

      {pratinjau && (
        <PratinjauMahasiswaModal
          pertanyaanAktif={pertanyaanAktif}
          onClose={() => setPratinjau(false)}
        />
      )}

      {targetHapus && (
        <Modal
          title="Hapus pertanyaan kuesioner?"
          onClose={() => setTargetHapus(null)}
          busy={sibukId === targetHapus.id_pertanyaan}
          size="sm"
          footer={
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setTargetHapus(null)}
                disabled={sibukId === targetHapus.id_pertanyaan}
              >
                Batal
              </button>
              {targetHapus.jumlah_jawaban > 0 ? (
                targetHapus.aktif && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={nonaktifkanDariModalHapus}
                    disabled={sibukId === targetHapus.id_pertanyaan}
                  >
                    Nonaktifkan saja
                  </button>
                )
              ) : (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={konfirmasiHapus}
                  disabled={sibukId === targetHapus.id_pertanyaan}
                >
                  {sibukId === targetHapus.id_pertanyaan ? 'Menghapus...' : 'Hapus permanen'}
                </button>
              )}
            </>
          }
        >
          {targetHapus.jumlah_jawaban > 0 ? (
            <p>
              Pertanyaan <strong>“{targetHapus.teks_pertanyaan}”</strong> sudah memiliki{' '}
              <strong>{targetHapus.jumlah_jawaban} jawaban</strong> dari mahasiswa sehingga tidak dapat dihapus permanen.
              Nonaktifkan pertanyaan ini agar tidak muncul pada kuesioner baru namun riwayat evaluasi dosen tetap tersimpan.
            </p>
          ) : (
            <p>
              Pertanyaan <strong>“{targetHapus.teks_pertanyaan}”</strong> belum memiliki jawaban dan akan dihapus permanen.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

export default KuesionerAdminPage;
