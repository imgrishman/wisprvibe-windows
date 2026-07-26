let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let active = false;
let cancelled = false;
let amplitudeContext: AudioContext | null = null;
let amplitudeSource: MediaStreamAudioSourceNode | null = null;
let amplitudeAnalyser: AnalyserNode | null = null;
let amplitudeRaf = 0;

const TARGET_SAMPLE_RATE = 16_000;

function resetStream(): void {
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
  }
  stream = null;
}

async function ensureStream(): Promise<MediaStream> {
  if (stream) {
    const live = stream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled);
    if (live) return stream;
    resetStream();
  }
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  });
  for (const track of stream.getAudioTracks()) {
    track.onended = () => resetStream();
  }
  if (navigator.mediaDevices?.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => resetStream());
  }
  return stream;
}

function startAmplitudeLoop(s: MediaStream) {
  if (amplitudeContext) return;
  amplitudeContext = new AudioContext();
  amplitudeSource = amplitudeContext.createMediaStreamSource(s);
  amplitudeAnalyser = amplitudeContext.createAnalyser();
  amplitudeAnalyser.fftSize = 256;
  amplitudeSource.connect(amplitudeAnalyser);
  const buf = new Uint8Array(amplitudeAnalyser.frequencyBinCount);
  let last = 0;
  const tick = () => {
    if (!amplitudeAnalyser) return;
    amplitudeAnalyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    if (now - last > 32) {
      last = now;
      window.voiceFlowRecorder?.amplitude(rms);
    }
    amplitudeRaf = requestAnimationFrame(tick);
  };
  amplitudeRaf = requestAnimationFrame(tick);
}

function stopAmplitudeLoop() {
  if (amplitudeRaf) cancelAnimationFrame(amplitudeRaf);
  amplitudeRaf = 0;
  try {
    amplitudeSource?.disconnect();
    amplitudeAnalyser?.disconnect();
  } catch {
    // ignore
  }
  amplitudeSource = null;
  amplitudeAnalyser = null;
  amplitudeContext?.close().catch(() => undefined);
  amplitudeContext = null;
  window.voiceFlowRecorder?.amplitude(0);
}

function floatTo16BitPCM(output: DataView, offset: number, input: Float32Array) {
  for (let i = 0; i < input.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function audioBufferToWav(buffer: AudioBuffer, sampleRate: number): ArrayBuffer {
  const samples = buffer.getChannelData(0);
  const wavBuffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wavBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);
  floatTo16BitPCM(view, 44, samples);

  return wavBuffer;
}

async function blobToWavBytes(blob: Blob): Promise<ArrayBuffer> {
  const audioContext = new AudioContext();
  const arrayBuffer = await blob.arrayBuffer();
  const decoded = await audioContext.decodeAudioData(arrayBuffer.slice(0));
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE), TARGET_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  const wav = audioBufferToWav(rendered, TARGET_SAMPLE_RATE);
  await audioContext.close();
  return wav;
}

window.voiceFlowRecorder?.onPrewarm(async () => {
  try {
    await ensureStream();
  } catch {
    // ignore — user may grant later
  }
});

window.voiceFlowRecorder?.onStart(async (payload: { replyChannel?: string }) => {
  if (active) {
    if (payload.replyChannel) {
      window.voiceFlowRecorder?.send(payload.replyChannel, { ok: true });
    }
    return;
  }
  cancelled = false;
  try {
    const s = await ensureStream();
    chunks = [];
    recorder = new MediaRecorder(s, { mimeType: 'audio/webm;codecs=opus' });
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.start(50);
    active = true;
    startAmplitudeLoop(s);
    if (payload.replyChannel) {
      window.voiceFlowRecorder?.send(payload.replyChannel, { ok: true });
    }
  } catch (err) {
    active = false;
    const message = err instanceof Error ? err.message : 'Microphone unavailable';
    console.error('voiceflow:recorder:start_failed', err);
    if (payload.replyChannel) {
      window.voiceFlowRecorder?.send(payload.replyChannel, { ok: false, error: message });
    }
  }
});

window.voiceFlowRecorder?.onCancel(() => {
  if (!recorder || !active) return;
  cancelled = true;
  try {
    recorder.stop();
  } catch {
    // ignore
  }
  stopAmplitudeLoop();
  chunks = [];
  active = false;
});

window.voiceFlowRecorder?.onStop(async (payload: { replyChannel: string }) => {
  if (!recorder || !active) {
    window.voiceFlowRecorder?.send(payload.replyChannel, { error: 'recorder_not_active' });
    return;
  }
  if (cancelled) {
    window.voiceFlowRecorder?.send(payload.replyChannel, {});
    return;
  }

  const flush = async () => {
    stopAmplitudeLoop();
    try {
      const blob = new Blob(chunks, { type: 'audio/webm;codecs=opus' });
      if (blob.size < 1024) {
        window.voiceFlowRecorder?.send(payload.replyChannel, { error: 'audio_too_short' });
      } else {
        const wavBytes = await blobToWavBytes(blob);
        window.voiceFlowRecorder?.send(payload.replyChannel, { wavBytes });
      }
    } catch (err) {
      console.error('voiceflow:recorder:encode_failed', err);
      window.voiceFlowRecorder?.send(payload.replyChannel, { error: 'encode_failed' });
    }
    chunks = [];
    active = false;
  };

  recorder.onstop = flush;

  try {
    if (typeof recorder.requestData === 'function') recorder.requestData();
  } catch {
    // ignore
  }

  setTimeout(() => {
    try {
      recorder?.stop();
    } catch (err) {
      console.error('voiceflow:recorder:stop_failed', err);
      void flush();
    }
  }, 20);
});

window.voiceFlowRecorder?.onRequestMic(async (payload: { replyChannel: string }) => {
  try {
    await ensureStream();
    window.voiceFlowRecorder?.send(payload.replyChannel, { granted: true });
  } catch {
    window.voiceFlowRecorder?.send(payload.replyChannel, { granted: false });
  }
});

window.voiceFlowRecorder?.onProbeMic(async (payload: { replyChannel: string }) => {
  try {
    if (stream) {
      window.voiceFlowRecorder?.send(payload.replyChannel, { state: 'granted' });
      return;
    }
    const status = await (navigator.permissions as any)?.query?.({ name: 'microphone' });
    const state = status?.state ?? 'unknown';
    window.voiceFlowRecorder?.send(payload.replyChannel, { state });
  } catch {
    window.voiceFlowRecorder?.send(payload.replyChannel, { state: 'unknown' });
  }
});
