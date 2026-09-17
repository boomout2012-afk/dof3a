import "server-only";
import { cache } from "react";
import { adminSession } from "./server";

// Share authorization between the layout and page for this server render only.
// Every new request still checks the current session and database membership.
export const adminPageSession = cache(adminSession);
