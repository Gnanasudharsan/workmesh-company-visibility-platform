/**
 * Trigger today's morning My Day digest for a demo persona against a running local API (`make dev`).
 *
 *   pnpm my-day:digest --as maya
 *
 * Signs in through the real login flow, then calls the DEMO_MODE-only POST /api/me/my-day/dev/digest.
 * The digest goes through the same outbox → BullMQ → per-recipient delivery path as the schedule,
 * and is still one per member per local day: a second run reports that today's digest exists.
 */
import { call, login, PERSONAS } from "./copilot-try";

async function main() {
  const i = process.argv.indexOf("--as");
  const persona = i >= 0 ? process.argv[i + 1] : undefined;
  if (!persona || !PERSONAS[persona]) {
    console.error(`usage: pnpm my-day:digest --as <${Object.keys(PERSONAS).join("|")}>`);
    process.exit(1);
  }
  const session = await login(persona);
  const res = (await call(session, "POST", "/me/my-day/dev/digest", {})) as { queued: boolean; localDate: string };
  console.log(res.queued ? `Queued ${persona}'s digest for ${res.localDate}. It appears in their notifications in a few seconds.` : `${persona} already has a digest for ${res.localDate}.`);
}

main().catch((err: unknown) => {
  console.error(`my-day:digest: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
