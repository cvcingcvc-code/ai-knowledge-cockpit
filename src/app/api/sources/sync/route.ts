import { ok, serverError } from "@/lib/api";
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

export async function POST() {
  try {
    // Security: never accept arbitrary filesystem paths from HTTP request body.
    // Source directory is strictly controlled via AI_LEARNING_LAB_DIR or settings table.
    const outcome = syncAiLearningLab();
    return ok(outcome, { status: outcome.ok ? 200 : 400 });
  } catch (err) {
    return serverError(err);
  }
}
