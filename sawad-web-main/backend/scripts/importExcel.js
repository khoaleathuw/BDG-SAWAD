
import xlsx from "xlsx";
import mysql from "mysql2/promise";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

// ==========================================
// 1. KẾT NỐI MYSQL
// ==========================================

dotenv.config({
    path: path.resolve(process.cwd(), ".env.local")
});

const db = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

console.log("Đã kết nối MySQL:", process.env.DB_NAME);

// ==========================================
// 2. HÀM XỬ LÝ DỮ LIỆU
// ==========================================

// Chuyển giá từ triệu đồng sang đồng.
// "-" hoặc ô trống => NULL.

function formatPrice(value) {
    if (
        value === null ||
        value === undefined ||
        String(value).trim() === "" ||
        String(value).trim() === "-"
    ) {
        return null;
    }

    const num = Number(
        String(value).trim().replace(/,/g, "")
    );

    if (!Number.isFinite(num)) {
        return null;
    }

    // Giá dưới 1000 được hiểu là triệu đồng.
    // Ví dụ 310 => 310.000.000 VND
    // Giá từ 1000 trở lên được hiểu là đồng.
    return num < 1000
        ? Math.round(num * 1000000)
        : Math.round(num);
}

function cleanText(value) {
    if (value === null || value === undefined) {
        return null;
    }

    const text = String(value).trim();

    return text === "" || text === "-" ? null : text;
}

function cleanYear(value) {
    if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
    ) {
        return null;
    }

    const year = Number(value);

    return Number.isInteger(year) ? year : null;
}

function normalizeBrand(value) {
    return String(value || "").trim().toUpperCase();
}

// ==========================================
// 3. CATEGORY VÀ BRAND
// ==========================================

async function getOrCreateCategory(name) {
    await db.execute(
        `INSERT INTO categories (name)
         SELECT ?
         WHERE NOT EXISTS (
             SELECT 1
             FROM categories
             WHERE name = ?
         )`,
        [name, name]
    );

    const [rows] = await db.execute(
        `SELECT id
         FROM categories
         WHERE name = ?
         LIMIT 1`,
        [name]
    );

    if (!rows.length) {
        throw new Error(`Không tìm thấy category: ${name}`);
    }

    return rows[0].id;
}

async function getOrCreateBrands(brandNames, categoryId) {
    const uniqueBrands = [
        ...new Set(
            brandNames
                .map(cleanText)
                .filter(Boolean)
        )
    ];

    for (const brandName of uniqueBrands) {
        await db.execute(
            `INSERT INTO brands (name, category_id)
             SELECT ?, ?
             WHERE NOT EXISTS (
                 SELECT 1
                 FROM brands
                 WHERE name = ?
                   AND category_id = ?
             )`,
            [
                brandName,
                categoryId,
                brandName,
                categoryId
            ]
        );
    }

    const [brands] = await db.execute(
        `SELECT id, name
         FROM brands
         WHERE category_id = ?`,
        [categoryId]
    );

    return Object.fromEntries(
        brands.map(brand => [
            normalizeBrand(brand.name),
            brand.id
        ])
    );
}

// ==========================================
// 4. TÌM XE ĐÃ TỒN TẠI
// ==========================================

// Đối chiếu ô tô.
// Đối chiếu ô tô, phân biệt AT và MT.
async function findCar(categoryId, brandId, name, year, regCode, engineInfo) {
    const [rows] = await db.execute(
        `SELECT id
         FROM vehicles
         WHERE category_id = ?
           AND brand_id = ?
           AND name = ?
           AND year <=> ?
           AND reg_code <=> ?
           AND engine_info <=> ?
         LIMIT 1`,
        [
            categoryId,
            brandId,
            name,
            year,
            regCode,
            engineInfo
        ]
    );

    return rows[0] || null;
}
// Đối chiếu xe máy.
// Có thêm capacity để phân biệt Vario 125 và Vario 150.
async function findMotorcycle(
    categoryId,
    brandId,
    name,
    capacity,
    year,
    regCode
) {
    const [rows] = await db.execute(
        `SELECT id
         FROM vehicles
         WHERE category_id = ?
           AND brand_id = ?
           AND name = ?
           AND capacity <=> ?
           AND year <=> ?
           AND reg_code <=> ?
         LIMIT 1`,
        [
            categoryId,
            brandId,
            name,
            capacity,
            year,
            regCode
        ]
    );

    return rows[0] || null;
}

