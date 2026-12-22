import { auth } from "@/app/lib/auth";
import { wrapAuthGetHandler } from "@/app/lib/proconnect-mfa";
import { toNextJsHandler } from "better-auth/next-js";

const { POST: authPost, GET: authGet } = toNextJsHandler(auth.handler);

export const POST = authPost;
export const GET = wrapAuthGetHandler(authGet);
