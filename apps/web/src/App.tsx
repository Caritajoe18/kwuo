import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AgentResponse, BusinessSummary } from "@kwuo/shared";
import {
  getBusinessOverview,
  getVoiceStatus,
  resetDemoSession,
  sendAgentMessage,
  synthesizeSpeech,
  transcribeAudio,
  type BusinessOverview,
  type PaymentAuthorization,
  type VoiceStatus,
} from "./lib/api.js";

const ngnFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

function formatNgn(value: string): string {
  return ngnFormatter.format(Number(value));
}

function isLowStock(product: BusinessSummary["products"][number]): boolean {
  return Number(product.stock) < Number(product.lowStockThreshold);
}

function MicIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-7 w-7"
      aria-hidden="true"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
      <path d="M9 21h6" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="m5 12 14-7-4 14-3-5-7-2Z" />
      <path d="m12 14 7-9" />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5"
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function ShieldCheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function Waveform({ active }: { active: boolean }) {
  const heights = [18, 28, 22, 38, 26, 44, 24, 32, 20];

  return (
    <div className="flex h-12 items-end justify-center gap-1.5" aria-hidden="true">
      {heights.map((height, index) => (
        <span
          key={index}
          className={`kwuo-wave-bar ${active ? "kwuo-wave-active" : ""}`}
          style={{ height: `${height}px`, animationDelay: `${index * 70}ms` }}
        />
      ))}
    </div>
  );
}

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`kwuo-metric p-4 ${accent ? "kwuo-metric-accent" : ""}`}>
      <p className="kwuo-label">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-[#160039]">{value}</p>
    </div>
  );
}

