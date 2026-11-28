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

function Metric({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        accent
          ? "border-teal-300/30 bg-teal-300/10"
          : "border-white/10 bg-white/[0.03]"
      }`}
    >
      <p className="text-xs uppercase tracking-[0.16em] text-emerald-100/50">{label}</p>
      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
    </div>
  );
}

function StageChip({ label, state }: { label: string; state: "done" | "pending" | "failed" }) {
  const style =
    state === "done"
      ? "border-teal-300/40 bg-teal-300/10 text-teal-100"
      : state === "failed"
        ? "border-rose-400/40 bg-rose-400/10 text-rose-100"
        : "border-white/10 bg-white/[0.03] text-emerald-100/40";
  return (
    <span className={`rounded-full border px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] ${style}`}>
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
    { label: "Settled", state: settled ? "done" : failed ? "failed" : "pending" },
    {
      label: "Resource delivered",
      state: fulfilled ? "done" : failed || authorization?.fulfillmentStatus === "failed" ? "failed" : "pending",
    },
  ];

  return (
    <div className="rounded-3xl border border-teal-300/20 bg-teal-300/[0.04] p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-teal-200/60">Agent payment</p>
          <h3 className="mt-2 text-lg font-semibold text-white">
            {failed ? "Settled, resource unavailable" : fulfilled ? "Delivered after settlement" : "Policy-controlled service call"}
          </h3>
        </div>
        <span className="rounded-full border border-teal-300/30 px-2.5 py-1 text-[11px] text-teal-200">
          HTTP 402
        </span>
      </div>
      <p className="mt-3 text-sm text-white">${amount} USDC · Solana Devnet · hidden from the business owner</p>
      <p className="mt-2 text-xs leading-5 text-emerald-100/50">
        {authorization?.reason ??
          (failed
            ? "The protected service did not return data. No service result was used."
            : "Approved by the embedded service spending policy.")}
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
          className="mt-4 inline-block text-xs text-teal-200 underline decoration-teal-200/40 underline-offset-2"
        >
          View payment receipt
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

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-5 py-6 lg:px-10 lg:py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-300 text-lg font-black text-slate-950">
            V
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight text-white">Kwuo</p>
            <p className="text-sm text-emerald-100/55">Your business, spoken into order.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-emerald-100/70">
            Test-verified workspace
          </span>
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="rounded-full border border-white/10 px-4 py-2 text-sm text-white transition hover:border-teal-300/50 hover:bg-white/5 disabled:opacity-50"
          >
            {resetting ? "Resetting..." : "Reset workspace"}
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-6 rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
          {error}
        </div>
      )}

      {!summary ? (
        <section className="grid min-h-[60vh] place-items-center rounded-3xl border border-white/10 bg-white/[0.02]">
          <div className="text-center">
            <div className="mx-auto h-12 w-12 animate-pulse rounded-full bg-teal-300/40" />
            <p className="mt-4 text-sm text-emerald-100/60">Opening Ada's Mini Mart...</p>
          </div>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#10231f] via-[#0b1714] to-[#09110f] p-7 shadow-2xl shadow-black/20">
            <div className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-teal-300/10 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-teal-200/60">
                <span className="h-2 w-2 rounded-full bg-teal-300" />
                Business assistant
              </div>
              <h1 className="mt-8 max-w-xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
                Good morning, Ada.
              </h1>
              <p className="mt-4 max-w-lg text-base leading-7 text-emerald-100/60">
                Ask in plain English, or speak. Kwuo records the work and keeps your books ready.
              </p>

              <div className="mt-10 grid h-44 place-items-center rounded-3xl border border-teal-300/20 bg-teal-300/[0.04]">
                <div className="relative grid h-24 w-24 place-items-center">
                  <span className={`absolute h-24 w-24 rounded-full bg-teal-300/10 ${recording ? "animate-ping" : ""}`} />
                  <span className="absolute h-16 w-16 rounded-full border border-teal-300/30" />
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-teal-300 text-xl font-bold text-slate-950">
                    V
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleVoiceToggle()}
                  disabled={transcribing || sending}
                  className="rounded-full border border-teal-300/40 bg-teal-300/10 px-5 py-2.5 text-sm font-medium text-teal-100 transition hover:bg-teal-300/20 disabled:opacity-40"
                >
                  {recording ? "Stop recording" : transcribing ? "Transcribing..." : "Speak to Kwuo"}
                </button>
                <span className="text-xs text-emerald-100/40">
                  {voiceStatus?.transcriptionEnabled ? "Voice ready" : "Text fallback ready"}
                </span>
              </div>

              <form onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-3">
                <label htmlFor="agent-command" className="sr-only">
                  Tell Kwuo what happened
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="agent-command"
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    placeholder="Tell Kwuo what happened..."
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white outline-none placeholder:text-emerald-100/30 focus:border-teal-300/50"
                  />
                  <button
                    type="submit"
                    disabled={sending || command.trim().length === 0}
                    className="rounded-xl bg-teal-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-teal-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sending ? "Working..." : "Send"}
                  </button>
                </div>
              </form>

              {agentResponse && (
                <div className="mt-4 rounded-2xl border border-teal-300/20 bg-teal-300/[0.06] p-4">
                  {heardText && (
                    <p className="mb-3 text-xs leading-5 text-emerald-100/45">Heard: “{heardText}”</p>
                  )}
                  <p className="text-xs uppercase tracking-[0.16em] text-teal-200/60">Kwuo</p>
                  <p className="mt-2 text-sm leading-6 text-white">{agentResponse.text}</p>
                  {agentResponse.actions.length > 0 && (
                    <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-emerald-100/40">
                      {agentResponse.actions[0]?.status.replaceAll("_", " ")}
                    </p>
                  )}
                  {audioUrl && (
                    <button
                      type="button"
                      onClick={() => void new Audio(audioUrl).play()}
                      className="mt-3 rounded-full border border-teal-300/30 px-3 py-1.5 text-xs text-teal-100"
                    >
                      Play voice reply
                    </button>
                  )}
                </div>
              )}

              <div className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.16em] text-emerald-100/45">Try saying</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    "Okeke bought 5 bags of sugar",
                    "I sold five cartons of milk for 45000 naira",
                    "How much revenue did I make today?",
                    "Which products are running low?",
                    "Find packaging suppliers around Lagos and compare their prices.",
                    "Unlock paid supplier intelligence for Lagos packaging suppliers",
                  ].map((prompt) => (
                    <button
                      type="button"
                      key={prompt}
                      onClick={() => {
                        setHeardText(null);
                        void handleSend(prompt);
                      }}
                      disabled={sending}
                      className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-emerald-100/70 transition hover:border-teal-300/40 hover:text-white disabled:opacity-40"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>

              <p className="mt-5 text-xs leading-5 text-emerald-100/40">
                No signup. No wallet. No seed phrase. Payments stay behind the scenes and only under your policy.
              </p>
            </div>
          </section>

          <section className="space-y-6">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-emerald-100/45">Business snapshot</p>
                  <h2 className="mt-2 text-2xl font-semibold text-white">{summary.name}</h2>
                  <p className="text-sm text-emerald-100/50">{summary.location} · Solo retail</p>
                </div>
                <span className="rounded-full bg-teal-300/15 px-3 py-1 text-xs text-teal-200">
                  Test-verified
                </span>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <Metric label="Revenue" value={formatNgn(summary.revenue)} />
                <Metric label="Net profit" value={formatNgn(summary.netProfit)} accent />
                <Metric label="Cash" value={formatNgn(summary.cashBalance)} />
                <Metric label="Gross profit" value={formatNgn(summary.grossProfit)} />
              </div>

              <div className="mt-5 flex items-center justify-between rounded-2xl border border-amber-200/20 bg-amber-200/5 px-4 py-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-amber-100/50">AI service allowance</p>
                  <p className="mt-1 text-sm font-medium text-amber-50">
                    {formatNgn(summary.serviceAllowanceNgn)} / month
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-emerald-100/45">
                    ${overview.paymentPolicy.maxPerTransaction} USDC per call · ${overview.paymentPolicy.dailyLimit}/day ·{" "}
                    {overview.paymentPolicy.allowedServices.join(", ")}
                  </p>
                </div>
                <span className="rounded-full border border-teal-300/30 px-2.5 py-1 text-[11px] text-teal-200">
                  {overview.paymentPolicy.enabled ? "Policy on" : "Policy off"}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between rounded-2xl border border-white/5 bg-black/15 px-4 py-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-emerald-100/45">Record verification</p>
                  <p className="mt-1 text-xs text-emerald-100/40">
                    {overview.onchainIdentities.length > 0 ? "Business identity published" : "Local demo records"}
                  </p>
                </div>
                {overview.onchainIdentities[0] ? (
                  <a
                    href={overview.onchainIdentities[0].explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-teal-200 underline decoration-teal-200/40 underline-offset-2"
                  >
                    View receipt
                  </a>
                ) : (
                  <span className="text-xs text-emerald-100/35">Ready when configured</span>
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

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-emerald-100/45">Stock watch</p>
                  <h3 className="mt-2 text-lg font-semibold text-white">Inventory</h3>
                </div>
                <span className="text-xs text-emerald-100/45">{summary.products.length} items</span>
              </div>
              <div className="mt-4 space-y-2">
                {summary.products.map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between rounded-2xl border border-white/5 bg-black/15 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{product.name}</p>
                      <p className="text-xs text-emerald-100/40">
                        {formatNgn(product.sellingPrice)} · {product.stock} left
                      </p>
                    </div>
                    {isLowStock(product) && (
                      <span className="rounded-full bg-amber-300/15 px-2.5 py-1 text-[11px] text-amber-200">
                        Low stock
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {lowStock.length > 0 && (
                <p className="mt-4 text-xs leading-5 text-emerald-100/45">
                  {lowStock.length} items are below their usual level. Ask “what is running low?” to review them.
                </p>
              )}
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-emerald-100/45">Business records</p>
                  <h3 className="mt-2 text-lg font-semibold text-white">Recent activity</h3>
                </div>
                <span className="text-xs text-emerald-100/45">Ledger-linked</span>
              </div>
              <div className="mt-4 space-y-2">
                {overview.recentActivity.map((item) => (
                  <div
                    key={`${item.type}-${item.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/5 bg-black/15 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{item.label}</p>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-100/35">{item.type}</p>
                    </div>
                    <p className="shrink-0 text-sm text-emerald-100/70">{formatNgn(item.amount)}</p>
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
