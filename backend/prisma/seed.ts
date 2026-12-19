import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS } from "../src/config/rbac";

const prisma = new PrismaClient();
const hash = (p: string) => bcrypt.hash(p, 12);

async function seedRbac() {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await prisma.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  }
  for (const name of ROLES) {
    await prisma.role.upsert({
      where: { name },
      create: { name, description: name.replace("_", " ").toLowerCase(), permissions: { connect: ROLE_PERMISSIONS[name].map((key) => ({ key })) } },
      // Role yang sudah ada TIDAK ditimpa: izin kini bisa diedit Super Admin lewat API, dan seed ulang
      // (mis. tiap deploy) tidak boleh membatalkan perubahan itu. Hanya SUPER_ADMIN yang selalu disamakan
      // dengan semua izin, supaya izin baru otomatis dimilikinya.
      update: name === "SUPER_ADMIN" ? { permissions: { set: ROLE_PERMISSIONS[name].map((key) => ({ key })) } } : {},
    });
  }
  console.log(`✔ RBAC: ${ROLES.length} role, ${Object.keys(PERMISSIONS).length} izin`);
}

async function seedSettings() {
  const defaults: Record<string, unknown> = {
    "registration.enabled": true,
    "maintenance.enabled": false,
    "maintenance.message": "Sedang pemeliharaan, coba lagi sebentar lagi.",
    "chat.max_group_size": 256,
    "tracking.auto_stop_minutes": 15,
    "tracking.location_retention_days": 30,
    "notifications.retention_days": 90,
  };
  for (const [key, value] of Object.entries(defaults)) {
    await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as never }, update: {} });
  }
  console.log("✔ Pengaturan sistem default");
}

async function upsertUser(email: string, username: string, displayName: string, password: string, role: (typeof ROLES)[number]) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email, username, passwordHash: await hash(password), roleId: r.id, status: "ACTIVE", emailVerifiedAt: new Date(),
      profile: { create: { displayName } },
      notificationPreference: { create: {} },
    },
  });
}

async function seedAdmin() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe!12345";
  if (process.env.NODE_ENV === "production" && password === "ChangeMe!12345") {
    throw new Error("Set SEED_ADMIN_PASSWORD ke nilai yang kuat sebelum seed di production.");
  }
  await upsertUser(email, "admin", "Super Admin", password, "SUPER_ADMIN");
  console.log(`✔ Super Admin: ${email}`);
}

/** Data demo HANYA untuk development: pengguna, kontak, chat dan satu sesi tracking yang menunggu consent. */
async function seedDemo() {
  if (process.env.NODE_ENV === "production") return;
  const pw = "Password123!";
  const [alice, bob, carol, courier] = await Promise.all([
    upsertUser("alice@example.com", "alice", "Alice Wijaya", pw, "USER"),
    upsertUser("bob@example.com", "bob", "Bob Santoso", pw, "USER"),
    upsertUser("carol@example.com", "carol", "Carol Putri", pw, "MODERATOR"),
    upsertUser("kurir@example.com", "kurir_andi", "Andi Pratama", pw, "USER"),
  ]);
  const staff = await upsertUser("staff@example.com", "staff", "Staff Logistik", pw, "STAFF");

  const pairs: [string, string][] = [[alice.id, bob.id], [alice.id, carol.id], [bob.id, carol.id], [staff.id, courier.id]];
  for (const [a, b] of pairs) {
    await prisma.contact.upsert({ where: { ownerId_contactId: { ownerId: a, contactId: b } }, create: { ownerId: a, contactId: b }, update: {} });
    await prisma.contact.upsert({ where: { ownerId_contactId: { ownerId: b, contactId: a } }, create: { ownerId: b, contactId: a }, update: {} });
  }

  const directKey = [alice.id, bob.id].sort().join(":");
  let dm = await prisma.conversation.findUnique({ where: { directKey } });
  if (!dm) {
    dm = await prisma.conversation.create({
      data: { type: "DIRECT", directKey, createdById: alice.id, members: { create: [{ userId: alice.id }, { userId: bob.id }] } },
    });
    const m1 = await prisma.message.create({ data: { conversationId: dm.id, senderId: alice.id, content: "Halo Bob! Fitur chat realtime sudah jalan 🚀", receipts: { create: [{ userId: bob.id }] } } });
    await prisma.message.create({ data: { conversationId: dm.id, senderId: bob.id, content: "Mantap! Nanti aku coba.", replyToId: m1.id, receipts: { create: [{ userId: alice.id }] } } });
  }

  const group = await prisma.conversation.findFirst({ where: { type: "GROUP", name: "Programming Squad" } });
  if (!group) {
    const g = await prisma.conversation.create({
      data: {
        type: "GROUP", name: "Programming Squad", description: "Diskusi tim engineering", createdById: alice.id,
        members: { create: [{ userId: alice.id, role: "OWNER" }, { userId: bob.id }, { userId: carol.id, role: "ADMIN" }] },
      },
    });
    await prisma.message.create({ data: { conversationId: g.id, senderId: null, type: "SYSTEM", content: 'Alice Wijaya membuat grup "Programming Squad"' } });
  }

  // Sesi tracking demo: TIDAK ada koordinat sampai kurir sendiri menyetujui & mulai berbagi.
  const hasSession = await prisma.trackingSession.findFirst({ where: { orderRef: "INV-00124" } });
  if (!hasSession) {
    await prisma.trackingSession.create({
      data: {
        title: "Pengiriman INV-00124", orderRef: "INV-00124", vehicleType: "Motor",
        trackedUserId: courier.id, createdById: staff.id, destLat: -6.1958, destLng: 106.852, destRadiusM: 150,
        events: { create: { type: "CREATED", message: "Sesi dibuat, menunggu persetujuan" } },
      },
    });
  }
  console.log(`✔ Data demo (password semua akun demo: ${pw})`);
}

async function main() {
  await seedRbac();
  await seedSettings();
  await seedAdmin();
  await seedDemo();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
