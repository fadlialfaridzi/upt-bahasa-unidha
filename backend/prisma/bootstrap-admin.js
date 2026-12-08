import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ROLES = [
  { id_role: 1, nama_role: 'peserta', keterangan: 'Mahasiswa atau peserta umum' },
  { id_role: 3, nama_role: 'pengajar', keterangan: 'Dosen dan pengelola job order penerjemahan' },
  { id_role: 4, nama_role: 'staf_upt', keterangan: 'Admin UPT' },
  { id_role: 6, nama_role: 'super_admin', keterangan: 'Pengelola akun dan pemeliharaan sistem' },
];

function getAdminInput() {
  const namaLengkap = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!namaLengkap || !email || !password) {
    throw new Error('BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, dan BOOTSTRAP_ADMIN_PASSWORD wajib diisi.');
  }
  if (namaLengkap.length > 100) {
    throw new Error('Nama Super Admin maksimal 100 karakter.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 100) {
    throw new Error('Format email Super Admin tidak valid.');
  }
  if (password.length < 14 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password harus minimal 14 karakter dan maksimal 72 byte.');
  }

  return { namaLengkap, email, password };
}

async function ensureRoles(tx) {
  for (const role of ROLES) {
    const [existingById, existingByName] = await Promise.all([
      tx.role.findUnique({ where: { id_role: role.id_role } }),
      tx.role.findUnique({ where: { nama_role: role.nama_role } }),
    ]);

    if (
      (existingById && existingById.nama_role !== role.nama_role) ||
      (existingByName && existingByName.id_role !== role.id_role)
    ) {
      throw new Error(`Role ${role.nama_role} bentrok dengan data role yang sudah ada.`);
    }

    if (!existingById && !existingByName) {
      await tx.role.create({ data: role });
    }
  }

  await tx.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"role"', 'id_role'),
      (SELECT MAX("id_role") FROM "role")
    )
  `;
}

async function main() {
  const { namaLengkap, email, password } = getAdminInput();
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.$transaction(async (tx) => {
    const existingSuperAdmin = await tx.pengguna.findFirst({
      where: { role: { nama_role: 'super_admin' } },
      select: { id_pengguna: true },
    });
    if (existingSuperAdmin) {
      throw new Error('Super Admin sudah ada. Bootstrap dihentikan tanpa mengubah akun.');
    }

    const existingEmail = await tx.pengguna.findUnique({ where: { email } });
    if (existingEmail) {
      throw new Error('Email sudah terdaftar. Bootstrap dihentikan tanpa mengubah akun.');
    }

    await ensureRoles(tx);
    const superAdminRole = await tx.role.findUniqueOrThrow({
      where: { nama_role: 'super_admin' },
    });

    await tx.pengguna.create({
      data: {
        id_role: superAdminRole.id_role,
        nama_lengkap: namaLengkap,
        email,
        password_hash: passwordHash,
        tipe_pengguna: 'internal',
        status_aktif: true,
      },
    });
  });

  console.log(`Super Admin berhasil dibuat: ${email}`);
}

main()
  .catch((error) => {
    console.error(`Bootstrap gagal: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
