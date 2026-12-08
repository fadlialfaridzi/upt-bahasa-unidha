// Pencatatan presensi satu pertemuan (Dosen): QR per pertemuan + input manual.
// Scan QR oleh peserta dibuat di modul lain; halaman ini memantau hasil scan secara berkala.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { STATUS_KEHADIRAN, STATUS_WAKTU, formatTanggal, urlPresensiQr } from '../../../config/pelatihan.js';
import { getFotoProfilUrl } from '../../../utils/profil.js';

const inisialNama = (nama = '') => nama.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

function AvatarPeserta({ nama = '', foto = null }) {
  const [gagal, setGagal] = useState(false);
  const src = foto ? getFotoProfilUrl(foto) : '';
  useEffect(() => { setGagal(false); }, [src]);
  if (src && !gagal) {
    return (
      <span className="avatar" style={{ width: 32, height: 32, padding: 0, overflow: 'hidden', flexShrink: 0 }}>
        <img src={src} alt={nama} onError={() => setGagal(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </span>
    );
  }
  return <span className="avatar" style={{ width: 32, height: 32, fontSize: '0.75rem', flexShrink: 0 }}>{inisialNama(nama)}</span>;
}

const INTERVAL_PANTAU = 5000; // muat ulang hasil scan tiap 5 detik selama presensi dibuka
const PILIHAN = ['hadir', 'izin', 'sakit', 'alpha'];

const jam = (iso) => (iso ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '');
const waktuLengkap = (iso) =>
  iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '';

function useQrDataUrl(token) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let batal = false;
    if (!token) {
      setUrl(null);
      return undefined;
    }
    QRCode.toDataURL(urlPresensiQr(token), { width: 640, margin: 2, errorCorrectionLevel: 'M' })
      .then((u) => !batal && setUrl(u))
      .catch(() => !batal && setUrl(null));
    return () => {
      batal = true;
    };
  }, [token]);
  return url;
}

function Ringkasan({ r }) {
  const isi = [
    ['is-success', 'Hadir', r.hadir],
    ['is-delta', 'Izin', r.izin],
    ['is-brand', 'Sakit', r.sakit],
    ['is-danger', 'Alpha', r.alpha],
  ];
  return (
    <div className="nilai-stat-strip">
      {isi.map(([cls, label, n]) => (
        <div key={label} className={`nilai-stat-box ${cls}`}>
          <span>{label}</span>
          <strong>{n}</strong>
        </div>
      ))}
    </div>
  );
}

const PRESET_BERLAKU = [5, 10, 15, 30, 60];

