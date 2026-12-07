import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import ProfilBelumLengkapGate from '../../../components/dashboard/ProfilBelumLengkapGate.jsx';
import { cekProfilPeserta } from '../../../utils/profil.js';
import { JENIS_PELATIHAN, TIPE_KELAS, formatRupiah, formatTanggal } from '../../../config/pelatihan.js';
import DaftarPelatihanModal from './DaftarPelatihanModal.jsx';

const STATUS_PENDAFTARAN_BADGE = {
  menunggu_pembayaran: { label: 'Menunggu Pembayaran', badge: 'badge-warning' },
  terverifikasi: { label: 'Terverifikasi (Aktif)', badge: 'badge-success' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_TAGIHAN_BADGE = {
  menunggu_pembayaran: { label: 'Belum dibayar', badge: 'badge-warning' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', badge: 'badge-accent' },
  sebagian: { label: 'Cicilan berjalan', badge: 'badge-accent' },
  lunas: { label: 'Lunas', badge: 'badge-success' },
  kedaluwarsa: { label: 'Kedaluwarsa', badge: 'badge-danger' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

function MahasiswaPelatihanPage() {
  const { user } = useAuth();
  const profilLengkap = cekProfilPeserta(user).lengkap;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const paramTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    paramTab === 'tagihan' || paramTab === 'saya' ? 'saya' : 'katalog',
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'tagihan' || t === 'saya') setActiveTab('saya');
    else if (t === 'materi') navigate('/dashboard/mahasiswa/kelas', { replace: true });
    else if (t === 'katalog') setActiveTab('katalog');
  }, [searchParams, navigate]);

  const switchTab = (tabName) => {
    setActiveTab(tabName);
    setSearchParams(tabName === 'saya' ? { tab: 'saya' } : {});
  };

  const [kelasTersedia, setKelasTersedia] = useState([]);
  const [pendaftaranSaya, setPendaftaranSaya] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalDaftar, setModalDaftar] = useState(null);

  const [filterJenis, setFilterJenis] = useState('');
  const [pageSaya, setPageSaya] = useState(1);
  const [pageSizeSaya, setPageSizeSaya] = useState(10);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [resKatalog, resSaya] = await Promise.all([
        api.get('/pelatihan'),
        api.get('/pelatihan/my-pendaftaran'),
      ]);
      setKelasTersedia(resKatalog.data.data || []);
      setPendaftaranSaya(resSaya.data.data || []);
    } catch {
      if (!silent) toast.error('Gagal memuat data kelas pelatihan');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadData]);

  const handleDaftarSuccess = () => {
    setModalDaftar(null);
    loadData();
    switchTab('saya');
  };

  const filteredKatalog = useMemo(() => (
    kelasTersedia.filter((k) => !filterJenis || k.jenis_pelatihan === filterJenis)
  ), [kelasTersedia, filterJenis]);

  const kelasAktifBelumSelesai = useMemo(() => (
    pendaftaranSaya.find(
      (item) => item.status_pendaftaran !== 'dibatalkan' && item.kelas?.status !== 'selesai',
    ) || null
  ), [pendaftaranSaya]);

  // Jika akun sedang memiliki kelas aktif dan tidak ada parameter tab eksplisit, langsung arahkan ke Pendaftaran Saya
  useEffect(() => {
    if (!loading && kelasAktifBelumSelesai && !searchParams.get('tab')) {
      setActiveTab('saya');
    }
  }, [loading, kelasAktifBelumSelesai, searchParams]);

  const pagedSaya = useMemo(() => {
    const start = (pageSaya - 1) * pageSizeSaya;
    return pendaftaranSaya.slice(start, start + pageSizeSaya);
  }, [pendaftaranSaya, pageSaya, pageSizeSaya]);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Mahasiswa / Daftar pelatihan"
        title="Daftar Kelas Pelatihan"
        subtitle="Pilih kelas pelatihan bahasa yang tersedia dan pantau status pendaftaran Anda. Pembayaran dikelola di menu Tagihan, kelas aktif di menu Kelas saya."
      />

      {!profilLengkap ? (
        <ProfilBelumLengkapGate user={user} namaLayanan="Kelas Pelatihan" />
      ) : (
        <>
          {/* Tabs Navigasi */}
          <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--line)', marginBottom: 20 }}>
            <button
              type="button"
              onClick={() => switchTab('katalog')}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderBottom: activeTab === 'katalog' ? '2.5px solid var(--brand-700)' : '2.5px solid transparent',
                marginBottom: -1,
                background: 'none',
                color: activeTab === 'katalog' ? 'var(--brand-800)' : 'var(--muted)',
                fontWeight: activeTab === 'katalog' ? 700 : 500,
                fontSize: '0.92rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="book" size={16} />
              <span>Katalog Kelas</span>
              <span className="badge badge-accent" style={{ fontSize: '0.72rem', padding: '1px 7px' }}>
                {kelasTersedia.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('saya')}
              style={{
                padding: '10px 16px',
                border: 'none',
                borderBottom: activeTab === 'saya' ? '2.5px solid var(--brand-700)' : '2.5px solid transparent',
                marginBottom: -1,
                background: 'none',
                color: activeTab === 'saya' ? 'var(--brand-800)' : 'var(--muted)',
                fontWeight: activeTab === 'saya' ? 700 : 500,
                fontSize: '0.92rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Icon name="clipboard" size={16} />
              <span>Pendaftaran Saya</span>
              {pendaftaranSaya.length > 0 && (
                <span className="badge badge-success" style={{ fontSize: '0.72rem', padding: '1px 7px' }}>
                  {pendaftaranSaya.length}
                </span>
              )}
            </button>
          </div>

          {loading ? (
            <p className="table-message">Memuat data kelas pelatihan...</p>
          ) : activeTab === 'katalog' ? (
            /* ================= TAB 1: KATALOG KELAS ================= */
            <section className="panel">
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">Katalog Kelas Pelatihan</h2>
                  <p className="panel-sub">Pilih program pelatihan yang sesuai kebutuhan Anda, lalu klik Daftar Kelas.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {kelasTersedia.length > 1 && (
                    <select
                      className="input input-plain select"
                      value={filterJenis}
                      onChange={(e) => setFilterJenis(e.target.value)}
                      aria-label="Filter jenis pelatihan"
                      style={{ minWidth: 190 }}
                    >
                      <option value="">Semua jenis pelatihan</option>
                      <option value="toefl_preparation">TOEFL Preparation</option>
                      <option value="toefl">TOEFL</option>
                      <option value="ielts">IELTS</option>
                      <option value="conversation">Conversation</option>
                    </select>
                  )}
                  <span className="badge badge-muted">{filteredKatalog.length} kelas</span>
                </div>
              </header>

              <div className="panel-body">
                {kelasAktifBelumSelesai ? (
                  <EmptyState
                    icon="lock"
                    title="Pendaftaran kelas baru sementara dikunci"
                    text={`Anda masih terdaftar pada kelas "${kelasAktifBelumSelesai.kelas?.nama_kelas}" yang belum selesai. Katalog kelas pelatihan akan terbuka kembali setelah kelas tersebut selesai.`}
                    action={
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => switchTab('saya')}
                      >
                        <Icon name="clipboard" size={15} /> Lihat Pendaftaran Saya
                      </button>
                    }
                  />
                ) : filteredKatalog.length === 0 ? (
                  <EmptyState
                    icon="book"
                    title="Tidak ada kelas pelatihan yang cocok"
                    text="Coba ubah kata kunci pencarian atau filter jenis pelatihan."
                  />
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
                    {filteredKatalog.map((k) => {
                      const terisi = Math.max(0, (k.kuota_maks || 0) - (k.sisa_kuota || 0));
                      const persen = k.kuota_maks > 0 ? Math.min(100, Math.round((terisi / k.kuota_maks) * 100)) : 0;
                      const kuotaMenipis = k.sisa_kuota <= 2;

                      return (
                        <article
                          key={k.id_kelas}
                          style={{
                            background: '#fff',
                            borderRadius: 12,
                            border: '1px solid var(--line)',
                            padding: 18,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: 14,
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                              <span className="badge badge-accent">
                                {JENIS_PELATIHAN[k.jenis_pelatihan] || k.jenis_pelatihan}
                              </span>
                              <span className="badge badge-muted">
                                {TIPE_KELAS[k.tipe_kelas] || k.tipe_kelas}
                              </span>
                            </div>

                            <h3 style={{ fontSize: '1.08rem', color: 'var(--brand-900)', margin: '0 0 12px', fontWeight: 700 }}>
                              {k.nama_kelas}
                            </h3>

                            <div style={{ display: 'grid', gap: 7, fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Icon name="calendar" size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                                <span>Pertemuan: <strong>{k.jumlah_pertemuan} kali</strong></span>
                              </div>
                              {k.jam_sesi && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <Icon name="clock" size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                                  <span>Waktu sesi: <strong>{k.jam_sesi} WIB</strong></span>
                                </div>
                              )}
                              {k.pengajar?.length > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <Icon name="user" size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                                  <span>Pengajar: <strong>{k.pengajar.join(', ')}</strong></span>
                                </div>
                              )}
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                    <Icon name="users" size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                                    <span>Sisa kuota</span>
                                  </span>
                                  <strong style={{ color: kuotaMenipis ? 'var(--danger)' : 'var(--brand-700)' }}>
                                    {k.sisa_kuota} / {k.kuota_maks} kursi
                                  </strong>
                                </div>
                                <div className="progress" aria-hidden="true">
                                  <span style={{ width: `${persen}%` }} />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div>
                              <span style={{ fontSize: '0.74rem', color: 'var(--muted)', display: 'block' }}>Biaya Pelatihan</span>
                              <strong style={{ fontSize: '1.12rem', color: 'var(--brand-800)' }}>{formatRupiah(k.tarif)}</strong>
                            </div>

                            {k.sudah_terdaftar ? (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => switchTab('saya')}
                              >
                                <Icon name="check" size={14} /> Terdaftar
                              </button>
                            ) : k.status !== 'dibuka' ? (
                              <button type="button" className="btn btn-outline btn-sm" disabled>
                                Sedang Berjalan
                              </button>
                            ) : k.sisa_kuota <= 0 ? (
                              <button type="button" className="btn btn-outline btn-sm" disabled>
                                Kuota Penuh
                              </button>
                            ) : kelasAktifBelumSelesai ? (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled
                                title={`Selesaikan kelas "${kelasAktifBelumSelesai.kelas?.nama_kelas}" terlebih dahulu`}
                              >
                                Selesaikan kelas aktif
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => setModalDaftar(k)}
                              >
                                Daftar Kelas
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : (
            /* ================= TAB 2: PENDAFTARAN SAYA ================= */
            <section className="panel">
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">Riwayat Pendaftaran Pelatihan</h2>
                  <p className="panel-sub">Pantau status verifikasi, tagihan, dan akses ruang kelas pelatihan Anda.</p>
                </div>
                <span className="badge badge-muted">{pendaftaranSaya.length} pendaftaran</span>
              </header>

              <div className="panel-body">
                {pendaftaranSaya.length === 0 ? (
                  <EmptyState
                    icon="clipboard"
                    title="Belum ada pendaftaran kelas"
                    text="Anda belum mendaftar di kelas pelatihan mana pun. Buka tab Katalog Kelas untuk memilih kelas."
                  />
                ) : (
                  <>
                    <div className="table-wrap table-wrap-flush-x">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Kelas Pelatihan</th>
                            <th>Status Pendaftaran</th>
                            <th>Tagihan &amp; Skema</th>
                            <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedSaya.map((item) => {
                            const statusBadge = STATUS_PENDAFTARAN_BADGE[item.status_pendaftaran] || { label: item.status_pendaftaran, badge: 'badge-muted' };
                            const tagihan = item.tagihan;
                            const tagihanBadge = tagihan
                              ? (STATUS_TAGIHAN_BADGE[tagihan.status] || { label: tagihan.status, badge: 'badge-muted' })
                              : null;
                            const isCicilan = tagihan?.is_cicilan;
                            const skema = tagihan?.skema_angsuran;

                            return (
                              <tr key={item.id_pendaftaran}>
                                <td style={{ verticalAlign: 'middle' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                                    <span className="badge badge-accent" style={{ fontSize: '0.7rem' }}>
                                      {JENIS_PELATIHAN[item.kelas.jenis_pelatihan] || item.kelas.jenis_pelatihan}
                                    </span>
                                    <span className="cell-title">{item.kelas.nama_kelas}</span>
                                  </div>
                                  <p className="cell-sub">
                                    Daftar: {formatTanggal(item.tanggal_daftar)} · {item.kelas.jumlah_pertemuan} pertemuan
                                  </p>
                                </td>
                                <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                                  <span className={`badge ${statusBadge.badge}`}>{statusBadge.label}</span>
                                </td>
                                <td style={{ verticalAlign: 'middle' }}>
                                  <p className="nowrap">
                                    <strong>{formatRupiah(tagihan?.total_tagihan || item.kelas.tarif)}</strong>{' '}
                                    <span className="cell-sub">
                                      ({isCicilan ? `Cicilan ${skema?.jumlah_cicilan}x` : 'Lunas 1x'})
                                    </span>
                                  </p>
                                  {tagihan && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 3 }}>
                                      <span className="cell-sub" style={{ fontFamily: 'monospace' }}>{tagihan.kode_tagihan}</span>
                                      <span className={`badge ${tagihanBadge.badge}`} style={{ fontSize: '0.7rem' }}>
                                        {tagihanBadge.label}
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                                    {item.status_pendaftaran === 'terverifikasi' && (
                                      <button
                                        type="button"
                                        className="btn btn-soft btn-sm"
                                        onClick={() => navigate(`/dashboard/mahasiswa/kelas/${item.kelas.id_kelas}`)}
                                      >
                                        <Icon name="book" size={14} /> Ruang Kelas
                                      </button>
                                    )}
                                    {tagihan && (
                                      <Link
                                        to={`/dashboard/mahasiswa/tagihan?layanan=pelatihan&kode=${tagihan.kode_tagihan}`}
                                        className={`btn btn-sm ${tagihan.status === 'lunas' ? 'btn-outline' : 'btn-primary'}`}
                                        style={{ textDecoration: 'none' }}
                                      >
                                        <Icon name="wallet" size={14} /> {tagihan.status === 'lunas' ? 'Tagihan' : 'Bayar'}
                                      </Link>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div style={{ margin: '0 -22px -22px' }}>
                      <Pagination
                        total={pendaftaranSaya.length}
                        page={pageSaya}
                        pageSize={pageSizeSaya}
                        onPageChange={setPageSaya}
                        onPageSizeChange={setPageSizeSaya}
                      />
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {modalDaftar && (
            <DaftarPelatihanModal
              kelas={modalDaftar}
              onClose={() => setModalDaftar(null)}
              onSuccess={handleDaftarSuccess}
            />
          )}
        </>
      )}
    </div>
  );
}

export default MahasiswaPelatihanPage;
