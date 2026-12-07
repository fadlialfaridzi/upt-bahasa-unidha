import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { slugifyFile, unduhPdf } from '../../../utils/exportLaporan.js';
import { getFotoProfilUrl } from '../../../utils/profil.js';

const INTERVAL_PANTAU = 5000;
const PRESET_BERLAKU = [5, 10, 15, 30, 60];
const PILIHAN_MASSAL = ['hadir', 'alpha'];

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  alpha: { label: 'Alpha', badge: 'badge-danger' },
};

const normStatus = (status) => (status === 'hadir' ? 'hadir' : 'alpha');
const initialsOf = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

const formatTanggal = (value) => {
  if (!value) return 'Belum ditentukan';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
};

const formatJamSesi = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 5);
  return d.toISOString().slice(11, 16);
};

const jamWib = (iso) => (
  iso
    ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
    : ''
);

const waktuLengkap = (iso) => (
  iso
    ? new Date(iso).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    })
    : ''
);

const formatSisa = (detik) => {
  const aman = Math.max(0, Number(detik || 0));
  const j = Math.floor(aman / 3600);
  const m = Math.floor((aman % 3600) / 60);
  const d = aman % 60;
  const dd = String(d).padStart(2, '0');
  return j ? `${j}:${String(m).padStart(2, '0')}:${dd}` : `${String(m).padStart(2, '0')}:${dd}`;
};

function useQrDataUrl(token) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let batal = false;
    if (!token) {
      setUrl(null);
      return undefined;
    }
    QRCode.toDataURL(token, { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((u) => !batal && setUrl(u))
      .catch(() => !batal && setUrl(null));
    return () => {
      batal = true;
    };
  }, [token]);
  return url;
}

