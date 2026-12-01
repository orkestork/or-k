import "server-only";

type Turn = { role: "user" | "assistant"; content: string };
type RealtimeEvent = {
  type: string;
  delta?: string;
  transcript?: string;
  error?: { code?: string };
  response?: { status?: string };
};

// Node's WebSocket accepts headers in its options object.
const ServerWebSocket = WebSocket as unknown as new (
  url: string,
  options: { headers: Record<string, string> },
) => WebSocket;
const SAMPLE_RATE = 24_000;
const MAX_PCM_BYTES = SAMPLE_RATE * 2 * 30;

function wavBase64(chunks: Buffer[], length: number) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(length, 40);
  return Buffer.concat([header, ...chunks], header.length + length).toString("base64");
}

export function generateSpokenReply({
  apiKey, instructions, messages, voice, signal,
}: {
  apiKey: string;
  instructions: string;
  messages: Turn[];
  voice: string;
  signal: AbortSignal;
}): Promise<{ reply: string; audio: string }> {
  const model = process.env.OPENAI_PAVILION_VOICE_MODEL ?? "gpt-realtime-2.1-mini";
  const url = new URL("wss://api.openai.com/v1/realtime");
  url.searchParams.set("model", model);

  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const socket = new ServerWebSocket(url.href, { headers: { Authorization: `Bearer ${apiKey}` } });
    const audio: Buffer[] = [];
    let size = 0;
    let transcript = "";

    function close() {
      signal.removeEventListener("abort", abort);
      if (socket.readyState < WebSocket.CLOSING) socket.close();
    }

    function fail(reason: string) {
      reject(new Error(reason));
      close();
    }

    function abort() {
      fail("Voice request timed out or was cancelled");
    }

    const send = (event: Record<string, unknown>) => socket.send(JSON.stringify(event));
    signal.addEventListener("abort", abort, { once: true });
    socket.addEventListener("error", () => fail("Voice connection failed"));
    socket.addEventListener("close", () => fail("Voice connection closed"));

    socket.addEventListener("message", ({ data }) => {
      try {
        const event = JSON.parse(data) as RealtimeEvent;
        switch (event.type) {
          case "session.created":
            send({
              type: "session.update",
              session: {
                type: "realtime",
                instructions,
                output_modalities: ["audio"],
                audio: { output: { voice, format: { type: "audio/pcm", rate: SAMPLE_RATE } } },
                max_output_tokens: 900,
              },
            });
            break;
          case "session.updated":
            for (const message of messages) {
              send({
                type: "conversation.item.create",
                item: {
                  type: "message",
                  role: message.role,
                  content: [{ type: message.role === "user" ? "input_text" : "output_text", text: message.content }],
                },
              });
            }
            send({ type: "response.create" });
            break;
          case "response.output_audio.delta": {
            const chunk = Buffer.from(event.delta ?? "", "base64");
            size += chunk.length;
            if (size > MAX_PCM_BYTES) return fail("Voice reply exceeded audio limit");
            audio.push(chunk);
            break;
          }
          case "response.output_audio_transcript.done":
            transcript = event.transcript?.trim() ?? "";
            break;
          case "response.done":
            if (event.response?.status !== "completed" || !transcript || !size) return fail("Incomplete voice reply");
            resolve({ reply: transcript.slice(0, 900), audio: wavBase64(audio, size) });
            close();
            break;
          case "error":
            fail(`Voice API error: ${event.error?.code ?? "unknown"}`);
            break;
        }
      } catch {
        fail("Invalid response from voice API");
      }
    });
  });
}
