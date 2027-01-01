import { AskAIError, AskRequestSchema, fetchAiQuota, getAskAI, runAsk } from "../../../lib/ask-ai.ts";
import { isStaff, type MemberRole } from "../../../lib/roles.ts";

const NO_STORE = { "Cache-Control": "no-store" };
const VIEW_AS = "X-Ryze-View-As";
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

function logAskFailure(error: unknown): void {
  if (error instanceof AskAIError) {
    const stage = error.code.startsWith("retrieval_")
      ? "retrieval"
      : error.code === "configuration"
        ? "configuration"
        : "answer_generation";
    console.error("Ask Ryze request failed", {
      stage,
      code: error.code,
      status: error.httpStatus,
      ...(error.providerDetail && { provider: error.providerDetail }),
    });
    return;
  }
  console.error("Ask Ryze request failed", { stage: "ask", code: "unexpected" });
}

/** The member's role from /me, or a response to send back when the session is not valid. */
async function memberRole(authorization: string, viewAs: string | null): Promise<{ role: MemberRole | null } | Response> {
  try {
    const response = await fetch(`${API_BASE_URL}/me`, {
      headers: { Accept: "application/json", Authorization: authorization, ...(viewAs && { [VIEW_AS]: viewAs }) },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) {
      return Response.json({ detail: "A signed-in team member is required." }, { status: 401, headers: NO_STORE });
    }
    if (!response.ok) {
      return Response.json({ detail: "Ask Ryze status is temporarily unavailable." }, { status: 502, headers: NO_STORE });
    }
    const body = (await response.json().catch(() => null)) as { role?: MemberRole } | null;
    return { role: body?.role ?? null };
  } catch {
    return Response.json({ detail: "Ask Ryze status is temporarily unavailable." }, { status: 502, headers: NO_STORE });
  }
}

/**
 * Ask Ryze status for the info popover. Everyone sees their own AI questions left today;
 * head coaches and coaches also see the models in use and the key's requests today.
 */
export async function GET(request: Request): Promise<Response> {
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) {
    return Response.json({ detail: "A signed-in session is required." }, { status: 401, headers: NO_STORE });
  }

  const viewAs = request.headers.get(VIEW_AS);
  const member = await memberRole(authorization, viewAs);
  if (member instanceof Response) return member;
  const staff = isStaff(member.role);

  try {
    const ai = getAskAI();
    const [status, aiQuestions] = await Promise.all([
      staff ? ai.getStatus() : null,
      fetchAiQuota(authorization, { viewAs }),
    ]);
    return Response.json(
      {
        mode: status?.mode ?? null,
        models: status?.models ?? [],
        requests_today: status?.requests_today ?? null,
        ai_questions: ai.countsTowardLimit ? aiQuestions : null,
        checked_at: new Date().toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof AskAIError) {
      return Response.json({ detail: error.publicMessage }, { status: error.httpStatus, headers: NO_STORE });
    }
    return Response.json(
      { detail: "Ask Ryze status is temporarily unavailable." },
      { status: 502, headers: NO_STORE },
    );
  }
}

/** Answers one question. The API checks the session when it retrieves the evidence. */
export async function POST(request: Request): Promise<Response> {
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) {
    return Response.json({ detail: "A signed-in session is required." }, { status: 401, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ detail: "A valid question is required." }, { status: 422, headers: NO_STORE });
  }
  const payload = AskRequestSchema.safeParse(body);
  if (!payload.success) {
    return Response.json({ detail: "A valid question is required." }, { status: 422, headers: NO_STORE });
  }

  try {
    const { question, chat_id: chatId = null, insight_id: insightId = null } = payload.data;
    const answer = await runAsk(question, authorization, getAskAI(), { viewAs: request.headers.get(VIEW_AS) }, chatId, insightId);
    return Response.json(answer, { headers: NO_STORE });
  } catch (error) {
    logAskFailure(error);
    if (error instanceof AskAIError) {
      return Response.json({ detail: error.publicMessage }, { status: error.httpStatus, headers: NO_STORE });
    }
    return Response.json(
      { detail: "Ryze couldn't answer right now. Try again in a moment." },
      { status: 502, headers: NO_STORE },
    );
  }
}
