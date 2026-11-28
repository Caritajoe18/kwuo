import { ServiceError } from "./errors.js";

const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io";
const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
const DEFAULT_STT_MODEL = "scribe_v3";
const DEFAULT_TTS_MODEL = "eleven_v4";
const DEFAULT_OUTPUT_FORMAT = "mp3_44100_128";

export interface VoiceStatus {
  enabled: boolean;
  transcriptionEnabled: boolean;
  speechEnabled: boolean;
}

export function getVoiceStatus(): VoiceStatus {
  const hasKey = Boolean(process.env.ELEVENLABS_API_KEY?.trim());
  return {
    enabled: hasKey,
    transcriptionEnabled: hasKey,
    speechEnabled: hasKey,
  };
}

function requireApiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) throw new ServiceError("VOICE_UNAVAILABLE", 503, "Voice is not configured on this deployment.");
  return key;
}

function resolveVoiceId(): string {
  return process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;
}

export async function transcribeAudio(audio: Buffer, mimeType: string): Promise<string> {
  const key = requireApiKey();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType }), "voice-input.webm");
  form.append("model_id", process.env.ELEVENLABS_STT_MODEL?.trim() || DEFAULT_STT_MODEL);

  const response = await fetch(`${ELEVENLABS_BASE_URL}/v1/speech-to-text`, {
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
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) return null;

  const voiceId = resolveVoiceId();
  const modelId = process.env.ELEVENLABS_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;
  const response = await fetch(
    `${ELEVENLABS_BASE_URL}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${DEFAULT_OUTPUT_FORMAT}`,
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
