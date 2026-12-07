import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { auth } from "@/server/auth";
import { assertSameOrigin, OriginValidationError } from "@/server/security/origin";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (err) {
    if (err instanceof OriginValidationError) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: err.message },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Forbidden." },
      { status: 403 }
    );
  }

  return handler.POST(request);
}