function StageChip({ label, state }: { label: string; state: "done" | "pending" | "failed" }) {
  const style =
    state === "done"
      ? "border-[#DE91FF]/50 bg-[#F3E8FF] text-[#5900D9]"
      : state === "failed"
        ? "border-[#FFB52E]/50 bg-[#FFF4E5] text-[#8A4B00]"
        : "border-[#E6E0F2] bg-[#F7F5FC] text-[#6B6680]";

  return (
    <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${style}`}>
      {label}
    </span>
  );
}

function PaymentActivityCard({
  payment,
  authorization,
}: {
  payment?: AgentResponse["payment"];
  authorization?: PaymentAuthorization;
}) {
  const settled = authorization?.settlementStatus === "settled" || Boolean(payment?.transactionSignature);
  const fulfilled = authorization?.fulfillmentStatus === "fulfilled";
  const failed =
    authorization?.fulfillmentStatus === "failed" ||
    authorization?.status === "failed" ||
    payment?.status === "failed";
  const transactionSignature = payment?.transactionSignature ?? authorization?.transactionSignature ?? null;
  const receiptUrl =
    payment?.explorerUrl ??
    (transactionSignature ? `https://explorer.solana.com/tx/${transactionSignature}?cluster=devnet` : null);
  const amount = payment?.amountUsdc ?? authorization?.amountUsdc ?? "0.10";
  const stages: Array<{ label: string; state: "done" | "pending" | "failed" }> = [
    { label: "Requested", state: "done" },
    { label: "Policy checked", state: authorization ? "done" : "pending" },
    {
      label: "Authorized",
      state: authorization?.policyDecision === "rejected" || payment?.status === "policy_rejected" ? "failed" : "done",
    },
    { label: "Paid", state: settled ? "done" : failed ? "failed" : "pending" },
    {
      label: "Delivered",
      state: fulfilled ? "done" : failed || authorization?.fulfillmentStatus === "failed" ? "failed" : "pending",
    },
  ];

  return (
    <div className="kwuo-card p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="kwuo-label">AI service purchase</p>
          <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#160039]">
            {failed ? "Resource unavailable" : fulfilled ? "Service delivered" : "Service request in progress"}
          </h3>
        </div>
        <span className="kwuo-chip rounded-full px-2.5 py-1 text-[11px] font-semibold">
          {failed ? "Review" : "Policy checked"}
        </span>
      </div>
      <p className="mt-3 text-sm font-medium text-[#160039]">
        ${amount} service fee · {settled ? "Paid" : failed ? "Not completed" : "Awaiting payment"}
      </p>
      <p className="mt-2 text-xs leading-5 text-[#6B6680]">
        {authorization?.reason ??
          (failed
            ? "The protected service did not return data. No service result was used."
            : "Approved by the service spending policy.")}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {stages.map((stage) => (
          <StageChip key={stage.label} {...stage} />
        ))}
      </div>
      {receiptUrl && (
        <a
          href={receiptUrl}
          target="_blank"
          rel="noreferrer"
          className="kwuo-link mt-4 inline-flex items-center gap-1 text-xs font-semibold"
        >
          View receipt
          <ArrowUpRightIcon />
        </a>
      )}
    </div>
  );
}

export function App() {
  const [overview, setOverview] = useState<BusinessOverview | null>(null);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
  const [command, setCommand] = useState("");
  const [agentResponse, setAgentResponse] = useState<AgentResponse | null>(null);
  const [heardText, setHeardText] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    getBusinessOverview()
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load the demo.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    getVoiceStatus()
      .then(setVoiceStatus)
      .catch(() => setVoiceStatus({ enabled: false, transcriptionEnabled: false, speechEnabled: false }));
    return () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  async function handleReset() {
    setResetting(true);
    setError("");
    setSpeaking(false);
    try {
      setOverview(await resetDemoSession());
      setAgentResponse(null);
      setHeardText(null);
      setCommand("");
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      setAudioUrl(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset the workspace.");
    } finally {
      setResetting(false);
    }
  }

  async function handleSend(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError("");
    setSpeaking(false);
    try {
      const reply = await sendAgentMessage(message, crypto.randomUUID());
      setAgentResponse(reply);
      setCommand("");
      if (voiceStatus?.speechEnabled) {
        try {
          const audio = await synthesizeSpeech(reply.text);
          if (audio) {
            const bytes = Uint8Array.from(atob(audio.audioBase64), (character) => character.charCodeAt(0));
            const url = URL.createObjectURL(new Blob([bytes], { type: audio.contentType }));
            if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
            audioUrlRef.current = url;
            setAudioUrl(url);
          }
        } catch {
          setAudioUrl(null);
        }
      }
      setOverview(await getBusinessOverview());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHeardText(null);
    void handleSend(command);
  }

  async function handleTranscription(audio: Blob) {
    setTranscribing(true);
    setError("");
    try {
      const text = await transcribeAudio(audio);
      setHeardText(text);
      setCommand(text);
      await handleSend(text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not transcribe the audio.");
    } finally {
      setTranscribing(false);
    }
  }

  async function handleVoiceToggle() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (!voiceStatus?.transcriptionEnabled) {
      setError("Voice is not configured here. Use the text box instead.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. Use the text box instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        setRecording(false);
        void handleTranscription(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone access was not granted. Use the text box instead.");
    }
  }

  const summary = overview?.summary;
  const lowStock = summary?.products.filter(isLowStock) ?? [];
  const voiceStateLabel = recording
    ? "Listening..."
    : transcribing
      ? "Processing speech..."
      : sending
        ? "Kwuo is working..."
        : speaking
          ? "Speaking..."
          : "Tap to speak";

  return (
    <main className="kwuo-shell min-h-screen px-5 py-6 lg:px-10 lg:py-10">
      <header className="mx-auto mb-7 flex max-w-7xl flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#160039] px-5 py-4 text-white shadow-[0_20px_45px_rgba(22,0,57,0.22)] lg:px-7">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#5900D9] to-[#A52AFF] text-lg font-black shadow-lg shadow-[#09051B]/30">
            K
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight text-white">Kwuo</p>
            <p className="text-sm text-[#DE91FF]/80">Speak. Operate. Grow.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-[#DE91FF]">
            Test-verified workspace
          </span>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={resetting}
            className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:border-[#DE91FF]/60 hover:bg-white/10 disabled:opacity-50"
          >
            {resetting ? "Resetting..." : "Reset workspace"}
          </button>
        </div>
      </header>

      {error && (
        <div className="mx-auto mb-6 max-w-7xl rounded-2xl border border-[#FF9100]/60 bg-[#FFF7E8] px-4 py-3 text-sm font-medium text-[#160039]">
          {error}
        </div>
      )}

      {!summary ? (
        <section className="kwuo-card mx-auto grid min-h-[60vh] max-w-7xl place-items-center p-8">
          <div className="text-center">
            <div className="mx-auto h-12 w-12 animate-pulse rounded-full bg-gradient-to-br from-[#5900D9] to-[#A52AFF]" />
            <p className="mt-4 text-sm text-[#6B6680]">Opening Ada's Mini Mart...</p>
          </div>
        </section>
      ) : (
        <div className="mx-auto grid max-w-7xl gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="kwuo-deep-card relative overflow-hidden p-7 lg:p-8">
            <div className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[#A52AFF]/20 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-2 kwuo-dark-label">
                <span className="h-2 w-2 rounded-full bg-[#FF9100]" />
                Business assistant
              </div>
              <h1 className="mt-7 max-w-xl text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl">
                Good morning, Ada.
              </h1>
              <p className="mt-4 max-w-lg text-base leading-7 text-[#DE91FF]/80">
                Ask in plain English, or speak. Kwuo records the work and keeps your books ready.
              </p>

              <div
                className={`mt-9 flex min-h-56 flex-col items-center justify-center rounded-[28px] border border-white/10 bg-white/[0.05] p-6 transition ${
                  recording ? "kwuo-mic-glow" : ""
                }`}
              >
                <Waveform active={recording || transcribing || speaking} />
                <button
                  type="button"
                  onClick={() => void handleVoiceToggle()}
                  disabled={transcribing || sending}
                  data-active={recording}
                  aria-pressed={recording}
                  aria-label={recording ? "Stop recording" : "Start recording"}
                  className={`kwuo-voice-button mt-6 grid h-16 w-16 place-items-center rounded-full transition ${
                    recording ? "kwuo-voice-active" : ""
                  }`}
                >
                  <MicIcon />
                </button>
                <p className="mt-4 text-sm font-semibold text-white" aria-live="polite">
                  {voiceStateLabel}
                </p>
                <p className="mt-1 text-xs text-[#DE91FF]/60">
                  {voiceStatus?.transcriptionEnabled ? "Voice ready · text fallback available" : "Text fallback ready"}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="mt-5 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
                <label htmlFor="agent-command" className="sr-only">
                  Tell Kwuo what happened
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="agent-command"
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    placeholder="Tell Kwuo what happened..."
                    className="kwuo-input-dark min-w-0 flex-1 rounded-xl px-4 py-3 text-sm outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || command.trim().length === 0}
                    className="kwuo-primary-button inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold sm:w-auto"
                  >
                    {sending ? "Working..." : "Send"}
                    <SendIcon />
                  </button>
                </div>
              </form>

              {agentResponse && (
                <div className="mt-4 rounded-2xl border border-[#DE91FF]/25 bg-[#DE91FF]/[0.08] p-4" aria-live="polite">
                  {heardText && (
                    <div className="mb-3 flex justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-white/10 px-3 py-2 text-xs leading-5 text-[#DE91FF]">
                        Heard: “{heardText}”
                      </p>
                    </div>
                  )}
                  <p className="kwuo-dark-label">Kwuo</p>
                  <p className="mt-2 text-sm leading-6 text-white">{agentResponse.text}</p>
                  {agentResponse.actions.length > 0 && (
                    <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#DE91FF]/60">
                      {agentResponse.actions[0]?.status.replaceAll("_", " ")}
                    </p>
                  )}
                  {audioUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const audio = new Audio(audioUrl);
                        audio.onended = () => setSpeaking(false);
                        audio.onerror = () => setSpeaking(false);
                        setSpeaking(true);
                        void audio.play().catch(() => setSpeaking(false));
                      }}
                      className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#DE91FF]/40 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/10"
                    >
                      <span className="h-2 w-2 rounded-full bg-[#FF9100]" />
                      Play voice reply
                    </button>
                  )}
                </div>
              )}

              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="kwuo-dark-label">Try saying</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    "Okeke bought 5 bags of sugar",
                    "I sold five cartons of milk for 45000 naira",
                    "How much revenue did I make today?",
                    "Which products are running low?",
                    "Find packaging suppliers around Lagos and compare their prices.",
                    "Get verified supplier prices for Lagos packaging",
                  ].map((prompt) => (
                    <button
                      type="button"
                      key={prompt}
                      onClick={() => {
                        setHeardText(null);
                        void handleSend(prompt);
                      }}
                      disabled={sending}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-[#DE91FF]/80 transition hover:border-[#DE91FF]/50 hover:bg-white/10 hover:text-white disabled:opacity-40"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>

              <p className="mt-5 text-xs leading-5 text-[#DE91FF]/60">
                No signup. No technical setup. Service spending stays under your policy.
              </p>
            </div>
          </section>

          <section className="space-y-6">
            <div className="kwuo-card p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="kwuo-label">Business snapshot</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#160039]">{summary.name}</h2>
                  <p className="mt-1 text-sm text-[#6B6680]">{summary.location} · Solo retail</p>
                </div>
                <span className="kwuo-chip rounded-full px-3 py-1 text-xs font-semibold">Test-verified</span>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <Metric label="Revenue" value={formatNgn(summary.revenue)} />
                <Metric label="Net profit" value={formatNgn(summary.netProfit)} accent />
                <Metric label="Cash" value={formatNgn(summary.cashBalance)} />
                <Metric label="Gross profit" value={formatNgn(summary.grossProfit)} />
              </div>

              <div className="mt-5 flex items-start justify-between gap-4 rounded-2xl border border-[#FFB52E]/50 bg-[#FFF7E8] px-4 py-3">
                <div className="flex gap-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[#FF9100]">
                    <ShieldCheckIcon />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A4B00]">
                      AI service allowance
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#160039]">
                      {formatNgn(summary.serviceAllowanceNgn)} / month
                    </p>
                    <p className="mt-1 text-[11px] leading-4 text-[#6B6680]">
                      ${overview.paymentPolicy.maxPerTransaction} per call · ${overview.paymentPolicy.dailyLimit}/day ·{" "}
                      {overview.paymentPolicy.allowedServices.join(", ")}
                    </p>
                  </div>
                </div>
                <span className="kwuo-chip rounded-full px-2.5 py-1 text-[11px] font-semibold">
                  {overview.paymentPolicy.enabled ? "Policy on" : "Policy off"}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-2xl border border-[#EDE7F7] bg-[#F7F5FC] px-4 py-3">
                <div>
                  <p className="kwuo-label">Record verification</p>
                  <p className="mt-1 text-xs text-[#6B6680]">
                    {overview.onchainIdentities.length > 0 ? "Business identity published" : "Local demo records"}
                  </p>
                </div>
                {overview.onchainIdentities[0] ? (
                  <a
                    href={overview.onchainIdentities[0].explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="kwuo-link inline-flex items-center gap-1 text-xs font-semibold"
                  >
                    View receipt
                    <ArrowUpRightIcon />
                  </a>
                ) : (
                  <span className="text-xs text-[#6B6680]">Ready when configured</span>
                )}
              </div>
            </div>

            {(agentResponse?.payment || overview.paymentAuthorizations.length > 0) && (
              <PaymentActivityCard
                payment={agentResponse?.payment}
                authorization={
                  overview.paymentAuthorizations[overview.paymentAuthorizations.length - 1]
                }
              />
            )}

            <div className="kwuo-card p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="kwuo-label">Stock watch</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#160039]">Inventory</h3>
                </div>
                <span className="text-xs text-[#6B6680]">{summary.products.length} items</span>
              </div>
              <div className="mt-4 space-y-2">
                {summary.products.map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between rounded-2xl border border-[#EDE7F7] bg-[#F7F5FC] px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#160039]">{product.name}</p>
                      <p className="text-xs text-[#6B6680]">
                        {formatNgn(product.sellingPrice)} · {product.stock} left
                      </p>
                    </div>
                    {isLowStock(product) && (
                      <span className="kwuo-chip-orange rounded-full px-2.5 py-1 text-[11px] font-semibold">
                        Low stock
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {lowStock.length > 0 && (
                <p className="mt-4 text-xs leading-5 text-[#6B6680]">
                  {lowStock.length} items are below their usual level. Ask “what is running low?” to review them.
                </p>
              )}
            </div>

            <div className="kwuo-card p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="kwuo-label">Business records</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-tight text-[#160039]">Recent activity</h3>
                </div>
                <span className="text-xs text-[#6B6680]">Ledger-linked</span>
              </div>
              <div className="mt-4 space-y-2">
                {overview.recentActivity.map((item) => (
                  <div
                    key={`${item.type}-${item.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#EDE7F7] bg-[#F7F5FC] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#160039]">{item.label}</p>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6680]">
                        {item.type}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-[#160039]">{formatNgn(item.amount)}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
