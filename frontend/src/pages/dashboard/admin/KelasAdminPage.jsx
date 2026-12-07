import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import KelasFormModal from './KelasFormModal.jsx';
import RelokasiPesertaModal from './RelokasiPesertaModal.jsx';
import {
  JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS, formatRupiah, formatTanggal, toOptions,
} from '../../../config/pelatihan.js';

function KelasAdminPage() {
  const [kelas, setKelas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState({ q: '', jenis: '', tipe: '', status: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [formTarget, setFormTarget] = useState(null); // null = tertutup, 'new' = buat, objek = ubah
  const [relokasiTarget, setRelokasiTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get('/kelas');
      setKelas(res.data.data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    const list = kelas.filter(
      (k) =>
        (!q ||
          k.nama_kelas.toLowerCase().includes(q) ||
          (k.pengajar ?? []).some((p) => p.toLowerCase().includes(q))) &&
        (!filter.jenis || k.jenis_pelatihan === filter.jenis) &&
        (!filter.tipe || k.tipe_kelas === filter.tipe) &&
        (!filter.status || k.status === filter.status)
    );
    const order = { berjalan: 0, dibuka: 1, selesai: 2 };
    return [...list].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  }, [kelas, filter]);

  const summary = useMemo(
    () => ({
      total: kelas.length,
      dibuka: kelas.filter((k) => k.status === 'dibuka').length,
      berjalan: kelas.filter((k) => k.status === 'berjalan').length,
      peserta: kelas
        .filter((k) => k.status === 'dibuka' || k.status === 'berjalan')
        .reduce((n, k) => n + k.jumlah_peserta, 0),
    }),
    [kelas]
  );

  const handleSaved = (saved) => {
    setKelas((list) => {
      const exists = list.some((k) => k.id_kelas === saved.id_kelas);
      return exists ? list.map((k) => (k.id_kelas === saved.id_kelas ? saved : k)) : [saved, ...list];
    });
    setFormTarget(null);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.delete(`/kelas/${deleteTarget.id_kelas}`);
      toast.success(res.data.message);
      setKelas((list) => list.filter((k) => k.id_kelas !== deleteTarget.id_kelas));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus kelas');
    } finally {
      setDeleting(false);
    }
  };

  const hasFilter = Boolean(filter.q || filter.jenis || filter.tipe || filter.status);
  const setF = (name) => (e) => {
    setFilter((f) => ({ ...f, [name]: e.target.value }));
    setPage(1);
  };
  const resetFilter = () => {
    setFilter({ q: '', jenis: '', tipe: '', status: '' });
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filtered, currentPage, pageSize]
  );

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Pelatihan / Manajemen kelas"
        title="Kelas pelatihan"
        subtitle="Buat dan kelola kelas, kuota peserta, tarif, serta jadwal pengajar."
        action={
          <div className="action-group">
            <Link to="/dashboard/admin/kuesioner" className="btn btn-outline">
              <Icon name="clipboard" size={17} /> Instrumen kuesioner
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => setFormTarget('new')}>
              <Icon name="plus" size={18} /> Buat kelas
            </button>
          </div>
        }
      />

      <div className="admin-kpi-row">
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-brand"><Icon name="book" size={18} /></span>
          <div>
            <strong>{summary.total}</strong>
            <span>Total kelas</span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-success"><Icon name="checkCircle" size={18} /></span>
          <div>
            <strong>{summary.dibuka}</strong>
            <span>Dibuka</span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-accent"><Icon name="calendar" size={18} /></span>
          <div>
            <strong>{summary.berjalan}</strong>
            <span>Berjalan</span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-brand"><Icon name="users" size={18} /></span>
          <div>
            <strong>{summary.peserta}</strong>
            <span>Peserta aktif</span>
          </div>
        </div>
      </div>

      <section className="panel">
        <div className="toolbar toolbar-kelas">
          <div className="input-wrap toolbar-search">
            <Icon name="search" size={18} className="input-icon" />
            <input
              className="input"
              placeholder="Cari nama kelas atau pengajar..."
              value={filter.q}
              onChange={setF('q')}
              aria-label="Cari nama kelas atau pengajar"
            />
          </div>
          <select className="input input-plain select" value={filter.jenis} onChange={setF('jenis')} aria-label="Filter jenis pelatihan">
            <option value="">Semua jenis</option>
            {toOptions(JENIS_PELATIHAN).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="input input-plain select" value={filter.tipe} onChange={setF('tipe')} aria-label="Filter tipe kelas">
            <option value="">Semua tipe</option>
            {toOptions(TIPE_KELAS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select className="input input-plain select" value={filter.status} onChange={setF('status')} aria-label="Filter status">
            <option value="">Semua status</option>
            {toOptions(STATUS_KELAS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>

        {hasFilter && (
          <div className="filter-meta-bar">
            <span>Menampilkan <strong>{filtered.length}</strong> dari {kelas.length} kelas</span>
            <button type="button" className="link-btn" onClick={resetFilter}>Reset filter</button>
          </div>
        )}

        {loading ? (
          <p className="table-message">Memuat data kelas...</p>
        ) : loadError ? (
          <div className="table-message">
            <p>Gagal memuat data kelas. Pastikan backend berjalan.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
          </div>
        ) : filtered.length === 0 ? (
          hasFilter ? (
            <EmptyState icon="search" title="Tidak ada kelas yang cocok" text="Ubah kata kunci atau reset filter pencarian." />
          ) : (
            <EmptyState icon="book" title="Belum ada kelas" text='Klik "Buat kelas" untuk menambahkan kelas pelatihan pertama.' />
          )
        ) : (
          <div className="table-wrap table-wrap-flush-x kelas-table-wrap">
            <table className="table kelas-table">
              <thead>
                <tr>
                  <th>Kelas &amp; Pengajar</th>
                  <th>Mulai</th>
                  <th>Peserta</th>
                  <th>Pertemuan</th>
                  <th>Tarif</th>
                  <th>Status</th>
                  <th className="actions"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((k) => {
                  const persenPeserta = Math.min(100, Math.round((k.jumlah_peserta / (k.kuota_maks || 1)) * 100));
                  const persenJadwal = Math.min(100, Math.round((k.pertemuan_terjadwal / (k.jumlah_pertemuan || 1)) * 100));
                  const status = STATUS_KELAS[k.status];
                  const isSelesai = k.status === 'selesai';
                  return (
                    <tr key={k.id_kelas} style={isSelesai ? { opacity: 0.82, background: '#fafafa' } : undefined}>
                      <td>
                        <p className="cell-title">{k.nama_kelas}</p>
                        <p className="cell-sub">
                          {JENIS_PELATIHAN[k.jenis_pelatihan]} · {TIPE_KELAS[k.tipe_kelas]}
                          {' · '}
                          {k.pengajar?.length > 0 ? (
                            <span className="kelas-pengajar-nama">{k.pengajar.join(', ')}</span>
                          ) : (
                            <span className="kelas-pengajar-kosong">Pengajar belum di-plot</span>
                          )}
                        </p>
                      </td>
                      <td className="nowrap">{formatTanggal(k.tanggal_mulai)}</td>
                      <td>
                        <div className="cell-meter">
                          <div className="cell-meter-top">
                            <strong>{k.jumlah_peserta} / {k.kuota_maks}</strong>
                            <span>{persenPeserta}%</span>
                          </div>
                          <div className="progress" aria-hidden="true"><span style={{ width: `${persenPeserta}%` }} /></div>
                          {k.jumlah_peserta > 0 && (
                            <p className="cell-sub nowrap">
                              {k.peserta_terverifikasi ?? 0} aktif
                              {k.peserta_menunggu > 0 ? ` · ${k.peserta_menunggu} tunggu bayar` : ''}
                            </p>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="cell-meter">
                          <div className="cell-meter-top">
                            <strong>{k.pertemuan_terjadwal} / {k.jumlah_pertemuan}</strong>
                            <span className={k.pertemuan_terjadwal >= k.jumlah_pertemuan ? 'text-ok' : ''}>
                              {k.pertemuan_terjadwal >= k.jumlah_pertemuan ? 'Lengkap' : `${persenJadwal}%`}
                            </span>
                          </div>
                          <div className="progress" aria-hidden="true">
                            <span style={{ width: `${persenJadwal}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="nowrap tabular"><strong>{formatRupiah(k.tarif)}</strong></td>
                      <td><span className={`badge ${status.badge}`}>{status.label}</span></td>
                      <td className="actions">
                        <div className="table-actions-row">
                          <Link to={`/dashboard/admin/kelas/${k.id_kelas}/jadwal`} className="btn btn-soft btn-sm kelas-jadwal-btn" title="Atur jadwal & pengajar">
                            <Icon name="calendar" size={15} /> Jadwal
                          </Link>
                          <Link to={`/dashboard/admin/kelas/${k.id_kelas}/ruang`} className="icon-action" aria-label={`Lihat ruang kelas ${k.nama_kelas}`} title="Lihat ruang kelas & peserta">
                            <Icon name="graduation" size={16} />
                          </Link>
                          <button
                            type="button"
                            className="icon-action"
                            onClick={() => setRelokasiTarget(k)}
                            disabled={k.jumlah_peserta === 0 || !['dibuka', 'ditutup'].includes(k.status)}
                            aria-label={`Relokasi peserta ${k.nama_kelas}`}
                            title={
                              !['dibuka', 'ditutup'].includes(k.status)
                                ? `Tidak tersedia untuk kelas ${STATUS_KELAS[k.status]?.label?.toLowerCase()}`
                                : k.jumlah_peserta === 0
                                  ? 'Belum ada peserta untuk direlokasi'
                                  : 'Relokasi / pindah kelas peserta'
                            }
                          >
                            <Icon name="switch" size={16} />
                          </button>
                          <button type="button" className="icon-action" onClick={() => setFormTarget(k)} aria-label={`Ubah ${k.nama_kelas}`} title="Ubah kelas">
                            <Icon name="pencil" size={16} />
                          </button>
                          <button type="button" className="icon-action danger" onClick={() => setDeleteTarget(k)} aria-label={`Hapus ${k.nama_kelas}`} title="Hapus kelas">
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              total={filtered.length}
              page={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              satuan="kelas"
            />
          </div>
        )}
      </section>

      {formTarget && (
        <KelasFormModal
          kelas={formTarget === 'new' ? null : formTarget}
          onClose={() => setFormTarget(null)}
          onSaved={handleSaved}
        />
      )}

      {relokasiTarget && (
        <RelokasiPesertaModal
          kelas={relokasiTarget}
          onClose={() => setRelokasiTarget(null)}
          onRelocated={() => {
            setRelokasiTarget(null);
            load();
          }}
        />
      )}

      {deleteTarget && (
        <Modal
          title="Hapus kelas?"
          onClose={() => setDeleteTarget(null)}
          busy={deleting}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Menghapus...' : 'Hapus kelas'}
              </button>
            </>
          }
        >
          <p>
            Kelas <strong>{deleteTarget.nama_kelas}</strong> akan dihapus permanen. Kelas yang sudah memiliki pendaftar,
            jadwal, atau materi tidak bisa dihapus. Ubah statusnya menjadi <em>Dibatalkan</em> sebagai gantinya.
          </p>
        </Modal>
      )}
    </div>
  );
}

export default KelasAdminPage;
