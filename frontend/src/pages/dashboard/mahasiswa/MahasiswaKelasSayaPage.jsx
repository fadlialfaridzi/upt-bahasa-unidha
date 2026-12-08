// Kelas saya (mahasiswa): grid kartu kelas pelatihan dengan pembeda visual Aktif vs Selesai, pencarian, filter, dan paginasi.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { JENIS_PELATIHAN, TIPE_KELAS, formatTanggal, statusEvaluasi, todayInput } from '../../../config/pelatihan.js';

const jam = (iso) => (iso ? String(iso).slice(11, 16) : '');

function pertemuanBerikutnya(pertemuan = []) {
  const hariIni = todayInput();
  return pertemuan.find((p) => String(p.tanggal).slice(0, 10) >= hariIni) ?? null;
}

const formatNilai = (v) => (v !== null && v !== undefined ? String(v).replace('.', ',') : '—');

function MahasiswaKelasSayaPage() {
  const [kelas, setKelas] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua'); // semua | berjalan | selesai
  const [filterJenis, setFilterJenis] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setGagal(false);
    try {
      const res = await api.get('/pelatihan/my-kelas-materi');
      setKelas(res.data.data || []);
      setGagal(false);
    } catch {
      if (!silent) setGagal(true);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  const adaKelasAktif = useMemo(
    () => (kelas || []).some((item) => item.kelas?.status !== 'selesai'),
    [kelas],
  );

  const ringkasan = useMemo(() => {
    const list = kelas || [];
    const berjalan = list.filter((i) => i.kelas?.status !== 'selesai').length;
    return {
      total: list.length,
      berjalan,
      selesai: list.length - berjalan,
    };
  }, [kelas]);

  const filtered = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const list = (kelas || []).filter(({ kelas: k }) => {
      const isSelesai = k.status === 'selesai';
      if (filterStatus === 'berjalan' && isSelesai) return false;
      if (filterStatus === 'selesai' && !isSelesai) return false;
      if (filterJenis && k.jenis_pelatihan !== filterJenis) return false;
      if (!q) return true;
      return (
        (k.nama_kelas || '').toLowerCase().includes(q)
        || (k.pengajar || []).some((p) => p.toLowerCase().includes(q))
      );
    });
    // Kelas yang sedang berjalan selalu di urutan paling atas, diikuti kelas selesai
    return [...list].sort((a, b) => {
      const aAktif = a.kelas?.status !== 'selesai' ? 1 : 0;
      const bAktif = b.kelas?.status !== 'selesai' ? 1 : 0;
      if (bAktif !== aAktif) return bAktif - aAktif;
      return (Date.parse(b.tanggal_daftar) || 0) - (Date.parse(a.tanggal_daftar) || 0);
    });
  }, [kelas, cari, filterStatus, filterJenis]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const hasFilter = Boolean(cari.trim() || filterStatus !== 'semua' || filterJenis);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Mahasiswa / Kelas saya"
        title="Kelas Saya"
        subtitle="Kelas pelatihan yang sudah aktif maupun arsip kelas selesai. Buka kelas untuk melihat pengumuman, materi, dan presensi."
        action={
          kelas && !adaKelasAktif && (
            <Link to="/dashboard/mahasiswa/pelatihan" className="btn btn-outline btn-sm">
              <Icon name="plus" size={15} /> Daftar kelas baru
            </Link>
          )
        }
      />

      {gagal ? (
        <div className="table-message">
          <p>Gagal memuat kelas.</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => load()}>Coba lagi</button>
        </div>
      ) : !kelas ? (
        <p className="table-message">Memuat kelas...</p>
      ) : kelas.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon="graduation"
            title="Belum ada kelas aktif"
            text="Kelas muncul di sini setelah pembayaran pendaftaran Anda diverifikasi admin. Cek status di menu Daftar pelatihan atau Tagihan."
            action={
              <Link to="/dashboard/mahasiswa/pelatihan" className="btn btn-primary btn-sm">
                <Icon name="book" size={15} /> Lihat Katalog Pelatihan
              </Link>
            }
          />
        </section>
      ) : (
        <>
          {/* Toolbar Search & Filter */}
          <div className="toolbar" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
            <div className="input-wrap toolbar-search" style={{ flex: '1 1 260px' }}>
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari nama kelas atau pengajar..."
                value={cari}
                onChange={(e) => { setCari(e.target.value); setPage(1); }}
                aria-label="Cari kelas saya"
              />
            </div>

            <select
              className="input input-plain select"
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
              aria-label="Filter status kelas"
              style={{ minWidth: 185 }}
            >
              <option value="semua">Semua status ({ringkasan.total})</option>
              <option value="berjalan">Sedang berjalan ({ringkasan.berjalan})</option>
              <option value="selesai">Selesai ({ringkasan.selesai})</option>
            </select>

            <select
              className="input input-plain select"
              value={filterJenis}
              onChange={(e) => { setFilterJenis(e.target.value); setPage(1); }}
              aria-label="Filter jenis pelatihan"
              style={{ minWidth: 210 }}
            >
              <option value="">Semua jenis pelatihan</option>
              <option value="toefl_preparation">TOEFL Preparation</option>
              <option value="toefl">TOEFL</option>
              <option value="ielts">IELTS</option>
              <option value="conversation">Conversation</option>
            </select>

            {hasFilter && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setCari(''); setFilterStatus('semua'); setFilterJenis(''); setPage(1); }}
              >
                <Icon name="x" size={14} /> Reset
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <section className="panel">
              <EmptyState
                icon="search"
                title="Kelas tidak ditemukan"
                text="Coba ubah kata kunci pencarian atau filter status/jenis pelatihan."
              />
            </section>
          ) : (
            <>
              <div
                className="kelas-tile-grid"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 315px))' }}
              >
                {paged.map(({ id_pendaftaran: id, nilai_pretest, nilai_akhir, perlu_kuesioner, kelas: k }) => {
                  const isSelesai = k.status === 'selesai';
                  const b = isSelesai ? null : pertemuanBerikutnya(k.pertemuan);
                  const evaluasi = perlu_kuesioner
                    ? { label: 'Isi kuesioner', badge: 'badge-warning' }
                    : statusEvaluasi(nilai_pretest, nilai_akhir);

                  return (
                    <Link
                      key={id}
                      to={perlu_kuesioner ? `/dashboard/mahasiswa/kelas/${k.id_kelas}?tab=kuesioner` : `/dashboard/mahasiswa/kelas/${k.id_kelas}`}
                      className="panel kelas-tile"
                      style={isSelesai ? {
                        opacity: 0.9,
                        borderStyle: 'dashed',
                      } : {
                        boxShadow: '0 4px 14px rgba(46, 85, 78, 0.08)',
                      }}
                    >
                      <div
                        className={`kelas-tile-band jenis-${k.jenis_pelatihan}`}
                        style={isSelesai ? { background: 'linear-gradient(135deg, #52606d, #3e4c59)' } : undefined}
                      >
                        <div className="kelas-tile-band-atas">
                          <p>{JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]}</p>
                          <span className={`badge ${isSelesai ? 'badge-muted' : 'badge-success'}`}>
                            {!isSelesai && <span className="live-dot" aria-hidden="true" />}
                            {isSelesai ? 'Selesai' : k.status === 'dibuka' ? 'Segera mulai' : 'Berjalan'}
                          </span>
                        </div>
                        <h2>{k.nama_kelas}</h2>
                        <span>{k.pengajar?.length ? k.pengajar.join(', ') : 'Pengajar belum dijadwalkan'}</span>
                      </div>

                      <div className="kelas-tile-body">
                        <p>
                          <Icon name={isSelesai ? 'checkCircle' : 'calendar'} size={15} />
                          {isSelesai
                            ? `Riwayat · ${k.jumlah_pertemuan} pertemuan selesai`
                            : b
                              ? `Berikutnya: ${formatTanggal(b.tanggal, { weekday: 'short', day: 'numeric', month: 'short' })}, ${jam(b.jam_mulai)}${b.ruang ? ` · ${b.ruang}` : ''}`
                              : 'Tidak ada pertemuan mendatang'}
                        </p>
                        <p><Icon name="book" size={15} /> {k.total_materi} materi</p>
                        <p>
                          <Icon name="clipboard" size={15} />
                          {perlu_kuesioner
                            ? 'Hasil post-test tersedia · isi kuesioner untuk melihat nilai'
                            : nilai_akhir !== null && nilai_akhir !== undefined
                              ? `Nilai akhir: ${formatNilai(nilai_akhir)}${nilai_pretest !== null && nilai_pretest !== undefined ? ` (Pre-test: ${formatNilai(nilai_pretest)})` : ''}`
                              : evaluasi.label}
                        </p>
                      </div>

                      <span className="kelas-tile-buka">
                        {perlu_kuesioner
                          ? 'Isi kuesioner & lihat nilai'
                          : isSelesai
                            ? 'Lihat arsip kelas'
                            : 'Buka kelas'} <Icon name="arrowRight" size={15} />
                      </span>
                    </Link>
                  );
                })}
              </div>

              {filtered.length > pageSize && (
                <div style={{ marginTop: 18 }}>
                  <Pagination
                    total={filtered.length}
                    page={safePage}
                    pageSize={pageSize}
                    pageSizeOptions={[6, 12, 24]}
                    onPageChange={setPage}
                    onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default MahasiswaKelasSayaPage;
