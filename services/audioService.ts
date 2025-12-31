
/**
 * Decodes base64 raw PCM audio data into an AudioBuffer.
 */
export async function decodeAudioData(
  base64Data: string,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1
): Promise<AudioBuffer> {
  const binaryString = atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const dataInt16 = new Int16Array(bytes.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export class AudioQueue {
  private ctx: AudioContext;
  private nextStartTime: number = 0;
  private gainNode: GainNode;

  constructor() {
    this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    this.gainNode = this.ctx.createGain();
    this.gainNode.connect(this.ctx.destination);
  }

  public setVolume(volume: number) {
    this.gainNode.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
  }

  public async play(base64Data: string) {
    try {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      const buffer = await decodeAudioData(base64Data, this.ctx);
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.gainNode);

      this.nextStartTime = Math.max(this.nextStartTime, this.ctx.currentTime);
      source.start(this.nextStartTime);
      this.nextStartTime += buffer.duration;
    } catch (err) {
      console.error('Audio playback error:', err);
    }
  }
}
