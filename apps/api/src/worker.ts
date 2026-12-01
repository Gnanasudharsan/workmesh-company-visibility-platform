import "./env";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Db } from "./common/db.service";
import { MetricsService } from "./common/metrics.service";
import { QueueService } from "./common/queue.service";
import { DeliveryService } from "./modules/notifications/delivery.service";
import { RealtimePublisher } from "./modules/notifications/realtime.publisher";
import { WorkerService } from "./modules/notifications/worker.service";
import { PeopleService } from "./modules/org/people.service";
import { AuthzService } from "./modules/policy/authz.service";
import { AuditService } from "./common/audit.service";
import { EventsService } from "./common/events.service";
import { DependenciesService } from "./modules/graph/dependencies.service";
import { MyDayDigestService } from "./modules/me/digest.service";
import { MyDayService } from "./modules/me/my-day.service";
import { WaitingOnMeService } from "./modules/me/waiting-on-me.service";
import { MeetingsService } from "./modules/meetings/meetings.service";
import { BlockersService } from "./modules/updates/blockers.service";
import { UpdatesService } from "./modules/updates/updates.service";
import { ChangesService } from "./modules/work/changes.service";
import { ProjectMetricsService } from "./modules/work/metrics.service";
import { ProjectsService } from "./modules/work/projects.service";

/** The read services the My Day digest uses to build each recipient's brief at delivery time. */
const MY_DAY = [AuditService, EventsService, ChangesService, ProjectMetricsService, ProjectsService, UpdatesService, BlockersService, DependenciesService, MeetingsService, WaitingOnMeService, MyDayService, MyDayDigestService];

/** Standalone background worker: `node dist/worker.js` (set WORKER_INLINE=false on the API). */
@Module({ providers: [Db, QueueService, MetricsService, AuthzService, PeopleService, RealtimePublisher, DeliveryService, WorkerService, ...MY_DAY] })
class WorkerModule {}

async function main() {
  process.env.WORKMESH_ROLE = "worker";
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
}

void main();
