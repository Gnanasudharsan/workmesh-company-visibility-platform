import { Controller, Get } from "@nestjs/common";
import { Auth } from "../../common/decorators";
import { requireOrg, type RequestAuth } from "../../common/request-auth";
import { WaitingOnMeService } from "./waiting-on-me.service";

/** The signed-in member's own My Day data. Nothing here takes another person's id. */
@Controller("me")
export class MeController {
  constructor(private readonly waiting: WaitingOnMeService) {}

  @Get("waiting-on-me")
  waitingOnMe(@Auth() auth: RequestAuth) {
    return this.waiting.list(requireOrg(auth).ctx);
  }
}
