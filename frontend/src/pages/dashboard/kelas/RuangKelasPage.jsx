// Ruang kelas ala Google Classroom (dosen & mahasiswa): Forum (pengumuman + materi), Materi, Presensi, Peserta.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { BerkasMateri, FormUnggahMateri, KELOMPOK_EKS } from '../../../components/kelas/MateriKelas.jsx';
import KuesionerKelas from '../../../components/kelas/KuesionerKelas.jsx';
import NilaiKelas from '../../../components/kelas/NilaiKelas.jsx';
import ModalEvaluasiPeserta from '../../../components/kelas/ModalEvaluasiPeserta.jsx';
import {
  JENIS_PELATIHAN, STATUS_KELAS, STATUS_KEHADIRAN, STATUS_WAKTU, TIPE_KELAS, formatTanggal, statusEvaluasi,
} from '../../../config/pelatihan.js';
import { getFotoProfilUrl } from '../../../utils/profil.js';

const MAKS_ISI = 2000;

const inisial = (nama = '') => nama.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

function AvatarProfil({ nama = '', foto = null, className = 'avatar', style }) {
  const [gagal, setGagal] = useState(false);
  const src = foto ? getFotoProfilUrl(foto) : '';

  useEffect(() => {
    setGagal(false);
  }, [src]);

  if (src && !gagal) {
    return (
      <span className={className} style={{ padding: 0, overflow: 'hidden', ...style }}>
        <img
          src={src}
          alt={nama || 'Foto profil'}
          onError={() => setGagal(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      </span>
    );
  }
  return <span className={className} style={style}>{inisial(nama)}</span>;
}
const waktuLengkap = (iso) =>
  new Date(iso).toLocaleString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
function waktuRelatif(iso) {
  const detik = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (detik < 60) return 'baru saja';
  if (detik < 3600) return `${Math.floor(detik / 60)} menit lalu`;
  if (detik < 86400) return `${Math.floor(detik / 3600)} jam lalu`;
  if (detik < 7 * 86400) return `${Math.floor(detik / 86400)} hari lalu`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

/** Penanda "Baru": item yang muncul sejak kunjungan terakhir pengguna ke kelas ini (disimpan di browser). */
function useTerakhirDilihat(kunci, siap) {
  const [batas, setBatas] = useState(null);
  useEffect(() => {
    if (!siap || !kunci) return;
    let sebelumnya = null;
    try {
      sebelumnya = localStorage.getItem(kunci);
      localStorage.setItem(kunci, new Date().toISOString());
    } catch {
      // penyimpanan browser tidak tersedia: tanpa penanda "Baru"
    }
    setBatas(sebelumnya ? new Date(sebelumnya) : null);
  }, [kunci, siap]);
  return batas;
}

function Komposer({ idKelas, nama, foto, onTerkirim }) {
  const [buka, setBuka] = useState(false);
  const [isi, setIsi] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const kirim = async (e) => {
    e.preventDefault();
    if (!isi.trim()) return;
    setSibuk(true);
    try {
      const res = await api.post(`/ruang-kelas/${idKelas}/pengumuman`, { isi });
      toast.success(res.data.message);
      setIsi('');
      setBuka(false);
      onTerkirim();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memposting pengumuman');
    } finally {
      setSibuk(false);
    }
  };

  if (!buka) {
    return (
      <button type="button" className="panel komposer-tutup" onClick={() => setBuka(true)}>
        <AvatarProfil nama={nama} foto={foto} />
        <span>Umumkan sesuatu kepada kelas Anda…</span>
        <Icon name="megaphone" size={18} />
      </button>
    );
  }
  return (
    <form className="panel komposer" onSubmit={kirim}>
      <label className="sr-only" htmlFor="isi-pengumuman">Isi pengumuman</label>
      <textarea
        id="isi-pengumuman"
        className="input textarea"
        rows={4}
        maxLength={MAKS_ISI}
        value={isi}
        onChange={(e) => setIsi(e.target.value)}
        placeholder="Contoh: Pertemuan besok pindah ke Lab Bahasa 2. Jangan lupa bawa headset untuk latihan listening."
        autoFocus
        disabled={sibuk}
      />
      <div className="komposer-aksi">
        <span className="field-hint">{isi.length}/{MAKS_ISI} · peserta kelas mendapat notifikasi</span>
        <div className="action-group">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setBuka(false); setIsi(''); }} disabled={sibuk}>Batal</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={sibuk || !isi.trim()}>
            {sibuk ? 'Memposting...' : 'Posting'}
          </button>
        </div>
      </div>
    </form>
  );
}

function KartuPengumuman({ item, baru, namaSaya, fotoSaya, bisaKomentar, onUbah, onHapus, onKomentarBerubah }) {
  const [edit, setEdit] = useState(false);
  const [isi, setIsi] = useState(item.isi);
  const [sibuk, setSibuk] = useState(false);
  const [bukaKomentar, setBukaKomentar] = useState(false);
  const [teksKomentar, setTeksKomentar] = useState('');
  const [kirimKomentar, setKirimKomentar] = useState(false);
  const [hapusKomentarId, setHapusKomentarId] = useState(null);

  const komentarList = item.komentar || [];

  const simpan = async () => {
    setSibuk(true);
    try {
      await onUbah(item, isi);
      setEdit(false);
    } finally {
      setSibuk(false);
    }
  };

  const tambahKomentar = async (e) => {
    e.preventDefault();
    const bersih = teksKomentar.trim();
    if (!bersih) return;
    setKirimKomentar(true);
    try {
      const res = await api.post(`/ruang-kelas/pengumuman/${item.id}/komentar`, { isi: bersih });
      setTeksKomentar('');
      onKomentarBerubah(item.id, [...komentarList, res.data.data]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengirim komentar');
    } finally {
      setKirimKomentar(false);
    }
  };

  const hapusKomentar = async (idKomentar) => {
    setHapusKomentarId(idKomentar);
    try {
      await api.delete(`/ruang-kelas/komentar/${idKomentar}`);
      onKomentarBerubah(item.id, komentarList.filter((k) => k.id !== idKomentar));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus komentar');
    } finally {
      setHapusKomentarId(null);
    }
  };

  return (
    <article className={`panel stream-item${baru ? ' is-baru' : ''}`}>
      <header className="stream-head">
        <AvatarProfil nama={item.penulis.nama} foto={item.penulis.foto_profil} />
        <div>
          <strong>{item.penulis.nama}</strong>
          <span title={waktuLengkap(item.waktu)}>
            {waktuRelatif(item.waktu)}{item.diubah ? ' · diedit' : ''}
          </span>
        </div>
        {baru && <span className="badge badge-accent">Baru</span>}
        {item.bisa_kelola && !edit && (
          <div className="stream-menu">
            <button type="button" className="icon-btn" onClick={() => setEdit(true)} aria-label="Edit pengumuman" title="Edit"><Icon name="pencil" size={15} /></button>
            <button type="button" className="icon-btn" onClick={() => onHapus(item)} aria-label="Hapus pengumuman" title="Hapus"><Icon name="trash" size={15} /></button>
          </div>
        )}
      </header>
      {edit ? (
        <div className="komposer-edit">
          <textarea className="input textarea" rows={4} maxLength={MAKS_ISI} value={isi} onChange={(e) => setIsi(e.target.value)} disabled={sibuk} aria-label="Ubah pengumuman" />
          <div className="action-group">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEdit(false); setIsi(item.isi); }} disabled={sibuk}>Batal</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={simpan} disabled={sibuk || !isi.trim()}>{sibuk ? 'Menyimpan...' : 'Simpan'}</button>
          </div>
        </div>
      ) : (
        <p className="stream-isi">{item.isi}</p>
      )}

      {(komentarList.length > 0 || bisaKomentar) && (
        <div className="forum-komentar-wrap">
          <button
            type="button"
            className={`forum-komentar-toggle${bukaKomentar ? ' is-open' : ''}`}
            onClick={() => setBukaKomentar((v) => !v)}
            aria-expanded={bukaKomentar}
          >
            <Icon name="chat" size={15} />
            <span>
              {komentarList.length > 0
                ? `${komentarList.length} komentar kelas`
                : 'Tulis komentar kelas'}
            </span>
            <Icon name="chevronDown" size={15} className="forum-komentar-chevron" />
          </button>

          {bukaKomentar && (
            <div className="forum-komentar-panel">
              {komentarList.length > 0 && (
                <ul className="forum-komentar-list">
                  {komentarList.map((k) => (
                    <li key={k.id} className="forum-komentar-item">
                      <AvatarProfil nama={k.penulis.nama} foto={k.penulis.foto_profil} className="avatar forum-komentar-avatar" />
                      <div className="forum-komentar-body">
                        <div className="forum-komentar-meta">
                          <strong>{k.penulis.nama}</strong>
                          {k.penulis.role === 'pengajar' && <span className="badge badge-accent">Dosen</span>}
                          <span className="forum-komentar-time" title={waktuLengkap(k.waktu)}>{waktuRelatif(k.waktu)}</span>
                          {k.bisa_hapus && (
                            <button
                              type="button"
                              className="forum-komentar-del"
                              onClick={() => hapusKomentar(k.id)}
                              disabled={hapusKomentarId === k.id}
                              aria-label="Hapus komentar"
                              title="Hapus komentar"
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          )}
                        </div>
                        <p>{k.isi}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {bisaKomentar && (
                <form className="forum-komentar-form" onSubmit={tambahKomentar}>
                  <AvatarProfil nama={namaSaya} foto={fotoSaya} className="avatar forum-komentar-avatar" />
                  <input
                    type="text"
                    className="input input-plain"
                    maxLength={1000}
                    placeholder="Tambahkan komentar kelas..."
                    value={teksKomentar}
                    onChange={(e) => setTeksKomentar(e.target.value)}
                    disabled={kirimKomentar}
                    aria-label="Tambahkan komentar kelas"
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={kirimKomentar || !teksKomentar.trim()}
                  >
                    {kirimKomentar ? '...' : 'Kirim'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function KartuMateri({ item, baru, onUbah, onHapus }) {
  return (
    <article className={`panel stream-item stream-materi${baru ? ' is-baru' : ''}`}>
      <header className="stream-head">
        <span className="icon-tile icon-tile-sm"><Icon name="book" size={16} /></span>
        <div>
          <strong>Materi baru: {item.materi.judul}</strong>
          <span title={waktuLengkap(item.waktu)}>{waktuRelatif(item.waktu)}</span>
        </div>
        {baru && <span className="badge badge-accent">Baru</span>}
      </header>
      <BerkasMateri m={item.materi} onUbah={onUbah} onHapus={onHapus} />
    </article>
  );
}

function TabPresensi({ data, idKelas, isAdmin = false }) {
  const dosen = data.akses === 'kelola';
  const pantauPresensi = dosen || isAdmin;
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [unduhBusy, setUnduhBusy] = useState(false);

  const unduhRekapKelas = async () => {
    setUnduhBusy(true);
    try {
      const res = await api.get(`/presensi/kelas/${idKelas}/rekap-pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const slug = data.kelas.nama_kelas.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kelas';
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-presensi-kelas-${slug}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh rekap presensi kelas');
    } finally {
      setUnduhBusy(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [cari, filterStatus, idKelas]);

  const ringkasan = useMemo(() => {
    const list = data.pertemuan;
    const selesai = list.filter((p) => p.status === 'selesai').length;
    const berlangsung = list.filter((p) => p.status === 'berlangsung').length;
    const akanDatang = list.filter((p) => p.status === 'akan_datang').length;
    const dibuka = list.filter((p) => p.status_presensi === 'dibuka').length;
    const sesiTercatat = list.filter((p) => Boolean(p.status_presensi));
    const totalHadir = sesiTercatat.reduce((s, p) => s + (p.hadir || 0), 0);
    const totalSlot = sesiTercatat.length * (data.ringkasan?.peserta || 0);
    const persenHadir = totalSlot > 0 ? Math.round((totalHadir / totalSlot) * 100) : null;
    return {
      total: list.length,
      selesai,
      berlangsung,
      akanDatang,
      dibuka,
      tercatat: sesiTercatat.length,
      totalHadir,
      totalSlot,
      persenHadir,
    };
  }, [data.pertemuan, data.ringkasan?.peserta]);

  const pertemuanTersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return data.pertemuan.filter((p) => {
      if (filterStatus === 'qr_dibuka' && p.status_presensi !== 'dibuka') return false;
      if (filterStatus === 'sudah_dicatat' && !p.status_presensi) return false;
      if (['selesai', 'berlangsung', 'akan_datang'].includes(filterStatus) && p.status !== filterStatus) return false;
      if (!q) return true;
      const teks = [
        `pertemuan ${p.pertemuan_ke}`,
        p.hari,
        formatTanggal(p.tanggal),
        p.topik,
        p.ruang,
        p.pengajar,
      ].filter(Boolean).join(' ').toLowerCase();
      return teks.includes(q);
    });
  }, [data.pertemuan, cari, filterStatus]);

  const pertemuanHalaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return pertemuanTersaring.slice(start, start + pageSize);
  }, [pertemuanTersaring, page, pageSize]);

  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2 className="panel-title">Pertemuan &amp; presensi</h2>
          <p className="panel-sub">{data.ringkasan.pertemuan_selesai} dari {data.pertemuan.length} pertemuan terjadwal sudah berlangsung</p>
        </div>
        {pantauPresensi && data.pertemuan.length > 0 && (
          <button type="button" className="btn btn-outline btn-sm" onClick={unduhRekapKelas} disabled={unduhBusy}>
            <Icon name="download" size={15} /> {unduhBusy ? 'Menyiapkan PDF...' : 'Unduh Rekap Kelas (PDF)'}
          </button>
        )}
        {!pantauPresensi && data.akses === 'lihat' && data.kehadiran_saya && (
          <Link to="/dashboard/mahasiswa/presensi" className="btn btn-soft btn-sm"><Icon name="qr" size={15} /> Scan presensi</Link>
        )}
      </header>

      {data.pertemuan.length > 0 && (
        <div className="nilai-stat-strip">
          <div className="nilai-stat-box">
            <span>Total Pertemuan</span>
            <strong>{ringkasan.total}</strong>
            <small>Jadwal pertemuan kelas</small>
          </div>
          <div className="nilai-stat-box">
            <span>Sudah Diabsen</span>
            <strong>{ringkasan.tercatat}</strong>
            <small>{ringkasan.dibuka > 0 ? `${ringkasan.dibuka} sesi QR sedang aktif` : 'Sesi presensi tercatat'}</small>
          </div>
          <div className="nilai-stat-box">
            <span>Akan Datang</span>
            <strong>{ringkasan.akanDatang}</strong>
            <small>Pertemuan belum berlangsung</small>
          </div>
          {pantauPresensi && (
            <div className="nilai-stat-box">
              <span>Rata-rata Kehadiran</span>
              <strong>{ringkasan.persenHadir !== null ? `${ringkasan.persenHadir}%` : '—'}</strong>
              <small>
                {ringkasan.totalSlot > 0 ? `${ringkasan.totalHadir} dari ${ringkasan.totalSlot} kehadiran` : 'Belum ada sesi tercatat'}
              </small>
            </div>
          )}
        </div>
      )}

      {data.pertemuan.length === 0 ? (
        <EmptyState icon="calendar" title="Belum ada jadwal" text="Jadwal pertemuan akan muncul setelah admin menyusunnya." />
      ) : (
        <>
          <div className="presensi-filter-bar">
            <div className="input-wrap">
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari pertemuan, topik, ruang, atau hari..."
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                aria-label="Cari pertemuan"
              />
            </div>
            <select
              className="input input-plain select"
              aria-label="Filter status pertemuan"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="semua">Semua pertemuan ({ringkasan.total})</option>
              {ringkasan.dibuka > 0 && <option value="qr_dibuka">QR sedang dibuka ({ringkasan.dibuka})</option>}
              <option value="berlangsung">Berlangsung ({ringkasan.berlangsung})</option>
              <option value="selesai">Selesai ({ringkasan.selesai})</option>
              <option value="akan_datang">Akan datang ({ringkasan.akanDatang})</option>
              <option value="sudah_dicatat">Sudah ada presensi ({ringkasan.tercatat})</option>
            </select>
          </div>

          {pertemuanTersaring.length === 0 ? (
            <EmptyState icon="search" title="Pertemuan tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter status pertemuan." />
          ) : (
            <>
              <div className="table-wrap presensi-table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="col-ke">Ke</th>
                      <th>Tanggal</th>
                      <th>Jam</th>
                      <th>Topik / ruang</th>
                      <th>Status</th>
                      <th className="num">{pantauPresensi ? 'Presensi' : 'Kehadiran saya'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pertemuanHalaman.map((p) => (
                      <tr key={p.id_pertemuan} className={p.status === 'selesai' ? 'is-muted' : ''}>
                        <td className="col-ke"><span className="ke-badge">{p.pertemuan_ke}</span></td>
                        <td className="nowrap"><p className="cell-title">{p.hari}</p><p className="cell-sub">{formatTanggal(p.tanggal)}</p></td>
                        <td className="nowrap">{p.jam_mulai}–{p.jam_selesai}</td>
                        <td><p className="cell-title">{p.topik || '—'}</p><p className="cell-sub">{p.ruang || ''}{(isAdmin || (dosen && !p.milik_saya)) ? ` · ${p.pengajar}` : ''}</p></td>
                        <td className="nowrap"><span className={`badge ${STATUS_WAKTU[p.status].badge}`}>{STATUS_WAKTU[p.status].label}</span></td>
                        <td className="num nowrap">
                          {dosen ? (
                            p.milik_saya ? (
                              <Link to={`/dashboard/dosen/kelas/${idKelas}/presensi/${p.id_pertemuan}`} className={`btn btn-sm ${p.status_presensi === 'dibuka' ? 'btn-primary' : 'btn-outline'}`}>
                                {p.status_presensi === 'dibuka' ? 'Lihat QR' : p.status_presensi ? `Rekap (${p.hadir} hadir)` : p.status === 'akan_datang' ? 'Detail' : 'Catat presensi'}
                              </Link>
                            ) : (
                              <Link to={`/dashboard/dosen/kelas/${idKelas}/presensi/${p.id_pertemuan}`} className="btn btn-outline btn-sm">
                                <Icon name="eye" size={14} /> {p.status_presensi ? `Lihat (${p.hadir} hadir)` : 'Lihat'}
                              </Link>
                            )
                          ) : isAdmin ? (
                            <Link to={`/dashboard/admin/kelas/${idKelas}/presensi/${p.id_pertemuan}`} className="btn btn-outline btn-sm">
                              <Icon name="eye" size={14} /> {p.status_presensi ? `Lihat (${p.hadir} hadir)` : 'Lihat'}
                            </Link>
                          ) : p.kehadiran_saya ? (
                            <span className={`badge ${STATUS_KEHADIRAN[p.kehadiran_saya].badge}`}>{STATUS_KEHADIRAN[p.kehadiran_saya].label}</span>
                          ) : p.status_presensi === 'dibuka' ? (
                            <Link to="/dashboard/mahasiswa/presensi" className="btn btn-primary btn-sm">Scan sekarang</Link>
                          ) : (
                            <span className="cell-sub">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="presensi-pagination-wrap">
                <Pagination
                  total={pertemuanTersaring.length}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function RuangKelasPage({ tabAwal = 'forum' }) {
  const { idKelas } = useParams();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || tabAwal;
  const [data, setData] = useState(null);
  const [gagal, setGagal] = useState(null);
  const [hapus, setHapus] = useState(null); // { tipe, item }
  const [busy, setBusy] = useState(false);
  const [cariMateri, setCariMateri] = useState('');
  const [filterTipeMateri, setFilterTipeMateri] = useState('semua');
  const [pageMateri, setPageMateri] = useState(1);
  const [pageSizeMateri, setPageSizeMateri] = useState(10);
  const [filterForum, setFilterForum] = useState('semua');
  const [cariForum, setCariForum] = useState('');
  const [batasForum, setBatasForum] = useState(10);
  const [cariPeserta, setCariPeserta] = useState('');
  const [filterStatusPeserta, setFilterStatusPeserta] = useState('semua');
  const [pagePeserta, setPagePeserta] = useState(1);
  const [pageSizePeserta, setPageSizePeserta] = useState(10);
  const [modalUnggahMateri, setModalUnggahMateri] = useState(false);
  const [modalRincianNilai, setModalRincianNilai] = useState(false);
  const [evaluasiPeserta, setEvaluasiPeserta] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/ruang-kelas/${idKelas}`);
      setData(res.data.data);
      setGagal(null);
    } catch (err) {
      setGagal(err.response?.data?.message || 'Gagal memuat kelas');
    }
  }, [idKelas]);

  useEffect(() => {
    setData(null);
    setCariMateri('');
    setFilterTipeMateri('semua');
    setPageMateri(1);
    load();
  }, [load]);

  useEffect(() => {
    setPageMateri(1);
  }, [cariMateri, filterTipeMateri]);

  const batasBaru = useTerakhirDilihat(user ? `ruang-kelas:${user.id_pengguna ?? user.email}:${idKelas}` : null, !!data);
  const isBaru = useCallback(
    (item) => batasBaru !== null && new Date(item.waktu) > batasBaru && !(item.tipe === 'pengumuman' && item.penulis.id === user?.id_pengguna),
    [batasBaru, user],
  );
  const jumlahBaru = useMemo(() => (data ? data.stream.filter(isBaru).length : 0), [data, isBaru]);

  const pilihTab = (t) => setSearchParams(t === 'forum' ? {} : { tab: t }, { replace: true });

  const ubahPengumuman = async (item, isi) => {
    try {
      const res = await api.put(`/ruang-kelas/pengumuman/${item.id}`, { isi });
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah pengumuman');
      throw err;
    }
  };

  const ubahMateri = async (m, judul) => {
    try {
      const res = await api.put(`/materi/${m.id_materi}`, { judul });
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah judul materi');
      throw err;
    }
  };

  const konfirmasiHapus = async () => {
    setBusy(true);
    try {
      const url = hapus.tipe === 'pengumuman' ? `/ruang-kelas/pengumuman/${hapus.item.id}` : `/materi/${hapus.item.id_materi}`;
      const res = await api.delete(url);
      toast.success(res.data.message);
      setHapus(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus');
    } finally {
      setBusy(false);
    }
  };

  const kembali = user?.role === 'peserta'
    ? { to: '/dashboard/mahasiswa/kelas', label: 'Kelas saya' }
    : ['staf_upt', 'super_admin'].includes(user?.role)
      ? { to: '/dashboard/admin/kelas', label: 'Kelas pelatihan' }
      : { to: '/dashboard/dosen/kelas', label: 'Kelas saya' };

  if (gagal && !data) {
    return (
      <div className="table-message">
        <p>{gagal}</p>
        <Link to={kembali.to} className="btn btn-soft btn-sm">Kembali ke {kembali.label}</Link>
      </div>
    );
  }
  if (!data) return <p className="table-message">Memuat kelas...</p>;

  const { kelas, akses } = data;
  const kelola = akses === 'kelola';
  const isPeserta = user?.role === 'peserta';
  const isAdminView = !kelola && !isPeserta;
  const kelasDibatalkan = kelas.status === 'dibatalkan';
  const bisaKelolaMateri = kelola && !kelasDibatalkan;
  const status = STATUS_KELAS[kelas.status];
  const materiList = data.stream.filter((s) => s.tipe === 'materi');
  const tipeMateriTersedia = Array.from(new Set(
    materiList.map((item) => {
      const eks = (item.materi.ekstensi || '').toLowerCase();
      return KELOMPOK_EKS[eks] || (eks || 'FILE').toUpperCase().slice(0, 4);
    }),
  )).sort();
  const qMateri = cariMateri.trim().toLowerCase();
  const materiTersaring = materiList.filter((item) => {
    const m = item.materi;
    const eks = (m.ekstensi || '').toLowerCase();
    const grup = KELOMPOK_EKS[eks] || (eks || 'FILE').toUpperCase().slice(0, 4);
    if (filterTipeMateri !== 'semua' && grup !== filterTipeMateri) return false;
    if (!qMateri) return true;
    return m.judul.toLowerCase().includes(qMateri) || (m.nama_file || '').toLowerCase().includes(qMateri);
  });
  const materiHalaman = materiTersaring.slice((pageMateri - 1) * pageSizeMateri, pageMateri * pageSizeMateri);
  const b = data.berikutnya;

  const tabs = [
    { id: 'forum', label: 'Forum', icon: 'megaphone', count: jumlahBaru || null },
    { id: 'materi', label: 'Materi', icon: 'book', count: data.ringkasan.materi },
    { id: 'presensi', label: 'Presensi', icon: 'qr' },
    ...(kelola ? [{ id: 'nilai', label: 'Nilai', icon: 'clipboard' }] : []),
    ...(isPeserta ? [{ id: 'kuesioner', label: 'Kuesioner', icon: 'award' }] : []),
    ...(data.peserta ? [{ id: 'peserta', label: 'Peserta', icon: 'users', count: data.ringkasan.peserta }] : []),
  ];

  return (
    <>
      <Link to={kembali.to} className="back-link dash-back"><Icon name="arrowLeft" size={16} /> {kembali.label}</Link>

      <header className={`kelas-banner jenis-${kelas.jenis_pelatihan}`}>
        <div>
          <p className="kelas-banner-eyebrow">{JENIS_PELATIHAN[kelas.jenis_pelatihan]} · {TIPE_KELAS[kelas.tipe_kelas]}</p>
          <h1>{kelas.nama_kelas}</h1>
          <p className="kelas-banner-sub">
            {data.pengajar.length ? data.pengajar.map((p) => p.nama).join(', ') : 'Pengajar belum dijadwalkan'}
            {' · '}{data.ringkasan.peserta} peserta
          </p>
        </div>
        <span className={`badge ${status.badge}`}>{status.label}</span>
      </header>

      <nav className="tabs kelas-tabs" aria-label="Bagian kelas">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={`tab${tab === t.id ? ' active' : ''}`} onClick={() => pilihTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} size={16} /> {t.label}
            {t.count ? <span className="tab-count">{t.count}</span> : null}
          </button>
        ))}
      </nav>

      {tab === 'forum' && (
        <div className="forum-layout">
          <aside className="forum-aside">
            <section className="panel forum-card">
              <p className="forum-card-label">Pertemuan berikutnya</p>
              {b ? (
                <>
                  <strong>{b.hari}, {formatTanggal(b.tanggal, { day: 'numeric', month: 'short' })}</strong>
                  <span>{b.jam_mulai}–{b.jam_selesai}{b.ruang ? ` · ${b.ruang}` : ''}</span>
                  <span>Pertemuan ke-{b.pertemuan_ke}{b.topik ? ` · ${b.topik}` : ''}</span>
                  {kelola && b.milik_saya && (
                    <Link to={`/dashboard/dosen/kelas/${kelas.id_kelas}/presensi/${b.id_pertemuan}`} className="link-btn">
                      {b.status_presensi === 'dibuka' ? 'Lihat QR presensi' : 'Buka halaman presensi'}
                    </Link>
                  )}
                  {isPeserta && b.status_presensi === 'dibuka' && !b.kehadiran_saya && (
                    <Link to="/dashboard/mahasiswa/presensi" className="btn btn-primary btn-sm">Presensi dibuka · scan sekarang</Link>
                  )}
                </>
              ) : (
                <span>Tidak ada pertemuan mendatang</span>
              )}
            </section>
            {data.kehadiran_saya && (
              <section className="panel forum-card">
                <p className="forum-card-label">Kehadiran saya</p>
                <strong className="forum-angka">{data.kehadiran_saya.persen === null ? '—' : `${data.kehadiran_saya.persen}%`}</strong>
                <Meter value={data.kehadiran_saya.hadir} max={data.kehadiran_saya.sesi || 1} label="Kehadiran saya" />
                <span>{data.kehadiran_saya.hadir} hadir dari {data.kehadiran_saya.sesi} sesi presensi</span>
              </section>
            )}
            {data.nilai_saya && (
              <section className="panel forum-card">
                <p className="forum-card-label">Hasil evaluasi pelatihan</p>
                {data.nilai_saya.perlu_kuesioner ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <strong className="forum-angka" style={{ fontSize: '1.05rem', color: 'var(--accent-600)' }}>
                        Nilai terkunci
                      </strong>
                      <span className="badge badge-warning">Wajib kuesioner</span>
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--ink-2)', margin: '0 0 10px', lineHeight: 1.45 }}>
                      Hasil post-test sudah tersedia. Lengkapi kuesioner evaluasi pengajar ({data.nilai_saya.kuesioner_terisi}/{data.nilai_saya.kuesioner_total}) untuk membuka nilai akhir Anda.
                    </p>
                    <dl className="forum-ringkas" style={{ marginBottom: 10 }}>
                      <div>
                        <dt>Nilai pre-test</dt>
                        <dd>{data.nilai_saya.nilai_pretest === null ? '—' : String(data.nilai_saya.nilai_pretest).replace('.', ',')}</dd>
                      </div>
                      <div>
                        <dt>Nilai akhir (post-test)</dt>
                        <dd style={{ color: 'var(--accent-600)' }}>Terkunci</dd>
                      </div>
                    </dl>
                    {data.nilai_saya.rincian_pretest && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }}
                        onClick={() => setModalRincianNilai(true)}
                      >
                        <Icon name="eye" size={14} /> Lihat rincian Pre-test
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => pilihTab('kuesioner')}
                    >
                      <Icon name="award" size={15} /> Isi kuesioner &amp; lihat nilai
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <strong className="forum-angka">
                        {data.nilai_saya.nilai_akhir === null ? '—' : String(data.nilai_saya.nilai_akhir).replace('.', ',')}
                      </strong>
                      <span className={`badge ${statusEvaluasi(data.nilai_saya.nilai_pretest, data.nilai_saya.nilai_akhir).badge}`}>
                        {statusEvaluasi(data.nilai_saya.nilai_pretest, data.nilai_saya.nilai_akhir).label}
                      </span>
                    </div>
                    <dl className="forum-ringkas">
                      <div>
                        <dt>Nilai pre-test</dt>
                        <dd>{data.nilai_saya.nilai_pretest === null ? '—' : String(data.nilai_saya.nilai_pretest).replace('.', ',')}</dd>
                      </div>
                      <div>
                        <dt>Nilai akhir</dt>
                        <dd>{data.nilai_saya.nilai_akhir === null ? '—' : String(data.nilai_saya.nilai_akhir).replace('.', ',')}</dd>
                      </div>
                      {data.nilai_saya.nilai_pretest !== null && data.nilai_saya.nilai_akhir !== null && (
                        <div>
                          <dt>Perkembangan (Δ)</dt>
                          <dd>
                            {data.nilai_saya.nilai_akhir - data.nilai_saya.nilai_pretest > 0 ? '+' : ''}
                            {String(Math.round((data.nilai_saya.nilai_akhir - data.nilai_saya.nilai_pretest) * 100) / 100).replace('.', ',')}
                          </dd>
                        </div>
                      )}
                    </dl>
                    {(data.nilai_saya.rincian_pretest || data.nilai_saya.rincian_akhir) && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
                        onClick={() => setModalRincianNilai(true)}
                      >
                        <Icon name="eye" size={14} /> Lihat rincian keseluruhan nilai
                      </button>
                    )}
                  </>
                )}
              </section>
            )}
            <section className="panel forum-card">
              <p className="forum-card-label">Kelas ini</p>
              <dl className="forum-ringkas">
                <div><dt>Pengumuman</dt><dd>{data.ringkasan.pengumuman}</dd></div>
                <div><dt>Materi</dt><dd>{data.ringkasan.materi}</dd></div>
                <div><dt>Pertemuan</dt><dd>{data.ringkasan.pertemuan_selesai}/{kelas.jumlah_pertemuan}</dd></div>
              </dl>
            </section>
          </aside>

          <div className="forum-stream">
            {kelola && !kelasDibatalkan && (
              <Komposer idKelas={kelas.id_kelas} nama={user?.nama_lengkap} foto={user?.foto_profil} onTerkirim={load} />
            )}

            {(data.stream.length > 0 || bisaKelolaMateri) && (
              <div className="forum-toolbar">
                <div className="forum-filter-pills" role="group" aria-label="Filter jenis aktivitas forum">
                  {[
                    { id: 'semua', label: 'Semua', count: data.stream.length },
                    { id: 'pengumuman', label: 'Pengumuman', count: data.ringkasan.pengumuman },
                    { id: 'materi', label: 'Materi', count: data.ringkasan.materi },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`forum-pill${filterForum === f.id ? ' active' : ''}`}
                      onClick={() => { setFilterForum(f.id); setBatasForum(10); }}
                    >
                      {f.label} <span>{f.count}</span>
                    </button>
                  ))}
                </div>
                <div className="forum-toolbar-right">
                  {data.stream.length > 0 && (
                    <div className="input-wrap forum-search">
                      <Icon name="search" size={15} className="input-icon" />
                      <input
                        type="search"
                        className="input"
                        placeholder="Cari di forum..."
                        value={cariForum}
                        onChange={(e) => { setCariForum(e.target.value); setBatasForum(10); }}
                        aria-label="Cari aktivitas forum"
                      />
                    </div>
                  )}
                  {bisaKelolaMateri && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setModalUnggahMateri(true)}>
                      <Icon name="upload" size={15} /> Unggah materi
                    </button>
                  )}
                </div>
              </div>
            )}

            {(() => {
              const qF = cariForum.trim().toLowerCase();
              const streamTampil = data.stream.filter((item) => {
                if (filterForum !== 'semua' && item.tipe !== filterForum) return false;
                if (!qF) return true;
                if (item.tipe === 'pengumuman') {
                  return (
                    item.isi.toLowerCase().includes(qF)
                    || item.penulis.nama.toLowerCase().includes(qF)
                    || (item.komentar || []).some((k) => k.isi.toLowerCase().includes(qF) || k.penulis.nama.toLowerCase().includes(qF))
                  );
                }
                return (
                  item.materi.judul.toLowerCase().includes(qF)
                  || (item.materi.nama_file || '').toLowerCase().includes(qF)
                );
              });

              const updateKomentarPengumuman = (idPengumuman, komentarBaru) => {
                setData((prev) => {
                  if (!prev) return prev;
                  return {
                    ...prev,
                    stream: prev.stream.map((it) =>
                      it.tipe === 'pengumuman' && it.id === idPengumuman ? { ...it, komentar: komentarBaru } : it
                    ),
                  };
                });
              };

              if (data.stream.length === 0) {
                return (
                  <section className="panel">
                    <EmptyState
                      icon="megaphone"
                      title="Belum ada aktivitas"
                      text={kelola ? 'Posting pengumuman atau unggah materi pertama untuk peserta kelas ini.' : 'Pengumuman dan materi dari dosen akan muncul di sini.'}
                    />
                  </section>
                );
              }
              if (streamTampil.length === 0) {
                return (
                  <section className="panel">
                    <EmptyState
                      icon="search"
                      title="Tidak ada aktivitas yang cocok"
                      text="Ubah filter jenis atau kata kunci pencarian."
                    />
                  </section>
                );
              }
              return (
                <>
                  {streamTampil.slice(0, batasForum).map((item) => (item.tipe === 'pengumuman' ? (
                    <KartuPengumuman
                      key={`p${item.id}`}
                      item={item}
                      baru={isBaru(item)}
                      namaSaya={user?.nama_lengkap}
                      fotoSaya={user?.foto_profil}
                      bisaKomentar={!kelasDibatalkan}
                      onUbah={ubahPengumuman}
                      onHapus={(it) => setHapus({ tipe: 'pengumuman', item: it })}
                      onKomentarBerubah={updateKomentarPengumuman}
                    />
                  ) : (
                    <KartuMateri
                      key={`m${item.id}`}
                      item={item}
                      baru={isBaru(item)}
                      onUbah={bisaKelolaMateri ? ubahMateri : undefined}
                      onHapus={bisaKelolaMateri ? (m) => setHapus({ tipe: 'materi', item: m }) : undefined}
                    />
                  )))}
                  {streamTampil.length > batasForum && (
                    <div style={{ textAlign: 'center', paddingTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setBatasForum((n) => n + 10)}
                      >
                        Tampilkan lebih banyak ({streamTampil.length - batasForum} tersisa)
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {tab === 'materi' && (
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">Materi kelas</h2>
              <p className="panel-sub">
                {materiList.length ? `${materiList.length} materi pembelajaran, terbaru di atas` : 'Belum ada materi yang dibagikan'}
              </p>
            </div>
            {kelola && (
              bisaKelolaMateri ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalUnggahMateri(true)}>
                  <Icon name="upload" size={15} /> Unggah materi
                </button>
              ) : (
                <span className="badge badge-muted">Kelas dibatalkan</span>
              )
            )}
          </header>

          {materiList.length === 0 ? (
            <EmptyState
              icon="book"
              title="Belum ada materi"
              text={
                kelasDibatalkan
                  ? 'Unggah materi dinonaktifkan karena kelas ini dibatalkan.'
                  : bisaKelolaMateri
                    ? 'Bagikan modul, slide, atau latihan pertama untuk peserta kelas ini.'
                    : 'Materi dari dosen akan muncul di sini.'
              }
              action={
                bisaKelolaMateri ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalUnggahMateri(true)}>
                    <Icon name="upload" size={15} /> Unggah materi pertama
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="materi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari judul atau nama berkas..."
                    value={cariMateri}
                    onChange={(e) => setCariMateri(e.target.value)}
                    aria-label="Cari materi"
                  />
                </div>
                <select
                  className="input input-plain select"
                  aria-label="Filter tipe berkas"
                  value={filterTipeMateri}
                  onChange={(e) => setFilterTipeMateri(e.target.value)}
                >
                  <option value="semua">Semua tipe ({materiList.length})</option>
                  {tipeMateriTersedia.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              {materiTersaring.length === 0 ? (
                <EmptyState icon="search" title="Materi tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter tipe berkas." />
              ) : (
                <>
                  <div className="materi-list">
                    {materiHalaman.map((item) => (
                      <BerkasMateri
                        key={item.id}
                        m={item.materi}
                        onUbah={bisaKelolaMateri ? ubahMateri : undefined}
                        onHapus={bisaKelolaMateri ? (m) => setHapus({ tipe: 'materi', item: m }) : undefined}
                      />
                    ))}
                  </div>
                  <div className="presensi-pagination-wrap materi-pagination-wrap">
                    <Pagination
                      total={materiTersaring.length}
                      page={pageMateri}
                      pageSize={pageSizeMateri}
                      onPageChange={setPageMateri}
                      onPageSizeChange={setPageSizeMateri}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {tab === 'presensi' && <TabPresensi data={data} idKelas={kelas.id_kelas} isAdmin={isAdminView} />}

      {tab === 'nilai' && kelola && <NilaiKelas idKelas={kelas.id_kelas} onTersimpan={load} />}

      {tab === 'kuesioner' && isPeserta && (
        <KuesionerKelas
          idKelas={kelas.id_kelas}
          isDosen={kelola}
          adaNilaiTerkunci={Boolean(data.nilai_saya?.perlu_kuesioner)}
          adaNilaiAkhir={Boolean(data.nilai_saya?.ada_nilai_akhir)}
          onKuesionerTersimpan={load}
          onLihatNilai={() => pilihTab('forum')}
        />
      )}

      {tab === 'peserta' && data.peserta && (
        <div style={{ display: 'grid', gap: 16 }}>
          <section className="panel" style={{ padding: '14px 20px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
              <span className="cell-sub" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.72rem' }}>
                Pengajar ({data.pengajar.length})
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                {data.pengajar.map((p) => (
                  <div key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AvatarProfil nama={p.nama} foto={p.foto_profil} style={{ width: 28, height: 28, fontSize: '0.72rem' }} />
                    <strong style={{ fontSize: '0.88rem' }}>{p.nama}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>
          <section className="panel">
            <header className="panel-head">
              <div>
                <h2 className="panel-title">Peserta</h2>
                <span className="panel-sub">
                  {isAdminView
                    ? `${data.peserta.length} pendaftar (${data.ringkasan.peserta} terverifikasi)`
                    : `${data.peserta.length} terverifikasi`}
                </span>
              </div>
            </header>

            {data.peserta.length > 0 && (
              <div className="presensi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama, NIM, atau program studi..."
                    value={cariPeserta}
                    onChange={(e) => { setCariPeserta(e.target.value); setPagePeserta(1); }}
                    aria-label="Cari peserta kelas"
                  />
                </div>
                {isAdminView && (
                  <select
                    className="input input-plain select"
                    value={filterStatusPeserta}
                    onChange={(e) => { setFilterStatusPeserta(e.target.value); setPagePeserta(1); }}
                    aria-label="Filter status pendaftaran peserta"
                  >
                    <option value="semua">Semua status ({data.peserta.length})</option>
                    <option value="terverifikasi">Terverifikasi ({data.ringkasan.peserta})</option>
                    <option value="menunggu_pembayaran">
                      Menunggu bayar ({data.peserta.filter((p) => p.status_pendaftaran === 'menunggu_pembayaran').length})
                    </option>
                  </select>
                )}
              </div>
            )}

            {(() => {
              const STATUS_TAGIHAN_MAP = {
                lunas: 'Lunas',
                sebagian: 'Cicilan berjalan',
                menunggu_verifikasi: 'Menunggu verifikasi',
                menunggu_pembayaran: 'Belum bayar',
                kedaluwarsa: 'Kedaluwarsa',
              };
              const qP = cariPeserta.trim().toLowerCase();
              const pesertaTampil = data.peserta.filter((p) => {
                if (isAdminView && filterStatusPeserta !== 'semua' && p.status_pendaftaran !== filterStatusPeserta) return false;
                if (!qP) return true;
                return (
                  String(p.nama_lengkap || '').toLowerCase().includes(qP)
                  || String(p.nim || '').toLowerCase().includes(qP)
                  || String(p.program_studi || '').toLowerCase().includes(qP)
                  || String(p.email || '').toLowerCase().includes(qP)
                );
              });
              const pesertaHalaman = pesertaTampil.slice((pagePeserta - 1) * pageSizePeserta, pagePeserta * pageSizePeserta);

              if (data.peserta.length === 0) {
                return <EmptyState icon="users" title="Belum ada peserta" text="Peserta yang mendaftar di kelas ini akan muncul di sini." />;
              }
              if (pesertaTampil.length === 0) {
                return <EmptyState icon="search" title="Peserta tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter status." />;
              }
              return (
                <>
                  <div className="table-wrap presensi-table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Peserta</th>
                          {isAdminView && <th>Status &amp; Pembayaran</th>}
                          <th className="nowrap">Kehadiran</th>
                          <th className="num nowrap">Nilai Evaluasi</th>
                          {kelola && kelas.status !== 'dibatalkan' && <th className="num nowrap">Aksi</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {pesertaHalaman.map((p) => {
                          const st = statusEvaluasi(p.nilai_pretest, p.nilai_akhir);
                          const stTagihan = STATUS_TAGIHAN_MAP[p.status_tagihan];
                          const terverifikasi = p.status_pendaftaran === 'terverifikasi';
                          return (
                            <tr key={p.id_pendaftaran}>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <AvatarProfil nama={p.nama_lengkap} foto={p.foto_profil} style={{ width: 32, height: 32, fontSize: '0.75rem', flexShrink: 0 }} />
                                  <div style={{ minWidth: 0 }}>
                                    <p className="cell-title">{p.nama_lengkap}</p>
                                    <p className="cell-sub">
                                      {[p.nim, p.program_studi].filter(Boolean).join(' · ') || 'Peserta umum'}
                                    </p>
                                    {isAdminView && (p.email || p.no_hp) && (
                                      <p className="cell-sub">{[p.email, p.no_hp].filter(Boolean).join(' · ')}</p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              {isAdminView && (
                                <td className="nowrap">
                                  <span className={`badge ${terverifikasi ? 'badge-success' : 'badge-warning'}`}>
                                    {terverifikasi ? 'Terverifikasi' : 'Menunggu bayar'}
                                  </span>
                                  {stTagihan && (
                                    <p className="cell-sub" style={{ marginTop: 4 }}>
                                      Tagihan: {stTagihan}{p.kode_tagihan ? ` (${p.kode_tagihan})` : ''}
                                    </p>
                                  )}
                                </td>
                              )}
                              <td className="nowrap">
                                {p.kehadiran_persen !== null ? (
                                  <>
                                    <strong>{p.kehadiran_persen}%</strong>
                                    <p className="cell-sub">{p.hadir}/{p.sesi_presensi} sesi</p>
                                  </>
                                ) : (
                                  <span className="cell-sub">Belum ada sesi</span>
                                )}
                              </td>
                              <td className="num nowrap">
                                {p.nilai_pretest !== null || p.nilai_akhir !== null ? (
                                  <div>
                                    <span className="cell-sub">
                                      Pre: <strong>{p.nilai_pretest ?? '—'}</strong> · Akhir: <strong>{p.nilai_akhir ?? '—'}</strong>
                                    </span>
                                    <div style={{ marginTop: 4 }}>
                                      <span className={`badge ${st.badge}`}>{st.label}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="badge badge-muted">Belum dinilai</span>
                                )}
                              </td>
                              {kelola && kelas.status !== 'dibatalkan' && (
                                <td className="num nowrap">
                                  {terverifikasi ? (
                                    <button
                                      type="button"
                                      className="btn btn-soft btn-sm"
                                      onClick={() => setEvaluasiPeserta(p)}
                                    >
                                      <Icon name="clipboard" size={14} />{' '}
                                      {p.nilai_pretest !== null || p.nilai_akhir !== null ? 'Ubah Evaluasi' : 'Evaluasi'}
                                    </button>
                                  ) : (
                                    <span className="cell-sub">—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="presensi-pagination-wrap">
                    <Pagination
                      total={pesertaTampil.length}
                      page={pagePeserta}
                      pageSize={pageSizePeserta}
                      onPageChange={setPagePeserta}
                      onPageSizeChange={setPageSizePeserta}
                    />
                  </div>
                </>
              );
            })()}
          </section>
        </div>
      )}

      {modalRincianNilai && data.nilai_saya && (
        <Modal
          title="Rincian Nilai Evaluasi TOEFL"
          subtitle={kelas.nama_kelas}
          size="md"
          onClose={() => setModalRincianNilai(false)}
          footer={<button type="button" className="btn btn-primary" onClick={() => setModalRincianNilai(false)}>Tutup</button>}
        >
          <div className="toefl-rincian-grid">
            {[
              { judul: 'Pre-test (Awal)', r: data.nilai_saya.rincian_pretest },
              ...(!data.nilai_saya.perlu_kuesioner ? [{ judul: 'Post-test (Akhir)', r: data.nilai_saya.rincian_akhir }] : []),
            ].filter((b) => b.r).map((blok) => (
              <div key={blok.judul}>
                <h4 className="toefl-rincian-title">{blok.judul}</h4>
                <div className="toefl-modal-table-wrap">
                  <table className="toefl-modal-table">
                    <thead>
                      <tr>
                        <th>Section</th>
                        <th className="num">Raw</th>
                        <th className="num">Converted</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Listening</strong></td>
                        <td className="num">{blok.r.raw_listening}</td>
                        <td className="num"><strong>{blok.r.nilai_listening}</strong></td>
                      </tr>
                      <tr>
                        <td><strong>Structure and Written Expression</strong></td>
                        <td className="num">{blok.r.raw_structure}</td>
                        <td className="num"><strong>{blok.r.nilai_structure}</strong></td>
                      </tr>
                      <tr>
                        <td><strong>Reading Comprehension</strong></td>
                        <td className="num">{blok.r.raw_reading}</td>
                        <td className="num"><strong>{blok.r.nilai_reading}</strong></td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={2}><strong>FINAL SCORE</strong></td>
                        <td className="num"><strong className="toefl-final-val">{blok.r.final_score}</strong></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {modalUnggahMateri && bisaKelolaMateri && (
        <Modal
          title="Unggah materi pembelajaran"
          subtitle={`${kelas.nama_kelas} · Muncul di Forum & tab Materi peserta`}
          size="md"
          onClose={() => setModalUnggahMateri(false)}
        >
          <FormUnggahMateri
            idKelas={kelas.id_kelas}
            batas={data.batas_materi}
            onSelesai={() => {
              setModalUnggahMateri(false);
              load();
            }}
          />
        </Modal>
      )}

      {hapus && (
        <Modal
          title={hapus.tipe === 'pengumuman' ? 'Hapus pengumuman?' : 'Hapus materi?'}
          size="sm"
          onClose={() => setHapus(null)}
          busy={busy}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setHapus(null)} disabled={busy}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={konfirmasiHapus} disabled={busy}>{busy ? 'Menghapus...' : 'Hapus'}</button>
            </>
          }
        >
          <p>
            {hapus.tipe === 'pengumuman'
              ? 'Pengumuman ini akan hilang dari forum kelas.'
              : <>Berkas <strong>{hapus.item.nama_file}</strong> akan dihapus permanen dan tidak bisa diunduh peserta lagi.</>}
          </p>
        </Modal>
      )}

      {evaluasiPeserta && (
        <ModalEvaluasiPeserta
          peserta={evaluasiPeserta}
          idKelas={kelas.id_kelas}
          jenisPelatihan={kelas.jenis_pelatihan}
          onTersimpan={load}
          onClose={() => setEvaluasiPeserta(null)}
        />
      )}
    </>
  );
}

export default RuangKelasPage;
