const TWO_PI = Math.PI * 2;

class Param {
  constructor(value = 0) {
    this.base = value;
    this.value = value;
    this.events = [];
  }

  setValueAtTime(value, at) {
    this.#push({ kind: "set", value, at });
  }

  linearRampToValueAtTime(value, at) {
    this.#push({ kind: "linear", value, at });
  }

  exponentialRampToValueAtTime(value, at) {
    this.#push({ kind: "exponential", value, at });
  }

  setTargetAtTime(value, at, constant) {
    this.#push({ kind: "target", value, at, constant: Math.max(0.0001, constant) });
  }

  cancelScheduledValues(at) {
    this.events = this.events.filter((event) => event.at < at);
  }

  #push(event) {
    this.events.push(event);
    this.events.sort((a, b) => a.at - b.at);
    if (this.events.length === 1 || event.at <= this.events[0].at) this.value = event.value;
  }

  valueAt(time) {
    let value = this.base;
    let fromTime = 0;
    for (const event of this.events) {
      if (event.at > time) {
        if (event.kind === "linear") {
          const span = event.at - fromTime;
          if (span <= 0) return event.value;
          return value + (event.value - value) * ((time - fromTime) / span);
        }
        if (event.kind === "exponential") {
          const span = event.at - fromTime;
          if (span <= 0 || value <= 0) return event.value;
          return value * (event.value / value) ** ((time - fromTime) / span);
        }
        if (event.kind === "target") {
          return event.value + (value - event.value) * Math.exp(-(time - fromTime) / event.constant);
        }
        return value;
      }
      value = event.value;
      fromTime = event.at;
    }
    return value;
  }
}

class Node {
  constructor(context) {
    this.context = context;
    this.inputs = [];
  }

  connect(node) {
    if (node !== null && typeof node === "object" && Array.isArray(node.inputs)) node.inputs.push(this);
    return node;
  }

  disconnect() {
    for (const node of this.context.nodes) {
      const index = node.inputs.indexOf(this);
      if (index >= 0) node.inputs.splice(index, 1);
    }
  }

  render() {
    return 0;
  }
}

class DestinationNode extends Node {
  constructor(context) {
    super(context);
    this.maxChannelCount = 2;
  }

  render(sample, time, channel = 0) {
    let sum = 0;
    for (const input of this.inputs) sum += input.render(sample, time, channel);
    return sum;
  }
}

class GainNode extends Node {
  constructor(context) {
    super(context);
    this.gain = new Param(1);
  }

  render(sample, time, channel = 0) {
    let sum = 0;
    for (const input of this.inputs) sum += input.render(sample, time, channel);
    return sum * this.gain.valueAt(time);
  }
}

class StereoPannerNode extends Node {
  constructor(context) {
    super(context);
    this.pan = new Param(0);
  }

  render(sample, time, channel = 0) {
    let input = 0;
    for (const node of this.inputs) input += node.render(sample, time, 0);
    const angle = ((Math.max(-1, Math.min(1, this.pan.valueAt(time))) + 1) * Math.PI) / 4;
    return input * (channel === 0 ? Math.cos(angle) : Math.sin(angle));
  }
}

class BiquadFilterNode extends Node {
  constructor(context) {
    super(context);
    this.type = "lowpass";
    this.frequency = new Param(350);
    this.Q = new Param(1);
    this.x1 = [0, 0];
    this.x2 = [0, 0];
    this.y1 = [0, 0];
    this.y2 = [0, 0];
    this.a0 = 1;
    this.a1 = 0;
    this.a2 = 0;
    this.b0 = 1;
    this.b1 = 0;
    this.b2 = 0;
    this.tuned = -1;
  }

  #update(time) {
    const frequency = Math.min(this.context.sampleRate * 0.45, Math.max(10, this.frequency.valueAt(time)));
    const q = Math.max(0.0001, this.Q.valueAt(time));
    if (this.tuned === frequency && this.tunedQ === q && this.tunedType === this.type) return;
    const omega = (TWO_PI * frequency) / this.context.sampleRate;
    const alpha = Math.sin(omega) / (2 * q);
    const cos = Math.cos(omega);
    let b0;
    let b1;
    let b2;
    if (this.type === "highpass") {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    } else if (this.type === "bandpass") {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    } else {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
    }
    const a0 = 1 + alpha;
    this.a0 = a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.tuned = frequency;
    this.tunedQ = q;
    this.tunedType = this.type;
  }

  render(sample, time, channel = 0) {
    this.#update(time);
    let input = 0;
    for (const node of this.inputs) input += node.render(sample, time, channel);
    const output = this.b0 * input + this.b1 * this.x1[channel] + this.b2 * this.x2[channel] - this.a1 * this.y1[channel] - this.a2 * this.y2[channel];
    this.x2[channel] = this.x1[channel];
    this.x1[channel] = input;
    this.y2[channel] = this.y1[channel];
    this.y1[channel] = output;
    return output;
  }
}

class OscillatorNode extends Node {
  constructor(context) {
    super(context);
    this.type = "sine";
    this.frequency = new Param(440);
    this.startedAt = null;
    this.stoppedAt = Infinity;
    this.onended = null;
    this.phase = 0;
    this.ended = false;
    this.renderedAt = -1;
    this.rendered = 0;
  }

