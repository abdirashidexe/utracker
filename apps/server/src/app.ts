import express from "express";
import { Db } from "./db";
import { JoinRateLimiter } from "./rateLimit";
import { NoopPushSender, PushSender } from "./push";
import healthRouter from "./routes/health";
import { makeGroupsRouter } from "./routes/groups";
import { makeGroupRouter } from "./routes/group";
import { makeMeRouter } from "./routes/me";
import { makeMembersRouter } from "./routes/members";
import { notFound, errorHandler } from "./errors";

export interface AppOptions {
  db: Db;
  now?: () => number;
  trustProxy?: boolean;
  rateLimiter?: JoinRateLimiter;
  /** Defaults to NoopPushSender (so tests never hit the network). */
  pushSender?: PushSender;
}

export function createApp({
  db,
  now = () => Date.now(),
  trustProxy = false,
  rateLimiter,
  pushSender,
}: AppOptions) {
  const app = express();

  if (trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use((req, _res, next) => {
    console.log(`[req] ${req.method} ${req.url}`);
    next();
  });

  const limiter = rateLimiter ?? new JoinRateLimiter();
  const sender = pushSender ?? new NoopPushSender();

  app.use("/health", healthRouter);
  app.use("/groups", makeGroupsRouter(db, now, limiter));
  app.use("/group", makeGroupRouter(db, now));
  app.use("/me", makeMeRouter(db, now, sender));
  app.use("/members", makeMembersRouter(db, now, sender));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export default createApp;
