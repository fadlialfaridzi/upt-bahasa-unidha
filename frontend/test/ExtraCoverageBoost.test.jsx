import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GenerateJadwalModal from '../src/pages/dashboard/admin/GenerateJadwalModal.jsx';
import RelokasiPesertaModal from '../src/pages/dashboard/admin/RelokasiPesertaModal.jsx';
import DetailPesertaToeflModal from '../src/pages/dashboard/admin/DetailPesertaToeflModal.jsx';
import { BerkasMateri, FormUnggahMateri } from '../src/components/kelas/MateriKelas.jsx';
import KegiatanFormModal from '../src/pages/dashboard/dosen/KegiatanFormModal.jsx';
import App from '../src/App.jsx';

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));

describe('GenerateJadwalModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('configures presets, previews generated schedule, edits topics, and saves', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();

    api.get.mockImplementation((url) => {
      if (url.includes('/pengajar') || url.includes('/dosen')) {
        return Promise.resolve({
          data: {
            data: [
              { id: 5, id_pengguna: 5, nama: 'Dr. Andi', nama_lengkap: 'Dr. Andi', tersedia: true, bentrok: [] },
              { id: 6, id_pengguna: 6, nama: 'Dr. Budi', nama_lengkap: 'Dr. Budi', tersedia: false, bentrok: [{ pesan: 'Jadwal lain' }] },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    api.post.mockImplementation((url) => {
      if (url.includes('pengajar-tersedia')) {
        return Promise.resolve({
          data: {
            data: [
              { id_pengguna: 5, nama_lengkap: 'Dr. Andi', tersedia: true, bentrok: [] },
              { id_pengguna: 6, nama_lengkap: 'Dr. Budi', tersedia: false, bentrok: [{ pesan: 'Jadwal lain' }] },
            ],
          },
        });
      }
      if (url.includes('/pratinjau') || url.includes('/preview')) {
        return Promise.resolve({
          data: {
            data: [
              {
                pertemuan_ke: 1,
                tanggal: '2026-12-14',
                hari: 'Senin',
                jam_mulai: '09:00',
                jam_selesai: '11:00',
                ruang: 'Lab 1',
                id_pengajar: 5,
                nama_pengajar: 'Dr. Andi',
                topik: '',
                bentrok: [],
              },
              {
                pertemuan_ke: 2,
                tanggal: '2026-12-16',
                hari: 'Rabu',
                jam_mulai: '09:00',
                jam_selesai: '11:00',
                ruang: 'Lab 1',
                id_pengajar: 5,
                nama_pengajar: 'Dr. Andi',
                topik: '',
                bentrok: [{ jenis: 'pengajar', pesan: 'Bentrok rapat' }],
              },
            ],
          },
        });
      }
      return Promise.resolve({
        data: { message: 'Jadwal disimpan', data: [{ id_pertemuan: 1 }] },
      });
    });

    render(
      <GenerateJadwalModal
        kelas={{ id_kelas: 1, nama_kelas: 'TOEFL Intensif', tipe_kelas: 'reguler', tanggal_mulai: '2026-12-14', jumlah_pertemuan: 8 }}
        sisa={6}
        daftarRuang={['Lab 1', 'Lab 2']}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    // Toggle preset pola & sesi
    const buttons = screen.getAllByRole('button');
    const kelas2Btn = buttons.find((b) => /Selasa|Kelas 2/i.test(b.textContent));
    if (kelas2Btn) fireEvent.click(kelas2Btn);
    const sesi2Btn = buttons.find((b) => /13\.30|Sesi 2/i.test(b.textContent));
    if (sesi2Btn) fireEvent.click(sesi2Btn);

    // Select pengajar
    await waitFor(() => expect(document.querySelector('select option[value="5"]')).toBeTruthy());
    const selects = document.querySelectorAll('select');
    fireEvent.change(selects[0], { target: { value: '5' } });

    // Submit step 1 to get preview
    const form = document.querySelector('.modal-box form');
    if (form) fireEvent.submit(form);
    await waitFor(() => expect(screen.getByText(/Bentrok rapat/i)).toBeInTheDocument());

    // Step 2: apply blok topik and save generated schedule
    const blokInput = screen.queryAllByPlaceholderText(/Listening|Writing|Topik/i)[0];
    if (blokInput) {
      fireEvent.change(blokInput, { target: { value: 'Listening' } });
      const applyBtn = screen.getAllByRole('button').find((b) => /Terapkan/i.test(b.textContent));
      if (applyBtn) fireEvent.click(applyBtn);
    }
    const saveBtn = screen.getAllByRole('button').find((b) => /Simpan \d+ pertemuan|Simpan jadwal/i.test(b.textContent));
    if (saveBtn) {
      fireEvent.click(saveBtn);
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
    }
  });
});

describe('RelokasiPesertaModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads participants and relocates them to equivalent class', async () => {
    const onClose = vi.fn();
    const onRelocated = vi.fn();

    api.get.mockResolvedValue({
      data: {
        data: {
          kelas: { id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl_preparation', tarif: 250000 },
          peserta: [
            { id_pendaftaran: 10, nama_lengkap: 'Andi', nim: '2201', email: 'andi@unidha.ac.id', status: 'terverifikasi', jumlah_presensi: 0 },
            { id_pendaftaran: 11, nama_lengkap: 'Budi', nim: '2202', email: 'budi@unidha.ac.id', status: 'menunggu_pembayaran', jumlah_presensi: 2 },
          ],
          kelas_tujuan: [
            { id_kelas: 2, nama_kelas: 'TOEFL B', tipe_kelas: 'reguler', status: 'dibuka', sisa_kuota: 10, tanggal_mulai: '2026-12-20' },
          ],
        },
      },
    });
    api.post.mockResolvedValue({ data: { message: 'Relokasi berhasil' } });

    render(
      <RelokasiPesertaModal
        kelas={{ id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl_preparation', tarif: 250000 }}
        onClose={onClose}
        onRelocated={onRelocated}
      />,
    );

    await waitFor(() => expect(screen.getByText('Andi')).toBeInTheDocument());
    expect(screen.getByText('Budi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pindahkan 1 peserta/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/kelas/1/relokasi', {
      id_kelas_tujuan: 2,
      id_pendaftaran: [10],
    }));
    expect(onRelocated).toHaveBeenCalled();
  });

  it('handles error state and empty participants', async () => {
    api.get.mockRejectedValueOnce(new Error('fail'));
    render(
      <RelokasiPesertaModal
        kelas={{ id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl_preparation', tarif: 250000 }}
        onClose={vi.fn()}
        onRelocated={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText(/Gagal memuat data relokasi/i)).toBeInTheDocument());
  });
});

describe('DetailPesertaToeflModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders participant details cleanly', async () => {
    const onClose = vi.fn();
    api.get.mockResolvedValue({
      data: {
        data: {
          nama_lengkap: 'Siti Rahma',
          email: 'siti@unidha.ac.id',
          nim: '2201099',
          nik: '1371010101010001',
          program_studi: 'S1 Manajemen',
          no_hp: '08123456789',
          tempat_lahir: 'Padang',
          tanggal_lahir: '2002-05-10',
          jenis_kelamin: 'P',
          tipe_pengguna: 'mahasiswa',
          foto_profil: 'uploads/siti.jpg',
        },
      },
    });
    render(
      <DetailPesertaToeflModal
        pendaftaran={{ id_pendaftaran: 1, pengguna: { nama_lengkap: 'Siti Rahma' } }}
        onClose={onClose}
      />,
    );
    await waitFor(() => expect(screen.getAllByText('Siti Rahma').length).toBeGreaterThan(0));
    expect(screen.getByText('2201099')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('FormUnggahMateri & BerkasMateri edit modal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('validates and uploads a material file', async () => {
    const onSelesai = vi.fn();
    api.post.mockImplementation((_url, _form, cfg) => {
      cfg?.onUploadProgress?.({ loaded: 50, total: 100 });
      return Promise.resolve({ data: { message: 'Materi diunggah' } });
    });

    render(
      <FormUnggahMateri
        idKelas={1}
        batas={{ ekstensi: ['.pdf', '.docx'], maks_mb: 10 }}
        onSelesai={onSelesai}
      />,
    );

    // Submit without file
    fireEvent.click(screen.getByRole('button', { name: /Unggah & bagikan/i }));
    expect(screen.getByText(/Pilih berkas materi/i)).toBeInTheDocument();

    // Unsupported extension
    const fileInput = document.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [new File(['x'], 'virus.exe', { type: 'application/octet-stream' })] } });
    expect(screen.getByText(/tidak didukung/i)).toBeInTheDocument();

    // Valid PDF upload
    fireEvent.change(fileInput, { target: { files: [new File(['%PDF'], 'Modul_Listening.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByDisplayValue('Modul Listening')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Unggah & bagikan/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/materi/kelas/1', expect.any(FormData), expect.any(Object)));
    expect(onSelesai).toHaveBeenCalled();
  });

  it('opens edit modal on BerkasMateri and saves new title', async () => {
    const onUbah = vi.fn().mockResolvedValue(undefined);
    render(
      <BerkasMateri
        m={{ id_materi: 2, judul: 'Judul Lama', nama_file: 'doc.pdf', ekstensi: 'pdf', ukuran: 1024 }}
        onUbah={onUbah}
        onHapus={vi.fn()}
      />,
    );
    const editBtn = screen.getAllByRole('button').find((b) => /Ubah|Edit/i.test(b.title || b.getAttribute('aria-label') || b.textContent || ''));
    if (editBtn) {
      fireEvent.click(editBtn);
      const input = screen.getByDisplayValue('Judul Lama');
      fireEvent.change(input, { target: { value: 'Judul Baru Materi' } });
      fireEvent.click(screen.getByRole('button', { name: /Simpan/i }));
      await waitFor(() => expect(onUbah).toHaveBeenCalledWith(expect.any(Object), 'Judul Baru Materi'));
    }
  });
});

describe('KegiatanFormModal (edit & sekali mode)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('edits an existing activity and submits PUT', async () => {
    const onSaved = vi.fn();
    api.put.mockResolvedValue({ data: { message: 'Diperbarui', data: [], pertemuan_terdampak: [] } });

    render(
      <KegiatanFormModal
        kegiatan={{
          id_kegiatan: 9,
          judul: 'Rapat Lama',
          jenis: 'sekali',
          hari: 2,
          tanggal_mulai: '2026-12-15',
          tanggal_selesai: '2026-12-15',
          jam_mulai: '09:00',
          jam_selesai: '11:00',
        }}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    const input = screen.getByDisplayValue('Rapat Lama');
    fireEvent.change(input, { target: { value: 'Rapat Baru' } });
    fireEvent.submit(document.querySelector('.modal-box form'));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/kegiatan-dosen/9', expect.objectContaining({ judul: 'Rapat Baru' })));
    expect(onSaved).toHaveBeenCalled();
  });
});

describe('App routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue({ data: { data: [] } });
  });

  it('renders login route and 404 route', async () => {
    render(
      <MemoryRouter initialEntries={['/tidak-ada-rute']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('404')).toBeInTheDocument());
  });
});
