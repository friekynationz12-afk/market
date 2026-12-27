import { request } from "./http.js";

/** App-initiated email via the platform's SMTP sender. Server-only: call it
 *  from a handle function; the page's SDK does not export it.
 *  Sends come from the platform address (the app cannot set its own From),
 *  are metered/billed to the app owner, and are capped per day. */
export type EmailSendResult = { sent: boolean };

export interface EmailSendOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  /** Where a reply should go; the From stays the platform's address. */
  replyTo?: string;
  /** Up to five app assets, 5 MB total. Public ids or `public/<id>`; a private
   * or per-user asset is also accepted. */
  attachments?: string[];
}

export const email = {
  send: (opts: EmailSendOptions): Promise<EmailSendResult> =>
    request<EmailSendResult>("/email/send", { ...opts }),
};
