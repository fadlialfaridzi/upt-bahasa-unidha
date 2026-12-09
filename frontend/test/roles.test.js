import { describe, expect, it } from 'vitest';
import {
  ROLE_LABELS,
  DASHBOARDS,
  dashboardKeyFor,
  dashboardPathFor,
} from '../src/config/roles.js';

describe('roles config', () => {
  // ─── ROLE_LABELS ─────────────────────────────────────────────────────────
  describe('ROLE_LABELS', () => {
    it('memiliki label untuk setiap role yang dikenal', () => {
      expect(ROLE_LABELS.super_admin).toBe('Super Admin');
      expect(ROLE_LABELS.staf_upt).toBe('Admin UPT');
      expect(ROLE_LABELS.pengajar).toBe('Dosen');
      expect(ROLE_LABELS.peserta).toBe('Mahasiswa');
    });
  });

  // ─── DASHBOARDS ───────────────────────────────────────────────────────────
  describe('DASHBOARDS', () => {
    it('setiap dashboard memiliki path dan menu yang valid', () => {
      for (const [key, dash] of Object.entries(DASHBOARDS)) {
        expect(dash.path, `${key}.path`).toMatch(/^\/dashboard\//);
        expect(Array.isArray(dash.menu), `${key}.menu`).toBe(true);
        expect(dash.menu.length, `${key}.menu non-empty`).toBeGreaterThan(0);
      }
    });

    it('semua empat dashboard key hadir (superadmin, admin, dosen, mahasiswa)', () => {
      expect(Object.keys(DASHBOARDS)).toContain('superadmin');
      expect(Object.keys(DASHBOARDS)).toContain('admin');
      expect(Object.keys(DASHBOARDS)).toContain('dosen');
      expect(Object.keys(DASHBOARDS)).toContain('mahasiswa');
    });

    it('menu item dengan children memiliki key dan array children yang valid', () => {
      for (const [dashKey, dash] of Object.entries(DASHBOARDS)) {
        for (const item of dash.menu) {
          if (item.children !== undefined) {
            expect(typeof item.key, `${dashKey} menu dropdown key`).toBe('string');
            expect(Array.isArray(item.children), `${dashKey} children`).toBe(true);
            for (const child of item.children) {
              expect(child.path, `${dashKey} child path`).toMatch(/^\/dashboard\//);
            }
          }
        }
      }
    });

    it('menu item tanpa children memiliki path string', () => {
      for (const [dashKey, dash] of Object.entries(DASHBOARDS)) {
        for (const item of dash.menu) {
          if (!item.children) {
            expect(typeof item.path, `${dashKey}.${item.label} path`).toBe('string');
          }
        }
      }
    });
  });

  // ─── dashboardKeyFor ──────────────────────────────────────────────────────
  describe('dashboardKeyFor', () => {
    it('memetakan setiap role ke dashboard key yang benar', () => {
      expect(dashboardKeyFor('super_admin')).toBe('superadmin');
      expect(dashboardKeyFor('staf_upt')).toBe('admin');
      expect(dashboardKeyFor('pengajar')).toBe('dosen');
      expect(dashboardKeyFor('peserta')).toBe('mahasiswa');
    });

    it('mengembalikan fallback "mahasiswa" untuk role yang tidak dikenal', () => {
      expect(dashboardKeyFor('unknown_role')).toBe('mahasiswa');
      expect(dashboardKeyFor('')).toBe('mahasiswa');
      expect(dashboardKeyFor(undefined)).toBe('mahasiswa');
    });
  });

  // ─── dashboardPathFor ─────────────────────────────────────────────────────
  describe('dashboardPathFor', () => {
    it('mengembalikan path dashboard yang benar untuk tiap role', () => {
      expect(dashboardPathFor('super_admin')).toBe('/dashboard/super-admin');
      expect(dashboardPathFor('staf_upt')).toBe('/dashboard/admin');
      expect(dashboardPathFor('pengajar')).toBe('/dashboard/dosen');
      expect(dashboardPathFor('peserta')).toBe('/dashboard/mahasiswa');
    });

    it('path dimulai dengan /dashboard/', () => {
      for (const role of ['super_admin', 'staf_upt', 'pengajar', 'peserta']) {
        expect(dashboardPathFor(role)).toMatch(/^\/dashboard\//);
      }
    });
  });
});
