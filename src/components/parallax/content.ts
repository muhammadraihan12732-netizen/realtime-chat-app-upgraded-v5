import {
  BarChart3,
  Bell,
  CheckCheck,
  Database,
  Flag,
  HardDrive,
  LayoutDashboard,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Radio,
  Send,
  Server,
  Settings,
  ShieldCheck,
  User,
  Users,
  Globe,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type MockKind = "chat" | "map" | "chart" | "notif" | "group" | "privacy" | "admin";

/* ───────── 1. Kartu modul (fan-out) ───────── */
export interface ModuleCard {
  name: string;
  note: string;
  href: string;
  icon: LucideIcon;
  tone: string;
  tint: string;
}

/** 11 kartu; indeks tengah (5) = Chat → kartu paling menonjol. */
export const MODULES: ModuleCard[] = [
  { name: "Kontak", note: "8 orang", href: "/contacts", icon: User, tone: "bg-sky-100 text-sky-600", tint: "from-sky-500/20 to-cyan-500/10" },
  { name: "Grup", note: "4 grup aktif", href: "/groups", icon: Users, tone: "bg-blue-100 text-blue-600", tint: "from-blue-500/20 to-sky-500/10" },
  { name: "Notifikasi", note: "3 belum dibaca", href: "/notifications", icon: Bell, tone: "bg-orange-100 text-orange-600", tint: "from-orange-500/20 to-amber-500/10" },
  { name: "Analitik", note: "7 hari terakhir", href: "/analytics", icon: BarChart3, tone: "bg-rose-100 text-rose-600", tint: "from-rose-500/20 to-pink-500/10" },
  { name: "Pengaturan", note: "Profil & privasi", href: "/settings", icon: Settings, tone: "bg-slate-100 text-slate-600", tint: "from-slate-500/20 to-slate-400/10" },
  { name: "Chat", note: "10 percakapan", href: "/chat", icon: MessageCircle, tone: "bg-violet-100 text-violet-600", tint: "from-violet-500/30 to-indigo-500/20" },
  { name: "Tracking", note: "3 kurir live", href: "/tracking", icon: MapPin, tone: "bg-emerald-100 text-emerald-600", tint: "from-emerald-500/20 to-teal-500/10" },
  { name: "Tautan undangan", note: "Gabung ke grup", href: "/groups", icon: Link2, tone: "bg-teal-100 text-teal-600", tint: "from-teal-500/20 to-emerald-500/10" },
  { name: "Bagikan lokasi", note: "Dengan persetujuan", href: "/tracking", icon: Navigation, tone: "bg-green-100 text-green-600", tint: "from-green-500/20 to-lime-500/10" },
  { name: "Panel admin", note: "Peran & akses", href: "/admin", icon: ShieldCheck, tone: "bg-fuchsia-100 text-fuchsia-600", tint: "from-fuchsia-500/20 to-purple-500/10" },
  { name: "Laporan", note: "Tinjau pesan", href: "/admin", icon: Flag, tone: "bg-amber-100 text-amber-600", tint: "from-amber-500/20 to-yellow-500/10" },
];

/* ───────── 2. Fitur unggulan (stacked cards) ───────── */
export interface Feature {
  title: string;
  desc: string;
  points: string[];
  icon: LucideIcon;
  tone: string;
  tint: string;
  kind: MockKind;
}

export const FEATURES: Feature[] = [
  {
    title: "Chat yang terasa langsung",
    desc: "Pesan, file, dan reaksi sampai seketika — kamu selalu tahu apakah pesanmu sudah terkirim, diterima, atau dibaca.",
    points: ["Status terkirim, diterima, dibaca", "Indikator sedang mengetik", "Kirim file dan gambar"],
    icon: MessageCircle,
    tone: "bg-violet-100 text-violet-600",
    tint: "from-violet-500/15 to-indigo-500/5",
    kind: "chat",
  },
  {
    title: "Grup yang gampang dikumpulkan",
    desc: "Ajak tim lewat tautan undangan, lalu lihat siapa saja yang sedang online tanpa membuka daftar anggota.",
    points: ["Gabung lewat tautan undangan", "Anggota online terlihat langsung", "Satu tempat untuk obrolan tim"],
    icon: Users,
    tone: "bg-sky-100 text-sky-600",
    tint: "from-sky-500/15 to-blue-500/5",
    kind: "group",
  },
  {
    title: "Tracking dengan persetujuan",
    desc: "Lokasi baru dibagikan setelah ada persetujuan eksplisit. Orang lain bisa memantau lewat tautan peta publik.",
    points: ["Persetujuan sebelum berbagi lokasi", "Tautan peta publik", "Area geofence untuk notifikasi"],
    icon: MapPin,
    tone: "bg-emerald-100 text-emerald-600",
    tint: "from-emerald-500/15 to-teal-500/5",
    kind: "map",
  },
  {
    title: "Privasi di tanganmu",
    desc: "Atur siapa yang melihat apa, kelola sesi login, dan unduh atau hapus data akunmu kapan saja.",
    points: ["Pengaturan privasi & notifikasi", "Sesi login dan ganti password", "Ekspor atau hapus data akun"],
    icon: Lock,
    tone: "bg-fuchsia-100 text-fuchsia-600",
    tint: "from-fuchsia-500/15 to-purple-500/5",
    kind: "privacy",
  },
];

/* ───────── 3. Mockup antarmuka (baris parallax 3D) ───────── */
export interface Mockup {
  id: string;
  title: string;
  tag: string;
  icon: LucideIcon;
  metric: string;
  kind: MockKind;
  href: string;
  linkLabel: string;
  tint: string;
  desc: string;
}

export const MOCKUPS: Mockup[] = [
  {
    id: "chat",
    title: "Percakapan realtime",
    tag: "Chat",
    icon: MessageCircle,
    metric: "10 percakapan",
    kind: "chat",
    href: "/chat",
    linkLabel: "Chat",
    tint: "from-violet-500/20 to-indigo-500/10",
    desc: "Obrolan pribadi dan grup dengan status pesan, reaksi emoji, dan pengiriman file dalam satu jendela.",
  },
  {
    id: "tracking",
    title: "Pelacakan kurir live",
    tag: "Tracking",
    icon: MapPin,
    metric: "3 kurir aktif",
    kind: "map",
    href: "/tracking",
    linkLabel: "Tracking",
    tint: "from-emerald-500/20 to-teal-500/10",
    desc: "Pantau posisi kurir di peta dan bagikan tautan publik supaya penerima ikut melihat perjalanannya.",
  },
  {
    id: "analytics",
    title: "Analitik pesan",
    tag: "Analitik",
    icon: BarChart3,
    metric: "85.230 pesan",
    kind: "chart",
    href: "/analytics",
    linkLabel: "Analitik",
    tint: "from-sky-500/20 to-indigo-500/10",
    desc: "Grafik aktivitas pesan dan pengguna aktif per hari, lengkap dengan perbandingan minggu ke minggu.",
  },
  {
    id: "notifications",
    title: "Pusat notifikasi",
    tag: "Notifikasi",
    icon: Bell,
    metric: "3 baru",
    kind: "notif",
    href: "/notifications",
    linkLabel: "Notifikasi",
    tint: "from-orange-500/20 to-amber-500/10",
    desc: "Pesan baru, undangan grup, dan update pelacakan terkumpul rapi. Tandai dibaca dengan satu klik.",
  },
  {
    id: "groups",
    title: "Grup tim",
    tag: "Grup",
    icon: Users,
    metric: "8 anggota · 3 online",
    kind: "group",
    href: "/groups",
    linkLabel: "Grup",
    tint: "from-blue-500/20 to-sky-500/10",
    desc: "Kelola anggota, bagikan tautan undangan, dan lihat siapa yang sedang aktif di setiap grup.",
  },
  {
    id: "privacy",
    title: "Privasi & keamanan",
    tag: "Pengaturan",
    icon: Lock,
    metric: "Kamu yang atur",
    kind: "privacy",
    href: "/settings",
    linkLabel: "Pengaturan",
    tint: "from-fuchsia-500/20 to-purple-500/10",
    desc: "Atur privasi, notifikasi, password, dan sesi login dari satu halaman pengaturan.",
  },
  {
    id: "admin",
    title: "Panel admin",
    tag: "Admin",
    icon: ShieldCheck,
    metric: "Peran & laporan",
    kind: "admin",
    href: "/admin",
    linkLabel: "Panel admin",
    tint: "from-rose-500/20 to-orange-500/10",
    desc: "Kelola pengguna, atur peran akses, dan tinjau laporan pesan yang masuk dari anggota.",
  },
];

/* ───────── 4. Perjalanan sebuah pesan (scroll horizontal) ───────── */
export interface JourneyStep {
  title: string;
  desc: string;
  chip: string;
  icon: LucideIcon;
  color: string;
}

export const JOURNEY: JourneyStep[] = [
  { title: "Kamu menekan kirim", desc: "Pesan langsung masuk lewat koneksi Socket.IO yang sudah terbuka — tanpa muat ulang halaman.", chip: "Socket.IO", icon: Send, color: "#6366f1" },
  { title: "Server memeriksa", desc: "API memastikan sesimu valid, batas kecepatan kirim belum terlampaui, dan kamu anggota percakapan itu.", chip: "Auth + rate limit", icon: ShieldCheck, color: "#0ea5e9" },
  { title: "Pesan tersimpan", desc: "Isi pesan ditulis ke database lewat Prisma, jadi riwayatnya aman walau kamu berpindah perangkat.", chip: "PostgreSQL", icon: Database, color: "#10b981" },
  { title: "Disebarkan ke semua", desc: "Adapter Redis meneruskan pesan ke setiap server, lalu ke semua anggota yang ada di percakapan.", chip: "Redis pub/sub", icon: Radio, color: "#f43f5e" },
  { title: "Sampai & dibaca", desc: "Penerima melihat pesan, statusmu berubah dari terkirim ke dibaca, dan notifikasi muncul bila mereka sedang di halaman lain.", chip: "Status & notifikasi", icon: CheckCheck, color: "#f59e0b" },
];

/* ───────── 5. Arsitektur sistem ───────── */
export interface FlowNode {
  id: string;
  col: 0 | 1 | 2;
  icon: LucideIcon;
  tag: string;
  title: string;
  body: string;
  color: string;
}

export const FLOW_NODES: FlowNode[] = [
  { id: "web", col: 0, icon: LayoutDashboard, tag: "Aplikasi web", title: "Next.js + React", body: "Dashboard, chat, dan tracking. Tampil langsung dengan data contoh bila backend belum tersambung.", color: "#6366f1" },
  { id: "public", col: 0, icon: Globe, tag: "Tautan publik", title: "Peta & undangan", body: "Halaman /track dan /join yang bisa dibuka tanpa login oleh orang yang kamu undang.", color: "#10b981" },
  { id: "api", col: 1, icon: Server, tag: "Inti sistem", title: "Express + Socket.IO", body: "Autentikasi, ruang percakapan, batas kecepatan, presence, dan semua endpoint REST.", color: "#4f46e5" },
  { id: "pg", col: 2, icon: Database, tag: "Database", title: "PostgreSQL", body: "Pengguna, pesan, grup, laporan, dan riwayat tracking lewat Prisma.", color: "#0ea5e9" },
  { id: "redis", col: 2, icon: Zap, tag: "Cache & pub/sub", title: "Redis", body: "Menyebarkan event antar server, menyimpan presence, dan menghitung batas kecepatan.", color: "#f43f5e" },
  { id: "s3", col: 2, icon: HardDrive, tag: "Penyimpanan file", title: "MinIO / S3", body: "File dan gambar yang dikirim di chat, diunggah langsung lewat tautan bertanda tangan.", color: "#f59e0b" },
];

export const FLOW_EDGES: { id: string; from: string; to: string; color: string }[] = [
  { id: "e-web-api", from: "web", to: "api", color: "#6366f1" },
  { id: "e-public-api", from: "public", to: "api", color: "#10b981" },
  { id: "e-api-pg", from: "api", to: "pg", color: "#0ea5e9" },
  { id: "e-api-redis", from: "api", to: "redis", color: "#f43f5e" },
  { id: "e-api-s3", from: "api", to: "s3", color: "#f59e0b" },
];

/* ───────── 6. Teknologi (marquee) ───────── */
export const TECH_TOP = ["Next.js 14", "React 18", "TypeScript", "Tailwind CSS", "Framer Motion", "Zustand", "Recharts", "Leaflet", "Socket.IO client"];
export const TECH_BOTTOM = ["Express", "Socket.IO", "Prisma", "PostgreSQL", "Redis", "MinIO", "Nginx", "Docker", "Zod", "Vitest"];

/* ───────── 7. Navigasi titik section ───────── */
export const SECTIONS = [
  { id: "hero", label: "Pembuka" },
  { id: "stats", label: "Ringkasan" },
  { id: "modul", label: "Modul" },
  { id: "fitur", label: "Fitur" },
  { id: "antarmuka", label: "Antarmuka" },
  { id: "perjalanan", label: "Perjalanan pesan" },
  { id: "arsitektur", label: "Arsitektur" },
  { id: "teknologi", label: "Teknologi" },
];
