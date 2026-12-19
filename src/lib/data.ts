export type MessageKind = "text" | "file" | "image";

export interface Message {
  id: string;
  from: string; // "me" or sender name
  kind: MessageKind;
  text?: string;
  fileName?: string;
  fileSize?: string;
  imageUrl?: string;
  time: string;
  status?: "sent" | "delivered" | "read";
  /** emoji → jumlah; `mine` = emoji yang kupilih */
  reactions?: Record<string, { count: number; mine: boolean }>;
}

export interface Conversation {
  id: string;
  name: string;
  type: "direct" | "group";
  preview: string;
  time: string;
  unread: number;
  online?: boolean;
  members?: number;
  onlineMembers?: number;
  messages: Message[];
}

export const conversations: Conversation[] = [
  {
    id: "c1",
    name: "Programming Squad",
    type: "group",
    preview: "Andi: Oke siap!",
    time: "14:32",
    unread: 12,
    members: 8,
    onlineMembers: 3,
    messages: [
      { id: "m1", from: "Andi Pratama", kind: "text", text: "Guys, update terbaru untuk fitur realtime chat sudah selesai! 🚀", time: "14:20" },
      { id: "m2", from: "me", kind: "text", text: "Mantap! Bisa share screenshotnya?", time: "14:21", status: "read" },
      { id: "m3", from: "Andi Pratama", kind: "file", fileName: "realtime-chat-v2.zip", fileSize: "2.4 MB", time: "14:24" },
      { id: "m4", from: "Budi Santoso", kind: "text", text: "Keren! 🔥\nSudah di deploy kah?", time: "14:30" },
      { id: "m5", from: "me", kind: "text", text: "Belum, masih testing. Nanti kalau sudah aku kabarin ya 👍", time: "14:31", status: "delivered" },
    ],
  },
  {
    id: "c2",
    name: "Sarah Wijaya",
    type: "direct",
    preview: "Makasih ya! 🙏",
    time: "14:28",
    unread: 1,
    online: true,
    messages: [
      { id: "m1", from: "Sarah Wijaya", kind: "text", text: "Halo! Desain dashboard-nya sudah aku review.", time: "14:10" },
      { id: "m2", from: "me", kind: "text", text: "Sip, ada catatan?", time: "14:12", status: "read" },
      { id: "m3", from: "Sarah Wijaya", kind: "text", text: "Makasih ya! 🙏", time: "14:28" },
    ],
  },
  {
    id: "c3",
    name: "Budi Santoso",
    type: "direct",
    preview: "File-nya udah aku upload",
    time: "13:45",
    unread: 2,
    online: true,
    messages: [
      { id: "m1", from: "Budi Santoso", kind: "text", text: "File-nya udah aku upload ke drive.", time: "13:45" },
    ],
  },
  {
    id: "c4",
    name: "Project Alpha",
    type: "group",
    preview: "Rizky: Deploy malam ini?",
    time: "12:20",
    unread: 5,
    members: 12,
    onlineMembers: 5,
    messages: [
      { id: "m1", from: "Rizky Maulana", kind: "text", text: "Deploy malam ini?", time: "12:20" },
    ],
  },
  {
    id: "c5",
    name: "Rina Devita",
    type: "direct",
    preview: "Oke, nanti ku cek",
    time: "11:50",
    unread: 0,
    messages: [
      { id: "m1", from: "me", kind: "text", text: "Rin, tolong cek PR-nya ya.", time: "11:48", status: "read" },
      { id: "m2", from: "Rina Devita", kind: "text", text: "Oke, nanti ku cek", time: "11:50" },
    ],
  },
  {
    id: "c6",
    name: "Design Team",
    type: "group",
    preview: "Dewi: Ini hasil desainnya",
    time: "10:35",
    unread: 0,
    members: 6,
    onlineMembers: 2,
    messages: [
      { id: "m1", from: "Dewi Lestari", kind: "text", text: "Ini hasil desainnya", time: "10:35" },
    ],
  },
  {
    id: "c7",
    name: "Admin Team",
    type: "group",
    preview: "System: Maintenance in 1h",
    time: "09:20",
    unread: 0,
    members: 4,
    onlineMembers: 1,
    messages: [
      { id: "m1", from: "System", kind: "text", text: "Maintenance in 1h", time: "09:20" },
    ],
  },
  {
    id: "c8",
    name: "Fajar Kurniawan",
    type: "direct",
    preview: "Siap, terima kasih",
    time: "Kemarin",
    unread: 0,
    messages: [
      { id: "m1", from: "Fajar Kurniawan", kind: "text", text: "Siap, terima kasih", time: "20:10" },
    ],
  },
  {
    id: "c9",
    name: "Nadia Putri",
    type: "direct",
    preview: "Good morning! ☀️",
    time: "Kemarin",
    unread: 0,
    online: true,
    messages: [
      { id: "m1", from: "Nadia Putri", kind: "text", text: "Good morning! ☀️", time: "07:30" },
    ],
  },
  {
    id: "c10",
    name: "Support Center",
    type: "direct",
    preview: "Terima kasih sudah...",
    time: "Kemarin",
    unread: 0,
    messages: [
      { id: "m1", from: "Support Center", kind: "text", text: "Terima kasih sudah menghubungi kami.", time: "16:00" },
    ],
  },
];

