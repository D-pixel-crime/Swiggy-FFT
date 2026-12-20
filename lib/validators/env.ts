import { z } from "zod";

const appEnvSchema = z.enum(["demo", "development", "staging", "production"]);

export type AppEnvironment = z.infer<typeof appEnvSchema>;

export function getAppEnvironment(): AppEnvironment {
  const parsed = appEnvSchema.safeParse(
    process.env.NEXT_PUBLIC_APP_ENV?.trim().toLowerCase(),
  );
  if (parsed.success) {
    return parsed.data;
  }
  return "demo";
}

export function getEnvironmentBadgeLabel(): string {
  const env = getAppEnvironment();
  switch (env) {
    case "development":
      return "Dev environment";
    case "staging":
      return "Staging environment";
    case "production":
      return "Production";
    case "demo":
    default:
      return "Demo environment";
  }
}
