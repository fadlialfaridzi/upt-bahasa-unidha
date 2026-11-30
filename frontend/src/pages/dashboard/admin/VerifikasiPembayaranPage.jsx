// Validasi pembayaran (admin) - #67
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import TinjauPembayaranModal from './TinjauPembayaranModal.jsx';
import { formatRupiah } from '../../../config/pelatihan.js';

const TAB = [
  { value: 'menunggu', label: 'Menunggu verifikasi' },
  { value: 'terverifikasi', label: 'Diterima' },
  { value: 'ditolak', label: 'Ditolak' },
];

const LAYANAN = { pelatihan: 'Pelatihan', toefl: 'TOEFL', penerjemahan: 'Penerjemahan' };

const waktu = (iso) =>
  iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

function VerifikasiPembayaranPage({ jenisLayanan = null }) {
  const [status, setStatus] = useState('menunggu');
  const [filterLayanan, setFilterLayanan] = useState('semua');
  const [bulan, setBulan] = useState('');
  const [q, setQ] = useState('');
  const [list, setList] = useState([]);
  const [jumlah, setJumlah] = useState({ menunggu: 0, terverifikasi: 0, ditolak: 0 });
  const [totalNominalMenunggu, setTotalNominalMenunggu] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [tinjau, setTinjau] = useState(null);
  const [unduhBusy, setUnduhBusy] = useState(false);

  // Reset filter lokal saat admin berpindah antara halaman TOEFL vs Tagihan umum
  useEffect(() => {
    setFilterLayanan('semua');
    setBulan('');
    setQ('');
    setPage(1);
  }, [jenisLayanan]);

  const layananAktif = jenisLayanan || (filterLayanan !== 'semua' ? filterLayanan : undefined);

  const load = useCallback(async () => {
    setLoading(true);
    setGagal(false);
    try {
      const res = await api.get('/pembayaran', {
        params: {
          status,
          q: q.trim() || undefined,
          jenis_layanan: layananAktif,
          bulan: bulan || undefined,
        },
      });
      setList(res.data.data || []);
      setJumlah(res.data.jumlah || { menunggu: 0, terverifikasi: 0, ditolak: 0 });
      setTotalNominalMenunggu(Number(res.data.total_nominal_menunggu ?? 0));
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, [status, q, layananAktif, bulan]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0); // debounce pencarian
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => {
    setPage(1);
  }, [status, q, layananAktif, bulan]);

  const halaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return list.slice(start, start + pageSize);
  }, [list, page, pageSize]);

  const selesaiTinjau = () => {
    setTinjau(null);
    load();
  };

  const unduhRekapPdf = async () => {
    setUnduhBusy(true);
    try {
      const res = await api.get('/pembayaran/pdf', {
        params: {
          status,
          q: q.trim() || undefined,
          jenis_layanan: layananAktif,
          bulan: bulan || undefined,
        },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      const suffix = [layananAktif || 'semua', status, bulan].filter(Boolean).join('-');
      a.download = `rekap-pembayaran-${suffix}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh rekap pembayaran PDF');
    } finally {
      setUnduhBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={jenisLayanan === 'toefl' ? 'TOEFL / Pembayaran' : 'Tagihan & pembayaran'}
        title={jenisLayanan === 'toefl' ? 'Validasi Pembayaran TOEFL' : 'Verifikasi pembayaran'}
        subtitle={jenisLayanan === 'toefl'
          ? 'Tinjau bukti transfer peserta TOEFL, lalu verifikasi atau tolak dengan alasan yang jelas.'
          : 'Periksa bukti transfer peserta, lalu terima atau tolak dengan alasan.'}
        action={
          <button type="button" className="btn btn-outline btn-sm" onClick={unduhRekapPdf} disabled={unduhBusy}>
            <Icon name="download" size={16} /> {unduhBusy ? 'Menyiapkan PDF...' : 'Unduh Rekap (PDF)'}
          </button>
        }
      />

      <div className="nilai-stat-strip" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <div className="nilai-stat-box">
          <span>Menunggu Verifikasi</span>
          <strong>{jumlah.menunggu ?? 0}</strong>
          <small>Antrean bukti transfer</small>
        </div>
        <div className="nilai-stat-box">
          <span>Nominal Menunggu</span>
          <strong>{formatRupiah(totalNominalMenunggu)}</strong>
          <small>Total tagihan dalam antrean</small>
        </div>
        <div className="nilai-stat-box">
          <span>Diterima</span>
          <strong>{jumlah.terverifikasi ?? 0}</strong>
          <small>Pembayaran terverifikasi</small>
        </div>
        <div className="nilai-stat-box">
          <span>Ditolak</span>
          <strong>{jumlah.ditolak ?? 0}</strong>
          <small>Perlu unggah ulang bukti</small>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Status pembayaran">
        {TAB.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={status === t.value}
            className={`tab ${status === t.value ? 'active' : ''}`}
            onClick={() => setStatus(t.value)}
          >
            {t.label}
            <span className="tab-count">{jumlah[t.value] ?? 0}</span>
          </button>
        ))}
      </div>

      <section className="panel">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' }}>
          <div className="input-wrap" style={{ flex: '1 1 240px', minWidth: 0 }}>
            <Icon name="search" size={16} className="input-icon" />
            <input
              type="search"
              className="input"
              style={{ height: 40, fontSize: '0.88rem' }}
              placeholder={
                jenisLayanan === 'toefl'
                  ? 'Cari nama peserta, NIM, sesi TOEFL, atau kode tagihan...'
                  : 'Cari nama peserta, NIM, kelas/layanan, atau kode tagihan...'
              }
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Cari pembayaran"
            />
          </div>
          {!jenisLayanan && (
            <select
              className="input input-plain select"
              style={{ width: 175, height: 40, fontSize: '0.88rem' }}
              value={filterLayanan}
              onChange={(e) => setFilterLayanan(e.target.value)}
              aria-label="Filter jenis layanan"
            >
              <option value="semua">Semua layanan</option>
              <option value="pelatihan">Pelatihan</option>
              <option value="toefl">TOEFL</option>
              <option value="penerjemahan">Penerjemahan</option>
            </select>
          )}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <input
              type="month"
              className="input input-plain"
              style={{ width: 170, height: 40, fontSize: '0.88rem' }}
              value={bulan}
              onChange={(e) => setBulan(e.target.value)}
              aria-label="Filter bulan pembayaran"
              title="Filter berdasarkan bulan"
            />
            {bulan && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setBulan('')}
                title="Reset filter bulan"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {loading && !list.length ? (
          <p className="table-message">Memuat data pembayaran...</p>
        ) : gagal ? (
          <div className="table-message">
            <p>Gagal memuat data pembayaran.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={status === 'menunggu' ? 'checkCircle' : 'wallet'}
            title={q || filterLayanan !== 'semua'
              ? 'Tidak ada yang cocok'
              : status === 'menunggu'
                ? `Tidak ada bukti ${jenisLayanan === 'toefl' ? 'TOEFL ' : ''}yang menunggu`
                : 'Belum ada data'}
            text={status === 'menunggu' && !q && filterLayanan === 'semua'
              ? `Bukti pembayaran${jenisLayanan === 'toefl' ? ' TOEFL' : ''} yang diunggah peserta akan muncul di sini.`
              : 'Coba ubah kata kunci pencarian atau filter layanan.'}
          />
        ) : (
          <>
            <div className="table-wrap presensi-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Peserta</th>
                    <th>Layanan</th>
                    <th>Pembayaran</th>
                    <th className="num">Harus dibayar</th>
                    <th>{status === 'menunggu' ? 'Diunggah' : 'Diproses'}</th>
                    <th className="actions"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody>
                  {halaman.map((p) => (
                    <tr key={p.id_pembayaran}>
                      <td>
                        <p className="cell-title">{p.pendaftar?.nama_lengkap ?? '—'}</p>
                        <p className="cell-sub">{p.pendaftar?.nim || p.pendaftar?.email}</p>
                      </td>
                      <td>
                        <p>{p.layanan.nama}</p>
                        <p className="cell-sub">{LAYANAN[p.tagihan.jenis_layanan] ?? p.tagihan.jenis_layanan} · {p.tagihan.kode_tagihan}</p>
                      </td>
                      <td className="nowrap">
                        {p.cicilan ? `Cicilan ${p.cicilan.cicilan_ke}/${p.cicilan.jumlah_cicilan ?? '?'}` : 'Lunas'}
                        <p className="cell-sub">{p.jenis_bukti === 'pdf' ? 'PDF' : 'Gambar'}</p>
                      </td>
                      <td className="num nowrap">{formatRupiah(p.cicilan ? p.cicilan.nominal : p.tagihan.total_tagihan)}</td>
                      <td className="nowrap">
                        {waktu(status === 'menunggu' ? p.tanggal_unggah : p.tanggal_verifikasi)}
                        {p.catatan && <p className="cell-sub" title={p.catatan}>{p.catatan.length > 40 ? `${p.catatan.slice(0, 40)}…` : p.catatan}</p>}
                      </td>
                      <td className="actions">
                        <button type="button" className={`btn btn-sm ${status === 'menunggu' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTinjau(p)}>
                          {status === 'menunggu' ? 'Tinjau' : 'Lihat'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="presensi-pagination-wrap">
              <Pagination
                total={list.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </>
        )}
      </section>

      {tinjau && <TinjauPembayaranModal pembayaran={tinjau} onClose={() => setTinjau(null)} onDone={selesaiTinjau} />}
    </>
  );
}

export default VerifikasiPembayaranPage;
