import "server-only";
import { isDatabaseConfigured } from "@/lib/db";
import {
  resolveActiveDemoStudent,
  type DemoStudentProfile,
} from "./demo-context";

/**
 * Resolves the active demo student strictly through the server-side cookie/DB mechanism.
 * Gracefully returns null if PostgreSQL is unavailable so prototype demo fixture
 * browsing remains usable without blocking on DB availability.
 * Never trusts client-supplied userId/studentId/profileCode values.
 */
export async function resolveOptionalActiveDemoStudent(): Promise<DemoStudentProfile | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }

  try {
    return await resolveActiveDemoStudent();
  } catch {
    return null;
  }
}
