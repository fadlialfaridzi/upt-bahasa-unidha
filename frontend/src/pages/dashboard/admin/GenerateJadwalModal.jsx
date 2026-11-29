import { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Modal from '../../../components/ui/Modal.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import {
  ATURAN_TIPE_KELAS,
  HARI,
  JENIS_BENTROK,
  PRESET_POLA_HARI,
  PRESET_SESI,
  formatTanggal,
  toDateInput,
  todayInput,
} from '../../../config/pelatihan.js';
import PengajarSelect from './PengajarSelect.jsx';

const HARI_NAMA_LENGKAP = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: 'Jumat',
  6: 'Sabtu',
  0: 'Minggu',
};

/** Hitung daftar tanggal (YYYY-MM-DD) dari pola mingguan, lalu kelompokkan per hari (0..6). */
function hitungTanggalPerHari(tanggalMulai, hariDipilih, jumlah) {
  const hasil = new Map();
  if (!tanggalMulai || !hariDipilih.length || !jumlah) return hasil;
  const mulaiMs = Date.parse(`${tanggalMulai}T00:00:00Z`);
  if (Number.isNaN(mulaiMs)) return hasil;
  let total = 0;
  for (let i = 0; i < 730 && total < jumlah; i++) {
    const d = new Date(mulaiMs + i * 86400000);
    const dow = d.getUTCDay();
    if (hariDipilih.includes(dow)) {
      const iso = d.toISOString().slice(0, 10);
      if (!hasil.has(dow)) hasil.set(dow, []);
      hasil.get(dow).push(iso);
      total += 1;
    }
  }
  return hasil;
}

