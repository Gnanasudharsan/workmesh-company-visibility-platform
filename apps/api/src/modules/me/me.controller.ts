import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { z } from "zod";
import { Auth, NoRequestTransaction } from "../../common/decorators";
import { notFound } from "../../common/errors";
import { requireOrg, type RequestAuth } from "../../common/request-auth";
import { V } from "../../common/zod.pipe";
import { isDemo } from "../auth/auth.controller";
import { CopilotAgent, type AskResult } from "../copilot/agent";
import { copilotAuth, copilotEnabled, copilotLimit } from "../copilot/copilot.controller";
import { MyDayDigestService } from "./digest.service";
import { MyDayService } from "./my-day.service";
import { WaitingOnMeService } from "./waiting-on-me.service";

/**
 * The fixed question behind "Summarize my day". There is no user text: the copilot answers it with
 * the same read-only tools, citation validation and deadline guard as Ask the Mesh.
 */
export const MY_DAY_QUESTION =
  "Summarize my day in a few short bullet points: open blockers that are mine or on my projects, dependency problems affecting my projects, and recent updates on my projects. Cite every record you mention.";

const EMPTY = z.strictObject({});

/** The signed-in member's own My Day data. Nothing here takes another person's id. */
@Controller("me")
export class MeController {
  constructor(
    private readonly waiting: WaitingOnMeService,
    private readonly myDay: MyDayService,
    private readonly agent: CopilotAgent,
    private readonly digest: MyDayDigestService,
  ) {}

  @Get("waiting-on-me")
  waitingOnMe(@Auth() auth: RequestAuth) {
    return this.waiting.list(requireOrg(auth).ctx);
  }

  /** The deterministic brief. Safe: reading it never moves the last-visit marker. */
  @Get("my-day")
  brief(@Auth() auth: RequestAuth) {
    return this.myDay.brief(requireOrg(auth).ctx);
  }

  /** Records this visit, so the next brief shows changes since now. */
  @Post("my-day/visit")
  @HttpCode(200)
  visit(@Auth() auth: RequestAuth, @Body(V(EMPTY)) _body: Record<string, never>) {
    return this.myDay.markVisit(requireOrg(auth).ctx);
  }

  /** Optional narrative over the brief. 404 when the copilot is off, before anything else runs. */
  @Post("my-day/summary")
  @HttpCode(200)
  @NoRequestTransaction()
  @Throttle(copilotLimit())
  async summary(@Auth() auth: RequestAuth, @Req() req: Request, @Body() body: unknown): Promise<AskResult> {
    if (!copilotEnabled()) throw notFound();
    // No user text: the body must be empty. Checked after the off switch, like Ask the Mesh.
    if (!EMPTY.safeParse(body ?? {}).success) throw new BadRequestException({ code: "VALIDATION_FAILED", message: "Some fields are invalid", issues: [] });
    return this.agent.ask(copilotAuth(auth, req), MY_DAY_QUESTION);
  }

  /**
   * Local development only (DEMO_MODE): queues today's morning digest for the signed-in member
   * through the same outbox path as the schedule. Still one digest per member per local day.
   */
  @Post("my-day/dev/digest")
  @HttpCode(200)
  devDigest(@Auth() auth: RequestAuth, @Body() body: unknown) {
    if (!isDemo()) throw notFound();
    if (!EMPTY.safeParse(body ?? {}).success) throw new BadRequestException({ code: "VALIDATION_FAILED", message: "Some fields are invalid", issues: [] });
    return this.digest.trigger(requireOrg(auth).membershipId);
  }
}
