import { downloadBlob } from './snapshot';

export interface ActiveRecorderHandle {
  stop: () => Promise<void>;
}

function pickSupportedMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function isVideoRecordingSupported(canvas: HTMLCanvasElement): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof canvas.captureStream === 'function'
  );
}

export function startCanvasRecording(
  canvas: HTMLCanvasElement,
  filename: string,
  fps = 60,
  bitrateBps = 12_000_000
): ActiveRecorderHandle | null {
  if (!isVideoRecordingSupported(canvas)) {
    return null;
  }

  const stream = canvas.captureStream(fps);
  const mimeType = pickSupportedMimeType();
  const options: MediaRecorderOptions = mimeType
    ? { mimeType, videoBitsPerSecond: bitrateBps }
    : { videoBitsPerSecond: bitrateBps };

  const recorder = new MediaRecorder(stream, options);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  let stopResolve: (() => void) | null = null;
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
    if (blob.size > 0) {
      downloadBlob(blob, filename);
    }
    stream.getTracks().forEach((track) => track.stop());
    if (stopResolve) {
      stopResolve();
      stopResolve = null;
    }
  };

  recorder.start(250);

  return {
    stop: () =>
      new Promise<void>((resolve) => {
        if (recorder.state === 'inactive') {
          resolve();
          return;
        }
        stopResolve = resolve;
        recorder.stop();
      }),
  };
}
