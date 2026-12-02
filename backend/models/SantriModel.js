const db = require('../config/db');

class SantriModel {
    // ---- Santri Baru ----
    static async getAllSantri() {
        const [rows] = await db.execute('SELECT * FROM santri ORDER BY id DESC');
        return rows;
    }

    static async getSantriPaginated(limit, offset, search = '', pendidikan = '', year = '') {
        let query = 'SELECT * FROM santri WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND pendidikan LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        // Limit & offset langsung disisipkan karena sudah diparsing menjadi integer (aman dari SQL Injection)
        query += ` ORDER BY id DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;
        
        const [rows] = await db.execute(query, params);
        return rows;
    }

    static async getAllSantriFiltered(search = '', pendidikan = '', year = '') {
        let query = 'SELECT * FROM santri WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND pendidikan LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        query += ` ORDER BY id DESC`;
        
        const [rows] = await db.execute(query, params);
        return rows;
    }

    static async getTotalSantri(search = '', pendidikan = '', year = '') {
        let query = 'SELECT COUNT(*) as total FROM santri WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND pendidikan LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        const [rows] = await db.execute(query, params);
        return rows[0].total;
    }

    static async getSantriById(id) {
        const [rows] = await db.execute('SELECT * FROM santri WHERE id = ?', [id]);
        return rows[0];
    }

    static async getSantriByName(nama) {
        const [rows] = await db.execute('SELECT * FROM santri WHERE nama = ?', [nama]);
        return rows[0];
    }

    static async getSantriByNomorPendaftaran(nomorPendaftaran) {
        const [rows] = await db.execute('SELECT * FROM santri WHERE nomorPendaftaran = ?', [nomorPendaftaran]);
        return rows[0];
    }

    static async getNextNomorPendaftaranBaru(year) {
        const prefix = `SPMB-Daftar.Baru/${year}/MJIC/%`;
        const query = `
            SELECT nomorPendaftaran 
            FROM santri 
            WHERE nomorPendaftaran LIKE ?
        `;
        const [rows] = await db.execute(query, [prefix]);
        
        let maxSeq = 0;
        for (const row of rows) {
            if (row.nomorPendaftaran) {
                const parts = row.nomorPendaftaran.split('/');
                const seqStr = parts[parts.length - 1];
                const seq = parseInt(seqStr, 10);
                if (!isNaN(seq) && seq > maxSeq) {
                    maxSeq = seq;
                }
            }
        }
        
        const nextSeq = maxSeq + 1;
        return `SPMB-Daftar.Baru/${year}/MJIC/${String(nextSeq).padStart(3, '0')}`;
    }

    static async addSantri(data) {
        const query = `
            INSERT INTO santri (
                nomorPendaftaran, timestamp, email, jalurPendaftaran, nama, namaPanggilan, 
                jenisKelamin, pendidikan, tempatLahir, tanggalLahir, agama, statusKeluarga, 
                anakKe, dariBersaudara, asalSekolah, usia, namaAyah, pekerjaanAyah, 
                teleponAyah, namaIbu, pekerjaanIbu, teleponIbu, alamat, noTelepon
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const values = [
            data.nomorPendaftaran !== undefined ? data.nomorPendaftaran : null,
            data.timestamp !== undefined ? data.timestamp : null,
            data.email !== undefined ? data.email : null,
            data.jalurPendaftaran !== undefined ? data.jalurPendaftaran : null,
            data.nama !== undefined ? data.nama : null,
            data.namaPanggilan !== undefined ? data.namaPanggilan : null,
            data.jenisKelamin !== undefined ? data.jenisKelamin : null,
            data.pendidikan !== undefined ? data.pendidikan : null,
            data.tempatLahir !== undefined ? data.tempatLahir : null,
            data.tanggalLahir !== undefined ? data.tanggalLahir : null,
            data.agama !== undefined ? data.agama : null,
            data.statusKeluarga !== undefined ? data.statusKeluarga : null,
            data.anakKe !== undefined ? data.anakKe : null,
            data.dariBersaudara !== undefined ? data.dariBersaudara : null,
            data.asalSekolah !== undefined ? data.asalSekolah : null,
            data.usia !== undefined ? data.usia : 0,
            data.namaAyah !== undefined ? data.namaAyah : null,
            data.pekerjaanAyah !== undefined ? data.pekerjaanAyah : null,
            data.teleponAyah !== undefined ? data.teleponAyah : null,
            data.namaIbu !== undefined ? data.namaIbu : null,
            data.pekerjaanIbu !== undefined ? data.pekerjaanIbu : null,
            data.teleponIbu !== undefined ? data.teleponIbu : null,
            data.alamat !== undefined ? data.alamat : null,
            data.noTelepon !== undefined ? data.noTelepon : null
        ];
        const [result] = await db.execute(query, values);
        return result.insertId;
    }

    static async updateSantri(id, data) {
        const query = `
            UPDATE santri SET 
                email = COALESCE(?, email), 
                jalurPendaftaran = COALESCE(?, jalurPendaftaran), 
                nama = COALESCE(?, nama), 
                namaPanggilan = COALESCE(?, namaPanggilan), 
                jenisKelamin = COALESCE(?, jenisKelamin), 
                pendidikan = COALESCE(?, pendidikan), 
                tempatLahir = COALESCE(?, tempatLahir), 
                tanggalLahir = COALESCE(?, tanggalLahir), 
                agama = COALESCE(?, agama), 
                statusKeluarga = COALESCE(?, statusKeluarga), 
                anakKe = COALESCE(?, anakKe), 
                dariBersaudara = COALESCE(?, dariBersaudara), 
                asalSekolah = COALESCE(?, asalSekolah), 
                usia = COALESCE(?, usia), 
                namaAyah = COALESCE(?, namaAyah), 
                pekerjaanAyah = COALESCE(?, pekerjaanAyah), 
                teleponAyah = COALESCE(?, teleponAyah), 
                namaIbu = COALESCE(?, namaIbu), 
                pekerjaanIbu = COALESCE(?, pekerjaanIbu), 
                teleponIbu = COALESCE(?, teleponIbu), 
                alamat = COALESCE(?, alamat), 
                noTelepon = COALESCE(?, noTelepon)
            WHERE id = ?
        `;
        const values = [
            data.email !== undefined ? data.email : null, data.jalurPendaftaran !== undefined ? data.jalurPendaftaran : null, data.nama !== undefined ? data.nama : null, data.namaPanggilan !== undefined ? data.namaPanggilan : null,
            data.jenisKelamin !== undefined ? data.jenisKelamin : null, data.pendidikan !== undefined ? data.pendidikan : null, data.tempatLahir !== undefined ? data.tempatLahir : null, data.tanggalLahir !== undefined ? data.tanggalLahir : null, data.agama !== undefined ? data.agama : null, data.statusKeluarga !== undefined ? data.statusKeluarga : null,
            data.anakKe !== undefined ? data.anakKe : null, data.dariBersaudara !== undefined ? data.dariBersaudara : null, data.asalSekolah !== undefined ? data.asalSekolah : null, data.usia !== undefined ? data.usia : null, data.namaAyah !== undefined ? data.namaAyah : null, data.pekerjaanAyah !== undefined ? data.pekerjaanAyah : null,
            data.teleponAyah !== undefined ? data.teleponAyah : null, data.namaIbu !== undefined ? data.namaIbu : null, data.pekerjaanIbu !== undefined ? data.pekerjaanIbu : null, data.teleponIbu !== undefined ? data.teleponIbu : null, data.alamat !== undefined ? data.alamat : null, data.noTelepon !== undefined ? data.noTelepon : null,
            id
        ];
        await db.execute(query, values);
    }

    static async setStatusSantri(id, status) {
        await db.execute('UPDATE santri SET status_santri = ? WHERE id = ?', [status, id]);
    }

    static async deleteSantri(id) {
        await db.execute('DELETE FROM santri WHERE id = ?', [id]);
    }

    static async getSantriCountByNamaAndPendidikan(nama, pendidikan) {
        const [rows] = await db.execute('SELECT COUNT(*) as total FROM santri WHERE nama = ? AND pendidikan = ?', [nama, pendidikan]);
        return rows[0].total;
    }

    // ---- Santri Daftar Ulang ----
    static async getAllSantriDaftarUlang() {
        const [rows] = await db.execute('SELECT * FROM santri_daftar_ulang ORDER BY id DESC');
        return rows;
    }

    static async getSantriDaftarUlangPaginated(limit, offset, search = '', pendidikan = '', year = '') {
        let query = 'SELECT * FROM santri_daftar_ulang WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND lanjutKe LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        query += ` ORDER BY id DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;
        
        const [rows] = await db.execute(query, params);
        return rows;
    }

    static async getAllSantriDaftarUlangFiltered(search = '', pendidikan = '', year = '') {
        let query = 'SELECT * FROM santri_daftar_ulang WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND lanjutKe LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        query += ` ORDER BY id DESC`;
        
        const [rows] = await db.execute(query, params);
        return rows;
    }

    static async getTotalSantriDaftarUlang(search = '', pendidikan = '', year = '') {
        let query = 'SELECT COUNT(*) as total FROM santri_daftar_ulang WHERE 1=1';
        let params = [];

        if (search) {
            query += ' AND nama LIKE ?';
            params.push(`%${search}%`);
        }
        
        if (pendidikan) {
            query += ' AND lanjutKe LIKE ?';
            params.push(`${pendidikan}%`);
        }

        if (year && year !== 'ALL') {
            const startYear = year.includes('/') ? year.split('/')[0] : year;
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        const [rows] = await db.execute(query, params);
        return rows[0].total;
    }

    static async getSantriDaftarUlangById(id) {
        const [rows] = await db.execute('SELECT * FROM santri_daftar_ulang WHERE id = ?', [id]);
        return rows[0];
    }

    static async getSantriDaftarUlangByName(nama) {
        const [rows] = await db.execute('SELECT * FROM santri_daftar_ulang WHERE nama = ?', [nama]);
        return rows[0];
    }

    static async getSantriDaftarUlangByNomorPendaftaran(nomorPendaftaran) {
        const [rows] = await db.execute('SELECT * FROM santri_daftar_ulang WHERE nomorPendaftaran = ?', [nomorPendaftaran]);
        return rows[0];
    }

    static async getNextNomorPendaftaranUlang(year) {
        const prefix = `SPMB-Daftar.Ulang/${year}/MJIC/%`;
        const query = `
            SELECT nomorPendaftaran 
            FROM santri_daftar_ulang 
            WHERE nomorPendaftaran LIKE ?
        `;
        const [rows] = await db.execute(query, [prefix]);
        
        let maxSeq = 0;
        for (const row of rows) {
            if (row.nomorPendaftaran) {
                const parts = row.nomorPendaftaran.split('/');
                const seqStr = parts[parts.length - 1];
                const seq = parseInt(seqStr, 10);
                if (!isNaN(seq) && seq > maxSeq) {
                    maxSeq = seq;
                }
            }
        }
        
        const nextSeq = maxSeq + 1;
        return `SPMB-Daftar.Ulang/${year}/MJIC/${String(nextSeq).padStart(3, '0')}`;
    }

    static async addSantriDaftarUlang(data) {
        const query = `
            INSERT INTO santri_daftar_ulang (
                nomorPendaftaran, timestamp, email, jalurPendaftaran, nama, namaPanggilan, 
                jenisKelamin, unitSebelumnya, lanjutKe, tempatLahir, tanggalLahir, agama, statusKeluarga, 
                anakKe, dariBersaudara, asalSekolah, usia, namaAyah, pekerjaanAyah, 
                teleponAyah, namaIbu, pekerjaanIbu, teleponIbu, alamat, noTelepon
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const values = [
            data.nomorPendaftaran !== undefined ? data.nomorPendaftaran : null,
            data.timestamp !== undefined ? data.timestamp : null,
            data.email !== undefined ? data.email : null,
            data.jalurPendaftaran !== undefined ? data.jalurPendaftaran : null,
            data.nama !== undefined ? data.nama : null,
            data.namaPanggilan !== undefined ? data.namaPanggilan : null,
            data.jenisKelamin !== undefined ? data.jenisKelamin : null,
            data.unitSebelumnya !== undefined ? data.unitSebelumnya : null,
            data.lanjutKe !== undefined ? data.lanjutKe : null,
            data.tempatLahir !== undefined ? data.tempatLahir : null,
            data.tanggalLahir !== undefined ? data.tanggalLahir : null,
            data.agama !== undefined ? data.agama : null,
            data.statusKeluarga !== undefined ? data.statusKeluarga : null,
            data.anakKe !== undefined ? data.anakKe : null,
            data.dariBersaudara !== undefined ? data.dariBersaudara : null,
            data.asalSekolah !== undefined ? data.asalSekolah : null,
            data.usia !== undefined ? data.usia : 0,
            data.namaAyah !== undefined ? data.namaAyah : null,
            data.pekerjaanAyah !== undefined ? data.pekerjaanAyah : null,
            data.teleponAyah !== undefined ? data.teleponAyah : null,
            data.namaIbu !== undefined ? data.namaIbu : null,
            data.pekerjaanIbu !== undefined ? data.pekerjaanIbu : null,
            data.teleponIbu !== undefined ? data.teleponIbu : null,
            data.alamat !== undefined ? data.alamat : null,
            data.noTelepon !== undefined ? data.noTelepon : null
        ];
        const [result] = await db.execute(query, values);
        return result.insertId;
    }

    static async updateSantriDaftarUlang(id, data) {
        const query = `
            UPDATE santri_daftar_ulang SET 
                email = COALESCE(?, email), 
                jalurPendaftaran = COALESCE(?, jalurPendaftaran), 
                nama = COALESCE(?, nama), 
                namaPanggilan = COALESCE(?, namaPanggilan), 
                jenisKelamin = COALESCE(?, jenisKelamin), 
                unitSebelumnya = COALESCE(?, unitSebelumnya), 
                lanjutKe = COALESCE(?, lanjutKe), 
                tempatLahir = COALESCE(?, tempatLahir), 
                tanggalLahir = COALESCE(?, tanggalLahir), 
                agama = COALESCE(?, agama), 
                statusKeluarga = COALESCE(?, statusKeluarga), 
                anakKe = COALESCE(?, anakKe), 
                dariBersaudara = COALESCE(?, dariBersaudara), 
                asalSekolah = COALESCE(?, asalSekolah), 
                usia = COALESCE(?, usia), 
                namaAyah = COALESCE(?, namaAyah), 
                pekerjaanAyah = COALESCE(?, pekerjaanAyah), 
                teleponAyah = COALESCE(?, teleponAyah), 
                namaIbu = COALESCE(?, namaIbu), 
                pekerjaanIbu = COALESCE(?, pekerjaanIbu), 
                teleponIbu = COALESCE(?, teleponIbu), 
                alamat = COALESCE(?, alamat), 
                noTelepon = COALESCE(?, noTelepon)
            WHERE id = ?
        `;
        const values = [
            data.email !== undefined ? data.email : null,
            data.jalurPendaftaran !== undefined ? data.jalurPendaftaran : null,
            data.nama !== undefined ? data.nama : null,
            data.namaPanggilan !== undefined ? data.namaPanggilan : null,
            data.jenisKelamin !== undefined ? data.jenisKelamin : null,
            data.unitSebelumnya !== undefined ? data.unitSebelumnya : null,
            data.lanjutKe !== undefined ? data.lanjutKe : null,
            data.tempatLahir !== undefined ? data.tempatLahir : null,
            data.tanggalLahir !== undefined ? data.tanggalLahir : null,
            data.agama !== undefined ? data.agama : null,
            data.statusKeluarga !== undefined ? data.statusKeluarga : null,
            data.anakKe !== undefined ? data.anakKe : null,
            data.dariBersaudara !== undefined ? data.dariBersaudara : null,
            data.asalSekolah !== undefined ? data.asalSekolah : null,
            data.usia !== undefined ? data.usia : null,
            data.namaAyah !== undefined ? data.namaAyah : null,
            data.pekerjaanAyah !== undefined ? data.pekerjaanAyah : null,
            data.teleponAyah !== undefined ? data.teleponAyah : null,
            data.namaIbu !== undefined ? data.namaIbu : null,
            data.pekerjaanIbu !== undefined ? data.pekerjaanIbu : null,
            data.teleponIbu !== undefined ? data.teleponIbu : null,
            data.alamat !== undefined ? data.alamat : null,
            data.noTelepon !== undefined ? data.noTelepon : null,
            id
        ];
        await db.execute(query, values);
    }

    static async deleteSantriDaftarUlang(id) {
        await db.execute('DELETE FROM santri_daftar_ulang WHERE id = ?', [id]);
    }

    static async getSantriDaftarUlangCountByNamaAndLanjutKe(nama, lanjutKe) {
        const [rows] = await db.execute('SELECT COUNT(*) as total FROM santri_daftar_ulang WHERE nama = ? AND lanjutKe = ?', [nama, lanjutKe]);
        return rows[0].total;
    }

    static async getSantriDuplicates(nama, pendidikan, excludeId) {
        const [rows] = await db.execute(
            'SELECT * FROM santri WHERE nama = ? AND pendidikan = ? AND id != ?',
            [nama, pendidikan, excludeId]
        );
        return rows;
    }

    static async getSantriDaftarUlangDuplicates(nama, lanjutKe, excludeId) {
        const [rows] = await db.execute(
            'SELECT * FROM santri_daftar_ulang WHERE nama = ? AND lanjutKe = ? AND id != ?',
            [nama, lanjutKe, excludeId]
        );
        return rows;
    }

    static async logDeletedRegistration(nomorPendaftaran, nama, nomorPendaftaranAktif) {
        await db.execute(
            'INSERT IGNORE INTO deleted_registrations (nomorPendaftaran, nama, nomorPendaftaranAktif) VALUES (?, ?, ?)',
            [nomorPendaftaran, nama, nomorPendaftaranAktif]
        );
    }

    static async getDeletedRegistration(nomorPendaftaran) {
        const [rows] = await db.execute(
            'SELECT * FROM deleted_registrations WHERE nomorPendaftaran = ?',
            [nomorPendaftaran]
        );
        return rows[0];
    }

    static async findExistingSantri(nama, tanggalLahir, namaAyah) {
        const [rows] = await db.execute(
            'SELECT nomorPendaftaran FROM santri WHERE LOWER(nama) = LOWER(?) AND tanggalLahir = ? AND LOWER(namaAyah) = LOWER(?)',
            [nama.trim(), tanggalLahir, namaAyah.trim()]
        );
        return rows[0];
    }

    static async findExistingSantriDaftarUlang(nama, tanggalLahir, namaAyah) {
        const [rows] = await db.execute(
            'SELECT nomorPendaftaran FROM santri_daftar_ulang WHERE LOWER(nama) = LOWER(?) AND tanggalLahir = ? AND LOWER(namaAyah) = LOWER(?)',
            [nama.trim(), tanggalLahir, namaAyah.trim()]
        );
        return rows[0];
    }

    static async checkDuplicateFuzzy(data, type = 'baru', year = null) {
        const tableName = type === 'baru' ? 'santri' : 'santri_daftar_ulang';
        const inputNama = (data.nama || '').trim();
        const inputNamaAyah = (data.namaAyah || '').trim();
        const inputNamaIbu = (data.namaIbu || '').trim();
        const inputEmail = (data.email || '').trim();
        const inputTelpAyah = (data.teleponAyah || '').trim();
        const inputTelpIbu = (data.teleponIbu || '').trim();

        const matchConditions = [];
        const params = [];

        if (inputNama) {
            matchConditions.push('LOWER(nama) = LOWER(?)');
            params.push(inputNama);
        }
        if (inputNamaAyah) {
            matchConditions.push('(namaAyah IS NOT NULL AND namaAyah != "" AND LOWER(namaAyah) = LOWER(?))');
            params.push(inputNamaAyah);
        }
        if (inputNamaIbu) {
            matchConditions.push('(namaIbu IS NOT NULL AND namaIbu != "" AND LOWER(namaIbu) = LOWER(?))');
            params.push(inputNamaIbu);
        }
        if (inputEmail) {
            matchConditions.push('(email IS NOT NULL AND email != "" AND LOWER(email) = LOWER(?))');
            params.push(inputEmail);
        }
        if (inputTelpAyah) {
            matchConditions.push('(teleponAyah IS NOT NULL AND teleponAyah != "" AND teleponAyah = ?)');
            params.push(inputTelpAyah);
            matchConditions.push('(noTelepon IS NOT NULL AND noTelepon != "" AND noTelepon = ?)');
            params.push(inputTelpAyah);
        }
        if (inputTelpIbu) {
            matchConditions.push('(teleponIbu IS NOT NULL AND teleponIbu != "" AND teleponIbu = ?)');
            params.push(inputTelpIbu);
        }

        if (matchConditions.length === 0) return null;

        let query = `
            SELECT nama, nomorPendaftaran, tanggalLahir, namaAyah, namaIbu, email, teleponAyah, teleponIbu, noTelepon
            FROM ${tableName}
            WHERE (status_santri IS NULL OR status_santri != 'Mundur')
              AND (${matchConditions.join(' OR ')})
        `;

        if (year && year !== 'ALL') {
            const startYear = String(year).includes('/') ? String(year).split('/')[0] : String(year);
            query += ' AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))';
            params.push(`%/${startYear}/%`, startYear);
        }

        const [candidates] = await db.execute(query, params);

        const inputNamaLower = inputNama.toLowerCase();
        const inputDOB = normalizeDateOnly(data.tanggalLahir);
        const inputEmailLower = inputEmail.toLowerCase();
        const inputPhones = new Set([normalizePhone(inputTelpAyah), normalizePhone(inputTelpIbu)].filter(Boolean));

        for (const cand of candidates) {
            const candNamaLower = (cand.nama || '').trim().toLowerCase();
            const candDOB = normalizeDateOnly(cand.tanggalLahir);

            const sim = getSimilarity(candNamaLower, inputNamaLower);
            const isExactName = candNamaLower === inputNamaLower && inputNamaLower !== '';
            const isSameDOB = Boolean(candDOB && inputDOB && candDOB === inputDOB);

            if (!isSameDOB || (!isExactName && sim < 0.85)) {
                continue;
            }

            const candNamaAyah = (cand.namaAyah || '').trim();
            const candNamaIbu = (cand.namaIbu || '').trim();
            const candEmail = (cand.email || '').trim().toLowerCase();
            const candPhones = [
                normalizePhone(cand.teleponAyah),
                normalizePhone(cand.teleponIbu),
                normalizePhone(cand.noTelepon)
            ].filter(Boolean);

            const sameAyah = Boolean(inputNamaAyah && candNamaAyah && getSimilarity(candNamaAyah, inputNamaAyah) >= 0.8);
            const sameIbu = Boolean(inputNamaIbu && candNamaIbu && getSimilarity(candNamaIbu, inputNamaIbu) >= 0.8);
            const sameEmail = Boolean(inputEmailLower && candEmail && candEmail === inputEmailLower);
            const samePhone = candPhones.some(p => inputPhones.has(p));

            // Duplikat jika (nama persis + tanggal lahir sama) ATAU (nama mirip >= 85% + tanggal lahir sama + data orang tua/kontak cocok)
            if (isExactName || sameAyah || sameIbu || sameEmail || samePhone) {
                return {
                    ...cand,
                    registeredType: type,
                    registeredLabel: type === 'baru' ? 'Pendaftaran Baru' : 'Daftar Ulang'
                };
            }
        }

        return null;
    }

    static async checkDuplicateCross(data, preferredType = 'baru', year = null) {
        const secondaryType = preferredType === 'baru' ? 'daftar_ulang' : 'baru';

        const primaryMatch = await this.checkDuplicateFuzzy(data, preferredType, year);
        if (primaryMatch) return primaryMatch;

        const crossMatch = await this.checkDuplicateFuzzy(data, secondaryType, year);
        if (crossMatch) return crossMatch;

        return null;
    }

    static async checkHasDuplicate(santri, type = 'baru') {
        const tableName = type === 'baru' ? 'santri' : 'santri_daftar_ulang';
        const query = `
            SELECT id, nama, tanggalLahir, namaAyah, email, teleponAyah 
            FROM ${tableName} 
            WHERE id != ? 
              AND (
                LOWER(nama) = LOWER(?) 
                OR (namaAyah IS NOT NULL AND LOWER(namaAyah) = LOWER(?)) 
                OR (email IS NOT NULL AND email = ?) 
                OR (teleponAyah IS NOT NULL AND teleponAyah = ?)
              )
        `;
        const params = [
            santri.id,
            (santri.nama || '').trim(),
            (santri.namaAyah || '').trim(),
            (santri.email || '').trim(),
            (santri.teleponAyah || '').trim()
        ];
        const [rows] = await db.execute(query, params);
        if (rows.length === 0) return false;
        
        const inputNama = (santri.nama || '').trim().toLowerCase();
        const inputDOB = santri.tanggalLahir;
        
        for (const cand of rows) {
            const candNama = (cand.nama || '').trim().toLowerCase();
            const candDOB = cand.tanggalLahir;
            
            // Calculate similarity
            const sim = getSimilarity(candNama, inputNama);
            const isExactName = (candNama === inputNama);
            
            // Compare DOB
            const isSameDOB = candDOB && inputDOB && 
                (new Date(candDOB).toDateString() === new Date(inputDOB).toDateString());
                
            // Duplikat HANYA jika nama sama / mirip (>= 85%) DAN tanggal lahir sama
            if ((isExactName || sim >= 0.85) && isSameDOB) {
                return true;
            }
        }
        
        return false;
    }

    static async getCandidatesFromPreviousYear(kelasAsal, prevYear) {
        if (!kelasAsal || !prevYear) return [];
        const startYear = String(prevYear).includes('/') ? String(prevYear).split('/')[0] : String(prevYear);

        // 1. Ambil dari tabel santri (pendaftar baru tahun ajaran sebelumnya di kelas tersebut)
        const queryBaru = `
            SELECT 
                nama, namaPanggilan, jenisKelamin, pendidikan AS kelasAsal,
                tempatLahir, tanggalLahir, agama, statusKeluarga, anakKe, dariBersaudara, asalSekolah,
                email, namaAyah, pekerjaanAyah, teleponAyah, namaIbu, pekerjaanIbu, teleponIbu, alamat
            FROM santri
            WHERE pendidikan = ?
              AND (status_santri IS NULL OR status_santri = 'Aktif')
              AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))
            ORDER BY nama ASC
        `;
        const [rowsBaru] = await db.execute(queryBaru, [kelasAsal, `%/${startYear}/%`, startYear]);

        // 2. Ambil dari tabel santri_daftar_ulang (pendaftar daftar ulang tahun ajaran sebelumnya yang naik ke kelas tersebut)
        const queryUlang = `
            SELECT 
                nama, namaPanggilan, jenisKelamin, lanjutKe AS kelasAsal,
                tempatLahir, tanggalLahir, agama, statusKeluarga, anakKe, dariBersaudara, asalSekolah,
                email, namaAyah, pekerjaanAyah, teleponAyah, namaIbu, pekerjaanIbu, teleponIbu, alamat
            FROM santri_daftar_ulang
            WHERE lanjutKe = ?
              AND (status_santri IS NULL OR status_santri = 'Aktif')
              AND (nomorPendaftaran LIKE ? OR (nomorPendaftaran IS NULL AND YEAR(timestamp) = ?))
            ORDER BY nama ASC
        `;
        const [rowsUlang] = await db.execute(queryUlang, [kelasAsal, `%/${startYear}/%`, startYear]);

        // Gabungkan dan deduplikasi berdasarkan nama (case-insensitive)
        const combined = [...rowsBaru, ...rowsUlang];
        const uniqueMap = new Map();
        for (const item of combined) {
            if (!item.nama) continue;
            const key = item.nama.trim().toLowerCase();
            if (!uniqueMap.has(key)) {
                uniqueMap.set(key, item);
            }
        }

        return Array.from(uniqueMap.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }));
    }
}

function getLevenshteinDistance(a, b) {
    const matrix = [];
    for (let i = 0; i <= b.length; i++) {
        matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
        matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, // substitution
                    Math.min(
                        matrix[i][j - 1] + 1, // insertion
                        matrix[i - 1][j] + 1  // deletion
                    )
                );
            }
        }
    }
    return matrix[b.length][a.length];
}

function getSimilarity(s1, s2) {
    let longer = s1.toLowerCase().trim();
    let shorter = s2.toLowerCase().trim();
    if (longer.length < shorter.length) {
        let temp = longer;
        longer = shorter;
        shorter = temp;
    }
    const longerLength = longer.length;
    if (longerLength === 0) {
        return 1.0;
    }
    return (longerLength - getLevenshteinDistance(longer, shorter)) / parseFloat(longerLength);
}

function normalizeDateOnly(value) {
    if (!value) return '';
    if (value instanceof Date) {
        if (isNaN(value.getTime())) return '';
        const y = value.getFullYear();
        const m = String(value.getMonth() + 1).padStart(2, '0');
        const d = String(value.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const str = String(value).trim();
    const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const parsed = new Date(str);
    if (isNaN(parsed.getTime())) return '';
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function normalizePhone(value) {
    if (!value) return '';
    const digits = String(value).replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('62')) return '0' + digits.slice(2);
    return digits;
}

module.exports = SantriModel;

