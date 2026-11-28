import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { store } from "../store.js";

const app = createApp();
const originalKey = process.env.ELEVENLABS_API_KEY;
const originalVoiceId = process.env.ELEVENLABS_VOICE_ID;
const originalSttModel = process.env.ELEVENLABS_STT_MODEL;
const originalTtsModel = process.env.ELEVENLABS_TTS_MODEL;

async function createSessionToken(): Promise<string> {
  const response = await request(app).post("/api/demo/session").expect(201);
  return response.body.sessionToken as string;
}

describe("voice fallback", () => {
  beforeEach(() => {
    store.clear();
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.ELEVENLABS_VOICE_ID;
    delete process.env.ELEVENLABS_STT_MODEL;
    delete process.env.ELEVENLABS_TTS_MODEL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalKey === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = originalKey;
    if (originalVoiceId === undefined) delete process.env.ELEVENLABS_VOICE_ID;
    else process.env.ELEVENLABS_VOICE_ID = originalVoiceId;
    if (originalSttModel === undefined) delete process.env.ELEVENLABS_STT_MODEL;
    else process.env.ELEVENLABS_STT_MODEL = originalSttModel;
    if (originalTtsModel === undefined) delete process.env.ELEVENLABS_TTS_MODEL;
    else process.env.ELEVENLABS_TTS_MODEL = originalTtsModel;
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

  it("uses ElevenLabs REST endpoints with the server-side key when configured", async () => {
    process.env.ELEVENLABS_API_KEY = "test-key";
    process.env.ELEVENLABS_VOICE_ID = "test-voice";
    const token = await createSessionToken();

    const status = await request(app).get("/api/voice/status").set("x-demo-session", token).expect(200);
    expect(status.body).toEqual({ enabled: true, transcriptionEnabled: true, speechEnabled: true });

    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: input.toString(), init });
      if (input.toString().includes("/v1/speech-to-text")) {
        return new Response(JSON.stringify({ text: "sold two tables" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
      });
    });

    const transcription = await request(app)
      .post("/api/voice/transcribe")
      .set("x-demo-session", token)
      .set("Content-Type", "audio/webm")
      .send(Buffer.from("fake audio"))
      .expect(200);
    expect(transcription.body.text).toBe("sold two tables");

    const speech = await request(app)
      .post("/api/voice/speak")
      .set("x-demo-session", token)
      .send({ text: "Sale recorded" })
      .expect(200);
    expect(speech.body.audio).toEqual({ audioBase64: "AQID", contentType: "audio/mpeg" });

    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect(calls[0]?.init?.headers).toMatchObject({ "xi-api-key": "test-key" });
    expect((calls[0]?.init?.body as FormData).get("model_id")).toBe("scribe_v3");
    expect(calls[1]?.url).toBe(
      "https://api.elevenlabs.io/v1/text-to-speech/test-voice?output_format=mp3_44100_128",
    );
    expect(calls[1]?.init?.headers).toMatchObject({
      "xi-api-key": "test-key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(calls[1]?.init?.body as string)).toMatchObject({
      text: "Sale recorded",
      model_id: "eleven_v4",
    });
  });
});
