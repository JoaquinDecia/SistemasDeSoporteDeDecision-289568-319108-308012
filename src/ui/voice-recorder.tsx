"use client";

import { useEffect, useRef, useState } from "react";
import { requestJson } from "./request";

const RECORDING_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
const MAX_DURATION_MS = 30_000;

type Capture = {
  controller: AbortController;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  timer?: ReturnType<typeof setTimeout>;
  send?: boolean;
};

function release(capture: Capture) {
  clearTimeout(capture.timer);
  capture.stream?.getTracks().forEach((track) => track.stop());
}

export function VoiceRecorder({ disabled, onActive, onTranscript }: {
  disabled: boolean;
  onActive(active: boolean): void;
  onTranscript(text: string, send: boolean): void;
}) {
  const current = useRef<Capture>(undefined);
  const [phase, setPhase] = useState<"idle" | "permission" | "recording" | "transcribing">("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => () => {
    if (!current.current) return;
    current.current.controller.abort();
    release(current.current);
    current.current = undefined;
  }, []);

  function stop(send: boolean) {
    const capture = current.current;
    if (!capture?.recorder || capture.recorder.state === "inactive") return;
    capture.send = send;
    capture.recorder.stop();
  }

  async function start() {
    if (disabled || current.current) return;
    setError("");
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("El micrófono no está disponible en este navegador. Podés escribir tu consulta.");
      return;
    }

    const capture: Capture = { controller: new AbortController() };
    current.current = capture;
    setPhase("permission");
    onActive(true);

    function finish() {
      if (current.current !== capture) return;
      release(capture);
      current.current = undefined;
      setPhase("idle");
      onActive(false);
    }

    try {
      const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("El navegador no admite un formato de audio compatible.");
      capture.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.current !== capture) {
        release(capture);
        return;
      }
      const recorder = new MediaRecorder(capture.stream, { mimeType });
      capture.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => {
        if (current.current !== capture) return;
        setError("Se interrumpió la grabación. Probá de nuevo.");
        finish();
      };
      recorder.onstop = async () => {
        if (current.current !== capture) return;
        release(capture);
        const audio = new Blob(chunks, { type: recorder.mimeType });
        if (!audio.size) {
          setError("La grabación está vacía. Probá de nuevo.");
          finish();
          return;
        }
        setPhase("transcribing");
        try {
          const fallback = "No se pudo transcribir el audio. Probá de nuevo.";
          const result = await requestJson<{ text?: string }>("/api/compras/voz", {
            method: "POST", body: audio, signal: capture.controller.signal,
          }, fallback);
          if (typeof result?.text !== "string" || !result.text.trim()) throw new Error(fallback);
          if (current.current !== capture) return;
          const send = capture.send === true;
          finish();
          onTranscript(result.text, send);
          if (!send) setNotice("Revisá la transcripción y enviá la consulta.");
        } catch (failure) {
          if (current.current !== capture) return;
          setError(failure instanceof Error ? failure.message : "No se pudo transcribir el audio.");
          finish();
        }
      };
      recorder.start();
      setPhase("recording");
      capture.timer = setTimeout(() => stop(false), MAX_DURATION_MS);
    } catch (failure) {
      if (current.current !== capture) return;
      const denied = failure instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(failure.name);
      setError(denied ? "El permiso del micrófono está denegado. Habilitalo o escribí tu consulta."
        : failure instanceof Error && !(failure instanceof DOMException) ? failure.message
        : "No se pudo acceder al micrófono. Revisá que esté conectado o escribí tu consulta.");
      finish();
    }
  }

  return <div className="voice-controls">
    {phase === "recording"
      ? <button type="button" onClick={() => stop(true)}>Detener y enviar</button>
      : <button type="button" onClick={() => void start()} disabled={disabled || phase !== "idle"}>Grabar consulta</button>}
    {phase === "permission" && <p role="status">Esperando permiso del micrófono…</p>}
    {phase === "recording" && <p role="status">Grabando hasta 30 segundos.</p>}
    {phase === "transcribing" && <p role="status">Transcribiendo audio…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