// ==========================================
// 5. THÊM XE MỚI
// ==========================================

async function insertVehicle(vehicle) {
    const {
        categoryId,
        brandId,
        name,
        capacity,
        transmission,
        engineInfo,
        year,
        regCode,
        priceAPlus,
        priceA,
        priceB
    } = vehicle;

    const [result] = await db.execute(
        `INSERT INTO vehicles (
            category_id,
            brand_id,
            name,
            capacity,
            transmission,
            engine_info,
            year,
            reg_code,
            price_a_plus,
            price_a,
            price_b,
            createdAt,
            updatedAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            categoryId,
            brandId,
            name,
            capacity,
            transmission,
            engineInfo,
            year,
            regCode,
            priceAPlus,
            priceA,
            priceB
        ]
    );

    return result.insertId;
}

// ==========================================
// 6. IMPORT / ĐỒNG BỘ XE MÁY
// ==========================================

async function importMotorcycles(categoryId) {
    const filePath = path.resolve(
        process.cwd(),
        "data/datamoto.xlsx"
    );

    console.log("\n========== ĐỒNG BỘ XE MÁY ==========");

    if (!fs.existsSync(filePath)) {
        throw new Error(`Không tìm thấy file: ${filePath}`);
    }

    const workbook = xlsx.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const data = xlsx.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null
    });

    // Bỏ 2 dòng tiêu đề.
    const rows = data.slice(2);

    console.log("Tổng dòng Excel:", rows.length);

    const brandMap = await getOrCreateBrands(
        rows.map(row => row[3]),
        categoryId
    );

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let errors = 0;

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];

        try {
            const name = cleanText(row[0]);
            const capacity = cleanText(row[1]);
            const transmission = cleanText(row[2]);
            const brandName = cleanText(row[3]);
            const year = cleanYear(row[4]);

            const priceAPlus = formatPrice(row[5]);
            const priceA = formatPrice(row[6]);
            const priceB = formatPrice(row[7]);

            const regCode = cleanText(row[8]);

            const brandId = brandMap[
                normalizeBrand(brandName)
            ];

            if (!name || !brandId) {
                skipped++;
                continue;
            }

            const existing = await findMotorcycle(
                categoryId,
                brandId,
                name,
                capacity,
                year,
                regCode
            );

            if (existing) {
                // Cập nhật xe đã có.
                // Giá NULL trong Excel sẽ cập nhật thành NULL.
                // Dung tích / hộp số trống thì giữ dữ liệu cũ.
                await db.execute(
                    `UPDATE vehicles
                     SET capacity = COALESCE(?, capacity),
                         transmission = COALESCE(?, transmission),
                         price_a_plus = ?,
                         price_a = ?,
                         price_b = ?,
                         updatedAt = NOW()
                     WHERE id = ?`,
                    [
                        capacity,
                        transmission,
                        priceAPlus,
                        priceA,
                        priceB,
                        existing.id
                    ]
                );

                updated++;
            } else {
                await insertVehicle({
                    categoryId,
                    brandId,
                    name,
                    capacity,
                    transmission,
                    engineInfo: null,
                    year,
                    regCode,
                    priceAPlus,
                    priceA,
                    priceB
                });

                inserted++;
            }
        } catch (error) {
            errors++;
            console.error(
                `Lỗi xe máy dòng Excel ${i + 3}:`,
                error.message
            );
        }
    }

    console.log("\nXE MÁY đồng bộ hoàn tất:");
    console.log("Thêm mới:", inserted);
    console.log("Cập nhật:", updated);
    console.log("Thiếu dữ liệu:", skipped);
    console.log("Lỗi:", errors);
}

// ==========================================
// 7. IMPORT / ĐỒNG BỘ Ô TÔ
// ==========================================

async function importCars(categoryId) {
    const filePath = path.resolve(
        process.cwd(),
        "data/dataoto.xlsx"
    );

    console.log("\n========== ĐỒNG BỘ Ô TÔ ==========");

    if (!fs.existsSync(filePath)) {
        throw new Error(`Không tìm thấy file: ${filePath}`);
    }

    const workbook = xlsx.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const data = xlsx.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null
    });

    // Bỏ 2 dòng tiêu đề.
    const rows = data.slice(2);

    console.log("Tổng dòng Excel:", rows.length);

    const brandMap = await getOrCreateBrands(
        rows.map(row => row[2]),
        categoryId
    );

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let errors = 0;

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];

        try {
            const name = cleanText(row[0]);
            const engineInfo = cleanText(row[1]);
            const brandName = cleanText(row[2]);
            const year = cleanYear(row[3]);

            const priceAPlus = formatPrice(row[4]);
            const priceA = formatPrice(row[5]);
            const priceB = formatPrice(row[6]);

            const regCode = cleanText(row[7]);

            const brandId = brandMap[
                normalizeBrand(brandName)
            ];

            if (!name || !brandId) {
                skipped++;
                continue;
            }

          const existing = await findCar(
                categoryId,
                brandId,
                name,
                year,
                regCode,
                engineInfo
            );

            if (existing) {
                // Excel là nguồn dữ liệu chính.
                // Giá hoặc động cơ trống sẽ cập nhật thành NULL.
                await db.execute(
                    `UPDATE vehicles
                     SET engine_info = ?,
                         price_a_plus = ?,
                         price_a = ?,
                         price_b = ?,
                         updatedAt = NOW()
                     WHERE id = ?`,
                    [
                        engineInfo,
                        priceAPlus,
                        priceA,
                        priceB,
                        existing.id
                    ]
                );

                updated++;
            } else {
                await insertVehicle({
                    categoryId,
                    brandId,
                    name,
                    capacity: null,
                    transmission: null,
                    engineInfo,
                    year,
                    regCode,
                    priceAPlus,
                    priceA,
                    priceB
                });

                inserted++;
            }
        } catch (error) {
            errors++;
            console.error(
                `Lỗi ô tô dòng Excel ${i + 3}:`,
                error.message
            );
        }
    }

    console.log("\nÔ TÔ đồng bộ hoàn tất:");
    console.log("Thêm mới:", inserted);
    console.log("Cập nhật:", updated);
    console.log("Thiếu dữ liệu:", skipped);
    console.log("Lỗi:", errors);
}

// ==========================================
// 8. KIỂM TRA DATABASE
// ==========================================

async function checkDatabase() {
    console.log("\n========== KIỂM TRA DATABASE ==========");

    const [result] = await db.execute(`
        SELECT
            c.name AS category,
            COUNT(v.id) AS total_vehicles,
            SUM(
                v.price_a_plus IS NULL
                AND v.price_a IS NULL
                AND v.price_b IS NULL
            ) AS all_prices_empty
        FROM categories c
        LEFT JOIN vehicles v
            ON c.id = v.category_id
        GROUP BY c.id, c.name
    `);

    console.table(result);

    // Kiểm tra Vario 125 năm 2016.
    const [vario] = await db.execute(`
        SELECT
            v.name,
            v.capacity,
            v.transmission,
            b.name AS brand,
            v.year,
            v.reg_code,
            v.price_a_plus,
            v.price_a,
            v.price_b
        FROM vehicles v
        JOIN brands b ON b.id = v.brand_id
        JOIN categories c ON c.id = v.category_id
        WHERE c.name = 'Xe máy'
          AND v.name = 'Vario'
          AND v.capacity = '125'
          AND v.year = 2016
          AND v.reg_code = 'G'
    `);

    console.log("\n========== KIỂM TRA VARIO 125/2016 ==========");
    console.table(vario);
}

// ==========================================
// 9. CHƯƠNG TRÌNH CHÍNH
// ==========================================

async function main() {
    try {
        console.log("\n==================================");
        console.log("BẮT ĐẦU ĐỒNG BỘ DỮ LIỆU XE");
        console.log("==================================");

        const motorcycleCategoryId =
            await getOrCreateCategory("Xe máy");

        const carCategoryId =
            await getOrCreateCategory("Ô tô");

        // Đồng bộ cả hai danh mục.
        await importMotorcycles(motorcycleCategoryId);
        await importCars(carCategoryId);

        // Kiểm tra dữ liệu sau import.
        await checkDatabase();

        console.log("\n==================================");
        console.log("ĐỒNG BỘ HOÀN TẤT");
        console.log("==================================");
    } catch (error) {
        console.error("\nLỖI ĐỒNG BỘ:", error);
    } finally {
        await db.end();
        console.log("Đã đóng kết nối MySQL.");
    }
}

main();
