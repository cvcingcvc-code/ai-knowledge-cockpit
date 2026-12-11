import { NextResponse } from "next/server";

export interface ApiError {
  error: string;
  detail?: string;
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function bad(message: string, status = 400, detail?: string) {
  return NextResponse.json<ApiError>({ error: message, detail }, { status });
}

export function serverError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  return NextResponse.json<ApiError>({ error: "服务器内部错误", detail: msg }, { status: 500 });
}

/** Narrow an unknown JSON body to a plain object. */
export function asObject(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

export function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

export function num(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return fallback;
}
