import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import GenerateJadwalModal from './GenerateJadwalModal.jsx';
import PertemuanFormModal from './PertemuanFormModal.jsx';
import PengajarSelect from './PengajarSelect.jsx';
import {
  JENIS_PELATIHAN, STATUS_KELAS, STATUS_PRESENSI, TIPE_KELAS, formatTanggal,
} from '../../../config/pelatihan.js';

// Pertemuan yang presensinya sudah dibuka tidak boleh dihapus.
const bisaDihapus = (p) => !p.status_presensi && !p.jumlah_presensi;

function UbahMassalModal({ kelas, pertemuanDipilih, daftarRuang, onClose, onSaved }) {
  const [ubahPengajar, setUbahPengajar] = useState(true);
  const [ubahRuang, setUbahRuang] = useState(false);
  const [idPengajar, setIdPengajar] = useState('');
  const [ruang, setRuang] = useState('');
  const [bentrok, setBentrok] = useState([]);
  const [saving, setSaving] = useState(false);

  const waktuSlots = useMemo(
    () => ({
      slots: pertemuanDipilih.map((p) => ({
        tanggal: p.tanggal,
        jam_mulai: p.jam_mulai,
        jam_selesai: p.jam_selesai,
      })),
      abaikan_ids: pertemuanDipilih.map((p) => p.id_pertemuan),
    }),
    [pertemuanDipilih]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ubahPengajar && !ubahRuang) {
      toast.warning('Centang minimal satu perubahan (pengajar atau ruang)');
      return;
    }
    if (ubahPengajar && !idPengajar) {
      toast.warning('Pilih dosen pengajar baru');
      return;
    }

    const payload = {
      ids: pertemuanDipilih.map((p) => p.id_pertemuan),
      ...(ubahPengajar ? { id_pengajar: Number(idPengajar) } : {}),
      ...(ubahRuang ? { ruang: ruang.trim() } : {}),
    };

    setSaving(true);
    setBentrok([]);
    try {
      const res = await api.put(`/kelas/${kelas.id_kelas}/pertemuan/massal`, payload);
      toast.success(res.data.message);
      onSaved(res.data.data);
    } catch (err) {
      const data = err.response?.data;
      if (data?.bentrok?.length) setBentrok(data.bentrok);
      else toast.error(data?.message || 'Gagal memperbarui pertemuan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Ubah ${pertemuanDipilih.length} pertemuan`}
      subtitle={`${kelas.nama_kelas} · Ganti pengajar dan/atau ruang sekaligus`}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Batal</button>
          <button type="submit" form="ubah-massal-form" className="btn btn-primary" disabled={saving || (!ubahPengajar && !ubahRuang)}>
            {saving ? 'Menyimpan...' : `Terapkan ke ${pertemuanDipilih.length} pertemuan`}
          </button>
        </>
      }
    >
      {bentrok.length > 0 && (
        <div className="alert alert-danger" role="alert">
          <Icon name="alert" size={18} />
          <div>
            <strong>Jadwal bentrok</strong>
            <ul>{bentrok.slice(0, 6).map((b, i) => <li key={i}>{b.pesan}</li>)}</ul>
          </div>
        </div>
      )}

      <form id="ubah-massal-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        <div className="field field-full">
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={ubahPengajar} onChange={(e) => { setUbahPengajar(e.target.checked); setBentrok([]); }} />
            <span>Ganti dosen pengajar (bebas bentrok di semua {pertemuanDipilih.length} tanggal)</span>
          </label>
          {ubahPengajar && (
            <div style={{ marginTop: 8 }}>
              <PengajarSelect
                idKelas={kelas.id_kelas}
                waktu={waktuSlots}
                value={idPengajar}
                onChange={(v) => { setIdPengajar(v); setBentrok([]); }}
              />
            </div>
          )}
        </div>

        <div className="field field-full">
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={ubahRuang} onChange={(e) => { setUbahRuang(e.target.checked); setBentrok([]); }} />
            <span>Ganti ruang kelas</span>
          </label>
          {ubahRuang && (
            <div style={{ marginTop: 8 }}>
              <input
                className="input input-plain"
                list="daftar-ruang-upt-massal"
                value={ruang}
                onChange={(e) => { setRuang(e.target.value); setBentrok([]); }}
                placeholder="Contoh: Lab Bahasa 1 (kosongkan untuk menghapus ruang)"
                maxLength={50}
              />
              {daftarRuang.length > 0 && (
                <datalist id="daftar-ruang-upt-massal">
                  {daftarRuang.map((r) => <option key={r} value={r} />)}
                </datalist>
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

function JadwalKelasPage() {
  const { id } = useParams();
  const [dipilih, setDipilih] = useState([]); // id_pertemuan untuk hapus massal
  const pilihSemuaRef = useRef(null);
  const [kelas, setKelas] = useState(null);
  const [pertemuan, setPertemuan] = useState([]);
  const [daftarRuang, setDaftarRuang] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [modal, setModal] = useState(null); // 'generate' | 'tambah' | 'ubahMassal' | 'hapusMassal' | { edit } | { hapus }
  const [deleting, setDeleting] = useState(false);
  const [cariJadwal, setCariJadwal] = useState('');
  const [filterPengajar, setFilterPengajar] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [k, p, r] = await Promise.all([
        api.get(`/kelas/${id}`),
        api.get(`/kelas/${id}/pertemuan`),
        api.get('/kelas/ruang').catch(() => ({ data: { data: [] } })),
      ]);
      setKelas(k.data.data);
      setPertemuan(p.data.data);
      setDaftarRuang(r.data.data ?? []);
    } catch (err) {
      setLoadError(err.response?.status === 404 ? 'Kelas tidak ditemukan.' : 'Gagal memuat jadwal. Pastikan backend berjalan.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaved = (list) => {
    setPertemuan(list);
    setKelas((k) => ({ ...k, pertemuan_terjadwal: list.length }));
    // Buang pilihan yang sudah tidak ada / tidak bisa dihapus lagi
    setDipilih((d) => d.filter((pid) => list.some((p) => p.id_pertemuan === pid && bisaDihapus(p))));
    setModal(null);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.delete(`/kelas/${id}/pertemuan/${modal.hapus.id_pertemuan}`);
      toast.success(res.data.message);
      handleSaved(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus pertemuan');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteMassal = async () => {
    setDeleting(true);
    try {
      const res = await api.post(`/kelas/${id}/pertemuan/hapus`, { ids: dipilih });
      toast.success(res.data.message);
      setDipilih([]);
      handleSaved(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus pertemuan');
    } finally {
      setDeleting(false);
    }
  };

  const pertemuanTampil = useMemo(() => {
    const q = cariJadwal.trim().toLowerCase();
    return pertemuan.filter((p) => {
      if (filterPengajar && String(p.pengajar.id_pengguna) !== filterPengajar) return false;
      if (!q) return true;
      return (
        (p.topik && p.topik.toLowerCase().includes(q)) ||
        (p.ruang && p.ruang.toLowerCase().includes(q)) ||
        p.pengajar.nama_lengkap.toLowerCase().includes(q) ||
        p.hari.toLowerCase().includes(q)
      );
    });
  }, [pertemuan, cariJadwal, filterPengajar]);

  const pengajarUnik = useMemo(() => {
    const map = new Map();
    for (const p of pertemuan) {
      const key = String(p.pengajar.id_pengguna);
      const cur = map.get(key);
      map.set(key, { id: key, nama: p.pengajar.nama_lengkap, jumlah: (cur?.jumlah ?? 0) + 1 });
    }
    return [...map.values()].sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama));
  }, [pertemuan]);

  const totalPages = Math.max(1, Math.ceil(pertemuanTampil.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pertemuanHalaman = useMemo(
    () => pertemuanTampil.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [pertemuanTampil, currentPage, pageSize]
  );

  const bisaDihapusIds = useMemo(() => pertemuanHalaman.filter(bisaDihapus).map((p) => p.id_pertemuan), [pertemuanHalaman]);
  const semuaDipilih = bisaDihapusIds.length > 0 && bisaDihapusIds.every((pid) => dipilih.includes(pid));
  const sebagianDipilih = bisaDihapusIds.some((pid) => dipilih.includes(pid)) && !semuaDipilih;

  useEffect(() => {
    if (pilihSemuaRef.current) pilihSemuaRef.current.indeterminate = sebagianDipilih;
  }, [sebagianDipilih]);

  const togglePilih = (pid) =>
    setDipilih((d) => (d.includes(pid) ? d.filter((x) => x !== pid) : [...d, pid]));
  const togglePilihSemua = () =>
    setDipilih((prev) =>
      semuaDipilih
        ? prev.filter((pid) => !bisaDihapusIds.includes(pid))
        : [...new Set([...prev, ...bisaDihapusIds])]
    );

  const pertemuanDipilih = pertemuan.filter((p) => dipilih.includes(p.id_pertemuan));

  const ringkasan = useMemo(() => {
    const hitungPengajar = new Map();
    for (const p of pertemuan) {
      const nama = p.pengajar.nama_lengkap;
      hitungPengajar.set(nama, (hitungPengajar.get(nama) ?? 0) + 1);
    }
    const pengajarRincian = [...hitungPengajar.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([nama, jumlah]) => ({ nama, jumlah }));
    return {
      pengajar: pengajarRincian.map((x) => x.nama),
      pengajarLabel: pengajarRincian.map((x) => `${x.nama} (${x.jumlah}x)`).join(' · '),
      awal: pertemuan[0]?.tanggal,
      akhir: pertemuan[pertemuan.length - 1]?.tanggal,
    };
  }, [pertemuan]);

  const backLink = (
    <Link to="/dashboard/admin/kelas" className="back-link">
      <Icon name="arrowLeft" size={16} /> Kembali ke daftar kelas
    </Link>
  );

  if (loading) return <>{backLink}<p className="table-message">Memuat jadwal...</p></>;
  if (loadError) {
    return (
      <>
        {backLink}
        <div className="table-message">
          <p>{loadError}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      </>
    );
  }

  const sisa = kelas.jumlah_pertemuan - pertemuan.length;
  const terkunci = ['selesai', 'dibatalkan'].includes(kelas.status);
  const status = STATUS_KELAS[kelas.status];

  return (
    <>
      {backLink}
      <PageHeader
        eyebrow="Pelatihan / Plotting jadwal"
        title={
          <span className="jadwal-title-wrap">
            {kelas.nama_kelas}
            {status && <span className={`badge ${status.badge}`}>{status.label}</span>}
          </span>
        }
        subtitle={`${JENIS_PELATIHAN[kelas.jenis_pelatihan]} · ${TIPE_KELAS[kelas.tipe_kelas]} · kuota ${kelas.kuota_maks} peserta`}
        action={
          <div className="page-actions">
            <Link to={`/dashboard/admin/kelas/${kelas.id_kelas}/ruang`} className="btn btn-soft">
              <Icon name="graduation" size={17} /> Ruang kelas
            </Link>
            {!terkunci && (
              <>
                <button type="button" className="btn btn-outline" onClick={() => setModal('tambah')} disabled={sisa <= 0}>
                  <Icon name="plus" size={18} /> Tambah pertemuan
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setModal('generate')} disabled={sisa <= 0}>
                  <Icon name="calendar" size={18} /> Buat jadwal otomatis
                </button>
              </>
            )}
          </div>
        }
      />

      {terkunci && (
        <div className="notice" role="note">
          <Icon name="alert" size={18} />
          <p>Kelas berstatus <strong>{status.label}</strong>, jadwal tidak dapat diubah.</p>
        </div>
      )}

      <div className="admin-kpi-row">
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-brand"><Icon name="calendar" size={18} /></span>
          <div>
            <strong>{pertemuan.length} / {kelas.jumlah_pertemuan}</strong>
            <span>Pertemuan terjadwal</span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className={`admin-kpi-icon ${sisa > 0 ? 'is-accent' : 'is-success'}`}>
            <Icon name={sisa > 0 ? 'clock' : 'checkCircle'} size={18} />
          </span>
          <div>
            <strong>{Math.max(sisa, 0)}</strong>
            <span>{sisa > 0 ? 'Belum dijadwalkan' : 'Jadwal lengkap'}</span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-brand"><Icon name="users" size={18} /></span>
          <div>
            <strong>{ringkasan.pengajar.length}</strong>
            <span title={ringkasan.pengajarLabel || 'Belum ada pengajar'}>
              {ringkasan.pengajarLabel || 'Belum ada pengajar'}
            </span>
          </div>
        </div>
        <div className="admin-kpi-card">
          <span className="admin-kpi-icon is-success"><Icon name="clipboard" size={18} /></span>
          <div>
            <strong className="admin-kpi-date">
              {ringkasan.awal ? `${formatTanggal(ringkasan.awal, { day: 'numeric', month: 'short' })} – ${formatTanggal(ringkasan.akhir)}` : '—'}
            </strong>
            <span>Rentang jadwal</span>
          </div>
        </div>
      </div>

      {dipilih.length > 0 && (
        <div className="bulk-bar" role="region" aria-label="Aksi massal">
          <span><strong>{dipilih.length}</strong> pertemuan dipilih</span>
          <div className="bulk-bar-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setDipilih([])}>Batal pilih</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('ubahMassal')}>
              <Icon name="pencil" size={16} /> Ganti pengajar / ruang
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setModal('hapusMassal')}>
              <Icon name="trash" size={16} /> Hapus terpilih
            </button>
          </div>
        </div>
      )}

      <section className="panel">
        {pertemuan.length > 0 && (
          <div className="jadwal-filter-bar">
            <div className="input-wrap jadwal-filter-search">
              <Icon name="search" size={16} className="input-icon" />
              <input
                className="input"
                placeholder="Cari hari, ruang, pengajar, atau topik..."
                value={cariJadwal}
                onChange={(e) => { setCariJadwal(e.target.value); setPage(1); }}
                aria-label="Cari jadwal pertemuan"
              />
            </div>
            {pengajarUnik.length > 1 && (
              <select
                className="input input-plain select"
                value={filterPengajar}
                onChange={(e) => { setFilterPengajar(e.target.value); setPage(1); }}
                aria-label="Filter pengajar"
              >
                <option value="">Semua pengajar ({pengajarUnik.length})</option>
                {pengajarUnik.map((pg) => (
                  <option key={pg.id} value={pg.id}>{pg.nama} ({pg.jumlah}x)</option>
                ))}
              </select>
            )}
            {(cariJadwal || filterPengajar) && (
              <button
                type="button"
                className="link-btn"
                onClick={() => { setCariJadwal(''); setFilterPengajar(''); setPage(1); }}
              >
                Reset
              </button>
            )}
          </div>
        )}

        {!terkunci && pertemuan.some((p) => p.bentrok_kegiatan?.length > 0) && (
          <div className="alert alert-warning" role="alert" style={{ marginBottom: 14 }}>
            <Icon name="alert" size={18} />
            <div>
              <strong>
                {pertemuan.filter((p) => p.bentrok_kegiatan?.length > 0).length} pertemuan bertabrakan dengan jadwal berhalangan dosen
              </strong>
              <p className="alert-meta" style={{ margin: '4px 0 0' }}>
                Klik ikon edit pada pertemuan yang ditandai untuk mengganti pengajar atau menjadwalkan ulang.
              </p>
            </div>
          </div>
        )}

        {pertemuan.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="Belum ada jadwal"
            text={terkunci ? 'Kelas ini tidak memiliki jadwal.' : 'Klik "Buat jadwal otomatis" untuk menyusun pertemuan sekaligus beserta pengajarnya.'}
          />
        ) : pertemuanTampil.length === 0 ? (
          <EmptyState
            icon="search"
            title="Tidak ada pertemuan yang cocok"
            text="Ubah kata kunci pencarian atau filter pengajar."
          />
        ) : (
          <div className="table-wrap table-wrap-flush-x kelas-table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {!terkunci && (
                    <th className="col-check">
                      <input
                        ref={pilihSemuaRef}
                        type="checkbox"
                        className="check"
                        checked={semuaDipilih}
                        onChange={togglePilihSemua}
                        disabled={!bisaDihapusIds.length}
                        aria-label="Pilih semua pertemuan"
                      />
                    </th>
                  )}
                  <th className="col-ke">Ke</th>
                  <th>Tanggal &amp; Jam</th>
                  <th>Ruang</th>
                  <th>Pengajar</th>
                  <th>Topik &amp; Presensi</th>
                  <th className="actions"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {pertemuanHalaman.map((p) => {
                  const presensi = STATUS_PRESENSI[p.status_presensi];
                  const bisaHapus = bisaDihapus(p);
                  const terpilih = dipilih.includes(p.id_pertemuan);
                  return (
                    <tr key={p.id_pertemuan} className={terpilih ? 'is-selected' : ''}>
                      {!terkunci && (
                        <td className="col-check">
                          <input
                            type="checkbox"
                            className="check"
                            checked={terpilih}
                            onChange={() => togglePilih(p.id_pertemuan)}
                            disabled={!bisaHapus}
                            aria-label={`Pilih pertemuan ${p.pertemuan_ke}`}
                            title={bisaHapus ? undefined : 'Presensi sudah dibuka'}
                          />
                        </td>
                      )}
                      <td className="col-ke"><span className="ke-badge">{p.pertemuan_ke}</span></td>
                      <td className="nowrap">
                        <p className="cell-title">{p.hari}, {formatTanggal(p.tanggal)}</p>
                        <p className="cell-sub">{p.jam_mulai}–{p.jam_selesai} WIB</p>
                      </td>
                      <td>
                        {p.ruang ? <span className="ruang-pill">{p.ruang}</span> : <span className="cell-sub">—</span>}
                      </td>
                      <td className="nowrap">
                        <strong>{p.pengajar.nama_lengkap}</strong>
                        {!terkunci && p.bentrok_kegiatan?.length > 0 && (
                          <div style={{ marginTop: 4 }}>
                            <span
                              className="badge badge-warning"
                              title={p.bentrok_kegiatan.join('\n')}
                            >
                              Bentrok kegiatan dosen
                            </span>
                            <p className="cell-sub" style={{ marginTop: 2 }}>
                              {p.bentrok_kegiatan[0]}
                            </p>
                          </div>
                        )}
                      </td>
                      <td>
                        <p className="cell-title" style={{ fontWeight: p.topik ? 500 : 400 }}>
                          {p.topik || <span className="cell-sub">Belum ada topik</span>}
                        </p>
                        {presensi && <span className={`badge ${presensi.badge}`} style={{ marginTop: 4 }}>{presensi.label}</span>}
                      </td>
                      <td className="actions">
                        {!terkunci && (
                          <div className="table-actions-row">
                            <button type="button" className="icon-action" onClick={() => setModal({ edit: p })} aria-label={`Ubah pertemuan ${p.pertemuan_ke}`} title="Ubah pertemuan">
                              <Icon name="pencil" size={16} />
                            </button>
                            <button
                              type="button"
                              className="icon-action danger"
                              onClick={() => setModal({ hapus: p })}
                              disabled={!bisaHapus}
                              aria-label={`Hapus pertemuan ${p.pertemuan_ke}`}
                              title={bisaHapus ? 'Hapus pertemuan' : 'Presensi sudah dibuka'}
                            >
                              <Icon name="trash" size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              total={pertemuanTampil.length}
              page={currentPage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              satuan="pertemuan"
            />
          </div>
        )}
      </section>

      {modal === 'generate' && (
        <GenerateJadwalModal kelas={kelas} sisa={sisa} daftarRuang={daftarRuang} onClose={() => setModal(null)} onSaved={handleSaved} />
      )}
      {(modal === 'tambah' || modal?.edit) && (
        <PertemuanFormModal
          kelas={kelas}
          pertemuan={modal?.edit ?? null}
          daftarRuang={daftarRuang}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      )}
      {modal === 'ubahMassal' && (
        <UbahMassalModal
          kelas={kelas}
          pertemuanDipilih={pertemuanDipilih}
          daftarRuang={daftarRuang}
          onClose={() => setModal(null)}
          onSaved={(list) => {
            setDipilih([]);
            handleSaved(list);
          }}
        />
      )}
      {modal === 'hapusMassal' && (
        <Modal
          title={`Hapus ${pertemuanDipilih.length} pertemuan?`}
          onClose={() => setModal(null)}
          busy={deleting}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setModal(null)} disabled={deleting}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={handleDeleteMassal} disabled={deleting}>
                {deleting ? 'Menghapus...' : `Hapus ${pertemuanDipilih.length} pertemuan`}
              </button>
            </>
          }
        >
          <p>Pertemuan berikut akan dihapus, lalu nomor pertemuan yang tersisa diurutkan ulang:</p>
          <ul className="hapus-list">
            {pertemuanDipilih.map((p) => (
              <li key={p.id_pertemuan}>
                <span className="ke-badge">{p.pertemuan_ke}</span>
                {p.hari}, {formatTanggal(p.tanggal)} · {p.jam_mulai}–{p.jam_selesai}
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {modal?.hapus && (
        <Modal
          title={`Hapus pertemuan ${modal.hapus.pertemuan_ke}?`}
          onClose={() => setModal(null)}
          busy={deleting}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setModal(null)} disabled={deleting}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Menghapus...' : 'Hapus pertemuan'}
              </button>
            </>
          }
        >
          <p>
            Pertemuan <strong>{modal.hapus.hari}, {formatTanggal(modal.hapus.tanggal)}</strong> ({modal.hapus.jam_mulai}–{modal.hapus.jam_selesai})
            akan dihapus. Nomor pertemuan lain akan diurutkan ulang.
          </p>
        </Modal>
      )}
    </>
  );
}

export default JadwalKelasPage;