  start(at = 0) {
    this.startedAt = at;
  }

  stop(at = 0) {
    this.stoppedAt = at;
  }

  render(sample, time) {
    if (this.renderedAt === sample) return this.rendered;
    this.renderedAt = sample;
    if (this.startedAt === null || time < this.startedAt) {
      this.rendered = 0;
      return 0;
    }
    if (time >= this.stoppedAt) {
      if (!this.ended) {
        this.ended = true;
        queueMicrotask(() => this.onended?.());
      }
      this.rendered = 0;
      return 0;
    }
    const frequency = Math.max(0, this.frequency.valueAt(time));
    this.phase = (this.phase + (TWO_PI * frequency) / this.context.sampleRate) % TWO_PI;
    const position = this.phase / TWO_PI;
    if (this.type === "square") this.rendered = position < 0.5 ? 1 : -1;
    else if (this.type === "sawtooth") this.rendered = 2 * position - 1;
    else if (this.type === "triangle") this.rendered = 4 * Math.abs(position - 0.5) - 1;
    else this.rendered = Math.sin(this.phase);
    return this.rendered;
  }
}

class BufferSourceNode extends Node {
  constructor(context) {
    super(context);
    this.buffer = null;
    this.playbackRate = new Param(1);
    this.loop = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.startedAt = null;
    this.stoppedAt = Infinity;
    this.offset = 0;
    this.onended = null;
    this.position = 0;
    this.started = false;
    this.ended = false;
    this.renderedAt = -1;
    this.rendered = 0;
  }

  start(at = 0, offset = 0, duration = undefined) {
    this.startedAt = at;
    this.offset = offset;
    if (Number.isFinite(duration)) this.stoppedAt = at + duration;
  }

  stop(at = 0) {
    this.stoppedAt = at;
  }

  render(sample, time) {
    if (this.renderedAt === sample) return this.rendered;
    this.renderedAt = sample;
    const value = this.#render(sample, time);
    this.rendered = value;
    return value;
  }

  #render(sample, time) {
    if (this.buffer === null || this.startedAt === null || time < this.startedAt) return 0;
    if (time >= this.stoppedAt) {
      if (!this.ended) {
        this.ended = true;
        queueMicrotask(() => this.onended?.());
      }
      return 0;
    }
    if (!this.started) {
      this.position = this.offset * this.buffer.sampleRate;
      this.started = true;
    }
    const data = this.buffer.getChannelData(0);
    if (data.length === 0) return 0;
    const loopStart = Math.max(0, Math.min(data.length, this.loopStart * this.buffer.sampleRate));
    const loopEnd = this.loopEnd > 0
      ? Math.max(loopStart, Math.min(data.length, this.loopEnd * this.buffer.sampleRate))
      : data.length;
    if (this.position >= (this.loop ? loopEnd : data.length)) {
      if (!this.loop) {
        if (!this.ended) {
          this.ended = true;
          queueMicrotask(() => this.onended?.());
        }
        return 0;
      }
      const span = Math.max(1, loopEnd - loopStart);
      this.position = loopStart + ((this.position - loopStart) % span);
    }
    const index = Math.floor(this.position);
    let next = index + 1;
    if (this.loop && next >= loopEnd) next = loopStart;
    else if (!this.loop && next >= data.length) next = index;
    else if (this.loop) next %= data.length;
    const fraction = this.position - index;
    const value = data[index] * (1 - fraction) + data[next] * fraction;
    this.position += this.playbackRate.valueAt(time) * (this.buffer.sampleRate / this.context.sampleRate);
    return value;
  }
}

class MediaElementSourceNode extends Node {
  constructor(context, element) {
    super(context);
    this.element = element;
    this.position = 0;
    this.renderedAt = -1;
    this.rendered = 0;
  }

  render(sample, time) {
    if (this.renderedAt === sample) return this.rendered;
    this.renderedAt = sample;
    const element = this.element;
    if (!element || element.paused !== false) {
      this.rendered = 0;
      return 0;
    }
    const data = element.__samples;
    if (!data || data.length === 0) {
      this.rendered = 0;
      return 0;
    }
    const rate = element.__sampleRate ?? this.context.sampleRate;
    const index = Math.floor(this.position) % data.length;
    const next = (index + 1) % data.length;
    const fraction = this.position - Math.floor(this.position);
    const value = data[index] * (1 - fraction) + data[next] * fraction;
    this.position += rate / this.context.sampleRate;
    this.rendered = value;
    return value;
  }
}

class DynamicsCompressorNode extends Node {
  constructor(context) {
    super(context);
    this.threshold = new Param(-24);
    this.knee = new Param(30);
    this.ratio = new Param(12);
    this.attack = new Param(0.003);
    this.release = new Param(0.25);
    this.envelope = [0, 0];
    this.gain = [1, 1];
  }

