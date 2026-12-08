// Kelas saya (Dosen): daftar kelas yang diampu sebagai kartu dengan pembeda visual Aktif vs Selesai,
// pencarian, filter status/jenis, dan paginasi.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS, formatTanggal } from '../../../config/pelatihan.js';

function KelasTile({ k }) {
  const isSelesai = k.status === 'selesai';
  const isBerjalan = k.status === 'berjalan';
  const status = STATUS_KELAS[k.status] || { label: k.status, badge: 'badge-muted' };
  const ruang = `/dashboard/dosen/kelas/${k.id_kelas}`;
  const tanggalHariIni = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const hariIni = !isSelesai && k.pertemuan.find((p) => p.tanggal === tanggalHariIni && (p.status !== 'selesai' || p.status_presensi === 'dibuka'));
  const berikutnya = !isSelesai && k.pertemuan.find((p) => p.status !== 'selesai');
  const belumDicatat = k.pertemuan.filter((p) => p.status === 'selesai' && !p.status_presensi).length;

  return (
    <article
      className="panel kelas-tile"
      style={isSelesai ? {
        opacity: 0.9,
        borderStyle: 'dashed',
      } : {
        boxShadow: '0 4px 14px rgba(46, 85, 78, 0.08)',
      }}
    >
      <Link
        to={ruang}
        className={`kelas-tile-band jenis-${k.jenis_pelatihan}`}
        style={isSelesai ? { background: 'linear-gradient(135deg, #52606d, #3e4c59)' } : undefined}
      >
        <div className="kelas-tile-band-atas">
          <p>{JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]}</p>
          <span className={`badge ${isSelesai ? 'badge-muted' : status.badge}`}>
            {isBerjalan && <span className="live-dot" aria-hidden="true" />}
            {status.label}
          </span>
        </div>
        <h2>{k.nama_kelas}</h2>
        <span>{k.peserta}/{k.kuota_maks} peserta terverifikasi</span>
      </Link>

      <div className="kelas-tile-body">
        <div className="kelas-tile-progres">
          <span>Pertemuan selesai <strong>{k.pertemuan_selesai}/{k.jumlah_pertemuan}</strong></span>
          <span>Kehadiran <strong>{k.kehadiran === null ? '—' : `${k.kehadiran}%`}</strong></span>
        </div>
        <Meter value={k.pertemuan_selesai} max={k.jumlah_pertemuan} label={`Progres ${k.nama_kelas}`} />
        <p>
          <Icon name={isSelesai ? 'checkCircle' : 'calendar'} size={15} />
          {isSelesai
            ? `Riwayat · ${k.jumlah_pertemuan} pertemuan selesai`
            : berikutnya
              ? `${berikutnya.status === 'berlangsung' ? 'Sedang berlangsung' : 'Berikutnya'}: ${formatTanggal(berikutnya.tanggal, { weekday: 'short', day: 'numeric', month: 'short' })}, ${berikutnya.jam_mulai}${berikutnya.ruang ? ` · ${berikutnya.ruang}` : ''}`
              : 'Semua pertemuan Anda sudah selesai'}
        </p>
        {belumDicatat > 0 && (
          <Link to={`${ruang}?tab=presensi`} className="kelas-tile-peringatan">
            <Icon name="alert" size={15} /> {belumDicatat} pertemuan belum dicatat presensinya
          </Link>
        )}
        {k.nilai_belum > 0 && (
          <Link to={`${ruang}?tab=nilai`} className="kelas-tile-peringatan">
            <Icon name="clipboard" size={15} /> {k.nilai_belum} peserta belum diinput nilai akhirnya
          </Link>
        )}
      </div>

      <footer className="kelas-tile-aksi">
        {hariIni && (
          <Link to={`${ruang}/presensi/${hariIni.id_pertemuan}`} className="btn btn-primary btn-sm">
            <Icon name="qr" size={15} /> {hariIni.status_presensi === 'dibuka' ? 'Lihat QR presensi' : 'Presensi hari ini'}
          </Link>
        )}
        <Link to={`/dashboard/dosen/kuesioner/${k.id_kelas}`} className="btn btn-outline btn-sm">
          <Icon name="award" size={15} /> Kuesioner
        </Link>
        <Link to={`${ruang}?tab=nilai`} className="btn btn-outline btn-sm">
          <Icon name="clipboard" size={15} /> {isSelesai ? 'Lihat nilai' : 'Input nilai'}
        </Link>
        <Link to={ruang} className={`btn btn-sm ${hariIni || isSelesai ? 'btn-outline' : 'btn-primary'}`}>
          {isSelesai ? 'Arsip kelas' : 'Buka kelas'} <Icon name="arrowRight" size={15} />
        </Link>
      </footer>
    </article>
  );
}

function KelasSayaPage() {
  const [kelas, setKelas] = useState(null);
  const [gagal, setGagal] = useState(false);
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua'); // semua | berjalan | dibuka | selesai
  const [filterJenis, setFilterJenis] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setGagal(false);
    try {
      const res = await api.get('/dosen/ringkasan');
      setKelas(res.data.data.kelas || []);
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

  const ringkasan = useMemo(() => {
    const list = kelas || [];
    return {
      total: list.length,
      berjalan: list.filter((k) => k.status === 'berjalan').length,
      dibuka: list.filter((k) => k.status === 'dibuka').length,
      selesai: list.filter((k) => k.status === 'selesai').length,
    };
  }, [kelas]);

  const filtered = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const list = (kelas || []).filter((k) => {
      if (filterStatus !== 'semua' && k.status !== filterStatus) return false;
      if (filterJenis && k.jenis_pelatihan !== filterJenis) return false;
      if (!q) return true;
      return (k.nama_kelas || '').toLowerCase().includes(q);
    });
    const order = { berjalan: 0, dibuka: 1, selesai: 2 };
    return [...list].sort((a, b) => {
      const diffStatus = (order[a.status] ?? 9) - (order[b.status] ?? 9);
      if (diffStatus !== 0) return diffStatus;
      const diffTgl = (Date.parse(b.tanggal_mulai) || 0) - (Date.parse(a.tanggal_mulai) || 0);
      if (diffTgl !== 0) return diffTgl;
      return (b.id_kelas || 0) - (a.id_kelas || 0);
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
        eyebrow="Dosen / Kelas saya"
        title="Kelas yang Saya Ampu"
        subtitle="Kelola pengumuman, materi, presensi, dan nilai pada kelas yang sedang berjalan maupun arsip kelas selesai."
      />

      {gagal ? (
        <div className="table-message">
          <p>Gagal memuat data kelas.</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => load()}>Coba lagi</button>
        </div>
      ) : !kelas ? (
        <p className="table-message">Memuat kelas...</p>
      ) : kelas.length === 0 ? (
        <section className="panel">
          <EmptyState icon="graduation" title="Belum ada kelas" text="Kelas akan muncul setelah admin menjadwalkan Anda sebagai pengajar." />
        </section>
      ) : (
        <>
          <div className="toolbar" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
            <div className="input-wrap toolbar-search" style={{ flex: '1 1 260px' }}>
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari nama kelas..."
                value={cari}
                onChange={(e) => { setCari(e.target.value); setPage(1); }}
                aria-label="Cari kelas yang diampu"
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
              <option value="berjalan">Berjalan ({ringkasan.berjalan})</option>
              <option value="dibuka">Dibuka ({ringkasan.dibuka})</option>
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
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(285px, 340px))' }}
              >
                {paged.map((k) => <KelasTile key={k.id_kelas} k={k} />)}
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

export default KelasSayaPage;
