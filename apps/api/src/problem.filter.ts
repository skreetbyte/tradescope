import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { ProblemError } from "./problem.error.js";

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = "INTERNAL_ERROR";
    let detail = "Unexpected server error";

    if (exception instanceof ProblemError) {
      status = exception.status;
      code = exception.code;
      detail = exception.message;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        detail = body;
      } else if (body && typeof body === "object") {
        const value = body as Record<string, unknown>;
        detail =
          typeof value.message === "string"
            ? value.message
            : JSON.stringify(value);
        if (typeof value.code === "string") code = value.code;
      }
      if (code === "INTERNAL_ERROR") {
        code =
          status === HttpStatus.NOT_FOUND
            ? "NOT_FOUND"
            : status === HttpStatus.BAD_REQUEST
              ? "BAD_REQUEST"
              : "HTTP_ERROR";
      }
    } else {
      this.logger.error(
        `Unhandled error: ${
          exception instanceof Error ? exception.stack : String(exception)
        }`,
      );
    }

    const titles: Record<number, string> = {
      400: "Bad Request",
      404: "Not Found",
      429: "Too Many Requests",
      500: "Internal Server Error",
      503: "Service Unavailable",
    };

    response
      .status(status)
      .type("application/problem+json")
      .json({
        type: "about:blank",
        title: titles[status] ?? "Error",
        status,
        code,
        detail,
        request_id: request.requestId ?? null,
      });
  }
}
