import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../../components/dashboard/Widgets.jsx';
import RelokasiPesertaToeflModal from './RelokasiPesertaToeflModal.jsx';

const FILTERS = [
  { value: 'diajukan', label: 'Menunggu keputusan' },
  { value: 'disetujui', label: 'Disetujui' },
  { value: 'ditolak', label: 'Ditolak' },
  { value: 'semua', label: 'Semua' },
];

const STATUS_META = {
  diajukan: { label: 'Menunggu keputusan', badge: 'badge-warning' },
  disetujui: { label: 'Disetujui', badge: 'badge-success' },
  ditolak: { label: 'Ditolak', badge: 'badge-danger' },
};

const SESI_STATUS_META = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  ujian_dibuka: { label: 'Ujian dibuka', badge: 'badge-warning' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal belum ditentukan';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatJam = (value) => {
  if (!value) return 'Waktu belum ditentukan';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Waktu belum ditentukan'
    : `${new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }).format(date)} WIB`;
};

const formatTanggalAjuan = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal pengajuan tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date);
};

function AdminPindahJadwalToeflPage() {
  const [pengajuan, setPengajuan] = useState([]);
  const [sesi, setSesi] = useState([]);
  const [tab, setTab] = useState('pengajuan');
  const [filter, setFilter] = useState('diajukan');
  const [loading, setLoading] = useState(true);
  const [sesiLoading, setSesiLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sesiErrorMsg, setSesiErrorMsg] = useState('');
  const [decisionTarget, setDecisionTarget] = useState(null);
  const [relokasiTarget, setRelokasiTarget] = useState(null);
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const response = await api.get('/toefl/pindah-jadwal/admin');
      setPengajuan(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (error) {
      const message = error.response?.data?.message || 'Gagal memuat pengajuan pindah jadwal TOEFL.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSesi = useCallback(async () => {
    setSesiLoading(true);
    setSesiErrorMsg('');
    try {
      const response = await api.get('/toefl/sesi');
      if (!Array.isArray(response.data?.data)) {
        throw new Error('Daftar sesi TOEFL tidak valid.');
      }
      setSesi(response.data.data.filter((item) => !['selesai', 'dibatalkan'].includes(item.status)));
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Gagal memuat sesi TOEFL.';
      setSesiErrorMsg(message);
      toast.error(message);
    } finally {
      setSesiLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab === 'relokasi') loadSesi();
  }, [tab, loadSesi]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (tab === 'pengajuan') loadData();
        else loadSesi();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [loadData, loadSesi, tab]);

  const summary = useMemo(() => ({
    diajukan: pengajuan.filter((item) => item.status === 'diajukan').length,
    disetujui: pengajuan.filter((item) => item.status === 'disetujui').length,
    ditolak: pengajuan.filter((item) => item.status === 'ditolak').length,
  }), [pengajuan]);

  const filtered = useMemo(
    () => filter === 'semua'
      ? pengajuan
      : pengajuan.filter((item) => item.status === filter),
    [filter, pengajuan],
  );

  const closeDecision = () => {
    if (submitting) return;
    setDecisionTarget(null);
    setCatatan('');
  };

  const submitDecision = async (event) => {
    event.preventDefault();
    if (!decisionTarget || submitting) return;
    const note = catatan.trim();
    if (decisionTarget.keputusan === 'ditolak' && note.length < 5) {
      toast.error('Alasan penolakan wajib diisi minimal 5 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.patch(
        `/toefl/pindah-jadwal/admin/${decisionTarget.pengajuan.id_pengajuan}/putusan`,
        { keputusan: decisionTarget.keputusan, catatan_putusan: note },
      );
      toast.success(response.data?.message || 'Keputusan pengajuan berhasil disimpan.');
      setDecisionTarget(null);
      setCatatan('');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan keputusan pengajuan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="TOEFL / Administrasi ujian"
        title="Pindah Jadwal TOEFL"
        subtitle="Tinjau pengajuan peserta atau pindahkan peserta secara langsung ke sesi lain."
        action={(
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={tab === 'pengajuan' ? loadData : loadSesi}
            disabled={tab === 'pengajuan' ? loading : sesiLoading}
          >
            <Icon name="refresh" size={15} /> Muat ulang
          </button>
        )}
      />

      <div className="tabs toefl-move-admin-tabs" role="tablist" aria-label="Metode pindah jadwal TOEFL">
        <button
          type="button"
          id="toefl-move-tab-requests"
          role="tab"
          aria-selected={tab === 'pengajuan'}
          aria-controls="toefl-move-panel-requests"
          className={`tab${tab === 'pengajuan' ? ' active' : ''}`}
          onClick={() => setTab('pengajuan')}
        >
          Pengajuan peserta <span className="tab-count">{summary.diajukan}</span>
        </button>
        <button
          type="button"
          id="toefl-move-tab-direct"
          role="tab"
          aria-selected={tab === 'relokasi'}
          aria-controls="toefl-move-panel-direct"
          className={`tab${tab === 'relokasi' ? ' active' : ''}`}
          onClick={() => setTab('relokasi')}
        >
          Relokasi langsung
        </button>
      </div>

      {tab === 'pengajuan' && (
        <StatGrid
          className="toefl-move-admin-stats"
          items={[
            { label: 'Menunggu keputusan', icon: 'clock', value: loading ? '...' : summary.diajukan, hint: 'Perlu ditinjau admin' },
            { label: 'Disetujui', icon: 'checkCircle', value: loading ? '...' : summary.disetujui, hint: 'Jadwal sudah dipindahkan' },
            { label: 'Ditolak', icon: 'x', value: loading ? '...' : summary.ditolak, hint: 'Keputusan sudah diberikan' },
          ]}
        />
      )}

      <section
        id="toefl-move-panel-requests"
        role="tabpanel"
        aria-labelledby="toefl-move-tab-requests"
        hidden={tab !== 'pengajuan'}
        className="panel toefl-move-admin-tabpanel"
      >
        <header className="panel-head">
          <div className="panel-title-wrap">
            <span className="icon-tile"><Icon name="calendar" /></span>
            <div>
              <h2 className="panel-title">Daftar pengajuan</h2>
              <p className="panel-sub">Kuota sesi tujuan akan diperiksa saat persetujuan.</p>
            </div>
          </div>
          <div className="toefl-move-admin-filters" role="group" aria-label="Filter status pengajuan">
            {FILTERS.map((item) => (
              <button
                type="button"
                key={item.value}
                className={`btn btn-sm ${filter === item.value ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={filter === item.value}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
                {item.value !== 'semua' && <span>{summary[item.value]}</span>}
              </button>
            ))}
          </div>
        </header>

        <div className="panel-body">
          {loading ? (
            <p className="table-message">Memuat daftar pengajuan pindah jadwal...</p>
          ) : errorMsg ? (
            <div className="table-message" role="alert">
              <p>{errorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={loadData}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon="inbox"
              title={pengajuan.length ? 'Tidak ada pengajuan pada filter ini' : 'Belum ada pengajuan pindah jadwal'}
              text={pengajuan.length
                ? 'Pilih filter status lain untuk melihat pengajuan yang sudah diputuskan.'
                : 'Pengajuan dari peserta akan muncul di sini untuk ditinjau.'}
            />
          ) : (
            <div className="toefl-move-admin-list">
              {filtered.map((item) => {
                const status = STATUS_META[item.status] || STATUS_META.diajukan;
                const peserta = item.pendaftaran?.peserta;
                return (
                  <article className="toefl-move-admin-card" key={item.id_pengajuan}>
                    <header className="toefl-move-admin-card-head">
                      <div className="toefl-move-admin-person">
                        <strong>{peserta?.nama_lengkap || 'Peserta TOEFL'}</strong>
                        <span>
                          {peserta?.nim ? `${peserta.nim} · ` : ''}
                          {peserta?.email || 'Kontak tidak tersedia'}
                        </span>
                      </div>
                      <div className="toefl-move-admin-meta">
                        <span className={`badge ${status.badge}`}>{status.label}</span>
                        <time dateTime={item.tanggal_ajuan}>{formatTanggalAjuan(item.tanggal_ajuan)}</time>
                      </div>
                    </header>

                    <div className="toefl-move-admin-route">
                      <div>
                        <span>Sesi asal</span>
                        <strong>{item.sesi_asal?.nama_sesi || 'Sesi asal tidak tersedia'}</strong>
                        <small>
                          {formatTanggal(item.sesi_asal?.tanggal)} · {formatJam(item.sesi_asal?.jam_mulai)}
                        </small>
                      </div>
                      <Icon name="arrowRight" size={20} />
                      <div>
                        <span>Sesi tujuan</span>
                        <strong>{item.sesi_tujuan?.nama_sesi || 'Sesi tujuan tidak tersedia'}</strong>
                        <small>
                          {formatTanggal(item.sesi_tujuan?.tanggal)} · {formatJam(item.sesi_tujuan?.jam_mulai)}
                        </small>
                      </div>
                    </div>

                    <div className="toefl-move-admin-reason">
                      <strong>Alasan peserta</strong>
                      <p>{item.alasan}</p>
                    </div>

                    {item.catatan_putusan && (
                      <div className="toefl-move-admin-note">
                        <strong>Catatan keputusan</strong>
                        <p>{item.catatan_putusan}</p>
                        {item.penyetuju?.nama_lengkap && <small>Diputuskan oleh {item.penyetuju.nama_lengkap}</small>}
                      </div>
                    )}

                    {item.status === 'diajukan' && (
                      <div className="toefl-move-admin-actions">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setDecisionTarget({ pengajuan: item, keputusan: 'ditolak' })}
                        >
                          <Icon name="x" size={15} /> Tolak
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setDecisionTarget({ pengajuan: item, keputusan: 'disetujui' })}
                        >
                          <Icon name="check" size={15} /> Setujui &amp; pindahkan
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <section
        id="toefl-move-panel-direct"
        role="tabpanel"
        aria-labelledby="toefl-move-tab-direct"
        hidden={tab !== 'relokasi'}
        className="panel toefl-move-admin-tabpanel"
      >
            <header className="panel-head">
              <div className="panel-title-wrap">
                <span className="icon-tile"><Icon name="switch" /></span>
                <div>
                  <h2 className="panel-title">Relokasi langsung oleh admin</h2>
                  <p className="panel-sub">Pilih sesi asal, lalu tentukan peserta dan jadwal tujuannya.</p>
                </div>
              </div>
            </header>
            <div className="panel-body">
              {sesiLoading ? (
                <p className="table-message">Memuat sesi TOEFL...</p>
              ) : sesiErrorMsg ? (
                <div className="table-message" role="alert">
                  <p>{sesiErrorMsg}</p>
                  <button type="button" className="btn btn-soft btn-sm" onClick={loadSesi}>
                    <Icon name="refresh" size={15} /> Coba lagi
                  </button>
                </div>
              ) : sesi.length === 0 ? (
                <EmptyState
                  icon="calendar"
                  title="Belum ada sesi aktif"
                  text="Sesi TOEFL yang belum selesai atau dibatalkan akan muncul di sini."
                />
              ) : (
                <div className="toefl-move-admin-list">
                  {sesi.map((item) => {
                    const statusSesi = SESI_STATUS_META[item.status] || { label: 'Status tidak tersedia', badge: 'badge-muted' };
                    return (
                      <article className="toefl-move-admin-card toefl-relokasi-source-card" key={item.id_sesi}>
                        <header className="toefl-move-admin-card-head">
                          <div className="toefl-move-admin-person">
                            <strong>{item.nama_sesi}</strong>
                            <span>{formatTanggal(item.tanggal)} · {formatJam(item.jam_mulai)}</span>
                          </div>
                          <span className={`badge ${statusSesi.badge}`}>{statusSesi.label}</span>
                        </header>
                        <div className="toefl-relokasi-source-details">
                          <div>
                            <span>Lokasi</span>
                            <strong>{item.ruang || 'Belum ditentukan'}</strong>
                          </div>
                          <div>
                            <span>Peserta terverifikasi</span>
                            <strong>{item.jumlah_lunas ?? 0} / {item.kuota_maks ?? '-'}</strong>
                          </div>
                        </div>
                        <div className="toefl-move-admin-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setRelokasiTarget(item)}
                          >
                            <Icon name="switch" size={15} /> Pilih peserta untuk dipindahkan
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
      </section>

      {decisionTarget && (
        <Modal
          title={decisionTarget.keputusan === 'disetujui' ? 'Setujui pindah jadwal?' : 'Tolak pengajuan pindah jadwal?'}
          subtitle={decisionTarget.pengajuan.pendaftaran?.peserta?.nama_lengkap || 'Peserta TOEFL'}
          onClose={closeDecision}
          busy={submitting}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={closeDecision} disabled={submitting}>
                Batal
              </button>
              <button
                type="submit"
                form="toefl-move-admin-decision-form"
                className={`btn ${decisionTarget.keputusan === 'disetujui' ? 'btn-primary' : 'btn-outline'}`}
                disabled={submitting || (decisionTarget.keputusan === 'ditolak' && catatan.trim().length < 5)}
              >
                {submitting ? 'Menyimpan...' : decisionTarget.keputusan === 'disetujui' ? 'Setujui & pindahkan' : 'Tolak pengajuan'}
              </button>
            </>
          )}
        >
          <form
            id="toefl-move-admin-decision-form"
            className="toefl-move-admin-modal-form"
            onSubmit={submitDecision}
          >
            <div className={decisionTarget.keputusan === 'disetujui' ? 'toefl-move-admin-confirm' : 'toefl-move-admin-warning'}>
              <Icon name={decisionTarget.keputusan === 'disetujui' ? 'checkCircle' : 'alert'} size={18} />
              <p>
                {decisionTarget.keputusan === 'disetujui'
                  ? `Pendaftaran peserta akan dipindahkan dari "${decisionTarget.pengajuan.sesi_asal?.nama_sesi}" ke "${decisionTarget.pengajuan.sesi_tujuan?.nama_sesi}". Tagihan yang sudah terverifikasi tetap digunakan.`
                  : 'Pengajuan akan ditolak dan jadwal peserta tidak berubah.'}
              </p>
            </div>
            <label htmlFor="toefl-move-admin-note">
              Catatan keputusan {decisionTarget.keputusan === 'ditolak' ? '(wajib)' : '(opsional)'}
            </label>
            <textarea
              id="toefl-move-admin-note"
              className="input input-plain"
              value={catatan}
              onChange={(event) => setCatatan(event.target.value)}
              minLength={decisionTarget.keputusan === 'ditolak' ? 5 : undefined}
              maxLength={500}
              rows={4}
              placeholder={decisionTarget.keputusan === 'ditolak'
                ? 'Jelaskan alasan penolakan (minimal 5 karakter).'
                : 'Catatan untuk peserta (opsional).'}
              required={decisionTarget.keputusan === 'ditolak'}
              disabled={submitting}
            />
            <span className="cell-sub">{catatan.length}/500 karakter</span>
          </form>
        </Modal>
      )}
      {relokasiTarget && (
        <RelokasiPesertaToeflModal
          sesi={relokasiTarget}
          onClose={() => setRelokasiTarget(null)}
          onRelocated={() => {
            setRelokasiTarget(null);
            loadSesi();
          }}
        />
      )}
    </>
  );
}

export default AdminPindahJadwalToeflPage;
