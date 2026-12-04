import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import { EmptyState, PageHeader, Panel, StatGrid } from '../../../components/dashboard/Widgets.jsx';

const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  izin: { label: 'Izin', badge: 'badge-warning' },
  sakit: { label: 'Sakit', badge: 'badge-accent' },
  alpha: { label: 'Alpa', badge: 'badge-danger' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal tidak tersedia';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatSkor = (value) => {
  if (value == null || !Number.isFinite(Number(value))) return 'Belum tersedia';
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 });
};

export default function MahasiswaRiwayatToeflPage() {
  const [pendaftaran, setPendaftaran] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadRiwayat = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const response = await api.get('/toefl/my-pendaftaran');
      setPendaftaran(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (error) {
      const message = error.response?.data?.message || 'Gagal memuat riwayat TOEFL Anda.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRiwayat();
  }, [loadRiwayat]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') loadRiwayat();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [loadRiwayat]);

  const riwayat = useMemo(
    () => pendaftaran.filter((item) => (
      item.status !== 'dibatalkan'
      && item.sesi?.status !== 'dibatalkan'
      && (item.sesi?.status === 'selesai' || item.skor_toefl != null)
    )),
    [pendaftaran],
  );

  const jumlahHadir = riwayat.filter((item) => item.status_kehadiran === 'hadir').length;
  const jumlahSertifikat = riwayat.filter((item) => item.id_sertifikat != null).length;

  return (
    <>
      <PageHeader
        eyebrow="TOEFL / Peserta"
        title="Riwayat TOEFL"
        subtitle="Lihat sesi yang telah selesai atau hasil yang sudah dinilai, status kehadiran, skor, dan sertifikat TOEFL Anda."
        action={
          <div className="toefl-history-actions">
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={loadRiwayat}
              disabled={loading}
            >
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-primary btn-sm">
              <Icon name="graduation" size={16} /> Tes TOEFL
            </Link>
          </div>
        }
      />

      <StatGrid
        className="toefl-history-stats"
        items={[
          {
            label: 'Riwayat tersedia',
            icon: 'history',
            value: loading ? '...' : riwayat.length,
            hint: 'Sesi selesai atau nilai sudah disimpan',
          },
          {
            label: 'Hadir ujian',
            icon: 'checkCircle',
            value: loading ? '...' : jumlahHadir,
            hint: 'Kehadiran tercatat',
          },
          {
            label: 'Sertifikat terbit',
            icon: 'award',
            value: loading ? '...' : jumlahSertifikat,
            hint: 'Sertifikat dapat dilihat',
          },
        ]}
      />

      <Panel
        title="Riwayat hasil TOEFL"
        subtitle="Data diperbarui saat halaman dibuka, kembali ke tab, atau dimuat ulang."
        icon="history"
      >
        {loading ? (
          <p className="table-message">Memuat riwayat TOEFL...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadRiwayat}>
              <Icon name="refresh" size={15} /> Coba lagi
            </button>
          </div>
        ) : riwayat.length === 0 ? (
          <div className="toefl-history-empty">
            <EmptyState
              icon="history"
              title="Belum ada riwayat TOEFL"
              text="Riwayat akan tampil setelah sesi selesai atau nilai TOEFL disimpan oleh UPT."
            />
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-outline btn-sm">
              Lihat sesi TOEFL
            </Link>
          </div>
        ) : (
          <div className="toefl-history-list">
            {riwayat.map((item) => {
              const kehadiran = STATUS_KEHADIRAN[item.status_kehadiran] || {
                label: 'Belum tercatat',
                badge: 'badge-muted',
              };

              return (
                <article className="toefl-history-card" key={item.id_pendaftaran}>
                  <div className="toefl-history-card-head">
                    <div className="toefl-history-card-title">
                      <span className={`badge ${item.sesi?.status === 'selesai' ? 'badge-muted' : 'badge-success'}`}>
                        {item.sesi?.status === 'selesai' ? 'Sesi selesai' : 'Nilai tersedia'}
                      </span>
                      <h3>{item.sesi?.nama_sesi || 'Sesi TOEFL'}</h3>
                      <p>{formatTanggal(item.sesi?.tanggal)}</p>
                    </div>
                    <div className="toefl-history-card-score">
                      <span>Skor TOEFL</span>
                      {item.skor_toefl != null && Number.isFinite(Number(item.skor_toefl))
                        ? <strong>{formatSkor(item.skor_toefl)}</strong>
                        : <span className="cell-sub">Belum tersedia</span>}
                    </div>
                  </div>

                  <div className="toefl-history-card-footer">
                    <div>
                      <span className="toefl-history-label">Kehadiran</span>
                      <span className={`badge ${kehadiran.badge}`}>{kehadiran.label}</span>
                    </div>
                    {item.id_sertifikat != null ? (
                      <Link
                        to={`/dashboard/mahasiswa/sertifikat?pendaftaran=${encodeURIComponent(item.id_pendaftaran)}`}
                        className="btn btn-outline btn-sm"
                      >
                        <Icon name="award" size={15} /> Lihat sertifikat
                      </Link>
                    ) : (
                      <span className="cell-sub">Sertifikat belum diterbitkan</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </>
  );
}
