import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError, type z } from "zod";
import { logger } from "@/lib/logger";

type RouteContext = { params: Record<string, string> };

type HandlerFn<TContext = RouteContext> = (
  request: NextRequest,
  context: TContext
) => Promise<NextResponse>;

/**
 * Shared route-handler error wrapper.
 * Converts JSON parse errors, Zod validation errors, and known Prisma errors
 * into clean JSON responses, and catches unexpected exceptions without ever
 * leaking stack traces or internal details to callers.
 */
export function withErrorHandler(
  handler: (request: NextRequest) => Promise<NextResponse>
): (request: NextRequest) => Promise<NextResponse>;
export function withErrorHandler<TContext>(
  handler: (request: NextRequest, context: TContext) => Promise<NextResponse>
): (request: NextRequest, context: TContext) => Promise<NextResponse>;
export function withErrorHandler<TContext = RouteContext>(
  handler: HandlerFn<TContext>
): HandlerFn<TContext> {
  return async (request: NextRequest, context: TContext) => {
    try {
      return await handler(request, context);
    } catch (err: unknown) {
      if (err instanceof SyntaxError) {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      if (err instanceof ZodError) {
        const firstIssue = err.issues[0];
        const pathLabel = firstIssue?.path.length ? `${firstIssue.path.join(".")}: ` : "";
        return NextResponse.json(
          {
            error: firstIssue ? `${pathLabel}${firstIssue.message}` : "Validation failed",
            issues: err.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
          { status: 400 }
        );
      }

      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          return NextResponse.json(
            { error: "A record with this identifier already exists" },
            { status: 409 }
          );
        }
        if (err.code === "P2025") {
          return NextResponse.json({ error: "Record not found" }, { status: 404 });
        }
        if (err.code === "P2003") {
          return NextResponse.json(
            { error: "Referenced record does not exist" },
            { status: 400 }
          );
        }
      }

      logger.error("api_unhandled_error", {
        method: request.method,
        path: request.nextUrl.pathname,
        message: err instanceof Error ? err.message : "Unknown error",
      });

      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}

/**
 * Parse and validate a JSON request body with a Zod schema.
 * Throws SyntaxError on malformed JSON and ZodError on schema mismatch,
 * both handled cleanly by withErrorHandler().
 */
export async function parseJsonBody<T extends z.ZodType>(
  request: NextRequest,
  schema: T
): Promise<z.infer<T>> {
  const raw = await request.json();
  return schema.parse(raw);
}