/** Sisa detik sampai `batas`, diperbarui tiap detik; memanggil onHabis sekali saat mencapai 0. */
function useSisaDetik(batas, onHabis) {
  const hitung = useCallback(() => (batas ? Math.max(0, Math.ceil((new Date(batas) - Date.now()) / 1000)) : 0), [batas]);
  const [sisa, setSisa] = useState(hitung);
  const habisRef = useRef(onHabis);
  habisRef.current = onHabis;
  useEffect(() => {
    if (!batas) return undefined;
    setSisa(hitung());
    let sudah = false;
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

const formatSisa = (detik) => {
  const j = Math.floor(detik / 3600);
  const m = Math.floor((detik % 3600) / 60);
  const d = detik % 60;
  const dd = String(d).padStart(2, '0');
  return j ? `${j}:${String(m).padStart(2, '0')}:${dd}` : `${String(m).padStart(2, '0')}:${dd}`;
};

function LayarQr({ data, qrUrl, sisa, onClose }) {
  const { pertemuan: p, ringkasan: r } = data;
  const totalDetik = (new Date(p.waktu_tutup_presensi) - new Date(p.waktu_buka_presensi)) / 1000;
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
      aria-label="QR presensi layar penuh"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="qr-layar-card">
        <header className="qr-layar-head">
          <div>
            <p className="eyebrow">Presensi · Pertemuan ke-{p.pertemuan_ke}</p>
            <h2>{p.kelas.nama_kelas}</h2>
            <p className="qr-layar-sub">
              {p.hari}, {formatTanggal(p.tanggal, { day: 'numeric', month: 'long', year: 'numeric' })} · {p.jam_mulai}–{p.jam_selesai} WIB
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
            {qrUrl ? <img src={qrUrl} alt="QR presensi" /> : <p className="table-message">Membuat QR...</p>}
          </div>

          <div className="qr-layar-detail">
            <div className={`qr-layar-timer${sisa <= 60 ? ' is-hampir' : ''}`}>
              <div className="qr-layar-timer-top">
                <span>Sisa waktu scan</span>
                <span>sampai {jam(p.waktu_tutup_presensi)} WIB</span>
              </div>
              <strong className="qr-sisa">{formatSisa(sisa)}</strong>
              <Meter value={sisa} max={totalDetik > 0 ? totalDetik : 1} tone={sisa <= 60 ? 'danger' : 'brand'} label="Sisa masa berlaku QR" />
            </div>

            <div className="qr-layar-token-box">
              <span className="qr-layar-label">Token manual</span>
              <div className="qr-layar-token-row">
                <p className="qr-token-besar" aria-label="Token presensi">{p.token_qr}</p>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  aria-label="Salin token"
                  onClick={() => navigator.clipboard?.writeText(p.token_qr).then(() => toast.success('Token disalin'), () => { })}
                >
                  <Icon name="clipboard" size={14} /> Salin
                </button>
              </div>
            </div>

            <div className="qr-layar-stat">
              <span className="qr-layar-label">Kehadiran tercatat</span>
              <p className="qr-layar-hitung">
                <strong>{r.hadir}</strong> <span>/ {r.total} peserta hadir</span>
              </p>
            </div>

            <p className="qr-layar-info">
              Pindai QR menggunakan kamera HP atau ketik token di menu <strong>Presensi &amp; EWS</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Formulir masa berlaku sebelum QR dibuat (QR hanya bisa dibuat sekali). */
function FormBukaQr({ p, busy, onBuka }) {
  const [menitBerlaku, setMenitBerlaku] = useState(15);
  const [sekarang, setSekarang] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setSekarang(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const valid = Number.isInteger(menitBerlaku) && menitBerlaku >= p.berlaku.min && menitBerlaku <= p.berlaku.maks;
  const sampai = new Date(sekarang + (valid ? menitBerlaku : 0) * 60000);
  const lewatHari = valid && sampai > new Date(p.berlaku.akhir_hari);
  const kirim = (e) => {
    e.preventDefault();
    if (valid && !lewatHari) onBuka(menitBerlaku);
  };
  return (
    <form className="qr-form" onSubmit={kirim}>
      <p className="field-label">Masa berlaku QR</p>
      <div className="preset-group" role="group" aria-label="Pilihan cepat masa berlaku">
        {PRESET_BERLAKU.map((m) => (
          <button key={m} type="button" className={`preset-btn${menitBerlaku === m ? ' active' : ''}`} onClick={() => setMenitBerlaku(m)} disabled={busy}>
            {m} mnt
          </button>
        ))}
      </div>
      <div className="field">
        <label className="field-label" htmlFor="berlaku-menit">Atau isi sendiri (menit)</label>
        <input
          id="berlaku-menit"
          type="number"
          className="input"
          min={p.berlaku.min}
          max={p.berlaku.maks}
          value={Number.isNaN(menitBerlaku) ? '' : menitBerlaku}
          onChange={(e) => setMenitBerlaku(e.target.value === '' ? NaN : Number(e.target.value))}
          disabled={busy}
        />
      </div>
      {!valid ? (
        <p className="field-error">Isi {p.berlaku.min}–{p.berlaku.maks} menit</p>
      ) : lewatHari ? (
        <p className="field-error">Melewati pukul 23.59 WIB, perpendek masa berlaku</p>
      ) : (
        <p className="qr-sampai">QR berlaku sampai <strong>{jam(sampai.toISOString())} WIB</strong></p>
      )}
      <p className="qr-peringatan">
        <Icon name="alert" size={15} />
        <span>
          {p.qr_pernah_dibuat
            ? <>Membuka ulang akan membuat <strong>token QR baru</strong> (QR sebelumnya hangus). Peserta yang tercatat alpha bisa memindai ulang untuk menjadi hadir.</>
            : <>Jika masa berlaku habis, QR tetap dapat dibuka ulang dengan <strong>token baru</strong> selama masih pada hari pertemuan.</>}
        </span>
      </p>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !valid || lewatHari}>
        <Icon name="qr" size={16} /> {busy ? 'Membuat QR...' : p.qr_pernah_dibuat ? 'Buka ulang QR & tampilkan' : 'Buat QR & tampilkan'}
      </button>
    </form>
  );
}

function PanelQr({ data, busy, aksi, onLayarPenuh, qrUrl, sisa }) {
  const p = data.pertemuan;
  const [formBuka, setFormBuka] = useState(false);

  if (p.status_presensi === 'dibuka' && !p.milik_saya) {
    return (
      <section className="panel qr-panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">QR presensi</h2>
            <p className="panel-sub">Berlaku sampai {jam(p.waktu_tutup_presensi)} WIB</p>
          </div>
          <span className="badge badge-success"><span className="live-dot" aria-hidden="true" /> Berlaku</span>
        </header>
        <div className="qr-box qr-box-kosong"><Icon name="lock" size={44} /></div>
        <p className="qr-hitung">QR presensi sedang dibuka oleh <strong>{p.pengajar || 'dosen pengampu'}</strong>.</p>
        <p className="field-hint">Hanya dosen pengampu pertemuan ini yang dapat menampilkan atau mengelola QR presensi.</p>
      </section>
    );
  }

  if (p.status_presensi === 'dibuka') {
    const total = (new Date(p.waktu_tutup_presensi) - new Date(p.waktu_buka_presensi)) / 1000;
    return (
      <section className="panel qr-panel is-dibuka">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">QR presensi</h2>
            <p className="panel-sub">Berlaku sampai {jam(p.waktu_tutup_presensi)} WIB</p>
          </div>
          <span className="badge badge-success"><span className="live-dot" aria-hidden="true" /> Berlaku</span>
        </header>
        <div className="qr-box">{qrUrl ? <img src={qrUrl} alt="QR presensi pertemuan ini" /> : <p className="table-message">Membuat QR...</p>}</div>
        <div className="qr-hitung-mundur" role="timer" aria-live="off">
          <span>Sisa waktu</span>
          <strong className={sisa <= 60 ? 'is-hampir' : ''}>{formatSisa(sisa)}</strong>
        </div>
        <Meter value={sisa} max={total > 0 ? total : 1} tone={sisa <= 60 ? 'danger' : 'brand'} label="Sisa masa berlaku QR" />
        <div className="qr-token">
          <span>Token manual</span>
          <strong>{p.token_qr}</strong>
          <button
            type="button"
            className="icon-btn"
            aria-label="Salin token"
            onClick={() => navigator.clipboard?.writeText(p.token_qr).then(() => toast.success('Token disalin'), () => { })}
          >
            <Icon name="clipboard" size={16} />
          </button>
        </div>
        <p className="qr-hitung" aria-live="polite"><strong>{data.ringkasan.hadir}</strong> dari {data.ringkasan.total} peserta sudah hadir</p>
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
          <p className="panel-sub">Berlaku pada hari pertemuan</p>
        </div>
        {p.qr_pernah_dibuat && <span className="badge badge-muted">Berakhir</span>}
      </header>
      {p.bisa_buka ? (
        <>
          <div className="qr-box qr-box-kosong"><Icon name={p.qr_pernah_dibuat ? 'lock' : 'qr'} size={44} /></div>
          <p className="qr-hitung">
            {p.qr_pernah_dibuat
              ? `Masa berlaku QR berakhir ${waktuLengkap(p.waktu_tutup_presensi)} WIB.`
              : 'Belum ada QR presensi untuk pertemuan ini.'}
          </p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => setFormBuka(true)} disabled={busy}>
            <Icon name={p.qr_pernah_dibuat ? 'qr' : 'plus'} size={16} /> {p.qr_pernah_dibuat ? 'Buka ulang QR (token baru)' : 'Buat QR presensi'}
          </button>
          {formBuka && (
            <Modal
              title={p.qr_pernah_dibuat ? 'Buka ulang QR presensi' : 'Buat QR presensi'}
              subtitle={`Pertemuan ke-${p.pertemuan_ke} · ${p.kelas.nama_kelas}`}
              size="sm"
              busy={busy}
              onClose={() => setFormBuka(false)}
            >
              <FormBukaQr
                p={p}
                busy={busy}
                onBuka={(menitBerlaku) => {
                  setFormBuka(false);
                  aksi('buka', { berlaku_menit: menitBerlaku });
                }}
              />
            </Modal>
          )}
        </>
      ) : p.qr_pernah_dibuat ? (
        <>
          <div className="qr-box qr-box-kosong"><Icon name="lock" size={44} /></div>
          <p className="qr-hitung">Masa berlaku QR berakhir {waktuLengkap(p.waktu_tutup_presensi)} WIB</p>
          <p className="field-hint">{p.alasan_buka}</p>
        </>
      ) : (
        <>
          <div className="qr-box qr-box-kosong"><Icon name="qr" size={44} /></div>
          <p className="qr-hitung">{p.alasan_buka}</p>
        </>
      )}
      {!p.qr_pernah_dibuat && (
        <p className="field-hint">
          {p.bisa_manual
            ? 'Kehadiran bisa dicatat atau diubah manual kapan saja pada daftar peserta.'
            : (p.alasan_manual || 'Pencatatan manual tersedia mulai hari pertemuan.')}
        </p>
      )}
    </section>
  );
}

function PresensiPertemuanPage() {
  const { idKelas, idPertemuan } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [gagal, setGagal] = useState(null);
  const [draf, setDraf] = useState({}); // id_pendaftaran -> status | null (perubahan belum disimpan)
  const [busy, setBusy] = useState(false);
  const [layarPenuh, setLayarPenuh] = useState(false);
  const [konfirmasiTutup, setKonfirmasiTutup] = useState(false);
  const [terpilih, setTerpilih] = useState(() => new Set()); // id_pendaftaran yang dicentang
  const [statusMassal, setStatusMassal] = useState('hadir');
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [unduhPdfBusy, setUnduhPdfBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/presensi/pertemuan/${idPertemuan}`);
      setData(res.data.data);
      setGagal(null);
    } catch (err) {
      setGagal(err.response?.data?.message || 'Gagal memuat presensi');
    }
  }, [idPertemuan]);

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

  // Pantau hasil scan selama presensi dibuka (hanya saat tab terlihat)
  const dibuka = data?.pertemuan.status_presensi === 'dibuka';
  const bisaKelolaQr = dibuka && data?.pertemuan.milik_saya !== false;
  useEffect(() => {
    if (!dibuka) return undefined;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), INTERVAL_PANTAU);
    return () => clearInterval(t);
  }, [dibuka, load]);

  const qrUrl = useQrDataUrl(bisaKelolaQr ? data.pertemuan.token_qr : null);
  // Hitung mundur masa berlaku; saat habis, muat ulang (server menutup sesi & mengisi alpha)
  const sisa = useSisaDetik(dibuka ? data.pertemuan.waktu_tutup_presensi : null, () => { setLayarPenuh(false); load(); });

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
    (d) => (Object.prototype.hasOwnProperty.call(draf, d.id_pendaftaran) ? draf[d.id_pendaftaran] : (d.status || 'alpha')),
    [draf],
  );
  const ringkasTampil = useMemo(() => {
    if (!data) return null;
    const r = { total: data.peserta.length, hadir: 0, izin: 0, sakit: 0, alpha: 0 };
    for (const d of data.peserta) r[statusTampil(d)] += 1;
    return r;
  }, [data, statusTampil]);

  const pesertaTersaring = useMemo(() => {
    if (!data) return [];
    const q = cari.trim().toLowerCase();
    return data.peserta.filter((d) => {
      if (filterStatus !== 'semua' && statusTampil(d) !== filterStatus) return false;
      if (!q) return true;
      return (
        d.nama_lengkap.toLowerCase().includes(q)
        || (d.nim || '').toLowerCase().includes(q)
      );
    });
  }, [data, cari, filterStatus, statusTampil]);

  const pesertaHalaman = useMemo(() => {
    const start = (page - 1) * pageSize;
    return pesertaTersaring.slice(start, start + pageSize);
  }, [pesertaTersaring, page, pageSize]);

  /** Ubah status (draf) untuk satu atau beberapa peserta; status null = belum tercatat. */
  const ubahStatus = (ids, status) => {
    const asal = new Map(data.peserta.map((d) => [d.id_pendaftaran, d.status]));
    setDraf((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        if (asal.get(id) === status) delete next[id];
        else next[id] = status;
      }
      return next;
    });
  };

  const centang = (id) => setTerpilih((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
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

  const unduhRekapPdf = async () => {
    if (!data) return;
    if (jumlahUbah > 0) {
      toast.info('Simpan perubahan kehadiran terlebih dahulu agar laporan PDF menampilkan data terbaru.');
      return;
    }
    setUnduhPdfBusy(true);
    try {
      const res = await api.get(`/presensi/pertemuan/${idPertemuan}/rekap-pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const slug = data.pertemuan.kelas.nama_kelas.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kelas';
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap-presensi-${slug}-pertemuan-${data.pertemuan.pertemuan_ke}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh laporan rekap presensi');
    } finally {
      setUnduhPdfBusy(false);
    }
  };

  const simpan = async () => {
    setBusy(true);
    try {
      const daftar = Object.entries(draf).map(([id, status]) => ({ id_pendaftaran: Number(id), status }));
      const res = await api.put(`/presensi/pertemuan/${idPertemuan}`, { daftar });
      setData(res.data.data);
      setDraf({});
      toast.success(res.data.message);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan kehadiran');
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
      const res = await api.post(`/presensi/pertemuan/${idPertemuan}/${jenis}`, body);
      setData(res.data.data);
      toast.success(res.data.message);
      if (jenis === 'buka') setLayarPenuh(true);
      if (jenis === 'tutup') setLayarPenuh(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memproses presensi');
      load();
    } finally {
      setBusy(false);
      setKonfirmasiTutup(false);
    }
  };

  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith('/dashboard/admin');
  const baseKelasUrl = isAdmin ? `/dashboard/admin/kelas/${idKelas}` : `/dashboard/dosen/kelas/${idKelas}`;
  const kembaliUrl = isAdmin ? `/dashboard/admin/kelas/${idKelas}/ruang?tab=presensi` : `/dashboard/dosen/kelas/${idKelas}?tab=presensi`;
  const kembaliLabel = isAdmin ? 'Kembali ke Ruang Kelas' : 'Kembali ke Ruang Kelas';

  const pindah = (id) => {
    if (jumlahUbah && !window.confirm('Ada perubahan kehadiran yang belum disimpan. Tetap pindah pertemuan?')) return;
    navigate(`${baseKelasUrl}/presensi/${id}`);
  };

  if (gagal && !data) {
    return (
      <>
        <PageHeader eyebrow={isAdmin ? 'Admin UPT / Kelas pelatihan / Presensi' : 'Dosen / Kelas saya / Presensi'} title="Presensi pertemuan" />
        <div className="table-message">
          <p>{gagal}</p>
          <Link to={kembaliUrl} className="btn btn-soft btn-sm">{kembaliLabel}</Link>
        </div>
      </>
    );
  }
  if (!data) return <p className="table-message">Memuat presensi...</p>;

  const p = data.pertemuan;
  const nav = data.navigasi;
  const waktu = STATUS_WAKTU[p.status];

  return (
    <>
      <Link to={kembaliUrl} className="back-link dash-back"><Icon name="arrowLeft" size={16} /> {kembaliLabel}</Link>
      <PageHeader
        eyebrow={`Presensi · Pertemuan ke-${p.pertemuan_ke}`}
        title={p.kelas.nama_kelas}
        subtitle={[
          `${p.hari}, ${formatTanggal(p.tanggal, { day: 'numeric', month: 'long', year: 'numeric' })}`,
          `${p.jam_mulai}–${p.jam_selesai}`,
          p.ruang && (/^ruang/i.test(p.ruang) ? p.ruang : `Ruang ${p.ruang}`),
          p.topik,
        ].filter(Boolean).join(' · ')}
        action={
          <div className="presensi-nav">
            <button type="button" className="btn btn-outline btn-sm" disabled={!nav.sebelumnya} onClick={() => pindah(nav.sebelumnya)} aria-label="Pertemuan sebelumnya">
              <Icon name="arrowLeft" size={15} />
            </button>
            <span>{nav.urutan} / {nav.jumlah}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={!nav.berikutnya} onClick={() => pindah(nav.berikutnya)} aria-label="Pertemuan berikutnya">
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        }
      />

      <div className="presensi-layout" style={isAdmin ? { gridTemplateColumns: '1fr' } : undefined}>
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{isAdmin ? 'Pantau daftar kehadiran' : 'Daftar kehadiran'}</h2>
              <p className="panel-sub">
                <span className={`badge ${waktu.badge}`}>{waktu.label}</span>{' '}
                {isAdmin ? (
                  <>
                    <span className="badge badge-muted">Pengajar: {p.pengajar || '—'}</span>{' '}
                    {p.status_presensi && (
                      <span className={`badge ${p.status_presensi === 'dibuka' ? 'badge-success' : 'badge-muted'}`}>
                        Sesi {p.status_presensi === 'dibuka' ? 'dibuka' : 'ditutup'}
                      </span>
                    )}{' '}
                  </>
                ) : p.milik_saya === false && (
                  <>
                    <span className="badge badge-muted">Lihat saja · {p.pengajar || 'Dosen lain'}</span>{' '}
                  </>
                )}
                {data.peserta.length} peserta terverifikasi
              </p>
            </div>
            {data.peserta.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={unduhRekapPdf} disabled={unduhPdfBusy || busy}>
                <Icon name="download" size={15} /> {unduhPdfBusy ? 'Menyiapkan PDF...' : 'Unduh Rekap (PDF)'}
              </button>
            )}
          </header>

          <Ringkasan r={ringkasTampil} />

          {data.peserta.length === 0 ? (
            <EmptyState icon="users" title="Belum ada peserta" text="Peserta muncul setelah pembayarannya diverifikasi admin." />
          ) : (
            <>
              <div className="presensi-filter-bar">
                <div className="input-wrap">
                  <Icon name="search" size={16} className="input-icon" />
                  <input
                    type="search"
                    className="input"
                    placeholder="Cari nama atau NIM peserta..."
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
                  <option value="semua">Semua status ({data.peserta.length})</option>
                  {PILIHAN.map((o) => (
                    <option key={o} value={o}>{STATUS_KEHADIRAN[o].label} ({ringkasTampil[o]})</option>
                  ))}
                </select>
              </div>
              {p.bisa_manual && terpilih.size > 0 && (
                <div className="bulk-bar presensi-massal">
                  <span><strong>{terpilih.size}</strong> peserta dipilih</span>
                  <div className="bulk-bar-actions">
                    <label className="sr-only" htmlFor="status-massal">Ubah kehadiran terpilih menjadi</label>
                    <select id="status-massal" className="input select-sm" value={statusMassal} onChange={(e) => setStatusMassal(e.target.value)} disabled={busy}>
                      {PILIHAN.map((o) => <option key={o} value={o}>Tandai {STATUS_KEHADIRAN[o].label}</option>)}
                    </select>
                    <button type="button" className="btn btn-primary btn-sm" onClick={terapkanMassal} disabled={busy}>Terapkan</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setTerpilih(new Set())} disabled={busy}>Batal pilih</button>
                  </div>
                </div>
              )}
              {pesertaTersaring.length === 0 ? (
                <EmptyState icon="search" title="Peserta tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter status kehadiran." />
              ) : (
                <>
                  <div className="table-wrap presensi-table-wrap">
                    <table className="table presensi-table">
                      <thead>
                        <tr>
                          {!isAdmin && (
                            <th className="col-pilih">
                              <input
                                type="checkbox"
                                aria-label="Pilih semua peserta di halaman ini"
                                checked={semuaHalamanTerpilih}
                                ref={(el) => { if (el) el.indeterminate = jumlahTerpilihHalaman > 0 && !semuaHalamanTerpilih; }}
                                onChange={centangSemua}
                                disabled={!p.bisa_manual || busy}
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
                          const berubah = Object.prototype.hasOwnProperty.call(draf, d.id_pendaftaran);
                          const dipilih = terpilih.has(d.id_pendaftaran);
                          return (
                            <tr key={d.id_pendaftaran} className={`${berubah ? 'is-berubah' : ''}${dipilih ? ' is-dipilih' : ''}`}>
                              {!isAdmin && (
                                <td className="col-pilih">
                                  <input
                                    type="checkbox"
                                    aria-label={`Pilih ${d.nama_lengkap}`}
                                    checked={dipilih}
                                    onChange={() => centang(d.id_pendaftaran)}
                                    disabled={!p.bisa_manual || busy}
                                  />
                                </td>
                              )}
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <AvatarPeserta nama={d.nama_lengkap} foto={d.foto_profil} />
                                  <div style={{ minWidth: 0 }}>
                                    <p className="cell-title">{d.nama_lengkap}</p>
                                    <p className="cell-sub">{d.nim || '—'}</p>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {isAdmin ? (
                                  <span className={`badge ${STATUS_KEHADIRAN[s]?.badge || 'badge-muted'}`}>
                                    {STATUS_KEHADIRAN[s]?.label || s}
                                  </span>
                                ) : (
                                  <select
                                    className={`input select-sm status-select is-${s}`}
                                    aria-label={`Kehadiran ${d.nama_lengkap}`}
                                    value={s}
                                    onChange={(e) => ubahStatus([d.id_pendaftaran], e.target.value)}
                                    disabled={!p.bisa_manual || busy}
                                  >
                                    {PILIHAN.map((o) => <option key={o} value={o}>{STATUS_KEHADIRAN[o].label}</option>)}
                                  </select>
                                )}
                              </td>
                              <td className="nowrap cell-sub col-tercatat">
                                {berubah ? 'Belum disimpan' : d.waktu ? `${waktuLengkap(d.waktu)}` : '—'}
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
              {p.bisa_manual && (
                <footer className="presensi-simpan">
                  <span>{jumlahUbah ? `${jumlahUbah} perubahan belum disimpan` : 'Belum ada perubahan'}</span>
                  <div className="action-group">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setDraf({})} disabled={busy || !jumlahUbah}>Batalkan</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={simpan} disabled={busy || !jumlahUbah}>
                      <Icon name="check" size={15} /> {busy ? 'Menyimpan...' : 'Simpan perubahan'}
                    </button>
                  </div>
                </footer>
              )}
            </>
          )}
        </section>

        {!isAdmin && (
          <PanelQr data={data} busy={busy} aksi={aksi} qrUrl={qrUrl} sisa={sisa} onLayarPenuh={() => setLayarPenuh(true)} />
        )}
      </div>

      {layarPenuh && dibuka && <LayarQr data={data} qrUrl={qrUrl} sisa={sisa} onClose={() => setLayarPenuh(false)} />}

      {konfirmasiTutup && (
        <Modal
          title="Akhiri masa berlaku QR?"
          subtitle={`${p.kelas.nama_kelas} · Pertemuan ke-${p.pertemuan_ke}`}
          size="sm"
          onClose={() => setKonfirmasiTutup(false)}
          busy={busy}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setKonfirmasiTutup(false)} disabled={busy}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={() => aksi('tutup')} disabled={busy}>
                {busy ? 'Mengakhiri...' : 'Akhiri sekarang'}
              </button>
            </>
          }
        >
          <p>
            QR saat ini akan langsung tidak berlaku. Peserta yang belum memindai tetap tercatat alpha.
            Anda tetap dapat mengubah kehadiran secara manual, atau membuka ulang QR dengan token baru selama masih di hari pertemuan.
          </p>
        </Modal>
      )}
    </>
  );
}

export default PresensiPertemuanPage;