// Dua langkah: (1) atur pola jadwal & pengajar -> (2) pratinjau conflict checker -> simpan.
function GenerateJadwalModal({ kelas, sisa, daftarRuang = [], onClose, onSaved }) {
  // Preset default sesuai aturan UPT Bahasa:
  // Kelas 1 = Senin, Rabu, Jumat (1, 3, 5); Sesi 1 = 09.00 - 11.00
  const [presetPola, setPresetPola] = useState('kelas_1'); // 'kelas_1' | 'kelas_2' | 'custom'
  const [presetSesi, setPresetSesi] = useState('sesi_1'); // 'sesi_1' | 'sesi_2' | 'custom'
  const [modePengajar, setModePengajar] = useState('tunggal'); // 'tunggal' | 'per_hari'

  const [form, setForm] = useState({
    tanggal_mulai: toDateInput(kelas.tanggal_mulai) || todayInput(),
    hari: [1, 3, 5],
    jam_mulai: '09:00',
    jam_selesai: '11:00',
    ruang: '',
    id_pengajar: '',
    jumlah: sisa,
  });
  const [namaPengajar, setNamaPengajar] = useState('');
  const [pengajarPerHari, setPengajarPerHari] = useState({}); // { [dow]: idString }
  const [namaPerHari, setNamaPerHari] = useState({}); // { [dow]: namaString }

  // Pola lengkap -> cek ketersediaan pengajar untuk SEMUA tanggal yang akan dihasilkan
  const jumlahValid = Number.isInteger(Number(form.jumlah)) && Number(form.jumlah) >= 1 && Number(form.jumlah) <= sisa;
  const waktuPola =
    form.tanggal_mulai && form.hari.length && jumlahValid && form.jam_mulai && form.jam_selesai && form.jam_mulai < form.jam_selesai
      ? {
          tanggal_mulai: form.tanggal_mulai,
          hari: [...form.hari].sort((a, b) => a - b),
          jumlah: Number(form.jumlah),
          jam_mulai: form.jam_mulai,
          jam_selesai: form.jam_selesai,
        }
      : null;

  const slotPerHari = useMemo(() => {
    if (!waktuPola) return new Map();
    const tglMap = hitungTanggalPerHari(waktuPola.tanggal_mulai, waktuPola.hari, waktuPola.jumlah);
    const out = new Map();
    for (const [dow, dates] of tglMap.entries()) {
      out.set(dow, {
        slots: dates.map((tanggal) => ({
          tanggal,
          jam_mulai: waktuPola.jam_mulai,
          jam_selesai: waktuPola.jam_selesai,
        })),
      });
    }
    return out;
  }, [waktuPola]);
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(null); // null = langkah 1
  const [dipilih, setDipilih] = useState([]); // index baris preview yang akan disimpan
  const [topikPerBaris, setTopikPerBaris] = useState({}); // { [index]: string }
  const [blokDari, setBlokDari] = useState(1);
  const [blokSampai, setBlokSampai] = useState(10);
  const [blokTopik, setBlokTopik] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (name) => (e) => {
    const val = e.target.value;
    setForm((f) => ({ ...f, [name]: val }));
    setErrors((er) => ({ ...er, [name]: undefined }));

    if (name === 'jam_mulai' || name === 'jam_selesai') {
      const jMulai = name === 'jam_mulai' ? val : form.jam_mulai;
      const jSelesai = name === 'jam_selesai' ? val : form.jam_selesai;
      if (jMulai === '09:00' && jSelesai === '11:00') setPresetSesi('sesi_1');
      else if (jMulai === '13:30' && jSelesai === '15:30') setPresetSesi('sesi_2');
      else setPresetSesi('custom');
    }
  };

  // Handler preset pola hari
  const pilihPresetPola = (polaId) => {
    setPresetPola(polaId);
    const target = PRESET_POLA_HARI.find((p) => p.id === polaId);
    if (target) {
      setForm((f) => ({ ...f, hari: [...target.hari] }));
      setErrors((er) => ({ ...er, hari: undefined }));
    }
  };

  // Handler preset sesi jam
  const pilihPresetSesi = (sesiId) => {
    setPresetSesi(sesiId);
    const target = PRESET_SESI.find((s) => s.id === sesiId);
    if (target) {
      setForm((f) => ({ ...f, jam_mulai: target.jam_mulai, jam_selesai: target.jam_selesai }));
      setErrors((er) => ({ ...er, jam: undefined }));
    }
  };

  // Reguler: 2–3 hari per minggu; intensif: bebas
  const aturan = ATURAN_TIPE_KELAS[kelas.tipe_kelas] ?? ATURAN_TIPE_KELAS.intensif;
  const maksHari = aturan.maxPertemuanPerMinggu ?? 7;

  const toggleHari = (h) => {
    setForm((f) => {
      let baru = f.hari.includes(h) ? f.hari.filter((x) => x !== h) : f.hari.length >= maksHari ? f.hari : [...f.hari, h];
      baru.sort((a, b) => a - b);
      const str = baru.join(',');
      if (str === '1,3,5') setPresetPola('kelas_1');
      else if (str === '2,4,6') setPresetPola('kelas_2');
      else setPresetPola('custom');
      return { ...f, hari: baru };
    });
    setErrors((er) => ({ ...er, hari: undefined }));
  };

  const validate = () => {
    const e = {};
    if (!form.tanggal_mulai) e.tanggal_mulai = 'Wajib diisi';
    if (form.hari.length < aturan.minHariPerMinggu) {
      e.hari = aturan.maxPertemuanPerMinggu
        ? `Kelas reguler: pilih ${aturan.minHariPerMinggu} atau ${aturan.maxPertemuanPerMinggu} hari per minggu`
        : 'Pilih minimal satu hari';
    }
    if (!form.jam_mulai || !form.jam_selesai || form.jam_mulai >= form.jam_selesai) e.jam = 'Jam mulai harus sebelum jam selesai';
    if (modePengajar === 'tunggal') {
      if (!form.id_pengajar) e.id_pengajar = 'Pilih dosen pengajar';
    } else {
      for (const h of form.hari) {
        if (!pengajarPerHari[String(h)]) {
          e[`hari_${h}`] = `Pilih pengajar untuk hari ${HARI_NAMA_LENGKAP[h]}`;
        }
      }
    }
    const n = Number(form.jumlah);
    if (!Number.isInteger(n) || n < 1 || n > sisa) e.jumlah = `1–${sisa}`;
    return e;
  };

  const handlePreview = async (e) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const payload = {
        ...form,
        jumlah: Number(form.jumlah),
      };
      if (modePengajar === 'per_hari') {
        delete payload.id_pengajar;
        const map = {};
        for (const h of form.hari) {
          map[String(h)] = Number(pengajarPerHari[String(h)]);
        }
        payload.pengajar_per_hari = map;
      } else {
        payload.id_pengajar = Number(form.id_pengajar);
      }

      const res = await api.post(`/kelas/${kelas.id_kelas}/pertemuan/preview`, payload);
      const rows = res.data.data;
      setPreview(rows);
      setDipilih(rows.map((r, i) => (r.bentrok.length ? null : i)).filter((i) => i !== null));
      setTopikPerBaris({});
      setBlokDari(1);
      setBlokSampai(Math.min(10, rows.length));
      setBlokTopik('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuat pratinjau');
    } finally {
      setBusy(false);
    }
  };

  const terapkanBlokTopik = () => {
    if (!preview?.length) return;
    const dari = Math.max(1, Math.min(preview.length, Number(blokDari) || 1));
    const sampai = Math.max(dari, Math.min(preview.length, Number(blokSampai) || dari));
    const teks = blokTopik.trim();
    if (!teks) {
      toast.warning('Isi nama topik terlebih dahulu (mis. Writing, Listening, Reading)');
      return;
    }
    setTopikPerBaris((prev) => {
      const next = { ...prev };
      for (let idx = dari - 1; idx < sampai; idx++) {
        next[idx] = teks;
      }
      return next;
    });
    if (sampai < preview.length) {
      setBlokDari(sampai + 1);
      setBlokSampai(preview.length);
    }
    setBlokTopik('');
  };

  const ringkasNamaPengajar = useMemo(() => {
    if (modePengajar === 'tunggal') return namaPengajar || '—';
    const unik = [...new Set(form.hari.map((h) => namaPerHari[String(h)]).filter(Boolean))];
    return unik.length ? unik.join(', ') : '—';
  }, [modePengajar, namaPengajar, form.hari, namaPerHari]);

  const jumlahBentrok = useMemo(() => (preview ?? []).filter((r) => r.bentrok.length).length, [preview]);
  const adaBentrokDipilih = dipilih.some((i) => preview?.[i]?.bentrok.length);
  const toggleBaris = (i) => setDipilih((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i].sort((a, b) => a - b)));

  const handleSave = async () => {
    if (!dipilih.length || adaBentrokDipilih) {
      toast.error('Hanya pertemuan yang bebas bentrok yang dapat disimpan');
      return;
    }
    setBusy(true);
    try {
      const items = dipilih.map((i) => {
        const { bentrok, hari, nama_pengajar, ...row } = preview[i];
        const topikIsian = (topikPerBaris[i] ?? '').trim();
        return { ...row, topik: topikIsian || null };
      });
      const res = await api.post(`/kelas/${kelas.id_kelas}/pertemuan`, { items });
      toast.success(res.data.message);
      onSaved(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan jadwal');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Penyusunan Jadwal & Plotting Pengajar"
      subtitle={`${kelas.nama_kelas} · target ${sisa} pertemuan`}
      onClose={onClose}
      busy={busy}
      size="lg"
      footer={
        preview ? (
          <>
            <button type="button" className="btn btn-outline" onClick={() => setPreview(null)} disabled={busy}>
              <Icon name="arrowLeft" size={16} /> Ubah pengaturan
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={busy || !dipilih.length || adaBentrokDipilih}
            >
              {busy ? 'Menyimpan...' : `Simpan ${dipilih.length} pertemuan`}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>Batal</button>
            <button type="submit" form="generate-form" className="btn btn-primary" disabled={busy}>
              {busy ? 'Memeriksa ketersediaan...' : 'Lihat Pratinjau Jadwal'} {!busy && <Icon name="arrowRight" size={16} />}
            </button>
          </>
        )
      }
    >
      <div className="modal-steps" aria-label="Tahapan pembuatan jadwal">
        <span className={`modal-step ${!preview ? 'is-active' : 'is-done'}`}>
          <i>1</i> Atur pola &amp; pengajar
        </span>
        <span className="modal-step-sep" aria-hidden="true" />
        <span className={`modal-step ${preview ? 'is-active' : ''}`}>
          <i>2</i> Pratinjau &amp; cek bentrok
        </span>
      </div>

      {!preview ? (
        <form id="generate-form" className="form-grid" onSubmit={handlePreview} noValidate>
          {/* Preset Pola Hari */}
          <div className="field field-full">
            <span className="field-label">Pola Hari Pelatihan</span>
            <div className="preset-group" role="group" aria-label="Pilihan Pola Hari">
              {PRESET_POLA_HARI.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`preset-btn ${presetPola === p.id ? 'active' : ''}`}
                  onClick={() => pilihPresetPola(p.id)}
                >
                  <Icon name="calendar" size={15} /> {p.label}
                </button>
              ))}
              <button
                type="button"
                className={`preset-btn ${presetPola === 'custom' ? 'active' : ''}`}
                onClick={() => setPresetPola('custom')}
              >
                Kustom (Pilih Hari Manual)
              </button>
            </div>

            {/* Day chip picker */}
            <div className="day-picker" role="group" aria-label="Hari pertemuan" style={{ marginTop: '8px' }}>
              {HARI.map((h) => {
                const aktif = form.hari.includes(h.value);
                return (
                  <button
                    key={h.value}
                    type="button"
                    className={`day-chip ${aktif ? 'active' : ''}`}
                    aria-pressed={aktif}
                    disabled={!aktif && form.hari.length >= maksHari}
                    onClick={() => toggleHari(h.value)}
                  >
                    {h.label}
                  </button>
                );
              })}
            </div>
            {errors.hari ? <span className="field-error">{errors.hari}</span> : <span className="field-hint">{aturan.keterangan}</span>}
          </div>

          {/* Preset Sesi Jam */}
          <div className="field field-full">
            <span className="field-label">Pilihan Sesi Pelatihan</span>
            <div className="preset-group" role="group" aria-label="Pilihan Sesi">
              {PRESET_SESI.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`preset-btn ${presetSesi === s.id ? 'active' : ''}`}
                  onClick={() => pilihPresetSesi(s.id)}
                >
                  <Icon name="clock" size={15} /> {s.label}
                </button>
              ))}
              <button
                type="button"
                className={`preset-btn ${presetSesi === 'custom' ? 'active' : ''}`}
                onClick={() => setPresetSesi('custom')}
              >
                Kustom (Jam Manual)
              </button>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Mulai dari tanggal</span>
            <input className="input input-plain" type="date" value={form.tanggal_mulai} onChange={set('tanggal_mulai')} />
            {errors.tanggal_mulai && <span className="field-error">{errors.tanggal_mulai}</span>}
          </div>
          <div className="field">
            <span className="field-label">Jam mulai</span>
            <input className="input input-plain" type="time" value={form.jam_mulai} onChange={set('jam_mulai')} />
          </div>
          <div className="field">
            <span className="field-label">Jam selesai</span>
            <input className="input input-plain" type="time" value={form.jam_selesai} onChange={set('jam_selesai')} />
            {errors.jam && <span className="field-error">{errors.jam}</span>}
          </div>

          {/* Dosen Pengajar */}
          <div className="field field-full" style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', border: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
              <span className="field-label" style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--brand-800)', margin: 0 }}>
                Dosen Pengajar
              </span>
              {form.hari.length > 1 && (
                <div className="segmented" role="radiogroup" aria-label="Mode pemilihan pengajar">
                  <label className={modePengajar === 'tunggal' ? 'active' : ''}>
                    <input
                      type="radio"
                      name="mode_pengajar"
                      checked={modePengajar === 'tunggal'}
                      onChange={() => { setModePengajar('tunggal'); setErrors({}); }}
                    />
                    1 Dosen (Semua Hari)
                  </label>
                  <label className={modePengajar === 'per_hari' ? 'active' : ''}>
                    <input
                      type="radio"
                      name="mode_pengajar"
                      checked={modePengajar === 'per_hari'}
                      onChange={() => { setModePengajar('per_hari'); setErrors({}); }}
                    />
                    Per Hari (Team Teaching)
                  </label>
                </div>
              )}
            </div>

            {modePengajar === 'tunggal' ? (
              <>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: '8px' }}>
                  Sistem mencari 1 dosen yang tersedia untuk seluruh {form.jumlah || sisa} pertemuan. Jika tidak ada yang bisa di semua hari, gunakan mode <strong>Per Hari</strong>.
                </p>
                <PengajarSelect
                  idKelas={kelas.id_kelas}
                  waktu={waktuPola}
                  value={form.id_pengajar}
                  onChange={(v, nama) => {
                    setForm((f) => ({ ...f, id_pengajar: v }));
                    setNamaPengajar(nama ?? '');
                    setErrors((er) => ({ ...er, id_pengajar: undefined }));
                  }}
                  error={errors.id_pengajar}
                  autoPilihTunggal
                  emptyAction={
                    form.hari.length > 1 ? (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => { setModePengajar('per_hari'); setErrors({}); }}
                      >
                        <Icon name="users" size={15} /> Atur pengajar per hari (Team Teaching)
                      </button>
                    ) : null
                  }
                />
              </>
            ) : (
              <>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: '10px' }}>
                  Pilih pengajar masing-masing hari (mis. Senin &amp; Rabu oleh Dosen A, Jumat oleh Dosen B). Setiap hari otomatis dicek ketersediaannya secara terpisah.
                </p>
                <div style={{ display: 'grid', gap: 12 }}>
                  {HARI.filter((h) => form.hari.includes(h.value)).map((h) => {
                    const slotHari = slotPerHari.get(h.value) ?? null;
                    const jmlTgl = slotHari?.slots?.length ?? 0;
                    return (
                      <div key={h.value} style={{ background: '#fff', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <strong style={{ fontSize: '0.86rem', color: 'var(--brand-900)' }}>
                            Hari {HARI_NAMA_LENGKAP[h.value]}
                          </strong>
                          <span className="cell-sub">{jmlTgl} pertemuan</span>
                        </div>
                        <PengajarSelect
                          idKelas={kelas.id_kelas}
                          waktu={slotHari}
                          value={pengajarPerHari[String(h.value)] ?? ''}
                          onChange={(v, nama) => {
                            setPengajarPerHari((prev) => ({ ...prev, [String(h.value)]: v }));
                            setNamaPerHari((prev) => ({ ...prev, [String(h.value)]: nama ?? '' }));
                            setErrors((er) => ({ ...er, [`hari_${h.value}`]: undefined }));
                          }}
                          error={errors[`hari_${h.value}`]}
                          autoPilihTunggal
                        />
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="field">
            <span className="field-label">Jumlah pertemuan</span>
            <input className="input input-plain" type="number" min="1" max={sisa} value={form.jumlah} onChange={set('jumlah')} />
            {errors.jumlah ? <span className="field-error">{errors.jumlah}</span> : <span className="field-hint">Maksimal {sisa} pertemuan</span>}
          </div>

          <div className="field">
            <span className="field-label">Ruang kelas</span>
            <input
              className="input input-plain"
              list="daftar-ruang-upt"
              value={form.ruang}
              onChange={set('ruang')}
              placeholder="Contoh: Lab Bahasa 1 (opsional)"
              maxLength={50}
            />
            {daftarRuang.length > 0 && (
              <datalist id="daftar-ruang-upt">
                {daftarRuang.map((r) => <option key={r} value={r} />)}
              </datalist>
            )}
          </div>
        </form>
      ) : (
        <>
          <div className={`alert ${jumlahBentrok ? (dipilih.length ? 'alert-warning' : 'alert-danger') : 'alert-success'}`} role="status">
            <Icon name={jumlahBentrok ? 'alert' : 'checkCircle'} size={18} />
            <div>
              {jumlahBentrok ? (
                <>
                  <strong>{jumlahBentrok} jadwal bentrok dilewati otomatis</strong>
                  <p style={{ marginTop: '4px' }}>
                    {dipilih.length > 0
                      ? `${dipilih.length} pertemuan yang bebas bentrok tetap bisa disimpan sekarang, lalu sisa ${jumlahBentrok} pertemuan dapat dijadwalkan manual dengan pengajar/waktu lain — atau klik "Ubah pengaturan".`
                      : 'Seluruh tanggal bentrok. Silakan klik "Ubah pengaturan" untuk memilih dosen pengajar, ruang, atau waktu lain.'}
                  </p>
                </>
              ) : (
                <>
                  <strong>Bebas Bentrok!</strong> {preview.length} pertemuan siap disimpan dengan pengajar: <strong>{ringkasNamaPengajar}</strong>.
                </>
              )}
              <p className="alert-meta" style={{ marginTop: '6px' }}>
                Waktu: {form.jam_mulai}–{form.jam_selesai} · Ruang: {form.ruang || 'Belum ditentukan'} · Pengajar: {ringkasNamaPengajar}
              </p>
            </div>
          </div>
          {/* Isi Cepat Topik per Rentang Pertemuan */}
          <div className="topik-blok-bar">
            <div className="topik-blok-head">
              <strong>Atur topik per rentang pertemuan (opsional)</strong>
              <span>Contoh: pertemuan 1–10 Writing, 11–20 Listening, atau edit langsung di tiap baris</span>
            </div>
            <div className="topik-blok-controls">
              <label className="topik-blok-num">
                <span>Dari</span>
                <input
                  type="number"
                  className="input input-plain"
                  min={1}
                  max={preview.length}
                  value={blokDari}
                  onChange={(e) => setBlokDari(e.target.value)}
                />
              </label>
              <label className="topik-blok-num">
                <span>s.d.</span>
                <input
                  type="number"
                  className="input input-plain"
                  min={1}
                  max={preview.length}
                  value={blokSampai}
                  onChange={(e) => setBlokSampai(e.target.value)}
                />
              </label>
              <input
                type="text"
                className="input input-plain topik-blok-input"
                list="saran-topik-pelatihan"
                placeholder="Topik, mis. Writing / Listening / Reading..."
                maxLength={150}
                value={blokTopik}
                onChange={(e) => setBlokTopik(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    terapkanBlokTopik();
                  }
                }}
              />
              <datalist id="saran-topik-pelatihan">
                <option value="Pre-test" />
                <option value="Listening" />
                <option value="Structure & Written Expression" />
                <option value="Reading" />
                <option value="Writing" />
                <option value="Speaking" />
                <option value="Conversation" />
                <option value="Simulasi TOEFL" />
                <option value="Post-test" />
              </datalist>
              <button type="button" className="btn btn-soft btn-sm" onClick={terapkanBlokTopik} disabled={busy}>
                Terapkan
              </button>
            </div>
          </div>

          <ul className="preview-list">
            {preview.map((r, i) => (
              <li key={r.tanggal} className={r.bentrok.length ? 'is-bentrok' : ''}>
                <div className="preview-row-main">
                  <label>
                    <input
                      type="checkbox"
                      checked={dipilih.includes(i)}
                      disabled={r.bentrok.length > 0}
                      onChange={() => toggleBaris(i)}
                    />
                    <span className="ke-badge">{i + 1}</span>
                    <span className="preview-date">
                      <strong>{r.hari}, {formatTanggal(r.tanggal)}</strong>
                      <small>{r.jam_mulai}–{r.jam_selesai}{r.nama_pengajar ? ` · ${r.nama_pengajar}` : ''}</small>
                    </span>
                  </label>
                  <input
                    type="text"
                    className="input input-plain preview-topik-input"
                    list="saran-topik-pelatihan"
                    placeholder="Topik (opsional)"
                    maxLength={150}
                    value={topikPerBaris[i] ?? ''}
                    disabled={r.bentrok.length > 0 || busy}
                    onChange={(e) => setTopikPerBaris((prev) => ({ ...prev, [i]: e.target.value }))}
                    aria-label={`Topik pertemuan ke-${i + 1}`}
                  />
                </div>
                {r.bentrok.length > 0 && (
                  <ul className="preview-bentrok">
                    {r.bentrok.map((b, j) => (
                      <li key={j}><span className="badge badge-danger">{JENIS_BENTROK[b.jenis]}</span> {b.pesan}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

export default GenerateJadwalModal;
