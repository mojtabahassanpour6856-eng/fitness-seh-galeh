import { assertEquals } from "jsr:@std/assert@1";
import { runPasswordResetAttempt } from "./reset-attempt.ts";

function mockAdmin(options: {
  lease?: unknown;
  authError?: unknown;
  authThrows?: boolean;
  finish?: unknown;
  finishError?: unknown;
} = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const admin = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === "begin_or_resume_trainee_password_reset") return { data: options.lease ?? "acquired", error: null };
      if (name === "release_trainee_password_reset_lease") return { data: true, error: null };
      if (name === "mark_trainee_password_reset_reconciliation_required") return { data: true, error: null };
      if (name === "finish_trainee_password_reset") return { data: options.finish ?? true, error: options.finishError ?? null };
      return { data: null, error: null };
    },
    auth: { admin: { updateUserById: async () => {
      if (options.authThrows) throw new Error("transport lost");
      return { data: {}, error: options.authError ?? null };
    } } },
  };
  return { admin, calls };
}

const input = {
  userId: "00000000-0000-4000-8000-000000000001",
  requestId: "00000000-0000-4000-8000-000000000002",
  attemptId: "00000000-0000-4000-8000-000000000003",
  expectedVerifier: "test-verifier",
  password: "Disposable-Test-Password-123!",
};

Deno.test("successful provider update must be finalized exactly once", async () => {
  const { admin, calls } = mockAdmin();
  const result = await runPasswordResetAttempt({ ...input, admin });
  assertEquals(result.kind, "completed");
  assertEquals(calls.map(c => c.name), [
    "begin_or_resume_trainee_password_reset",
    "finish_trainee_password_reset",
  ]);
});

Deno.test("transport ambiguity is quarantined and never retried", async () => {
  const { admin, calls } = mockAdmin({ authThrows: true });
  const result = await runPasswordResetAttempt({ ...input, admin });
  assertEquals(result.kind, "auth_unknown");
  assertEquals(calls.map(c => c.name), [
    "begin_or_resume_trainee_password_reset",
    "mark_trainee_password_reset_reconciliation_required",
  ]);
});

Deno.test("only explicit known 422 validation response releases the lease", async () => {
  const { admin, calls } = mockAdmin({
    authError: { status: 422, name: "AuthApiError", code: "same_password" },
  });
  const result = await runPasswordResetAttempt({ ...input, admin });
  assertEquals(result.kind, "auth_rejected");
  assertEquals(calls.map(c => c.name), [
    "begin_or_resume_trainee_password_reset",
    "release_trainee_password_reset_lease",
  ]);
});

Deno.test("ambiguous provider 500 is quarantined, not treated as safe rejection", async () => {
  const { admin, calls } = mockAdmin({
    authError: { status: 500, name: "AuthApiError", code: "internal_error" },
  });
  const result = await runPasswordResetAttempt({ ...input, admin });
  assertEquals(result.kind, "auth_unknown");
  assertEquals(calls.at(-1)?.name, "mark_trainee_password_reset_reconciliation_required");
});

Deno.test("database finalization failure returns completion pending and quarantines", async () => {
  const { admin, calls } = mockAdmin({ finish: false });
  const result = await runPasswordResetAttempt({ ...input, admin });
  assertEquals(result.kind, "completion_pending");
  assertEquals(calls.at(-1)?.name, "mark_trainee_password_reset_reconciliation_required");
});

Deno.test("active lease and unknown-outcome states never call Auth", async () => {
  for (const lease of ["busy", "blocked_unknown_outcome"]) {
    const { admin, calls } = mockAdmin({ lease });
    const result = await runPasswordResetAttempt({ ...input, admin });
    assertEquals(result.kind, lease);
    assertEquals(calls.length, 1);
  }
});
