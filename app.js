// Логіка сайту Looma: прості функції для роботи із записами (товарами).
// Функції не чіпають сторінку і не змінюють передані дані: лише повертають результат.

// 1) Пошук записів, у назві яких є слово (регістр не важливий).
// Якщо слово порожнє, повертає всі записи.
function searchRecords(records, word) {
  const query = String(word).trim().toLowerCase();
  return records.filter((record) => record.title.toLowerCase().includes(query));
}

// 2) Додавання запису. Повертає НОВИЙ масив, у кінці якого новий запис із власним id.
// Якщо запис не пройшов перевірку, викидає помилку.
function addRecord(records, record) {
  const errors = validateRecord(record);
  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
  // новий id на 1 більший за найбільший наявний
  const maxId = records.reduce((max, r) => Math.max(max, r.id), 0);
  return [...records, { ...record, id: maxId + 1 }];
}

// 3) Видалення запису за id. Повертає НОВИЙ масив без цього запису.
// Якщо такого id немає, усі записи залишаються.
function deleteRecord(records, id) {
  return records.filter((record) => record.id !== id);
}

// 4) Підрахунок суми цін. Якщо в запису є qty (рядок кошика),
// ціна множиться на кількість, інакше запис рахується один раз.
function sumPrices(records) {
  return records.reduce((sum, record) => sum + (record.price ?? 0) * (record.qty ?? 1), 0);
}

// 5) Перевірка запису. Повертає масив текстів помилок.
// Порожній масив означає, що запис правильний.
function validateRecord(record) {
  const errors = [];
  const title = typeof record.title === 'string' ? record.title.trim() : '';

  if (title === '') {
    errors.push('Назва не може бути порожньою');
  } else if (title.length > 50) {
    errors.push('Назва не може бути довшою за 50 символів');
  }

  // ціна необов'язкова, але якщо вона є, то має бути числом більше нуля
  if (record.price !== undefined) {
    if (!Number.isFinite(record.price) || record.price <= 0) {
      errors.push('Ціна має бути числом більше нуля');
    }
  }

  return errors;
}

// 6) Отримання списку унікальних кольорів із масиву товарів (без дублів і порожніх значень).
function getUniqueColors(records) {
  const colors = records
    .map((r) => (typeof r.color === 'string' ? r.color.trim() : ''))
    .filter((c) => c !== '');
  return Array.from(new Set(colors)).sort((a, b) => a.localeCompare(b, 'uk'));
}

// 7) Фільтрація записів за кольором (чиста функція, не змінює вхідний масив).
function filterByColor(records, color) {
  const target = String(color || '').trim().toLowerCase();
  if (target === '') return records;
  return records.filter((r) => String(r.color || '').trim().toLowerCase() === target);
}