  render(sample, time, channel = 0) {
    let input = 0;
    for (const node of this.inputs) input += node.render(sample, time, channel);
    if (sample === 0) {
      this.envelope[channel] = 0;
      this.gain[channel] = 1;
    }
    const level = Math.abs(input);
    const attack = Math.max(0.0001, this.attack.valueAt(time));
    const release = Math.max(0.0001, this.release.valueAt(time));
    const attackCoef = 1 - Math.exp(-1 / (attack * this.context.sampleRate));
    const releaseCoef = 1 - Math.exp(-1 / (release * this.context.sampleRate));
    this.envelope[channel] += (level - this.envelope[channel]) * (level > this.envelope[channel] ? attackCoef : releaseCoef);
    const threshold = 10 ** (this.threshold.valueAt(time) / 20);
    const ratio = Math.max(1, this.ratio.valueAt(time));
    let target = 1;
    if (this.envelope[channel] > threshold) {
      target = (threshold + (this.envelope[channel] - threshold) / ratio) / this.envelope[channel];
    }
    const smoothing = target < this.gain[channel] ? attackCoef : releaseCoef;
    this.gain[channel] += (target - this.gain[channel]) * smoothing;
    return input * this.gain[channel];
  }
}

class AudioBuffer {
  constructor(channels, length, sampleRate) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }

  getChannelData(channel) {
    return this.channels[channel];
  }
}

export function createOfflineAudioContext(options = {}) {
  const sampleRate = options.sampleRate ?? 44100;
  const seconds = options.seconds ?? 1.5;
  const length = Math.max(1, Math.ceil(seconds * sampleRate));
  const nodes = [];
  const sources = [];
  const destination = new DestinationNode(null);
  const context = {
    sampleRate,
    currentTime: 0,
    state: "suspended",
    destination,
    nodes,
    sources,
  };
  destination.context = context;

  function register(node) {
    nodes.push(node);
    return node;
  }

  context.createGain = () => register(new GainNode(context));
  context.createBiquadFilter = () => register(new BiquadFilterNode(context));
  context.createStereoPanner = () => register(new StereoPannerNode(context));
  context.createDynamicsCompressor = () => register(new DynamicsCompressorNode(context));
  context.createOscillator = () => {
    const node = register(new OscillatorNode(context));
    sources.push(node);
    return node;
  };
  context.createBufferSource = () => {
    const node = register(new BufferSourceNode(context));
    sources.push(node);
    return node;
  };
  context.createMediaElementSource = (element) => {
    if (element.__source) return element.__source;
    const node = register(new MediaElementSourceNode(context, element));
    element.__source = node;
    return node;
  };
  context.createBuffer = (channels, frameCount, rate) => new AudioBuffer(channels, frameCount, rate ?? sampleRate);

  context.advanceTo = (time) => {
    context.currentTime = time;
    for (const source of sources) {
      if (!source.ended && source.stoppedAt <= time) {
        source.ended = true;
        source.onended?.();
      }
    }
  };

  context.startRendering = () => {
    const buffer = new AudioBuffer(2, length, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    context.state = "running";
    for (let sample = 0; sample < length; sample += 1) {
      const time = sample / sampleRate;
      context.currentTime = time;
      left[sample] = destination.render(sample, time, 0);
      right[sample] = destination.render(sample, time, 1);
    }
    return Promise.resolve(buffer);
  };

  return context;
}

export function spectralCentroid(samples, sampleRate, options = {}) {
  const size = options.size ?? 2048;
  const offset = Math.min(samples.length, Math.max(0, options.offset ?? 0));
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const count = Math.min(size, samples.length - offset);
  for (let i = 0; i < count; i += 1) {
    real[i] = samples[offset + i] * (0.5 - 0.5 * Math.cos((TWO_PI * i) / (size - 1)));
  }
  fft(real, imaginary);
  let weighted = 0;
  let total = 0;
  for (let bin = 1; bin < size / 2; bin += 1) {
    const frequency = (bin * sampleRate) / size;
    if (frequency < 20) continue;
    const energy = real[bin] * real[bin] + imaginary[bin] * imaginary[bin];
    weighted += frequency * energy;
    total += energy;
  }
  return total > 0 ? weighted / total : 0;
}

export function peakDbfs(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i]);
    if (value > peak) peak = value;
  }
  return peak > 0 ? 20 * Math.log10(peak) : -200;
}

function fft(real, imaginary) {
  const size = real.length;
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
    }
  }
  for (let span = 2; span <= size; span <<= 1) {
    const angle = (-TWO_PI) / span;
    const half = span >> 1;
    for (let start = 0; start < size; start += span) {
      for (let step = 0; step < half; step += 1) {
        const cos = Math.cos(angle * step);
        const sin = Math.sin(angle * step);
        const even = start + step;
        const odd = even + half;
        const evenReal = real[even];
        const evenImaginary = imaginary[even];
        const oddReal = real[odd] * cos - imaginary[odd] * sin;
        const oddImaginary = real[odd] * sin + imaginary[odd] * cos;
        real[even] = evenReal + oddReal;
        imaginary[even] = evenImaginary + oddImaginary;
        real[odd] = evenReal - oddReal;
        imaginary[odd] = evenImaginary - oddImaginary;
      }
    }
  }
}
