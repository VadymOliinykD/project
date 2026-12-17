const { MongoClient, ObjectId } = require('mongodb');

// ---- Налаштування ----
const URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const DB_NAME = 'looma'; // назва бази (латиницею, без пробілів)
const PRODUCTS = 'products'; // колекція 1: товари
const LOOKS = 'looks'; // колекція 2: образи

let client = null;
let db = null;

// Підключення до бази. Виконується один раз, далі повертає готове з'єднання
async function connect() {
  if (db) return db;
  try {
    client = new MongoClient(URI, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db(DB_NAME);
  } catch (err) {
    client = null;
    db = null;
    throw new Error('Не вдалося підключитися до MongoDB. Перевірте, що служба запущена. (' + err.message + ')');
  }
  await seed();
  return db;
}

// Тестові дані: додаються, лише якщо колекція порожня
async function seed() {
  const products = db.collection(PRODUCTS);
  if ((await products.countDocuments()) === 0) {
    const docs = [
      {
        slug: 'suknya-mili-bezheva',
        title: 'Сукня міді бежева',
        category: 'dresses',
        color: 'бежевий',
        price: 2450,
        oldPrice: 2900,
        out: ['XS'],
        pairsWith: ['trench-klasychnyy-pisochnyy'],
        isHit: true,
        created_at: new Date()
      },
      {
        slug: 'suknya-shovkova-chorna',
        title: 'Сукня шовкова чорна',
        category: 'dresses',
        color: 'чорний',
        price: 3100,
        oldPrice: null,
        out: [],
        pairsWith: ['zhaket-oversayz-grafit'],
        isHit: true,
        created_at: new Date()
      },
      {
        slug: 'top-bazovyy-molochnyy',
        title: 'Топ базовий молочний',
        category: 'tops',
        color: 'молочний',
        price: 890,
        oldPrice: null,
        out: ['L'],
        pairsWith: ['shtany-palatso-chornyy', 'zhaket-oversayz-grafit'],
        isHit: true,
        created_at: new Date()
      },
      {
        slug: 'sorochka-lliana-bila',
        title: 'Сорочка лляна біла',
        category: 'tops',
        color: 'білий',
        price: 1650,
        oldPrice: 1950,
        out: [],
        pairsWith: ['dzhynsy-pryami-blakytni'],
        isHit: false,
        created_at: new Date()
      },
      {
        slug: 'lonhsliv-rubchyk-shokolad',
        title: 'Лонгслів у рубчик шоколадний',
        category: 'tops',
        color: 'коричневий',
        price: 1120,
        oldPrice: null,
        out: ['XS', 'S'],
        pairsWith: ['spidnytsya-satynova-shampan'],
        isHit: false,
        created_at: new Date()
      },
      {
        slug: 'shtany-palatso-chornyy',
        title: 'Штани палаццо чорні',
        category: 'bottoms',
        color: 'чорний',
        price: 2200,
        oldPrice: 2600,
        out: [],
        pairsWith: ['top-bazovyy-molochnyy', 'zhaket-oversayz-grafit'],
        isHit: true,
        created_at: new Date()
      },
      {
        slug: 'dzhynsy-pryami-blakytni',
        title: 'Джинси прямого крою блакитні',
        category: 'bottoms',
        color: 'блакитний',
        price: 2350,
        oldPrice: null,
        out: ['L'],
        pairsWith: ['sorochka-lliana-bila', 'trench-klasychnyy-pisochnyy'],
        isHit: false,
        created_at: new Date()
      },
      {
        slug: 'spidnytsya-satynova-shampan',
        title: 'Спідниця сатинова шампань',
        category: 'bottoms',
        color: 'бежевий',
        price: 1850,
        oldPrice: null,
        out: [],
        pairsWith: ['lonhsliv-rubchyk-shokolad'],
        isHit: false,
        created_at: new Date()
      },
      {
        slug: 'trench-klasychnyy-pisochnyy',
        title: 'Тренч класичний пісочний',
        category: 'outerwear',
        color: 'пісочний',
        price: 4800,
        oldPrice: 5400,
        out: ['XS'],
        pairsWith: ['suknya-mili-bezheva', 'dzhynsy-pryami-blakytni'],
        isHit: true,
        created_at: new Date()
      },
      {
        slug: 'zhaket-oversayz-grafit',
        title: 'Жакет оверсайз графіт',
        category: 'outerwear',
        color: 'сірий',
        price: 3600,
        oldPrice: null,
        out: [],
        pairsWith: ['top-bazovyy-molochnyy', 'shtany-palatso-chornyy'],
        isHit: false,
        created_at: new Date()
      }
    ];
    await products.insertMany(docs);
  }
}

// Перевірка даних товару. Невалідні дані = помилка українською
function cleanProduct(data) {
  if (typeof data !== 'object' || data === null) {
    throw new Error('Некоректні дані');
  }

  const {
    slug,
    title,
    category,
    color,
    price,
    oldPrice = null,
    out = [],
    pairsWith = [],
    isHit = false
  } = data;

  const allowedCategories = ['dresses', 'tops', 'bottoms', 'outerwear'];
  const allowedSizes = ['XS', 'S', 'M', 'L'];

  if (typeof slug !== 'string' || slug.trim() === '' || slug.length > 60) {
    throw new Error('Slug: непорожній текст до 60 символів');
  }
  if (typeof title !== 'string' || title.trim() === '' || title.length > 50) {
    throw new Error('Назва: непорожній текст до 50 символів');
  }
  if (typeof category !== 'string' || !allowedCategories.includes(category)) {
    throw new Error('Категорія: одне зі значень dresses, tops, bottoms, outerwear');
  }
  if (typeof color !== 'string' || color.trim() === '' || color.length > 30) {
    throw new Error('Колір: непорожній текст до 30 символів');
  }
  if (typeof price !== 'number' || Number.isNaN(price) || !(price > 0)) {
    throw new Error('Ціна: число більше нуля');
  }
  if (oldPrice !== null && (typeof oldPrice !== 'number' || Number.isNaN(oldPrice) || !(oldPrice > 0))) {
    throw new Error('Стара ціна: число більше нуля або null');
  }
  if (!Array.isArray(out) || out.some((s) => typeof s !== 'string' || !allowedSizes.includes(s))) {
    throw new Error('Відсутні розміри: масив зі значень XS, S, M, L');
  }
  if (!Array.isArray(pairsWith) || pairsWith.some((p) => typeof p !== 'string' || p.trim() === '' || p.length > 60)) {
    throw new Error('З чим поєднувати: масив непорожніх рядків (slug) до 60 символів');
  }
  if (typeof isHit !== 'boolean') {
    throw new Error('Хіт продажів: логічне значення true або false');
  }

  return {
    slug: slug.trim(),
    title: title.trim(),
    category,
    color: color.trim(),
    price,
    oldPrice,
    out,
    pairsWith: pairsWith.map((p) => p.trim()),
    isHit
  };
}

// id приходить рядком; перевіряємо формат і перетворюємо на ObjectId
function toObjectId(id) {
  if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) {
    throw new Error('Некоректний id');
  }
  return new ObjectId(id);
}

