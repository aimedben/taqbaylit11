declare module '@echogarden/espeak-ng-emscripten' {
  const factory: () => Promise<{
    eSpeakNGWorker: new () => {
      set_voice: (lang: string, gender?: number, age?: number) => void;
      set_rate: (rate: number) => void;
      set_pitch: (pitch: number) => void;
      set_volume: (volume: number) => void;
      set_range: (range: number) => void;
      get_samplerate: () => number;
      synthesize: (text: string, callback: (samples: Float32Array | null) => void) => void;
    };
  }>;
  export default factory;
}

declare module 'sherpa-onnx-node' {
  class OfflineTts {
    constructor(config: {
      model: {
        vits: {
          model: string;
          tokens: string;
          noiseScale?: number;
          noiseScaleW?: number;
          lengthScale?: number;
        };
        numThreads?: number;
        debug?: number;
      };
    });
    sampleRate: number;
    generate(config: { text: string; sid?: number; speed?: number }): {
      samples: Float32Array;
      sampleRate: number;
    };
  }
  const sherpaOnnx: {
    OfflineTts: typeof OfflineTts;
  };
  export default sherpaOnnx;
}
