import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { store } from "../store.js";

const app = createApp();
const originalKey = process.env.ELEVENLABS_API_KEY;
const originalVoiceId = process.env.ELEVENLABS_VOICE_ID;

async function createSessionToken(): Promise<string> {
  const response = await request(app).post("/api/demo/session").expect(201);
  return response.body.sessionToken as string;
}

describe("voice fallback", () => {
  beforeEach(() => {
    store.clear();
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.ELEVENLABS_VOICE_ID;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = originalKey;
    if (originalVoiceId === undefined) delete process.env.ELEVENLABS_VOICE_ID;
    else process.env.ELEVENLABS_VOICE_ID = originalVoiceId;
  });

  it("reports voice unavailable without inventing audio", async () => {
    const token = await createSessionToken();
    const status = await request(app).get("/api/voice/status").set("x-demo-session", token).expect(200);

    expect(status.body).toEqual({
      enabled: false,
      transcriptionEnabled: false,
      speechEnabled: false,
    });

    const speech = await request(app)
      .post("/api/voice/speak")
      .set("x-demo-session", token)
      .send({ text: "Sale recorded" })
      .expect(200);
    expect(speech.body.audio).toBeNull();
  });

  it("returns a clear error for transcription without credentials", async () => {
    const token = await createSessionToken();
    const response = await request(app)
      .post("/api/voice/transcribe")
      .set("x-demo-session", token)
      .set("Content-Type", "audio/webm")
      .send(Buffer.from("fake audio"))
      .expect(503);

    expect(response.body.error).toBe("VOICE_UNAVAILABLE");
  });

  it("keeps text interaction available with voice disabled", async () => {
    const token = await createSessionToken();
    const response = await request(app)
      .post("/api/agent/message")
      .set("x-demo-session", token)
      .send({ message: "How much cash do I have?" })
      .expect(200);

    expect(response.body.audioUrl).toBeNull();
    expect(response.body.text).toContain("461,500");
  });
});