// У вікно віддаємо id як рядок
function out(doc) {
  const { _id, ...rest } = doc;
  return { id: String(_id), ...rest };
}

// ---- Колекція 1: товари (products) ----
async function listProducts() {
  const d = await connect();
  const docs = await d.collection(PRODUCTS).find({}).sort({ title: 1 }).toArray();
  return docs.map(out);
}

// Отримання товарів за обраним кольором із безпечною перевіркою аргументу
async function listProductsByColor(color) {
  const d = await connect();
  if (typeof color !== 'string' || color.length > 30) {
    throw new Error('Колір: текст до 30 символів');
  }
  const cleanColor = color.trim();
  const query = cleanColor === '' ? {} : { color: cleanColor };
  const docs = await d.collection(PRODUCTS).find(query).sort({ title: 1 }).toArray();
  return docs.map(out);
}

async function createProduct(data) {
  const d = await connect();
  const doc = { ...cleanProduct(data), created_at: new Date() };
  const res = await d.collection(PRODUCTS).insertOne(doc);
  return out({ _id: res.insertedId, ...doc });
}

async function updateProduct(id, data) {
  const d = await connect();
  const res = await d.collection(PRODUCTS).updateOne(
    { _id: toObjectId(id) },
    { $set: cleanProduct(data) }
  );
  if (res.matchedCount === 0) throw new Error('Товар не знайдено');
  return { id };
}

async function removeProduct(id) {
  const d = await connect();
  const res = await d.collection(PRODUCTS).deleteOne({ _id: toObjectId(id) });
  if (res.deletedCount === 0) throw new Error('Товар не знайдено');
  return { id };
}

// ---- Колекція 2: образи (looks) ----
async function addLook(data) {
  const d = await connect();
  if (typeof data !== 'object' || data === null) {
    throw new Error('Некоректні дані образу');
  }
  const { slug, title, items, discount = 0 } = data;

  if (typeof slug !== 'string' || slug.trim() === '' || slug.length > 60) {
    throw new Error('Slug образу: непорожній текст до 60 символів');
  }
  if (typeof title !== 'string' || title.trim() === '' || title.length > 50) {
    throw new Error('Назва образу: непорожній текст до 50 символів');
  }
  if (!Array.isArray(items) || items.length === 0 || items.some((i) => typeof i !== 'string' || i.trim() === '')) {
    throw new Error('Товари в образі: непорожній масив рядків (slug товарів)');
  }
  if (typeof discount !== 'number' || Number.isNaN(discount) || discount < 0 || discount > 100) {
    throw new Error('Знижка: число від 0 до 100');
  }

  const doc = {
    slug: slug.trim(),
    title: title.trim(),
    items: items.map((i) => i.trim()),
    discount,
    created_at: new Date()
  };
  const res = await d.collection(LOOKS).insertOne(doc);
  return out({ _id: res.insertedId, ...doc });
}

async function listLooks() {
  const d = await connect();
  const docs = await d.collection(LOOKS).find({}).sort({ created_at: -1 }).limit(50).toArray();
  return docs.map(out);
}

async function close() {
  if (client) await client.close();
  client = null;
  db = null;
}

module.exports = {
  connect,
  close,
  listProducts,
  createProduct,
  updateProduct,
  removeProduct,
  addLook,
  listLooks
};
module.exports = {
  connect,
  close,
  listProducts,
  listProductsByColor,
  createProduct,
  updateProduct,
  removeProduct,
  addLook,
  listLooks
};