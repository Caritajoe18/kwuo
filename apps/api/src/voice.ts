import { ServiceError } from "./errors.js";

const STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";

export interface VoiceStatus {
  enabled: boolean;
  transcriptionEnabled: boolean;
  speechEnabled: boolean;
}

export function getVoiceStatus(): VoiceStatus {
  const hasKey = Boolean(process.env.ELEVENLABS_API_KEY);
  return {
    enabled: hasKey,
    transcriptionEnabled: hasKey,
    speechEnabled: hasKey && Boolean(process.env.ELEVENLABS_VOICE_ID),
  };
}

function requireApiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new ServiceError("VOICE_UNAVAILABLE", 503, "Voice is not configured on this deployment.");
  return key;
}

export async function transcribeAudio(audio: Buffer, mimeType: string): Promise<string> {
  const key = requireApiKey();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType }), "voice-input.webm");
  form.append("model_id", process.env.ELEVENLABS_STT_MODEL ?? "scribe_v3");

  const response = await fetch(STT_URL, {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
  });
  if (!response.ok) {
    throw new ServiceError("TRANSCRIPTION_FAILED", 502, `Speech-to-text failed with status ${response.status}.`);
  }

  const body = (await response.json()) as { text?: string };
  if (!body.text) throw new ServiceError("TRANSCRIPTION_EMPTY", 502, "No speech was detected.");
  return body.text;
}

export async function synthesizeSpeech(text: string): Promise<{ audioBase64: string; contentType: string } | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voiceId) return null;

  const modelId = process.env.ELEVENLABS_TTS_MODEL ?? "eleven_v4";
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: {
        "xi-api-key": key,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: { stability: 0.5, similarity_boost: 0.7 },
      }),
    },
  );
  if (!response.ok) {
    throw new ServiceError("SYNTHESIS_FAILED", 502, `Text-to-speech failed with status ${response.status}.`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  return { audioBase64: bytes.toString("base64"), contentType: response.headers.get("content-type") ?? "audio/mpeg" };
}
