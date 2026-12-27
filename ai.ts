import { request } from "./http.js";
import type { Asset } from "./assets.js";

/** One part of a vision message. `image` points at an app asset (the platform
 * resolves it for this caller) or a base64 data URL. */
export type AIMessagePart =
  | { type: "text"; text: string }
  | { type: "image"; asset: string; visibility?: "public" | "private" }
  | { type: "image"; dataUrl: string };

export interface AIMessage {
  role: "user" | "assistant";
  content: string | AIMessagePart[];
}

export interface AIUsage {
  input_tokens: number;
  output_tokens: number;
}

export interface AIChatResult {
  /** The model's answer. */
  text: string;
  /** Which model answered (server-resolved; the app never chooses one). */
  model: string;
  usage: AIUsage;
  /** Present when `responseFormat: 'json'` was used and the answer parsed. */
  json?: unknown;
}

export interface AIChatOptions {
  /** Instructions for the model, e.g. "You answer customer questions about our shop." */
  system?: string;
  /** Ceiling for the answer. Defaults to 1024, capped by the platform. */
  maxTokens?: number;
  /** Ask for one JSON object. The answer is also parsed into `result.json`;
   * an unparseable answer is a 502, not a silent string. */
  responseFormat?: "json";
}

export interface AIVideoOptions {
  /** Length in seconds. The model's own bounds apply; omitted means its default. */
  seconds?: number;
  /** `480p`, `720p`, `1080p`… — whatever the model publishes. Omitted means its default. */
  resolution?: string;
  /** `16:9`, `9:16`, `1:1`… Omitted means the model's default. */
  aspectRatio?: string;
  /** `public` serves the clip at a URL; `user` keeps it in the caller's folder. */
  visibility?: "public" | "private" | "user";
}

export interface AIVideoResult {
  ok: boolean;
  /** Asset path relative to the visibility folder, e.g. `generated/clip.mp4`. */
  path: string;
  filename: string;
  /** Serving URL for the stored clip. */
  url: string;
  model: string;
  seconds: number;
  resolution: string;
}

export interface AIImageOptions {
  width?: number;
  height?: number;
  negativePrompt?: string;
  seed?: number;
  /** Asset ids to edit/fuse. A public asset, or the caller's own private one. */
  refs?: string[];
  /** Whatever the app's image model documents (aspect ratio, quality, steps…). */
  params?: Record<string, unknown>;
  /**
   * Where the image goes — required, because it is the app's decision, not the
   * platform's. `user` is the caller's private folder (the caller and the app's
   * owner/editors can fetch it); `public` is the public folder; `private` is
   * the app-wide private folder (owner/editors only). The model is never a
   * parameter: the app's image model is the owner's setting.
   */
  visibility: "public" | "user" | "private";
}

export interface AIImageResult {
  ok: boolean;
  asset: Asset;
  model: string;
}

/**
 * AI, on the model the app's owner set for this app.
 *
 * One request, one answer: no agent, no tools, and no history the platform
 * keeps — send the conversation you want considered, get text back. The model is
 * resolved server-side from the app's own setting (`Account → Models`), so an app
 * cannot pick one, and the app's owner pays for the call (their provider key, or
 * their balance on a hosted model).
 *
 * Server-only: call it from a handle function, where the SDK is available as
 * the global `ahandle` and the function must declare the `ai` capability. The
 * page's SDK does not export it.
 *
 *   const reply = await ahandle.ai.chat('Summarise this message: …');
 *   const answer = await ahandle.ai.chat(messages, { system: 'You are support.' });
 *
 * Requires a signed-in user of the app: it spends the owner's account, so a
 * visitor who has not signed in is refused (`ahandle.auth` signs them in).
 * Results can be wrong — for anything that matters to someone (an approval, a
 * payment, a rejection), keep a person in the loop.
 */
export const ai = {
  async chat(
    messages: AIMessage[] | string,
    options: AIChatOptions = {},
  ): Promise<AIChatResult> {
    const list: AIMessage[] =
      typeof messages === "string"
        ? [{ role: "user", content: messages }]
        : messages;
    return request<AIChatResult>(
      "/ai/chat",
      {
        messages: list,
        system: options.system ?? "",
        max_tokens: options.maxTokens ?? 1024,
        json_mode: options.responseFormat === "json",
      },
      { timeoutMs: 180_000 },
    );
  },

  /**
   * Generate or edit one image, behind a handle function.
   *
   * Server-only: the function must declare the `ai_image` capability, and the
   * app owner must have enabled AI images for the app's users (the owner/editor/
   * builder can always call while building). The app's image model is the
   * owner's setting — there is no model argument. The returned asset is an
   * ordinary app asset; its `visibility` is the one chosen.
   *
   *   const out = await ahandle.ai.image('a red fox in snow', { visibility: 'user' });
   *   const edited = await ahandle.ai.image('make it night', {
   *     refs: [out.asset.id], visibility: 'user'
   *   });
   *
   * Requires a signed-in user of the app. The app's owner pays for an app
   * user's generation; a hired AppHandler's test pays his own.
   */
  /**
   * Generate one video clip and store it in the app's files.
   *
   * Same money shape as `image()` — the app owner pays — but priced per
   * generated second, which makes it by far the priciest call an app can make.
   * The model is the app's own; a caller may choose the length, resolution and
   * aspect ratio only within what that model publishes.
   */
  async video(
    prompt: string,
    options: AIVideoOptions = {},
  ): Promise<AIVideoResult> {
    return request<AIVideoResult>(
      "/assets/video",
      {
        prompt,
        seconds: options.seconds ?? 0,
        resolution: options.resolution ?? "",
        aspect_ratio: options.aspectRatio ?? "",
        visibility: options.visibility ?? "",
      },
      { timeoutMs: 300_000 },
    );
  },

  async image(prompt: string, options: AIImageOptions): Promise<AIImageResult> {
    return request<AIImageResult>(
      "/assets/generate",
      {
        prompt,
        width: options.width ?? 1024,
        height: options.height ?? 1024,
        negative_prompt: options.negativePrompt ?? "",
        seed: options.seed ?? null,
        refs: options.refs ?? [],
        params: options.params ?? {},
        visibility: options.visibility,
      },
      { timeoutMs: 180_000 },
    );
  },
};
