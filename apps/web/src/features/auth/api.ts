export interface AuthResult {
  ok: boolean;
}

async function post(path: string, body: unknown): Promise<AuthResult> {
  const res = await fetch(`/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok };
}

export function signUp(name: string, email: string, password: string) {
  return post("/sign-up/email", { name, email, password });
}

export function signIn(email: string, password: string) {
  return post("/sign-in/email", { email, password });
}