export const autoReplies = [
  "Oke, noted! 👍",
  "Siap, nanti aku kabari ya.",
  "Hehe, mantap 🔥",
  "Boleh, kita bahas di meeting nanti.",
  "Sudah aku cek, aman kok ✅",
];

export interface Activity {
  id: string;
  title: string;
  subtitle: string;
  time: string;
  kind: "message" | "group" | "delivery" | "user";
}

export const activities: Activity[] = [
  { id: "a1", title: "Sarah Wijaya sent a message", subtitle: "in Project Team", time: "2m ago", kind: "message" },
  { id: "a2", title: "Budi Santoso joined a group", subtitle: "Frontend Dev", time: "5m ago", kind: "group" },
  { id: "a3", title: "Delivery completed", subtitle: "Order #INV-00124", time: "8m ago", kind: "delivery" },
  { id: "a4", title: "New user registered", subtitle: "andi_pratama@example.com", time: "12m ago", kind: "user" },
];

export const messageSeries = [
  { day: "Mon", value: 32000 },
  { day: "Tue", value: 45000 },
  { day: "Wed", value: 38000 },
  { day: "Thu", value: 62000 },
  { day: "Fri", value: 78000 },
  { day: "Sat", value: 66000 },
  { day: "Sun", value: 85000 },
];

export const activeUsersSeries = [
  { day: "Mon", value: 1800 },
  { day: "Tue", value: 1850 },
  { day: "Wed", value: 2600 },
  { day: "Thu", value: 2300 },
  { day: "Fri", value: 2150 },
  { day: "Sat", value: 2450 },
  { day: "Sun", value: 2380 },
];

export interface Notif {
  id: string;
  title: string;
  body: string;
  time: string;
  category: "message" | "group" | "contact" | "tracking" | "system";
  read: boolean;
  /** ISO time bila dari backend; time di atas sudah berupa teks relatif */
  createdAt?: string;
}

export const notifications: Notif[] = [
  { id: "n1", title: "Pesan baru dari Sarah Wijaya", body: "Makasih ya! 🙏", time: "2 menit lalu", category: "message", read: false },
  { id: "n2", title: "Undangan grup", body: "Kamu diundang ke grup Frontend Dev", time: "10 menit lalu", category: "group", read: false },
  { id: "n3", title: "Update pelacakan", body: "Kurir Andi Pratama mendekati lokasi tujuan", time: "25 menit lalu", category: "tracking", read: false },
  { id: "n4", title: "Pengumuman sistem", body: "Maintenance terjadwal pukul 23:00 WIB", time: "1 jam lalu", category: "system", read: true },
  { id: "n5", title: "Reaksi pesan", body: "Budi Santoso bereaksi 🔥 pada pesanmu", time: "2 jam lalu", category: "message", read: true },
];

export interface Person {
  id: string;
  name: string;
  email: string;
  role: string;
  online: boolean;
  status: "active" | "suspended";
}

export const people: Person[] = [
  { id: "u1", name: "Sarah Wijaya", email: "sarah@example.com", role: "Admin", online: true, status: "active" },
  { id: "u2", name: "Budi Santoso", email: "budi@example.com", role: "Moderator", online: true, status: "active" },
  { id: "u3", name: "Andi Pratama", email: "andi_pratama@example.com", role: "Staff", online: true, status: "active" },
  { id: "u4", name: "Rina Devita", email: "rina@example.com", role: "User", online: false, status: "active" },
  { id: "u5", name: "Fajar Kurniawan", email: "fajar@example.com", role: "User", online: false, status: "active" },
  { id: "u6", name: "Nadia Putri", email: "nadia@example.com", role: "User", online: true, status: "active" },
  { id: "u7", name: "Rizky Maulana", email: "rizky@example.com", role: "Staff", online: false, status: "suspended" },
  { id: "u8", name: "Dewi Lestari", email: "dewi@example.com", role: "Super Admin", online: true, status: "active" },
];

export interface Courier {
  id: string;
  name: string;
  code: string;
  vehicle: string;
  order: string;
}

export const couriers: Courier[] = [
  { id: "d1", name: "Andi Pratama", code: "DR-042", vehicle: "Motor", order: "#INV-00124" },
  { id: "d2", name: "Rizky Maulana", code: "DR-017", vehicle: "Van", order: "#INV-00131" },
  { id: "d3", name: "Fajar Kurniawan", code: "DR-063", vehicle: "Motor", order: "#INV-00137" },
];

// Rute simulasi di Jakarta [lat, lng]
export const routes: Record<string, [number, number][]> = {
  d1: [
    [-6.2297, 106.8231], [-6.2235, 106.8265], [-6.2188, 106.8302], [-6.2142, 106.8338],
    [-6.2098, 106.8395], [-6.2051, 106.8442], [-6.2004, 106.8478], [-6.1958, 106.8520],
  ],
  d2: [
    [-6.2615, 106.8106], [-6.2552, 106.8150], [-6.2480, 106.8198], [-6.2410, 106.8250],
    [-6.2340, 106.8300], [-6.2270, 106.8356], [-6.2201, 106.8410],
  ],
  d3: [
    [-6.1754, 106.8272], [-6.1810, 106.8310], [-6.1872, 106.8360], [-6.1930, 106.8415],
    [-6.1988, 106.8470], [-6.2040, 106.8520],
  ],
};
