import { NextRequest } from "next/server";
import { asObject, ok, serverError, str } from "@/lib/api";
import { getAiLearningLabMeta, syncAiLearningLab } from "@/lib/sources/ai-learning-lab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ meta: getAiLearningLabMeta() });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    let overrideDir: string | undefined;
    try {
      const body = asObject(await req.json());
      overrideDir = str(body.dir) || undefined;
    } catch {
      /* empty body allowed */
    }
    const outcome = syncAiLearningLab(overrideDir);
    return ok(outcome, { status: outcome.ok ? 200 : 400 });
  } catch (err) {
    return serverError(err);
  }
}
