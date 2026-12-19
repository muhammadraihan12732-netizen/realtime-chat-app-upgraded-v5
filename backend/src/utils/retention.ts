const DAY = 86_400_000;

/** Batas waktu penyimpanan: data lebih lama dari `days` hari dihapus. (fungsi murni → mudah diuji) */
export const retentionCutoff = (days: number, now = Date.now()) => new Date(now - days * DAY);