function useSisaDetik(batas, offsetMs, onHabis) {
  const hitung = useCallback(() => {
    if (!batas) return 0;
    const targetMs = Date.parse(batas);
    if (Number.isNaN(targetMs)) return 0;
    return Math.max(0, Math.ceil((targetMs - (Date.now() + offsetMs)) / 1000));
  }, [batas, offsetMs]);

  const [sisa, setSisa] = useState(hitung);
  const habisRef = useRef(onHabis);
  habisRef.current = onHabis;

  useEffect(() => {
    if (!batas) {
      setSisa(0);
      return undefined;
    }
    const awal = hitung();
    setSisa(awal);
    let sudah = awal === 0;
    const t = setInterval(() => {
      const s = hitung();
      setSisa(s);
      if (s === 0 && !sudah) {
        sudah = true;
        habisRef.current?.();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [batas, hitung]);

  return sisa;
}

function Ringkasan({ r }) {
  const isi = [
    ['is-brand', 'Total peserta', r.total],
    ['is-success', 'Hadir', r.hadir],
    ['is-danger', 'Alpha', r.alpha],
  ];
  return (
    <div className="nilai-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
      {isi.map(([cls, label, n]) => (
        <div key={label} className={`nilai-stat-box ${cls}`}>
          <span>{label}</span>
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  );
}

function LayarQr({ data, qrUrl, sisa, onClose }) {
  const { sesi: s, ringkasan: r } = data;
  const totalDetik = (s.waktu_buka_presensi && s.waktu_tutup_presensi)
    ? Math.max(1, (Date.parse(s.waktu_tutup_presensi) - Date.parse(s.waktu_buka_presensi)) / 1000)
    : 1;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="qr-layar"
      role="dialog"
      aria-modal="true"
      aria-label="QR absensi TOEFL layar penuh"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="qr-layar-card">
        <header className="qr-layar-head">
          <div>
            <p className="eyebrow">Absensi TOEFL · Layar Proyektor</p>
            <h2>{s.nama_sesi}</h2>
            <p className="qr-layar-sub">
              {formatTanggal(s.tanggal)} · {formatJamSesi(s.jam_mulai)}–{formatJamSesi(s.jam_selesai)} WIB
              {s.ruang ? ` · ${/^ruang/i.test(s.ruang) ? s.ruang : `Ruang ${s.ruang}`}` : ''}
            </p>
          </div>
          <div className="qr-layar-head-actions">
            <span className="badge badge-success"><span className="live-dot" aria-hidden="true" /> Berlaku</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose} aria-label="Tutup layar penuh">
              <Icon name="x" size={15} /> Tutup
            </button>
          </div>
        </header>

        <div className="qr-layar-body">
          <div className="qr-layar-frame">
            {qrUrl ? <img src={qrUrl} alt="QR absensi TOEFL" /> : <p className="table-message">Membuat QR...</p>}
          </div>

          <div className="qr-layar-detail">
            <div className={`qr-layar-timer${sisa <= 60 ? ' is-hampir' : ''}`}>
              <div className="qr-layar-timer-top">
                <span>Sisa waktu scan</span>
                <span>sampai {jamWib(s.waktu_tutup_presensi)} WIB</span>
              </div>
              <strong className="qr-sisa">{formatSisa(sisa)}</strong>
              <Meter value={sisa} max={totalDetik} tone={sisa <= 60 ? 'danger' : 'brand'} label="Sisa masa berlaku QR" />
            </div>

            {s.token_qr && (
              <div className="qr-layar-token-box">
                <span className="qr-layar-label">Token manual</span>
                <div className="qr-layar-token-row">
                  <p className="qr-token-besar" aria-label="Token absensi">{s.token_qr}</p>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    aria-label="Salin token"
                    onClick={() => navigator.clipboard?.writeText(s.token_qr).then(() => toast.success('Token disalin'), () => {})}
                  >
                    <Icon name="clipboard" size={14} /> Salin
                  </button>
                </div>
              </div>
            )}

            <div className="qr-layar-stat">
              <span className="qr-layar-label">Kehadiran tercatat</span>
              <p className="qr-layar-hitung">
                <strong>{r.hadir}</strong> <span>/ {r.total} peserta hadir</span>
              </p>
            </div>

            <p className="qr-layar-petunjuk">
              Arahkan peserta untuk membuka menu <strong>Absensi TOEFL</strong> di dashboard dan memindai QR Code ini atau memasukkan token manual.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function FormBukaQr({ s, busy, onBuka }) {
  const minMenit = s.berlaku?.min ?? 1;
  const maksMenit = s.berlaku?.maks ?? 240;
  const defaultMenit = s.berlaku?.default ?? 30;
  const [menitBerlaku, setMenitBerlaku] = useState(defaultMenit);
  const [sekarang, setSekarang] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setSekarang(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const valid = Number.isInteger(menitBerlaku) && menitBerlaku >= minMenit && menitBerlaku <= maksMenit;
  const sampai = new Date(sekarang + (valid ? menitBerlaku : 0) * 60000);

  const kirim = (e) => {
    e.preventDefault();
    if (valid) onBuka(menitBerlaku);
  };

  return (
    <form className="qr-form" onSubmit={kirim}>
      <p className="field-label">Masa berlaku QR</p>
      <div className="preset-group" role="group" aria-label="Pilihan cepat masa berlaku">
        {PRESET_BERLAKU.map((m) => (
          <button
            key={m}
            type="button"
            className={`preset-btn${menitBerlaku === m ? ' active' : ''}`}
            onClick={() => setMenitBerlaku(m)}
            disabled={busy}
          >
            {m} mnt
          </button>
        ))}
      </div>
      <div className="field">
        <label className="field-label" htmlFor="berlaku-menit-toefl">Atau isi sendiri ({minMenit}–{maksMenit} menit)</label>
        <input
          id="berlaku-menit-toefl"
          type="number"
          className="input"
          min={minMenit}
          max={maksMenit}
          value={Number.isNaN(menitBerlaku) ? '' : menitBerlaku}
          onChange={(e) => setMenitBerlaku(e.target.value === '' ? NaN : Number(e.target.value))}
          disabled={busy}
        />
      </div>
      {!valid ? (
        <p className="field-error">Isi {minMenit}–{maksMenit} menit</p>
      ) : (
        <p className="qr-sampai">QR berlaku sampai <strong>{jamWib(sampai.toISOString())} WIB</strong></p>
      )}
      <p className="qr-peringatan">
        <Icon name="alert" size={15} />
        <span>
          {s.qr_pernah_dibuat
            ? <>Membuka ulang akan membuat <strong>token QR baru</strong> dan menonaktifkan QR sebelumnya.</>
            : <>Jika masa berlaku habis, QR tetap dapat dibuka ulang dengan <strong>token baru</strong> selama sesi berstatus Terjadwal.</>}
        </span>
      </p>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !valid}>
        <Icon name="qr" size={16} /> {busy ? 'Membuat QR...' : s.qr_pernah_dibuat ? 'Buka ulang QR & tampilkan' : 'Buat QR & tampilkan'}
      </button>
    </form>
  );
}

function PanelQr({ data, busy, aksi, onLayarPenuh, qrUrl, sisa, qrAktif }) {
  const s = data.sesi;
  const [formBuka, setFormBuka] = useState(false);

  if (qrAktif) {
    const total = (s.waktu_buka_presensi && s.waktu_tutup_presensi)
      ? Math.max(1, (Date.parse(s.waktu_tutup_presensi) - Date.parse(s.waktu_buka_presensi)) / 1000)
      : 1;

    return (
      <section className="panel qr-panel is-dibuka">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">QR presensi</h2>
            <p className="panel-sub">Berlaku sampai {jamWib(s.waktu_tutup_presensi)} WIB</p>
          </div>
          <span className="badge badge-success"><span className="live-dot" aria-hidden="true" /> Berlaku</span>
        </header>
        <div className="qr-box">
          {qrUrl ? <img src={qrUrl} alt="QR absensi TOEFL" /> : <p className="table-message">Membuat QR...</p>}
        </div>
        <div className="qr-hitung-mundur" role="timer" aria-live="off">
          <span>Sisa waktu</span>
          <strong className={sisa <= 60 ? 'is-hampir' : ''}>{formatSisa(sisa)}</strong>
        </div>
        <Meter value={sisa} max={total} tone={sisa <= 60 ? 'danger' : 'brand'} label="Sisa masa berlaku QR" />
        {s.token_qr && (
          <div className="qr-token">
            <span>Token manual</span>
            <strong>{s.token_qr}</strong>
            <button
              type="button"
              className="icon-btn"
              aria-label="Salin token"
              onClick={() => navigator.clipboard?.writeText(s.token_qr).then(() => toast.success('Token disalin'), () => {})}
            >
              <Icon name="clipboard" size={16} />
            </button>
          </div>
        )}
        <p className="qr-hitung" aria-live="polite">
          <strong>{data.ringkasan.hadir}</strong> dari {data.ringkasan.total} peserta sudah hadir
        </p>
        <div className="qr-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={onLayarPenuh}>
            <Icon name="eye" size={16} /> Tampilkan layar penuh
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => aksi('tutup')} disabled={busy}>
            <Icon name="lock" size={15} /> Akhiri sekarang
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel qr-panel">
      <header className="panel-head">
        <div>
          <h2 className="panel-title">QR presensi</h2>
          <p className="panel-sub">Pindai QR untuk presensi otomatis</p>
        </div>
        {s.qr_pernah_dibuat && <span className="badge badge-muted">Berakhir</span>}
      </header>
      {s.bisa_buka ? (
        <>
          <div className="qr-box qr-box-kosong"><Icon name={s.qr_pernah_dibuat ? 'lock' : 'qr'} size={44} /></div>
          <p className="qr-hitung">
            {s.qr_pernah_dibuat
              ? `Masa berlaku QR berakhir ${waktuLengkap(s.waktu_tutup_presensi)} WIB.`
              : 'Belum ada QR presensi untuk sesi TOEFL ini.'}
          </p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => setFormBuka(true)} disabled={busy}>
            <Icon name={s.qr_pernah_dibuat ? 'qr' : 'plus'} size={16} />
            {s.qr_pernah_dibuat ? 'Buka ulang QR (token baru)' : 'Buat QR presensi'}
          </button>
          {formBuka && (
            <Modal
              title={s.qr_pernah_dibuat ? 'Buka ulang QR presensi' : 'Buat QR presensi'}
              subtitle={s.nama_sesi}
              size="sm"
              busy={busy}
              onClose={() => setFormBuka(false)}
            >
              <FormBukaQr
                s={s}
                busy={busy}
                onBuka={(menitBerlaku) => {
                  setFormBuka(false);
                  aksi('buka', { berlaku_menit: menitBerlaku });
                }}
              />
            </Modal>
          )}
        </>
      ) : (
        <>
          <div className="qr-box qr-box-kosong"><Icon name="lock" size={44} /></div>
          <p className="qr-hitung">{s.alasan_buka || 'QR absensi belum dapat dibuka untuk sesi ini.'}</p>
        </>
      )}
      <p className="field-hint">
        Kehadiran bisa dicatat atau diubah manual (Hadir / Alpha) pada daftar peserta selama sesi berstatus Terjadwal.
      </p>
    </section>
  );
}

function ToeflAbsensiQrPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const isDosen = pathname.startsWith('/dashboard/dosen');
  const kembaliUrl = isDosen ? '/dashboard/dosen/toefl/absensi' : '/dashboard/admin/toefl/sesi';
  const kembaliLabel = isDosen ? 'Kembali ke Absensi TOEFL' : 'Kembali ke Kelola Sesi TOEFL';
  const [data, setData] = useState(null);
  const [gagal, setGagal] = useState(null);
  const [draf, setDraf] = useState({}); // id_pendaftaran -> 'hadir' | 'alpha' | ''
  const [busy, setBusy] = useState(false);
  const [layarPenuh, setLayarPenuh] = useState(false);
  const [konfirmasiTutup, setKonfirmasiTutup] = useState(false);
  const [terpilih, setTerpilih] = useState(() => new Set());
  const [statusMassal, setStatusMassal] = useState('hadir');
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [offsetMs, setOffsetMs] = useState(0);
  const [unduhPdfBusy, setUnduhPdfBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/toefl/sesi/${id}/absensi`);
      const payload = res.data?.data || null;
      if (payload?.sesi?.waktu_server) {
        const serverMs = Date.parse(payload.sesi.waktu_server);
        if (!Number.isNaN(serverMs)) setOffsetMs(serverMs - Date.now());
      }
      setData(payload);
      setGagal(null);
    } catch (err) {
      setGagal(err.response?.data?.message || 'Gagal memuat data absensi sesi TOEFL');
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    setDraf({});
    setTerpilih(new Set());
    setCari('');
    setFilterStatus('semua');
    setPage(1);
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [cari, filterStatus]);

  const sesi = data?.sesi || null;
  const peserta = data?.peserta || [];
  const readOnly = sesi ? sesi.status !== 'dijadwalkan' : false;
  const dibuka = sesi?.status_presensi === 'dibuka' && Boolean(sesi?.token_qr);

  const sisa = useSisaDetik(
    dibuka ? sesi?.waktu_tutup_presensi : null,
    offsetMs,
    () => {
      setLayarPenuh(false);
      load();
    },
  );
  const qrAktif = dibuka && sisa > 0;
  const qrUrl = useQrDataUrl(qrAktif ? sesi?.token_qr : null);

  useEffect(() => {
    if (!qrAktif) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, INTERVAL_PANTAU);
    return () => clearInterval(t);
  }, [qrAktif, load]);

  const jumlahUbah = Object.keys(draf).length;

  useEffect(() => {
    if (!jumlahUbah) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [jumlahUbah]);

  const statusTampil = useCallback(
    (d) => (Object.prototype.hasOwnProperty.call(draf, d.id_pendaftaran) ? draf[d.id_pendaftaran] : normStatus(d.status_kehadiran)),
    [draf],
  );

  const ringkasTampil = useMemo(() => {
    const r = { total: peserta.length, hadir: 0, alpha: 0 };
    for (const d of peserta) {
      if (statusTampil(d) === 'hadir') r.hadir += 1;
      else r.alpha += 1;
    }
    return r;
  }, [peserta, statusTampil]);

  const pesertaTersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return peserta.filter((d) => {
      const s = statusTampil(d);
      if (filterStatus !== 'semua' && s !== filterStatus) return false;
      if (!q) return true;
      return (
        (d.nama_lengkap || '').toLowerCase().includes(q)
        || (d.nim || '').toLowerCase().includes(q)
        || (d.program_studi || '').toLowerCase().includes(q)
        || (d.email || '').toLowerCase().includes(q)
      );
    });
  }, [peserta, cari, filterStatus, statusTampil]);

  const pesertaHalaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return pesertaTersaring.slice(start, start + pageSize);
  }, [pesertaTersaring, page, pageSize]);

  const ubahStatus = (ids, status) => {
    const asal = new Map(peserta.map((d) => [d.id_pendaftaran, normStatus(d.status_kehadiran)]));
    setDraf((prev) => {
      const next = { ...prev };
      for (const pid of ids) {
        if (asal.get(pid) === status) delete next[pid];
        else next[pid] = status;
      }
      return next;
    });
  };

  const centang = (pid) => setTerpilih((prev) => {
    const next = new Set(prev);
    if (next.has(pid)) next.delete(pid);
    else next.add(pid);
    return next;
  });

  const jumlahTerpilihHalaman = pesertaHalaman.filter((d) => terpilih.has(d.id_pendaftaran)).length;
  const semuaHalamanTerpilih = pesertaHalaman.length > 0 && jumlahTerpilihHalaman === pesertaHalaman.length;

  const centangSemua = () => setTerpilih((prev) => {
    const next = new Set(prev);
    if (semuaHalamanTerpilih) {
      for (const d of pesertaHalaman) next.delete(d.id_pendaftaran);
    } else {
      for (const d of pesertaHalaman) next.add(d.id_pendaftaran);
    }
    return next;
  });

  const terapkanMassal = () => {
    ubahStatus([...terpilih], statusMassal);
    setTerpilih(new Set());
  };

  const simpan = async () => {
    setBusy(true);
    try {
      const daftar = Object.entries(draf).map(([pid, status]) => ({
        id_pendaftaran: Number(pid),
        status: status || null,
      }));
      const res = await api.put(`/toefl/sesi/${id}/absensi`, { daftar });
      setData(res.data.data);
      setDraf({});
      setTerpilih(new Set());
      toast.success(res.data.message || 'Perubahan kehadiran berhasil disimpan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan perubahan kehadiran');
    } finally {
      setBusy(false);
    }
  };

  const aksi = async (jenis, body) => {
    if (jenis === 'tutup' && !konfirmasiTutup) {
      setKonfirmasiTutup(true);
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/toefl/sesi/${id}/absensi/${jenis}`, body);
      const payload = res.data?.data || null;
      if (payload?.sesi?.waktu_server) {
        const serverMs = Date.parse(payload.sesi.waktu_server);
        if (!Number.isNaN(serverMs)) setOffsetMs(serverMs - Date.now());
      }
      setData(payload);
      toast.success(res.data.message);
      if (jenis === 'buka') setLayarPenuh(true);
      if (jenis === 'tutup') setLayarPenuh(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memproses presensi QR');
      load();
    } finally {
      setBusy(false);
      setKonfirmasiTutup(false);
    }
  };

  const unduhRekapPdf = async () => {
    if (!data || !sesi) return;
    if (jumlahUbah > 0) {
      toast.info('Simpan perubahan kehadiran terlebih dahulu agar laporan PDF menampilkan data terbaru.');
      return;
    }
    setUnduhPdfBusy(true);
    try {
      await unduhPdf({
        filename: `rekap-absensi-toefl-${slugifyFile(sesi.nama_sesi || 'sesi-toefl')}.pdf`,
        title: `Rekap Absensi TOEFL — ${sesi.nama_sesi}`,
        metaLeft: [
          ['Tanggal Ujian', formatTanggal(sesi.tanggal)],
          ['Waktu & Ruang', `${formatJamSesi(sesi.jam_mulai)}–${formatJamSesi(sesi.jam_selesai)} WIB · ${sesi.ruang || 'Belum ditentukan'}`],
          ['Status Sesi', STATUS_SESI[sesi.status]?.label || sesi.status],
        ],
        metaRight: [
          ['Total Peserta', `${ringkasTampil.total} peserta terverifikasi`],
          ['Hadir', `${ringkasTampil.hadir} peserta`],
          ['Alpha', `${ringkasTampil.alpha} peserta`],
        ],
        headers: ['No', 'Nama Peserta', 'NIM / ID', 'Program Studi', 'Status Kehadiran', 'Waktu Presensi'],
        rows: peserta.map((d, idx) => {
          const st = normStatus(d.status_kehadiran);
          return [
            idx + 1,
            d.nama_lengkap || '—',
            d.nim || `ID #${d.id_pendaftaran}`,
            d.program_studi || '—',
            STATUS_KEHADIRAN[st]?.label || 'Alpha',
            d.waktu_presensi ? `${waktuLengkap(d.waktu_presensi)} WIB` : '—',
          ];
        }),
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          2: { cellWidth: 28 },
          4: { cellWidth: 28 },
          5: { cellWidth: 32 },
        },
        landscape: false,
      });
    } catch {
      toast.error('Gagal mengunduh laporan rekap absensi PDF');
    } finally {
      setUnduhPdfBusy(false);
    }
  };

  if (gagal && !data) {
    return (
      <>
        <Link to={kembaliUrl} className="back-link dash-back">
          <Icon name="arrowLeft" size={16} /> {kembaliLabel}
        </Link>
        <PageHeader eyebrow="TOEFL / Administrasi ujian / Presensi" title="Presensi Sesi TOEFL" />
        <div className="table-message">
          <p>{gagal}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>
            <Icon name="refresh" size={15} /> Coba lagi
          </button>
        </div>
      </>
    );
  }
  if (!data || !sesi) return <p className="table-message">Memuat data presensi TOEFL...</p>;

  const statusSesiMeta = STATUS_SESI[sesi.status] || { label: sesi.status, badge: 'badge-muted' };
  const statusAbsensiMeta = readOnly
    ? { label: 'Rekap Read-Only', badge: 'badge-muted' }
    : qrAktif
      ? { label: 'QR Dibuka', badge: 'badge-success' }
      : sesi.status_presensi === 'ditutup'
        ? { label: 'QR Ditutup', badge: 'badge-muted' }
        : { label: 'Belum Dibuka', badge: 'badge-muted' };

  return (
    <div style={{ paddingBottom: 72 }}>
      <Link to={kembaliUrl} className="back-link dash-back">
        <Icon name="arrowLeft" size={16} /> {kembaliLabel}
      </Link>

      <PageHeader
        eyebrow={readOnly ? 'Presensi TOEFL · Rekap (Read-Only)' : 'Presensi TOEFL'}
        title={sesi.nama_sesi}
        subtitle={[
          formatTanggal(sesi.tanggal),
          `${formatJamSesi(sesi.jam_mulai)}–${formatJamSesi(sesi.jam_selesai)} WIB`,
          sesi.ruang && (/^ruang/i.test(sesi.ruang) ? sesi.ruang : `Ruang ${sesi.ruang}`),
        ].filter(Boolean).join(' · ')}
      />

      <div className="presensi-layout" style={readOnly ? { gridTemplateColumns: '1fr' } : undefined}>
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{readOnly ? 'Rekap daftar kehadiran' : 'Daftar kehadiran'}</h2>
              <p className="panel-sub">
                <span className={`badge ${statusSesiMeta.badge}`}>{statusSesiMeta.label}</span>{' '}
                <span className={`badge ${statusAbsensiMeta.badge}`}>{statusAbsensiMeta.label}</span>{' '}
                {sesi.pengawas?.nama_lengkap && (
                  <>
                    <span className="badge badge-muted">Pengawas: {sesi.pengawas.nama_lengkap}</span>{' '}
                  </>
                )}
                {peserta.length} peserta terverifikasi
              </p>
            </div>
            {peserta.length > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={unduhRekapPdf}
                disabled={unduhPdfBusy || busy}
              >
                <Icon name="download" size={15} /> {unduhPdfBusy ? 'Menyiapkan PDF...' : 'Unduh Rekap (PDF)'}
              </button>
            )}
          </header>

          <Ringkasan r={ringkasTampil} />

          {peserta.length === 0 ? (
            <EmptyState
              icon="users"
              title="Belum ada peserta"
              text="Peserta muncul setelah pembayarannya diverifikasi admin."
            />
          ) : (
            <>
              <div className="presensi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama, NIM, atau prodi peserta..."
                    value={cari}
                    onChange={(e) => setCari(e.target.value)}
                    aria-label="Cari peserta"
                  />
                </div>
                <select
                  className="input input-plain select"
                  aria-label="Filter status kehadiran"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="semua">Semua status ({peserta.length})</option>
                  <option value="hadir">Hadir ({ringkasTampil.hadir})</option>
                  <option value="alpha">Alpha ({ringkasTampil.alpha})</option>
                </select>
              </div>

              {!readOnly && terpilih.size > 0 && (
                <div className="bulk-bar presensi-massal">
                  <span><strong>{terpilih.size}</strong> peserta dipilih</span>
                  <div className="bulk-bar-actions">
                    <label className="sr-only" htmlFor="status-massal-toefl">Ubah kehadiran terpilih menjadi</label>
                    <select
                      id="status-massal-toefl"
                      className="input select-sm"
                      value={statusMassal}
                      onChange={(e) => setStatusMassal(e.target.value)}
                      disabled={busy}
                    >
                      {PILIHAN_MASSAL.map((o) => (
                        <option key={o} value={o}>Tandai {STATUS_KEHADIRAN[o].label}</option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-primary btn-sm" onClick={terapkanMassal} disabled={busy}>
                      Terapkan
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setTerpilih(new Set())} disabled={busy}>
                      Batal pilih
                    </button>
                  </div>
                </div>
              )}

              {pesertaTersaring.length === 0 ? (
                <EmptyState
                  icon="search"
                  title="Peserta tidak ditemukan"
                  text="Coba ubah kata kunci pencarian atau filter status kehadiran."
                />
              ) : (
                <>
                  <div className="table-wrap presensi-table-wrap">
                    <table className="table presensi-table">
                      <thead>
                        <tr>
                          {!readOnly && (
                            <th className="col-pilih">
                              <input
                                type="checkbox"
                                aria-label="Pilih semua peserta di halaman ini"
                                checked={semuaHalamanTerpilih}
                                ref={(el) => { if (el) el.indeterminate = jumlahTerpilihHalaman > 0 && !semuaHalamanTerpilih; }}
                                onChange={centangSemua}
                                disabled={busy}
                              />
                            </th>
                          )}
                          <th>Peserta</th>
                          <th>Kehadiran</th>
                          <th className="nowrap col-tercatat">Tercatat</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pesertaHalaman.map((d) => {
                          const s = statusTampil(d);
                          const statusKey = s || 'belum';
                          const berubah = Object.prototype.hasOwnProperty.call(draf, d.id_pendaftaran);
                          const dipilih = terpilih.has(d.id_pendaftaran);

                          return (
                            <tr key={d.id_pendaftaran} className={`${berubah ? 'is-berubah' : ''}${dipilih ? ' is-dipilih' : ''}`}>
                              {!readOnly && (
                                <td className="col-pilih">
                                  <input
                                    type="checkbox"
                                    aria-label={`Pilih ${d.nama_lengkap}`}
                                    checked={dipilih}
                                    onChange={() => centang(d.id_pendaftaran)}
                                    disabled={busy}
                                  />
                                </td>
                              )}
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  {getFotoProfilUrl(d.foto_profil) ? (
                                    <img
                                      src={getFotoProfilUrl(d.foto_profil)}
                                      alt={d.nama_lengkap || 'Foto peserta'}
                                      style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--line)' }}
                                    />
                                  ) : (
                                    <span
                                      aria-hidden="true"
                                      style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: '50%',
                                        background: 'var(--brand-50)',
                                        color: 'var(--brand-700)',
                                        fontWeight: 700,
                                        fontSize: '0.78rem',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                      }}
                                    >
                                      {initialsOf(d.nama_lengkap)}
                                    </span>
                                  )}
                                  <div style={{ minWidth: 0 }}>
                                    <p className="cell-title">{d.nama_lengkap || '—'}</p>
                                    <p className="cell-sub">
                                      {[d.nim || `ID #${d.id_pendaftaran}`, d.program_studi].filter(Boolean).join(' · ')}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {readOnly ? (
                                  <span className={`badge ${STATUS_KEHADIRAN[statusKey]?.badge || 'badge-muted'}`}>
                                    {STATUS_KEHADIRAN[statusKey]?.label || statusKey}
                                  </span>
                                ) : (
                                  <select
                                    className={`input select-sm status-select is-${statusKey}`}
                                    aria-label={`Kehadiran ${d.nama_lengkap}`}
                                    value={s}
                                    onChange={(e) => ubahStatus([d.id_pendaftaran], e.target.value)}
                                    disabled={busy}
                                  >
                                    <option value="hadir">Hadir</option>
                                    <option value="alpha">Alpha</option>
                                  </select>
                                )}
                              </td>
                              <td className="nowrap cell-sub col-tercatat">
                                {berubah ? 'Belum disimpan' : d.waktu_presensi ? `${waktuLengkap(d.waktu_presensi)}` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="presensi-pagination-wrap">
                    <Pagination
                      total={pesertaTersaring.length}
                      page={page}
                      pageSize={pageSize}
                      onPageChange={setPage}
                      onPageSizeChange={setPageSize}
                    />
                  </div>
                </>
              )}

              {!readOnly && (
                <footer className="presensi-simpan">
                  <span>{jumlahUbah ? `${jumlahUbah} perubahan belum disimpan` : 'Belum ada perubahan'}</span>
                  <div className="action-group">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setDraf({})} disabled={busy || !jumlahUbah}>
                      Batalkan
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={simpan} disabled={busy || !jumlahUbah}>
                      <Icon name="check" size={15} /> {busy ? 'Menyimpan...' : 'Simpan perubahan'}
                    </button>
                  </div>
                </footer>
              )}
            </>
          )}
        </section>

        {!readOnly && (
          <PanelQr
            data={data}
            busy={busy}
            aksi={aksi}
            qrUrl={qrUrl}
            sisa={sisa}
            qrAktif={qrAktif}
            onLayarPenuh={() => setLayarPenuh(true)}
          />
        )}
      </div>

      {layarPenuh && qrAktif && (
        <LayarQr data={data} qrUrl={qrUrl} sisa={sisa} onClose={() => setLayarPenuh(false)} />
      )}

      {konfirmasiTutup && (
        <Modal
          title="Akhiri masa berlaku QR?"
          subtitle={sesi.nama_sesi}
          size="sm"
          onClose={() => setKonfirmasiTutup(false)}
          busy={busy}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setKonfirmasiTutup(false)} disabled={busy}>
                Batal
              </button>
              <button type="button" className="btn btn-danger" onClick={() => aksi('tutup')} disabled={busy}>
                {busy ? 'Mengakhiri...' : 'Akhiri sekarang'}
              </button>
            </>
          }
        >
          <p>
            QR saat ini akan langsung tidak berlaku. Peserta yang belum memindai otomatis tercatat <strong>Alpha</strong>.
            Anda tetap dapat mengubah kehadiran secara manual, atau membuka ulang QR dengan token baru selama sesi berstatus Terjadwal.
          </p>
        </Modal>
      )}
    </div>
  );
}

export default ToeflAbsensiQrPage;
