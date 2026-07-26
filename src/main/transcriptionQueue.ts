import { rm } from 'node:fs/promises';
import { transcribeAudio, type TranscribeOptions } from './transcriber';

type Job = {
  wavPath: string;
  modelPath: string;
  language: string;
  options: TranscribeOptions;
  preserveAudio: boolean;
  resolve: (text: string) => void;
  reject: (err: unknown) => void;
};

export class TranscriptionQueue {
  private queue: Job[] = [];
  private active = false;

  enqueue(
    wavPath: string,
    modelPath: string,
    language: string,
    options: TranscribeOptions = {},
    preserveAudio = false
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      this.queue.push({ wavPath, modelPath, language, options, preserveAudio, resolve, reject });
      void this.runNext();
    });
  }

  private async runNext(): Promise<void> {
    if (this.active) return;
    const job = this.queue.shift();
    if (!job) return;
    this.active = true;
    try {
      const text = await transcribeAudio(job.wavPath, job.modelPath, job.language, job.options);
      job.resolve(text);
    } catch (err) {
      job.reject(err);
    } finally {
      if (!job.preserveAudio) {
        await rm(job.wavPath, { force: true });
      }
      this.active = false;
      void this.runNext();
    }
  }
}
