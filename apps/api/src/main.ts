import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NestFactory } from "@nestjs/core";
import { WsAdapter } from "@nestjs/platform-ws";
import { config as loadEnv } from "dotenv";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module.js";
import { bearerToken, tokenMatches } from "./auth.js";
import { ProblemFilter } from "./problem.filter.js";

const here = dirname(fileURLToPath(import.meta.url));

loadEnv({
  path: [resolve(process.cwd(), ".env"), resolve(here, "../../../.env")],
  quiet: true,
});

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: ["log", "warn", "error"],
  });

  app.setGlobalPrefix("v1");
  app.enableCors();
  app.use((request: Request, response: Response, next: NextFunction) => {
    const header = request.headers["x-request-id"];
    const requestId = typeof header === "string" && header ? header : randomUUID();
    (request as Request & { requestId: string }).requestId = requestId;
    response.setHeader("x-request-id", requestId);
    next();
  });

  // Cloud deployments are public. A token is optional so local/LAN use stays
  // zero-config, but must be set whenever the API is reachable from the internet.
  const apiToken = (process.env.API_TOKEN ?? "").trim();
  if (apiToken) {
    app.use((request: Request, response: Response, next: NextFunction) => {
      if (request.method === "OPTIONS" || request.path === "/v1/health") {
        next();
        return;
      }
      if (tokenMatches(bearerToken(request.headers.authorization), apiToken)) {
        next();
        return;
      }
      response.status(401).json({
        type: "about:blank",
        title: "Unauthorized",
        status: 401,
        code: "UNAUTHORIZED",
        detail: "Missing or invalid API token",
        requestId: (request as Request & { requestId?: string }).requestId,
      });
    });
  }

  app.useGlobalFilters(new ProblemFilter());
  app.useWebSocketAdapter(new WsAdapter(app));
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 8080);
  await app.listen(port);
  console.log(`TradeScope API listening on http://localhost:${port}/v1`);
}

void bootstrap();
