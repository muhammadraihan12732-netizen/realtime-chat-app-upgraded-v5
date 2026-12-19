export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (msg = "Permintaan tidak valid", details?: unknown) =>
  new ApiError(400, "BAD_REQUEST", msg, details);
export const unauthorized = (msg = "Autentikasi diperlukan") => new ApiError(401, "UNAUTHORIZED", msg);
export const forbidden = (msg = "Akses ditolak") => new ApiError(403, "FORBIDDEN", msg);
export const notFound = (msg = "Data tidak ditemukan") => new ApiError(404, "NOT_FOUND", msg);
export const conflict = (msg = "Data sudah ada") => new ApiError(409, "CONFLICT", msg);
export const tooMany = (msg = "Terlalu banyak permintaan, coba lagi nanti") =>
  new ApiError(429, "RATE_LIMITED", msg);
