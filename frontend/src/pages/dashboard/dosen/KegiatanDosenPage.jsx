import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import KegiatanFormModal from './KegiatanFormModal.jsx';
import { HARI, formatTanggal, todayInput } from '../../../config/pelatihan.js';

const NAMA_HARI_PANJANG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const isoTambahHari = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Senin dari minggu yang memuat tanggal `iso`. */
const awalMinggu = (iso) => {
  const hari = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return isoTambahHari(iso, -((hari + 6) % 7));
};

function KegiatanDosenPage() {
  const [kegiatan, setKegiatan] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [modal, setModal] = useState(null); // 'tambah' | { edit } | { hapus }
  const [deleting, setDeleting] = useState(false);
  const [terdampak, setTerdampak] = useState([]);
  const [peringatanPribadi, setPeringatanPribadi] = useState([]);
  const [cari, setCari] = useState('');
  const [filterAktif, setFilterAktif] = useState('semua');
  const [filterJenis, setFilterJenis] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const hariIni = todayInput();
  const [senin, setSenin] = useState(awalMinggu(hariIni));

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get('/kegiatan-dosen');
      setKegiatan(res.data.data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaved = (list, pertemuanTerdampak, { tutupModal = true, peringatanPribadi: warn = [] } = {}) => {
    setKegiatan(list);
    setTerdampak((prev) => (tutupModal ? pertemuanTerdampak : [...new Set([...prev, ...pertemuanTerdampak])]));
    setPeringatanPribadi(warn);
    if (tutupModal) setModal(null);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.delete(`/kegiatan-dosen/${modal.hapus.id_kegiatan}`);
      toast.success(res.data.message);
      handleSaved(res.data.data, []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus kegiatan');
    } finally {
      setDeleting(false);
    }
  };

  // Jadwal mengajar UPT (hanya baca) untuk minggu yang ditampilkan
  const [mengajar, setMengajar] = useState([]);
  useEffect(() => {
    let batal = false;
    api
      .get('/dosen/mengajar', { params: { dari: senin, sampai: isoTambahHari(senin, 6) } })
      .then((res) => !batal && setMengajar(res.data.data))
      .catch(() => !batal && setMengajar([]));
    return () => {
      batal = true;
    };
  }, [senin, kegiatan]);

  // Kegiatan pribadi + jadwal mengajar UPT pada tiap hari di minggu yang ditampilkan (Senin..Minggu)
  // Jika ada kegiatan insidental / rentang lebih pendek (mis. dinas 1 minggu) yang menimpa jam
  // kegiatan rutin 1 semester pada tanggal tersebut, tampilkan kegiatan penimpanya saja untuk hari itu.
  const minggu = useMemo(
    () =>
      HARI.map((h, i) => {
        const tanggal = isoTambahHari(senin, i);
        const kegiatanHariIni = kegiatan.filter(
          (g) => g.hari === h.value && g.tanggal_mulai <= tanggal && g.tanggal_selesai >= tanggal
        );
        const rentangHari = (g) => Date.parse(`${g.tanggal_selesai}T00:00:00Z`) - Date.parse(`${g.tanggal_mulai}T00:00:00Z`);
        const kegiatanTampil = kegiatanHariIni.filter((g) => {
          const spanG = rentangHari(g);
          const tertimpa = kegiatanHariIni.some(
            (lain) =>
              lain.id_kegiatan !== g.id_kegiatan &&
              lain.jam_mulai < g.jam_selesai &&
              g.jam_mulai < lain.jam_selesai &&
              rentangHari(lain) < spanG
          );
          return !tertimpa;
        });

        const items = [
          ...kegiatanTampil.map((g) => ({
            key: `k${g.id_kegiatan}`,
            jenis: 'kegiatan',
            jam_mulai: g.jam_mulai,
            jam_selesai: g.jam_selesai,
            judul: g.judul,
            draf: g.status_jadwal === 'menunggu_admin',
            raw: g,
          })),
          ...mengajar
            .filter((p) => p.tanggal === tanggal)
            .map((p) => ({
              key: `p${p.id_pertemuan}`,
              jenis: 'mengajar',
              jam_mulai: p.jam_mulai,
              jam_selesai: p.jam_selesai,
              judul: `${p.nama_kelas} · P${p.pertemuan_ke}`,
              ruang: p.ruang,
            })),
        ].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
        return { ...h, tanggal, items };
      }),
    [kegiatan, mengajar, senin]
  );

  useEffect(() => {
    setPage(1);
  }, [cari, filterAktif, filterJenis]);

  const jumlahAktif = useMemo(() => kegiatan.filter((g) => g.tanggal_selesai >= hariIni).length, [kegiatan, hariIni]);
  const jumlahDraf = useMemo(() => kegiatan.filter((g) => g.status_jadwal === 'menunggu_admin' && g.tanggal_selesai >= hariIni).length, [kegiatan, hariIni]);
  const jumlahBerakhir = kegiatan.length - jumlahAktif;

  const urut = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return [...kegiatan]
      .filter((g) => {
        const berakhir = g.tanggal_selesai < hariIni;
        if (filterAktif === 'aktif' && berakhir) return false;
        if (filterAktif === 'draf' && (berakhir || g.status_jadwal !== 'menunggu_admin')) return false;
        if (filterAktif === 'berakhir' && !berakhir) return false;
        if (filterJenis !== 'semua' && g.jenis !== filterJenis) return false;
        if (!q) return true;
        return g.judul.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aEnd = a.tanggal_selesai < hariIni ? 1 : 0;
        const bEnd = b.tanggal_selesai < hariIni ? 1 : 0;
        if (aEnd !== bEnd) return aEnd - bEnd;
        return a.jenis === b.jenis ? 0 : a.jenis === 'rutin' ? -1 : 1;
      });
  }, [kegiatan, cari, filterAktif, filterJenis, hariIni]);

  const halaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return urut.slice(start, start + pageSize);
  }, [urut, page, pageSize]);

  return (
    <>
      <PageHeader
        eyebrow="Dosen / Jadwal kegiatan"
        title="Jadwal kegiatan saya"
        subtitle="Catat waktu Anda berhalangan mengajar di UPT; di luar waktu ini Anda dianggap tersedia."
        action={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('tambah')}>
            <Icon name="plus" size={16} /> Tambah kegiatan
          </button>
        }
      />

      {terdampak.length > 0 && (
        <div className="alert alert-danger" role="alert">
          <Icon name="alert" size={18} />
          <div>
            <strong>Disimpan sebagai draf (menunggu penyesuaian admin UPT):</strong>
            <ul>{terdampak.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="alert-meta">Admin UPT telah dikirimkan notifikasi otomatis. Setelah admin mengganti pengajar atau menjadwalkan ulang pertemuan tersebut, kegiatan Anda akan otomatis diterapkan.</p>
          </div>
          <button type="button" className="icon-btn alert-close" onClick={() => setTerdampak([])} aria-label="Tutup peringatan">
            <Icon name="x" size={18} />
          </button>
        </div>
      )}

      {peringatanPribadi.length > 0 && (
        <div className="alert alert-warning" role="status">
          <Icon name="alert" size={18} />
          <div>
            <strong>Catatan: jadwal baru bertumpuk dengan kegiatan pribadi Anda lainnya:</strong>
            <ul>{peringatanPribadi.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
          <button type="button" className="icon-btn alert-close" onClick={() => setPeringatanPribadi([])} aria-label="Tutup catatan">
            <Icon name="x" size={18} />
          </button>
        </div>
      )}

      {loading ? (
        <p className="table-message">Memuat jadwal kegiatan...</p>
      ) : loadError ? (
        <div className="table-message">
          <p>Gagal memuat jadwal kegiatan.</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      ) : (
        <>
          <div className="nilai-stat-strip" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <div className="nilai-stat-box">
              <span>Kegiatan Aktif</span>
              <strong>{jumlahAktif}</strong>
              <small>Jadwal berhalangan yang berlaku</small>
            </div>
            <div className="nilai-stat-box">
              <span>Mengajar Minggu Ini</span>
              <strong>{mengajar.length}</strong>
              <small>Pertemuan UPT pada minggu terpilih</small>
            </div>
            <div className="nilai-stat-box">
              <span>Kegiatan Berakhir</span>
              <strong>{jumlahBerakhir}</strong>
              <small>Arsip kegiatan yang telah lewat</small>
            </div>
          </div>

          <section className="panel" aria-label="Kegiatan per minggu">
            <header className="panel-head">
              <div>
                <h2 className="panel-title">
                  Minggu {formatTanggal(senin, { day: 'numeric', month: 'short' })} – {formatTanggal(isoTambahHari(senin, 6))}
                </h2>
                <p className="panel-sub">
                  <span className="legend legend-kegiatan" /> Kegiatan Anda
                  <span className="legend legend-mengajar" /> Mengajar di UPT (diatur admin) · slot kosong = tersedia
                </p>
              </div>
              <div className="week-nav">
                <input
                  type="date"
                  className="input input-plain"
                  style={{ width: 142, height: 34, fontSize: '0.82rem', padding: '0 8px' }}
                  value={senin}
                  onChange={(e) => e.target.value && setSenin(awalMinggu(e.target.value))}
                  aria-label="Lompat ke tanggal minggu"
                  title="Lompat ke minggu tertentu"
                />
                <button type="button" className="icon-action" onClick={() => setSenin((s) => isoTambahHari(s, -7))} aria-label="Minggu sebelumnya">
                  <Icon name="arrowLeft" size={16} />
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setSenin(awalMinggu(hariIni))}>Minggu ini</button>
                <button type="button" className="icon-action" onClick={() => setSenin((s) => isoTambahHari(s, 7))} aria-label="Minggu berikutnya">
                  <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </header>
            <div className="week-grid">
              {minggu.map((d) => (
                <div key={d.value} className={`week-day ${d.tanggal === hariIni ? 'is-today' : ''}`}>
                  <p className="week-day-head">
                    <strong>{d.label}</strong>
                    <span>{formatTanggal(d.tanggal, { day: 'numeric', month: 'short' })}</span>
                  </p>
                  {d.items.length === 0 ? (
                    <p className="week-free">Tersedia</p>
                  ) : (
                    d.items.map((g) => (
                      <div
                        key={g.key}
                        className={`week-item ${g.jenis === 'mengajar' ? 'is-mengajar' : ''}`}
                        onClick={g.raw ? () => setModal({ edit: g.raw }) : undefined}
                        style={g.raw ? { cursor: 'pointer' } : undefined}
                        title={g.raw ? 'Klik untuk mengubah kegiatan' : undefined}
                      >
                        <span>
                          {g.jam_mulai === '00:00' && g.jam_selesai === '23:59' ? 'Seharian penuh' : `${g.jam_mulai}–${g.jam_selesai}`}
                        </span>
                        <strong>
                          {g.judul}
                          {g.draf && <span className="badge badge-warning" style={{ marginLeft: 6, fontSize: '0.68rem' }}>Draf</span>}
                        </strong>
                        {g.ruang && <small>{g.ruang}</small>}
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="panel" style={{ marginTop: 20 }}>
            <header className="panel-head">
              <div>
                <h2 className="panel-title">Semua kegiatan</h2>
                <p className="panel-sub">{kegiatan.length} kegiatan tercatat ({jumlahAktif} aktif)</p>
              </div>
            </header>

            {kegiatan.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' }}>
                <div className="input-wrap" style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    style={{ height: 40, fontSize: '0.88rem' }}
                    placeholder="Cari nama kegiatan..."
                    value={cari}
                    onChange={(e) => setCari(e.target.value)}
                    aria-label="Cari kegiatan"
                  />
                </div>
                <select
                  className="input input-plain select"
                  style={{ width: 175, height: 40, fontSize: '0.88rem' }}
                  value={filterAktif}
                  onChange={(e) => setFilterAktif(e.target.value)}
                  aria-label="Filter status kegiatan"
                >
                  <option value="semua">Semua status ({kegiatan.length})</option>
                  <option value="aktif">Aktif ({jumlahAktif})</option>
                  {jumlahDraf > 0 && <option value="draf">Draf / Menunggu admin ({jumlahDraf})</option>}
                  <option value="berakhir">Berakhir ({jumlahBerakhir})</option>
                </select>
                <select
                  className="input input-plain select"
                  style={{ width: 165, height: 40, fontSize: '0.88rem' }}
                  value={filterJenis}
                  onChange={(e) => setFilterJenis(e.target.value)}
                  aria-label="Filter jenis kegiatan"
                >
                  <option value="semua">Semua jenis</option>
                  <option value="rutin">Rutin mingguan</option>
                  <option value="sekali">Sekali</option>
                </select>
              </div>
            )}

            {kegiatan.length === 0 ? (
              <EmptyState
                icon="calendar"
                title="Belum ada kegiatan"
                text="Anda dianggap tersedia di semua waktu. Tambahkan kegiatan agar admin tidak menjadwalkan Anda di jam tersebut."
              />
            ) : urut.length === 0 ? (
              <EmptyState
                icon="search"
                title="Tidak ada kegiatan yang cocok"
                text="Ubah kata kunci pencarian atau filter status/jenis."
              />
            ) : (
              <>
                <div className="table-wrap presensi-table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Kegiatan</th>
                        <th>Waktu</th>
                        <th>Jam</th>
                        <th>Berlaku</th>
                        <th className="actions"><span className="sr-only">Aksi</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {halaman.map((g) => {
                        const berakhir = g.tanggal_selesai < hariIni;
                        return (
                          <tr key={g.id_kegiatan} className={berakhir ? 'is-muted' : ''}>
                            <td>
                              <p className="cell-title">{g.judul}</p>
                              <span className={`badge ${g.jenis === 'rutin' ? 'badge-muted' : 'badge-accent'}`}>
                                {g.jenis === 'rutin' ? 'Rutin' : 'Sekali'}
                              </span>
                              {!berakhir && g.status_jadwal === 'menunggu_admin' && (
                                <span
                                  className="badge badge-warning"
                                  style={{ marginLeft: 6 }}
                                  title={(g.pertemuan_bentrok || []).join('\n')}
                                >
                                  Draf · Menunggu admin
                                </span>
                              )}
                              {berakhir && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Berakhir</span>}
                              {!berakhir && g.pertemuan_bentrok?.length > 0 && (
                                <p className="cell-sub" style={{ marginTop: 4 }}>
                                  Bentrok: {g.pertemuan_bentrok[0]}{g.pertemuan_bentrok.length > 1 ? ` (+${g.pertemuan_bentrok.length - 1} lainnya)` : ''}
                                </p>
                              )}
                            </td>
                            <td className="nowrap">
                              {g.jenis === 'rutin' ? `Setiap ${NAMA_HARI_PANJANG[g.hari]}` : `${NAMA_HARI_PANJANG[g.hari]}, ${formatTanggal(g.tanggal_mulai)}`}
                            </td>
                            <td className="nowrap">
                              {g.jam_mulai === '00:00' && g.jam_selesai === '23:59' ? 'Seharian penuh' : `${g.jam_mulai}–${g.jam_selesai}`}
                            </td>
                            <td className="nowrap">
                              {g.jenis === 'rutin' ? `${formatTanggal(g.tanggal_mulai)} – ${formatTanggal(g.tanggal_selesai)}` : '—'}
                            </td>
                            <td className="actions">
                              <button type="button" className="icon-action" onClick={() => setModal({ edit: g })} aria-label={`Ubah ${g.judul}`} title="Ubah">
                                <Icon name="pencil" size={17} />
                              </button>
                              <button type="button" className="icon-action danger" onClick={() => setModal({ hapus: g })} aria-label={`Hapus ${g.judul}`} title="Hapus">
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
                    total={urut.length}
                    page={page}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                  />
                </div>
              </>
            )}
          </section>
        </>
      )}

      {(modal === 'tambah' || modal?.edit) && (
        <KegiatanFormModal kegiatan={modal?.edit ?? null} kegiatanLain={kegiatan} onClose={() => setModal(null)} onSaved={handleSaved} />
      )}
      {modal?.hapus && (
        <Modal
          title="Hapus kegiatan?"
          onClose={() => setModal(null)}
          busy={deleting}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setModal(null)} disabled={deleting}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Menghapus...' : 'Hapus kegiatan'}
              </button>
            </>
          }
        >
          <p>
            <strong>{modal.hapus.judul}</strong> akan dihapus. Setelah itu Anda dianggap tersedia pada waktu tersebut.
          </p>
        </Modal>
      )}
    </>
  );
}

export default KegiatanDosenPage;
