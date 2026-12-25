import { faker } from "@faker-js/faker";
import { prisma } from "../src/shared/db/prisma";

const ORDER_COUNT = 5000;
const SHIPPING_FEE = 50;

const statusWeights = [
  { weight: 15, value: "confirmed" as const },
  { weight: 15, value: "shipped" as const },
  { weight: 60, value: "delivered" as const },
  { weight: 10, value: "cancelled" as const },
];

const ratingWeights = [
  { weight: 1, value: 1 },
  { weight: 1, value: 2 },
  { weight: 2, value: 3 },
  { weight: 4, value: 4 },
  { weight: 6, value: 5 },
];

const brandNames = ["Nike", "Adidas", "Puma", "New Balance", "Reebok", "Converse"];

const modelNames = [
  "Air Runner",
  "Court Classic",
  "Street Flex",
  "Trail Blazer",
  "Pulse Racer",
  "Retro High",
  "Aero Lite",
  "Boost Sprint",
  "Urban Glide",
  "Cloud Step",
  "Velocity Pro",
  "Metro Low",
  "Summit Trek",
  "Swift Jogger",
  "Legacy 90",
  "Flash Court",
  "Terra Grip",
  "Neon Dash",
  "Vintage Slip",
  "Apex Runner",
  "Cruise Low",
  "Rally Mid",
  "Orbit Fly",
  "Stride Max",
  "Echo Walker",
  "Drift Low",
  "Nova Boost",
  "Prime Court",
  "Rapid Run",
  "Zen Flex",
];

const colors = ["black", "white", "red", "blue", "grey", "green", "navy", "beige"];
const sizes = ["39", "40", "41", "42", "43", "44", "45"];
const categories = ["men", "women", "kids"] as const;
const positions = ["front", "side", "top"] as const;

