import "server-only";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import {
  DEFAULT_DEMO_STUDENT_CODE,
  DEFAULT_DEMO_WARDEN_CODE,
  DEMO_STUDENT_COOKIE_NAME,
  type DietaryPref,
  type HostelBlock,
} from "@/lib/domain";

export interface DemoStudentProfile {
  id: string;
  profileCode: string;
  displayName: string;
  hostelBlock: HostelBlock;
  roomLabel: string | null;
  dietaryPref: DietaryPref;
}

export interface DemoWardenProfile {
  id: string;
  profileCode: string;
  displayName: string;
}

interface ProfileRow {
  id: string;
  profile_code: string;
  display_name: string;
  hostel_block: HostelBlock | null;
  room_label: string | null;
  dietary_pref: DietaryPref;
}

function mapStudentRow(row: ProfileRow): DemoStudentProfile {
  return {
    id: row.id,
    profileCode: row.profile_code,
    displayName: row.display_name,
    hostelBlock: row.hostel_block ?? "A",
    roomLabel: row.room_label,
    dietaryPref: row.dietary_pref,
  };
}

export async function listDemoStudents(): Promise<DemoStudentProfile[]> {
  const result = await query<ProfileRow>(
    `
    SELECT id, profile_code, display_name, hostel_block, room_label, dietary_pref
    FROM demo_profiles
    WHERE role = 'student'
    ORDER BY hostel_block ASC, profile_code ASC
    `,
  );
  return result.rows.map(mapStudentRow);
}

export async function findDemoStudentByCode(
  profileCode: string,
): Promise<DemoStudentProfile | null> {
  const result = await query<ProfileRow>(
    `
    SELECT id, profile_code, display_name, hostel_block, room_label, dietary_pref
    FROM demo_profiles
    WHERE role = 'student' AND profile_code = $1
    LIMIT 1
    `,
    [profileCode],
  );
  const row = result.rows[0];
  return row ? mapStudentRow(row) : null;
}

/**
 * Resolves the active demo student strictly from server-verified database rows.
 * Never trusts client-submitted userId in mutation payloads.
 */
export async function resolveActiveDemoStudent(): Promise<DemoStudentProfile | null> {
  const cookieStore = await cookies();
  const cookieCode = cookieStore.get(DEMO_STUDENT_COOKIE_NAME)?.value?.trim();

  if (cookieCode) {
    const fromCookie = await findDemoStudentByCode(cookieCode);
    if (fromCookie) {
      return fromCookie;
    }
  }

  const defaultStudent = await findDemoStudentByCode(DEFAULT_DEMO_STUDENT_CODE);
  if (defaultStudent) {
    return defaultStudent;
  }

  const fallback = await query<ProfileRow>(
    `
    SELECT id, profile_code, display_name, hostel_block, room_label, dietary_pref
    FROM demo_profiles
    WHERE role = 'student'
    ORDER BY profile_code ASC
    LIMIT 1
    `,
  );
  const row = fallback.rows[0];
  return row ? mapStudentRow(row) : null;
}

/**
 * Resolves the demo warden profile on the server for menu ownership.
 */
export async function resolveActiveDemoWarden(): Promise<DemoWardenProfile | null> {
  const preferred = await query<{
    id: string;
    profile_code: string;
    display_name: string;
  }>(
    `
    SELECT id, profile_code, display_name
    FROM demo_profiles
    WHERE role = 'warden' AND profile_code = $1
    LIMIT 1
    `,
    [DEFAULT_DEMO_WARDEN_CODE],
  );
  if (preferred.rows[0]) {
    return {
      id: preferred.rows[0].id,
      profileCode: preferred.rows[0].profile_code,
      displayName: preferred.rows[0].display_name,
    };
  }

  const fallback = await query<{
    id: string;
    profile_code: string;
    display_name: string;
  }>(
    `
    SELECT id, profile_code, display_name
    FROM demo_profiles
    WHERE role = 'warden'
    ORDER BY profile_code ASC
    LIMIT 1
    `,
  );
  const row = fallback.rows[0];
  return row
    ? {
        id: row.id,
        profileCode: row.profile_code,
        displayName: row.display_name,
      }
    : null;
}