async function main() {
  faker.seed(42); // نفس الأرقام العشوائية في كل تشغيل

  // نمسح كل الجداول عشان السكريبت يتشغل أكتر من مرة
  await prisma.$executeRaw`
    TRUNCATE TABLE "order_items", "orders", "cart_items", "carts", "reviews",
      "wishlist_items", "variants", "product_images", "products", "brands", "users"
    RESTART IDENTITY CASCADE`;

  const brands = await prisma.brand.createManyAndReturn({
    data: brandNames.map((name) => ({ name })),
  });

  for (const modelName of modelNames) {
    const brand = faker.helpers.arrayElement(brands);
    const name = `${brand.name} ${modelName}`;
    const productColors = faker.helpers.arrayElements(colors, 2);
    const productSizes = faker.helpers.arrayElements(sizes, 2);

    await prisma.product.create({
      data: {
        name,
        description: `${name}: comfortable everyday sneakers with a durable sole.`,
        brandId: brand.id,
        category: faker.helpers.arrayElement(categories),
        price: faker.number.int({ min: 16, max: 90 }) * 50,
        variants: {
          create: productColors.flatMap((color) =>
            productSizes.map((size) => ({
              color,
              size,
              stock: faker.number.int({ min: 0, max: 40 }),
            })),
          ),
        },
        images: {
          create: productColors.flatMap((color) =>
            positions.map((position) => ({
              color,
              position,
              url: `https://placehold.co/800x800/png?text=${encodeURIComponent(`${name} ${color} ${position}`)}`,
            })),
          ),
        },
      },
    });
  }

  // مستخدمين: أدمن واحد + 1000 عميل
  await prisma.user.createMany({
    data: [
      {
        email: "admin@sneakery.com",
        name: "Admin",
        role: "admin",
        passwordHash: "seed-placeholder",
      },
      ...Array.from({ length: 1000 }, (_, i) => ({
        email: `user${i + 1}@example.com`,
        name: faker.person.fullName(),
        phone: `01${faker.string.numeric(9)}`,
        address: `${faker.location.streetAddress()}, ${faker.location.city()}`,
        passwordHash: "seed-placeholder",
      })),
    ],
  });
  const customers = await prisma.user.findMany({ where: { role: "customer" } });

  // طلبات: كل طلب فيه 1 لـ 3 عناصر، ونسخ من الاسم والسعر وقت الشراء
  const variants = await prisma.variant.findMany({ include: { product: true } });
  const soldByProduct = new Map<number, number>();
  const deliveredPairs: { userId: number; productId: number; date: Date }[] = [];

  const makeOrder = async () => {
    const customer = faker.helpers.arrayElement(customers);
    const picks = faker.helpers.arrayElements(variants, { min: 1, max: 3 }).map((variant) => ({
      variant,
      quantity: faker.number.int({ min: 1, max: 2 }),
    }));
    const subtotal = picks.reduce(
      (sum, { variant, quantity }) => sum + variant.product.price * quantity,
      0,
    );
    const status = faker.helpers.weightedArrayElement(statusWeights);
    const createdAt = faker.date.recent({ days: 90 });

    await prisma.order.create({
      data: {
        userId: customer.id,
        status,
        shippingFee: SHIPPING_FEE,
        total: subtotal + SHIPPING_FEE,
        customerName: customer.name,
        phone: customer.phone ?? "",
        address: customer.address ?? "",
        idempotencyKey: faker.string.uuid(),
        createdAt,
        items: {
          create: picks.map(({ variant, quantity }) => ({
            variantId: variant.id,
            productName: variant.product.name,
            size: variant.size,
            color: variant.color,
            unitPrice: variant.product.price,
            quantity,
          })),
        },
      },
    });

    for (const { variant, quantity } of picks) {
      if (status !== "cancelled") {
        soldByProduct.set(
          variant.productId,
          (soldByProduct.get(variant.productId) ?? 0) + quantity,
        );
      }
      if (status === "delivered") {
        deliveredPairs.push({ userId: customer.id, productId: variant.productId, date: createdAt });
      }
    }
  };

  for (let i = 0; i < ORDER_COUNT; i += 50) {
    await Promise.all(Array.from({ length: Math.min(50, ORDER_COUNT - i) }, () => makeOrder()));
  }

  // عدّاد المبيعات: الطلبات الملغية مش بتتحسب
  for (const [productId, count] of soldByProduct) {
    await prisma.product.update({ where: { id: productId }, data: { salesCount: count } });
  }

  // تقييمات: من اللي استلموا الطلب بس، وتقييم واحد لكل عميل على كل منتج
  const reviewed = new Set<string>();
  const reviews: {
    userId: number;
    productId: number;
    rating: number;
    comment: string;
    createdAt: Date;
  }[] = [];
  for (const pair of deliveredPairs) {
    const key = `${pair.userId}-${pair.productId}`;
    if (reviewed.has(key) || !faker.datatype.boolean({ probability: 0.3 })) continue;
    reviewed.add(key);
    reviews.push({
      userId: pair.userId,
      productId: pair.productId,
      rating: faker.helpers.weightedArrayElement(ratingWeights),
      comment: faker.lorem.sentence(),
      createdAt: pair.date,
    });
  }
  await prisma.review.createMany({ data: reviews });

  // المتوسط وعدد التقييمات بيتخزنوا جاهزين على المنتج
  const stats = await prisma.review.groupBy({
    by: ["productId"],
    _avg: { rating: true },
    _count: { _all: true },
  });
  for (const stat of stats) {
    await prisma.product.update({
      where: { id: stat.productId },
      data: {
        avgRating: Math.round((stat._avg.rating ?? 0) * 10) / 10,
        reviewsCount: stat._count._all,
      },
    });
  }

  // مفضلة: 300 عميل، كل واحد فيهم من 1 لـ 5 منتجات
  const productIds = (await prisma.product.findMany({ select: { id: true } })).map((p) => p.id);
  await prisma.wishlistItem.createMany({
    data: faker.helpers.arrayElements(customers, 300).flatMap((user) =>
      faker.helpers.arrayElements(productIds, { min: 1, max: 5 }).map((productId) => ({
        userId: user.id,
        productId,
      })),
    ),
  });

  console.log("brands:", await prisma.brand.count());
  console.log("products:", await prisma.product.count());
  console.log("variants:", await prisma.variant.count());
  console.log("images:", await prisma.productImage.count());
  console.log("users:", await prisma.user.count());
  console.log("orders:", await prisma.order.count());
  console.log("order items:", await prisma.orderItem.count());
  console.log("reviews:", await prisma.review.count());
  console.log("wishlist items:", await prisma.wishlistItem.count());
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
