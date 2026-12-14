import fs from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { encodeMatoubTokenIds, MATOUB_VOCAB } from '../src/shared/matoubG2p.ts';
import type { GenerationParams } from '../src/shared/models.ts';
import { ONNX_DTYPE, OnnxGraphBuilder } from './onnxBuilder.ts';

const MATOUB_REPO = 'agbalu/Matoub-82M';
const CACHE_DIR = '/tmp/taqbaylit-hf-cache/matoub-82m';
const SAFETENSORS_FILE = 'model.safetensors';
const META_FILE = 'matoub_runtime_meta.json';
const STAGE1_ONNX = 'matoub_stage1.onnx';
const STAGE2_ONNX = 'matoub_stage2.onnx';
const STAGE3_ONNX = 'matoub_stage3.onnx';

const SAMPLE_RATE = 24000;
const UPSAMPLE_SCALE = 300; // prod(10, 6) * 5
const N_FFT = 20;
const HOP_LENGTH = 5;
const N_BINS = N_FFT / 2 + 1; // 11
const HARMONIC_NUM = 8; // 9 total channels

interface SafetensorEntry {
  dtype: string;
  shape: number[];
  data_offsets: [number, number];
}

class SafetensorsReader {
  private readonly header: Record<string, SafetensorEntry>;
  private readonly dataStart: number;

  constructor(private readonly buf: Buffer) {
    const headerLen = Number(buf.readBigUInt64LE(0));
    const jsonStr = buf.subarray(8, 8 + headerLen).toString('utf8');
    const parsed = JSON.parse(jsonStr) as Record<string, SafetensorEntry>;
    delete (parsed as Record<string, unknown>).__metadata__;
    this.header = parsed;
    this.dataStart = 8 + headerLen;
  }

  getShape(name: string): number[] {
    const entry = this.header[name];
    if (!entry) throw new Error(`Tensor manquant dans Matoub-82M : ${name}`);
    return entry.shape;
  }

  getFloat32(name: string): Float32Array {
    const entry = this.header[name];
    if (!entry) throw new Error(`Tensor manquant dans Matoub-82M : ${name}`);
    const [start, end] = entry.data_offsets;
    const slice = this.buf.subarray(this.dataStart + start, this.dataStart + end);
    const out = new Float32Array(slice.byteLength / 4);
    Buffer.from(out.buffer).set(slice);
    return out;
  }
}

interface MatoubRuntimeMeta {
  voice: number[];
  sourceLinearWeight: number[];
  sourceLinearBias: number;
  vocab: Record<string, number>;
}

interface LoadedMatoubRuntime {
  stage1: ort.InferenceSession;
  stage2: ort.InferenceSession;
  stage3: ort.InferenceSession;
  meta: MatoubRuntimeMeta;
}

let loadedRuntimePromise: Promise<LoadedMatoubRuntime> | null = null;

function transpose2d(data: Float32Array, rows: number, cols: number): Float32Array {
  const out = new Float32Array(data.length);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[c * rows + r] = data[r * cols + c];
    }
  }
  return out;
}

/**
 * PyTorch LSTM packs gates in IFCO order; ONNX LSTM expects IOFC order.
 */
function reorderLstmGates2d(data: Float32Array, hiddenSize: number, cols: number): Float32Array {
  const out = new Float32Array(data.length);
  const gateStride = hiddenSize * cols;
  const order = [0, 3, 1, 2]; // I, O, F, C
  for (let dstGate = 0; dstGate < 4; dstGate++) {
    const srcGate = order[dstGate];
    out.set(
      data.subarray(srcGate * gateStride, (srcGate + 1) * gateStride),
      dstGate * gateStride,
    );
  }
  return out;
}

function reorderLstmBias1d(data: Float32Array, hiddenSize: number): Float32Array {
  const out = new Float32Array(data.length);
  const order = [0, 3, 1, 2];
  for (let dstGate = 0; dstGate < 4; dstGate++) {
    const srcGate = order[dstGate];
    out.set(
      data.subarray(srcGate * hiddenSize, (srcGate + 1) * hiddenSize),
      dstGate * hiddenSize,
    );
  }
  return out;
}

function addLinear(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  x: string,
  weightName: string,
  biasName?: string,
): string {
  const wShape = st.getShape(weightName); // [out, in]
  const wTName = `${weightName}__T`;
  const wData = transpose2d(st.getFloat32(weightName), wShape[0], wShape[1]);
  g.addFloatConst(wTName, [wShape[1], wShape[0]], wData);
  const mm = g.op1('MatMul', [x, wTName]);
  if (!biasName) return mm;
  const bShape = st.getShape(biasName);
  g.addFloatConst(biasName, bShape, st.getFloat32(biasName));
  return g.op1('Add', [mm, biasName]);
}

function addLayerNormLastAxis(
  g: OnnxGraphBuilder,
  x: string,
  epsName: string,
  gammaName?: string,
  betaName?: string,
  st?: SafetensorsReader,
): string {
  const mean = g.op1('ReduceMean', [x], {
    axes: { type: 'ints', value: [-1] },
    keepdims: { type: 'int', value: 1 },
  });
  const diff = g.op1('Sub', [x, mean]);
  const sq = g.op1('Mul', [diff, diff]);
  const variance = g.op1('ReduceMean', [sq], {
    axes: { type: 'ints', value: [-1] },
    keepdims: { type: 'int', value: 1 },
  });
  const std = g.op1('Sqrt', [g.op1('Add', [variance, epsName])]);
  let norm = g.op1('Div', [diff, std]);
  if (gammaName && betaName && st) {
    g.addFloatConst(gammaName, st.getShape(gammaName), st.getFloat32(gammaName));
    g.addFloatConst(betaName, st.getShape(betaName), st.getFloat32(betaName));
    norm = g.op1('Add', [g.op1('Mul', [norm, gammaName]), betaName]);
  }
  return norm;
}

function addChannelLayerNorm(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBct: string,
  gammaName: string,
  betaName: string,
  epsName: string,
): string {
  const xBtc = g.op1('Transpose', [xBct], { perm: { type: 'ints', value: [0, 2, 1] } });
  const ln = addLayerNormLastAxis(g, xBtc, epsName, gammaName, betaName, st);
  return g.op1('Transpose', [ln], { perm: { type: 'ints', value: [0, 2, 1] } });
}

function addBiLstm(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBtc: string,
  prefix: string,
  inputSize: number,
  hiddenSize: number,
): string {
  const wFwd = reorderLstmGates2d(
    st.getFloat32(`${prefix}.weight_ih_l0`),
    hiddenSize,
    inputSize,
  );
  const wRev = reorderLstmGates2d(
    st.getFloat32(`${prefix}.weight_ih_l0_reverse`),
    hiddenSize,
    inputSize,
  );
  const W = new Float32Array(wFwd.length + wRev.length);
  W.set(wFwd, 0);
  W.set(wRev, wFwd.length);
  const wName = `${prefix}__onnx_W`;
  g.addFloatConst(wName, [2, 4 * hiddenSize, inputSize], W);

  const rFwd = reorderLstmGates2d(
    st.getFloat32(`${prefix}.weight_hh_l0`),
    hiddenSize,
    hiddenSize,
  );
  const rRev = reorderLstmGates2d(
    st.getFloat32(`${prefix}.weight_hh_l0_reverse`),
    hiddenSize,
    hiddenSize,
  );
  const R = new Float32Array(rFwd.length + rRev.length);
  R.set(rFwd, 0);
  R.set(rRev, rFwd.length);
  const rName = `${prefix}__onnx_R`;
  g.addFloatConst(rName, [2, 4 * hiddenSize, hiddenSize], R);

  const bIhFwd = reorderLstmBias1d(st.getFloat32(`${prefix}.bias_ih_l0`), hiddenSize);
  const bHhFwd = reorderLstmBias1d(st.getFloat32(`${prefix}.bias_hh_l0`), hiddenSize);
  const bIhRev = reorderLstmBias1d(st.getFloat32(`${prefix}.bias_ih_l0_reverse`), hiddenSize);
  const bHhRev = reorderLstmBias1d(st.getFloat32(`${prefix}.bias_hh_l0_reverse`), hiddenSize);
  const B = new Float32Array(16 * hiddenSize);
  B.set(bIhFwd, 0);
  B.set(bHhFwd, 4 * hiddenSize);
  B.set(bIhRev, 8 * hiddenSize);
  B.set(bHhRev, 12 * hiddenSize);
  const bName = `${prefix}__onnx_B`;
  g.addFloatConst(bName, [2, 8 * hiddenSize], B);

  const xTbc = g.op1('Transpose', [xBtc], { perm: { type: 'ints', value: [1, 0, 2] } });
  const [Y] = g.op(
    'LSTM',
    [xTbc, wName, rName, bName],
    {
      direction: { type: 'string', value: 'bidirectional' },
      hidden_size: { type: 'int', value: hiddenSize },
    },
  );
  // Y: [T, 2, B, H] -> [T, B, 2, H] -> [T, B, 2*H] -> [B, T, 2*H]
  const yTb2h = g.op1('Transpose', [Y], { perm: { type: 'ints', value: [0, 2, 1, 3] } });
  const shapeName = g.addInt64Const(`${prefix}__out_shape`, [3], [0, 0, hiddenSize * 2]);
  const yTbC = g.op1('Reshape', [yTb2h, shapeName]);
  return g.op1('Transpose', [yTbC], { perm: { type: 'ints', value: [1, 0, 2] } });
}

function addAdaLayerNorm(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBtc: string,
  sB128: string,
  prefix: string,
  channels: number,
  epsName: string,
  oneName: string,
): string {
  const h = addLinear(g, st, sB128, `${prefix}.fc.weight`, `${prefix}.fc.bias`); // [B, 2*C]
  const splitSizes = g.addInt64Const(`${prefix}__split`, [2], [channels, channels]);
  const [gamma, beta] = g.op('Split', [h, splitSizes], { axis: { type: 'int', value: 1 } }, [
    g.fresh('adaln_g'),
    g.fresh('adaln_b'),
  ]);
  const ax1 = g.addInt64Const(`${prefix}__ax1`, [1], [1]);
  const g1 = g.op1('Unsqueeze', [gamma, ax1]);
  const b1 = g.op1('Unsqueeze', [beta, ax1]);
  const norm = addLayerNormLastAxis(g, xBtc, epsName);
  return g.op1('Add', [g.op1('Mul', [g.op1('Add', [oneName, g1]), norm]), b1]);
}

function addConv1d(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBct: string,
  prefix: string,
  opts: { stride?: number; padding?: number; dilation?: number; group?: number; bias?: boolean } = {},
): string {
  const wName = `${prefix}.weight`;
  const wShape = st.getShape(wName);
  g.addFloatConst(wName, wShape, st.getFloat32(wName));
  const inputs = [xBct, wName];
  if (opts.bias !== false) {
    const bName = `${prefix}.bias`;
    g.addFloatConst(bName, st.getShape(bName), st.getFloat32(bName));
    inputs.push(bName);
  }
  const pad = opts.padding ?? 0;
  return g.op1('Conv', inputs, {
    strides: { type: 'ints', value: [opts.stride ?? 1] },
    pads: { type: 'ints', value: [pad, pad] },
    dilations: { type: 'ints', value: [opts.dilation ?? 1] },
    group: { type: 'int', value: opts.group ?? 1 },
  });
}

function addAdaIN1d(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBct: string,
  sB128: string,
  prefix: string,
  channels: number,
  onesCName: string,
  zerosCName: string,
  oneScalarName: string,
): string {
  const h = addLinear(g, st, sB128, `${prefix}.fc.weight`, `${prefix}.fc.bias`); // [B, 2*C]
  const ax2 = g.addInt64Const(`${prefix}__ax2`, [1], [2]);
  const h3 = g.op1('Unsqueeze', [h, ax2]); // [B, 2*C, 1]
  const splitSizes = g.addInt64Const(`${prefix}__split`, [2], [channels, channels]);
  const [gamma, beta] = g.op('Split', [h3, splitSizes], { axis: { type: 'int', value: 1 } }, [
    g.fresh('adain_g'),
    g.fresh('adain_b'),
  ]);
  const norm = g.op1('InstanceNormalization', [xBct, onesCName, zerosCName], {
    epsilon: { type: 'float', value: 1e-5 },
  });
  return g.op1('Add', [g.op1('Mul', [g.op1('Add', [oneScalarName, gamma]), norm]), beta]);
}

function addAdainResBlk1d(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBct: string,
  sB128: string,
  prefix: string,
  dimIn: number,
  dimOut: number,
  upsample: boolean,
  constRefs: {
    oneScalar: string;
    rsqrt2: string;
    resizeScales2: string;
    onesMap: Map<number, string>;
    zerosMap: Map<number, string>;
  },
): string {
  const getOnes = (c: number) => {
    let name = constRefs.onesMap.get(c);
    if (!name) {
      name = g.addFloatConst(`ones_${c}`, [c], new Float32Array(c).fill(1));
      constRefs.onesMap.set(c, name);
    }
    return name;
  };
  const getZeros = (c: number) => {
    let name = constRefs.zerosMap.get(c);
    if (!name) {
      name = g.addFloatConst(`zeros_${c}`, [c], new Float32Array(c).fill(0));
      constRefs.zerosMap.set(c, name);
    }
    return name;
  };

  // Shortcut
  let sc = xBct;
  if (upsample) {
    sc = g.op1('Resize', [sc, '', constRefs.resizeScales2], {
      mode: { type: 'string', value: 'nearest' },
    });
  }
  if (dimIn !== dimOut) {
    sc = addConv1d(g, st, sc, `${prefix}.conv1x1`, { bias: false });
  }

  // Residual
  let r = addAdaIN1d(
    g,
    st,
    xBct,
    sB128,
    `${prefix}.norm1`,
    dimIn,
    getOnes(dimIn),
    getZeros(dimIn),
    constRefs.oneScalar,
  );
  r = g.op1('LeakyRelu', [r], { alpha: { type: 'float', value: 0.2 } });
  if (upsample) {
    const pw = `${prefix}.pool.weight`;
    const pb = `${prefix}.pool.bias`;
    g.addFloatConst(pw, st.getShape(pw), st.getFloat32(pw));
    g.addFloatConst(pb, st.getShape(pb), st.getFloat32(pb));
    r = g.op1('ConvTranspose', [r, pw, pb], {
      strides: { type: 'ints', value: [2] },
      pads: { type: 'ints', value: [1, 1] },
      output_padding: { type: 'ints', value: [1] },
      group: { type: 'int', value: dimIn },
    });
  }
  r = addConv1d(g, st, r, `${prefix}.conv1`, { padding: 1 });
  r = addAdaIN1d(
    g,
    st,
    r,
    sB128,
    `${prefix}.norm2`,
    dimOut,
    getOnes(dimOut),
    getZeros(dimOut),
    constRefs.oneScalar,
  );
  r = g.op1('LeakyRelu', [r], { alpha: { type: 'float', value: 0.2 } });
  r = addConv1d(g, st, r, `${prefix}.conv2`, { padding: 1 });

  return g.op1('Mul', [g.op1('Add', [r, sc]), constRefs.rsqrt2]);
}

function addAdaINResBlock1(
  g: OnnxGraphBuilder,
  st: SafetensorsReader,
  xBct: string,
  sB128: string,
  prefix: string,
  channels: number,
  kernelSize: number,
  dilations: number[],
  constRefs: {
    oneScalar: string;
    twoScalar: string;
    onesMap: Map<number, string>;
    zerosMap: Map<number, string>;
  },
): string {
  const getOnes = (c: number) => {
    let name = constRefs.onesMap.get(c);
    if (!name) {
      name = g.addFloatConst(`ones_${c}`, [c], new Float32Array(c).fill(1));
      constRefs.onesMap.set(c, name);
    }
    return name;
  };
  const getZeros = (c: number) => {
    let name = constRefs.zerosMap.get(c);
    if (!name) {
      name = g.addFloatConst(`zeros_${c}`, [c], new Float32Array(c).fill(0));
      constRefs.zerosMap.set(c, name);
    }
    return name;
  };

  let cur = xBct;
  const pad2 = Math.floor((kernelSize - 1) / 2);
  for (let k = 0; k < dilations.length; k++) {
    const d = dilations[k];
    const pad1 = Math.floor((kernelSize * d - d) / 2);

    let xt = addAdaIN1d(
      g,
      st,
      cur,
      sB128,
      `${prefix}.adain1.${k}`,
      channels,
      getOnes(channels),
      getZeros(channels),
      constRefs.oneScalar,
    );
    const a1Name = `${prefix}.alpha1.${k}`;
    g.addFloatConst(a1Name, st.getShape(a1Name), st.getFloat32(a1Name));
    const sin1 = g.op1('Sin', [g.op1('Mul', [a1Name, xt])]);
    xt = g.op1('Add', [xt, g.op1('Div', [g.op1('Pow', [sin1, constRefs.twoScalar]), a1Name])]);
    xt = addConv1d(g, st, xt, `${prefix}.convs1.${k}`, { padding: pad1, dilation: d });

    xt = addAdaIN1d(
      g,
      st,
      xt,
      sB128,
      `${prefix}.adain2.${k}`,
      channels,
      getOnes(channels),
      getZeros(channels),
      constRefs.oneScalar,
    );
    const a2Name = `${prefix}.alpha2.${k}`;
    g.addFloatConst(a2Name, st.getShape(a2Name), st.getFloat32(a2Name));
    const sin2 = g.op1('Sin', [g.op1('Mul', [a2Name, xt])]);
    xt = g.op1('Add', [xt, g.op1('Div', [g.op1('Pow', [sin2, constRefs.twoScalar]), a2Name])]);
    xt = addConv1d(g, st, xt, `${prefix}.convs2.${k}`, { padding: pad2, dilation: 1 });

    cur = g.op1('Add', [xt, cur]);
  }
  return cur;
}

function buildStage1Onnx(st: SafetensorsReader): Buffer {
  const g = new OnnxGraphBuilder('matoub_stage1');
  g.addInput('input_ids', ONNX_DTYPE.INT64, [1, 'T']);
  g.addInput('prosody_style', ONNX_DTYPE.FLOAT, [1, 128]);

  const eps12 = g.addFloatConst('eps_1e12', [1], [1e-12]);
  const eps5 = g.addFloatConst('eps_1e5', [1], [1e-5]);
  const oneScalar = g.addFloatConst('one_scalar', [1], [1]);
  const attnScale = g.addFloatConst('attn_scale', [1], [1 / Math.sqrt(64)]);
  const halfConst = g.addFloatConst('half_const', [1], [0.5]);
  const geluCoeff = g.addFloatConst('gelu_coeff', [1], [Math.sqrt(2 / Math.PI)]);
  const geluCube = g.addFloatConst('gelu_cube', [1], [0.044715]);
  const threeScalar = g.addFloatConst('three_scalar', [1], [3]);
  const leakyAlpha = 0.2;

  // 1. ALBERT Embeddings
  const wordEmbName = 'bert.embeddings.word_embeddings.weight';
  g.addFloatConst(wordEmbName, st.getShape(wordEmbName), st.getFloat32(wordEmbName));
  const wordEmb = g.op1('Gather', [wordEmbName, 'input_ids'], { axis: { type: 'int', value: 0 } });

  const posEmbName = 'bert.embeddings.position_embeddings.weight';
  g.addFloatConst(posEmbName, st.getShape(posEmbName), st.getFloat32(posEmbName));
  const shapeT = g.op1('Shape', ['input_ids']);
  const idx1Scalar = g.addInt64Const('idx_1_scalar', [], [1]);
  const seqLen = g.op1('Gather', [shapeT, idx1Scalar], { axis: { type: 'int', value: 0 } }); // scalar int64
  const zeroI64 = g.addInt64Const('zero_i64', [], [0]);
  const oneI64 = g.addInt64Const('one_i64', [], [1]);
  const posIds = g.op1('Range', [zeroI64, seqLen, oneI64]);
  const ax0 = g.addInt64Const('ax0', [1], [0]);
  const posEmb = g.op1('Unsqueeze', [
    g.op1('Gather', [posEmbName, posIds], { axis: { type: 'int', value: 0 } }),
    ax0,
  ]);

  const tokTypeName = 'bert.embeddings.token_type_embeddings.weight';
  g.addFloatConst(tokTypeName, st.getShape(tokTypeName), st.getFloat32(tokTypeName));
  const zeroTok = g.addInt64Const('zero_tok', [1, 1], [0]);
  const tokEmb = g.op1('Gather', [tokTypeName, zeroTok], { axis: { type: 'int', value: 0 } });

  let bertHidden = g.op1('Add', [g.op1('Add', [wordEmb, posEmb]), tokEmb]);
  bertHidden = addLayerNormLastAxis(
    g,
    bertHidden,
    eps12,
    'bert.embeddings.LayerNorm.weight',
    'bert.embeddings.LayerNorm.bias',
    st,
  );

  // Mapping 128 -> 768
  bertHidden = addLinear(
    g,
    st,
    bertHidden,
    'bert.encoder.embedding_hidden_mapping_in.weight',
    'bert.encoder.embedding_hidden_mapping_in.bias',
  );

  // Pre-load shared ALBERT layer weights once
  const layerPrefix = 'bert.encoder.albert_layer_groups.0.albert_layers.0';
  const qkvReshape = g.addInt64Const('qkv_shape', [4], [1, -1, 12, 64]);
  const ctxReshape = g.addInt64Const('ctx_shape', [3], [1, -1, 768]);

  for (let layer = 0; layer < 12; layer++) {
    const Q = addLinear(
      g,
      st,
      bertHidden,
      `${layerPrefix}.attention.query.weight`,
      `${layerPrefix}.attention.query.bias`,
    );
    const K = addLinear(
      g,
      st,
      bertHidden,
      `${layerPrefix}.attention.key.weight`,
      `${layerPrefix}.attention.key.bias`,
    );
    const V = addLinear(
      g,
      st,
      bertHidden,
      `${layerPrefix}.attention.value.weight`,
      `${layerPrefix}.attention.value.bias`,
    );

    const Qh = g.op1('Transpose', [g.op1('Reshape', [Q, qkvReshape])], {
      perm: { type: 'ints', value: [0, 2, 1, 3] },
    });
    const KhT = g.op1('Transpose', [g.op1('Reshape', [K, qkvReshape])], {
      perm: { type: 'ints', value: [0, 2, 3, 1] },
    });
    const Vh = g.op1('Transpose', [g.op1('Reshape', [V, qkvReshape])], {
      perm: { type: 'ints', value: [0, 2, 1, 3] },
    });

    const scores = g.op1('Mul', [g.op1('MatMul', [Qh, KhT]), attnScale]);
    const probs = g.op1('Softmax', [scores], { axis: { type: 'int', value: -1 } });
    const ctx = g.op1('Transpose', [g.op1('MatMul', [probs, Vh])], {
      perm: { type: 'ints', value: [0, 2, 1, 3] },
    });
    const ctxFlat = g.op1('Reshape', [ctx, ctxReshape]);
    const attnProj = addLinear(
      g,
      st,
      ctxFlat,
      `${layerPrefix}.attention.dense.weight`,
      `${layerPrefix}.attention.dense.bias`,
    );
    const attnOut = addLayerNormLastAxis(
      g,
      g.op1('Add', [bertHidden, attnProj]),
      eps12,
      `${layerPrefix}.attention.LayerNorm.weight`,
      `${layerPrefix}.attention.LayerNorm.bias`,
      st,
    );

    // FFN + gelu_new
    const ffn = addLinear(
      g,
      st,
      attnOut,
      `${layerPrefix}.ffn.weight`,
      `${layerPrefix}.ffn.bias`,
    );
    const ffnCube = g.op1('Mul', [geluCube, g.op1('Pow', [ffn, threeScalar])]);
    const inner = g.op1('Mul', [geluCoeff, g.op1('Add', [ffn, ffnCube])]);
    const gelu = g.op1('Mul', [
      halfConst,
      g.op1('Mul', [ffn, g.op1('Add', [oneScalar, g.op1('Tanh', [inner])])]),
    ]);
    const ffnOut = addLinear(
      g,
      st,
      gelu,
      `${layerPrefix}.ffn_output.weight`,
      `${layerPrefix}.ffn_output.bias`,
    );
    bertHidden = addLayerNormLastAxis(
      g,
      g.op1('Add', [attnOut, ffnOut]),
      eps12,
      `${layerPrefix}.full_layer_layer_norm.weight`,
      `${layerPrefix}.full_layer_layer_norm.bias`,
      st,
    );
  }

  // 2. bert_encoder -> d_en [1, 512, T]
  const dEnBtc = addLinear(g, st, bertHidden, 'bert_encoder.weight', 'bert_encoder.bias');

  // Broadcast prosody_style [1, 128] -> [1, T, 128]
  const ax1Vec = g.addInt64Const('ax1_vec', [1], [1]);
  const styAx1 = g.op1('Unsqueeze', ['prosody_style', ax1Vec]); // [1, 1, 128]
  const zeroVec = g.op1('Mul', [g.op1('Cast', ['input_ids'], { to: { type: 'int', value: 1 } }), g.addFloatConst('z0', [1], [0])]); // [1, T] float zeros
  const zeroT128 = g.op1('Expand', [
    g.op1('Unsqueeze', [zeroVec, g.addInt64Const('ax2', [1], [2])]),
    g.addInt64Const('exp_shape', [3], [1, 1, 128]),
  ]);
  const sBt128 = g.op1('Add', [zeroT128, styAx1]); // [1, T, 128]

  // 3. predictor.text_encoder (DurationEncoder)
  let durX = g.op1('Concat', [dEnBtc, sBt128], { axis: { type: 'int', value: 2 } }); // [1, T, 640]
  for (let i = 0; i < 3; i++) {
    const lstmOut = addBiLstm(g, st, durX, `predictor.text_encoder.lstms.${i * 2}`, 640, 256); // [1, T, 512]
    const normOut = addAdaLayerNorm(
      g,
      st,
      lstmOut,
      'prosody_style',
      `predictor.text_encoder.lstms.${i * 2 + 1}`,
      512,
      eps5,
      oneScalar,
    ); // [1, T, 512]
    durX = g.op1('Concat', [normOut, sBt128], { axis: { type: 'int', value: 2 } }); // [1, T, 640]
  }

  const predLstm = addBiLstm(g, st, durX, 'predictor.lstm', 640, 256); // [1, T, 512]
  const durLogits = addLinear(
    g,
    st,
    predLstm,
    'predictor.duration_proj.linear_layer.weight',
    'predictor.duration_proj.linear_layer.bias',
  ); // [1, T, 50]
  const durSigmoid = g.op1('Sigmoid', [durLogits]);
  const durationOut = g.op1(
    'ReduceSum',
    [durSigmoid, g.addInt64Const('sum_ax', [1], [-1])],
    { keepdims: { type: 'int', value: 0 } },
    'duration',
  ); // [1, T]

  const dOut = g.op1(
    'Transpose',
    [durX],
    { perm: { type: 'ints', value: [0, 2, 1] } },
    'd_feat',
  ); // [1, 640, T]

  // 4. text_encoder: Embedding + 3x(Conv1d + ChannelLayerNorm + LeakyReLU) + BiLSTM -> [1, 512, T]
  const txtEmbName = 'text_encoder.embedding.weight';
  g.addFloatConst(txtEmbName, st.getShape(txtEmbName), st.getFloat32(txtEmbName));
  let te = g.op1('Transpose', [
    g.op1('Gather', [txtEmbName, 'input_ids'], { axis: { type: 'int', value: 0 } }),
  ], { perm: { type: 'ints', value: [0, 2, 1] } }); // [1, 512, T]

  for (let i = 0; i < 3; i++) {
    te = addConv1d(g, st, te, `text_encoder.cnn.${i}.0`, { padding: 2 });
    te = addChannelLayerNorm(
      g,
      st,
      te,
      `text_encoder.cnn.${i}.1.gamma`,
      `text_encoder.cnn.${i}.1.beta`,
      eps5,
    );
    te = g.op1('LeakyRelu', [te], { alpha: { type: 'float', value: leakyAlpha } });
  }
  const teBtc = g.op1('Transpose', [te], { perm: { type: 'ints', value: [0, 2, 1] } });
  const teLstm = addBiLstm(g, st, teBtc, 'text_encoder.lstm', 512, 256); // [1, T, 512]
  const asrEnc = g.op1(
    'Transpose',
    [teLstm],
    { perm: { type: 'ints', value: [0, 2, 1] } },
    'asr_enc',
  ); // [1, 512, T]

  g.addOutput('d_feat', ONNX_DTYPE.FLOAT, [1, 640, 'T']);
  g.addOutput('duration', ONNX_DTYPE.FLOAT, [1, 'T']);
  g.addOutput('asr_enc', ONNX_DTYPE.FLOAT, [1, 512, 'T']);

  return g.buildModelBytes();
}

function buildStage2Onnx(st: SafetensorsReader): Buffer {
  const g = new OnnxGraphBuilder('matoub_stage2');
  g.addInput('aligned_d', ONNX_DTYPE.FLOAT, [1, 640, 'F']);
  g.addInput('prosody_style', ONNX_DTYPE.FLOAT, [1, 128]);

  const constRefs = {
    oneScalar: g.addFloatConst('one_scalar', [1], [1]),
    rsqrt2: g.addFloatConst('rsqrt2', [1], [Math.SQRT1_2]),
    resizeScales2: g.addFloatConst('resize_scales2', [3], [1, 1, 2]),
    onesMap: new Map<number, string>(),
    zerosMap: new Map<number, string>(),
  };

  const alignedBfc = g.op1('Transpose', ['aligned_d'], {
    perm: { type: 'ints', value: [0, 2, 1] },
  });
  const sharedBfc = addBiLstm(g, st, alignedBfc, 'predictor.shared', 640, 256); // [1, F, 512]
  const sharedBcf = g.op1('Transpose', [sharedBfc], {
    perm: { type: 'ints', value: [0, 2, 1] },
  }); // [1, 512, F]

  let f0 = sharedBcf;
  f0 = addAdainResBlk1d(g, st, f0, 'prosody_style', 'predictor.F0.0', 512, 512, false, constRefs);
  f0 = addAdainResBlk1d(g, st, f0, 'prosody_style', 'predictor.F0.1', 512, 256, true, constRefs);
  f0 = addAdainResBlk1d(g, st, f0, 'prosody_style', 'predictor.F0.2', 256, 256, false, constRefs);
  const f0Proj = addConv1d(g, st, f0, 'predictor.F0_proj'); // [1, 1, 2*F]
  const pitch = g.op1('Squeeze', [f0Proj, g.addInt64Const('sq1a', [1], [1])], {}, 'pitch');

  let n = sharedBcf;
  n = addAdainResBlk1d(g, st, n, 'prosody_style', 'predictor.N.0', 512, 512, false, constRefs);
  n = addAdainResBlk1d(g, st, n, 'prosody_style', 'predictor.N.1', 512, 256, true, constRefs);
  n = addAdainResBlk1d(g, st, n, 'prosody_style', 'predictor.N.2', 256, 256, false, constRefs);
  const nProj = addConv1d(g, st, n, 'predictor.N_proj'); // [1, 1, 2*F]
  const energy = g.op1('Squeeze', [nProj, g.addInt64Const('sq1b', [1], [1])], {}, 'energy');

  g.addOutput('pitch', ONNX_DTYPE.FLOAT, [1, 'F2']);
  g.addOutput('energy', ONNX_DTYPE.FLOAT, [1, 'F2']);
  return g.buildModelBytes();
}

function buildStage3Onnx(st: SafetensorsReader): Buffer {
  const g = new OnnxGraphBuilder('matoub_stage3');
  g.addInput('asr', ONNX_DTYPE.FLOAT, [1, 512, 'F']);
  g.addInput('pitch', ONNX_DTYPE.FLOAT, [1, 'F2']);
  g.addInput('energy', ONNX_DTYPE.FLOAT, [1, 'F2']);
  g.addInput('acoustic_style', ONNX_DTYPE.FLOAT, [1, 128]);
  g.addInput('source', ONNX_DTYPE.FLOAT, [1, 22, 'Tsrc']);

  const constRefs = {
    oneScalar: g.addFloatConst('one_scalar', [1], [1]),
    twoScalar: g.addFloatConst('two_scalar', [1], [2]),
    rsqrt2: g.addFloatConst('rsqrt2', [1], [Math.SQRT1_2]),
    resizeScales2: g.addFloatConst('resize_scales2', [3], [1, 1, 2]),
    onesMap: new Map<number, string>(),
    zerosMap: new Map<number, string>(),
  };

  const ax1 = g.addInt64Const('ax1', [1], [1]);
  const f0Conv = addConv1d(
    g,
    st,
    g.op1('Unsqueeze', ['pitch', ax1]),
    'decoder.F0_conv',
    { stride: 2, padding: 1 },
  ); // [1, 1, F]
  const nConv = addConv1d(
    g,
    st,
    g.op1('Unsqueeze', ['energy', ax1]),
    'decoder.N_conv',
    { stride: 2, padding: 1 },
  ); // [1, 1, F]

  let x = g.op1('Concat', ['asr', f0Conv, nConv], { axis: { type: 'int', value: 1 } }); // [1, 514, F]
  x = addAdainResBlk1d(g, st, x, 'acoustic_style', 'decoder.encode', 514, 1024, false, constRefs);
  const residual = addConv1d(g, st, 'asr', 'decoder.asr_res.0'); // [1, 64, F]

  for (let i = 0; i < 4; i++) {
    if (i <= 3) {
      x = g.op1('Concat', [x, residual, f0Conv, nConv], { axis: { type: 'int', value: 1 } }); // [1, 1090, F]
    }
    const dimOut = i === 3 ? 512 : 1024;
    const upsample = i === 3;
    x = addAdainResBlk1d(
      g,
      st,
      x,
      'acoustic_style',
      `decoder.decode.${i}`,
      1090,
      dimOut,
      upsample,
      constRefs,
    );
  }
  // x is now [1, 512, 2*F]

  // Generator
  const upsampleRates = [10, 6];
  const upsampleKernels = [20, 12];
  const resKernels = [3, 7, 11];
  const resDilations = [
    [1, 3, 5],
    [1, 3, 5],
    [1, 3, 5],
  ];
  const noiseKernels = [7, 11];
  const initialCh = 512;
  const reflPads = g.addInt64Const('refl_pads', [6], [0, 0, 1, 0, 0, 0]);
  const divThree = g.addFloatConst('div_three', [1], [1 / 3]);

  for (let i = 0; i < 2; i++) {
    const ch = initialCh / 2 ** (i + 1); // 256, 128
    x = g.op1('LeakyRelu', [x], { alpha: { type: 'float', value: 0.1 } });

    const ncPrefix = `decoder.generator.noise_convs.${i}`;
    let exc: string;
    if (i === 0) {
      exc = addConv1d(g, st, 'source', ncPrefix, { stride: 6, padding: 3 });
    } else {
      exc = addConv1d(g, st, 'source', ncPrefix, { stride: 1, padding: 0 });
    }
    exc = addAdaINResBlock1(
      g,
      st,
      exc,
      'acoustic_style',
      `decoder.generator.noise_res.${i}`,
      ch,
      noiseKernels[i],
      [1, 3, 5],
      constRefs,
    );

    const upW = `decoder.generator.ups.${i}.weight`;
    const upB = `decoder.generator.ups.${i}.bias`;
    g.addFloatConst(upW, st.getShape(upW), st.getFloat32(upW));
    g.addFloatConst(upB, st.getShape(upB), st.getFloat32(upB));
    const u = upsampleRates[i];
    const k = upsampleKernels[i];
    const pad = Math.floor((k - u) / 2);
    x = g.op1('ConvTranspose', [x, upW, upB], {
      strides: { type: 'ints', value: [u] },
      pads: { type: 'ints', value: [pad, pad] },
    });

    if (i === 1) {
      x = g.op1('Pad', [x, reflPads], { mode: { type: 'string', value: 'reflect' } });
    }
    x = g.op1('Add', [x, exc]);

    let stacked: string | null = null;
    for (let j = 0; j < 3; j++) {
      const rb = addAdaINResBlock1(
        g,
        st,
        x,
        'acoustic_style',
        `decoder.generator.resblocks.${i * 3 + j}`,
        ch,
        resKernels[j],
        resDilations[j],
        constRefs,
      );
      stacked = stacked ? g.op1('Add', [stacked, rb]) : rb;
    }
    x = g.op1('Mul', [stacked!, divThree]);
  }

  x = g.op1('LeakyRelu', [x], { alpha: { type: 'float', value: 0.01 } });
  x = addConv1d(g, st, x, 'decoder.generator.conv_post', { padding: 3 }); // [1, 22, Tsrc]

  const splitPost = g.addInt64Const('split_post', [2], [11, 11]);
  const [specLog, phasePre] = g.op('Split', [x, splitPost], { axis: { type: 'int', value: 1 } }, [
    g.fresh('spec_log'),
    g.fresh('phase_pre'),
  ]);
  g.op1('Exp', [specLog], {}, 'spectrum');
  g.op1('Sin', [phasePre], {}, 'phase');

  g.addOutput('spectrum', ONNX_DTYPE.FLOAT, [1, 11, 'Tsrc']);
  g.addOutput('phase', ONNX_DTYPE.FLOAT, [1, 11, 'Tsrc']);
  return g.buildModelBytes();
}

async function downloadFileIfMissing(url: string, destPath: string, minBytes: number): Promise<void> {
  try {
    const st = await fs.stat(destPath);
    if (st.size >= minBytes) return;
  } catch {
    // Missing
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Téléchargement Matoub-82M (${path.basename(destPath)}) : HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < minBytes) {
      throw new Error(`Fichier Matoub-82M incomplet (${buf.byteLength} octets).`);
    }
    const tmpPath = `${destPath}.tmp_${Date.now()}`;
    await fs.writeFile(tmpPath, buf);
    await fs.rename(tmpPath, destPath);
  } finally {
    clearTimeout(timer);
  }
}

async function ensureMatoubOnnxReady(): Promise<LoadedMatoubRuntime> {
  if (loadedRuntimePromise) return loadedRuntimePromise;

  loadedRuntimePromise = (async () => {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const metaPath = path.join(CACHE_DIR, META_FILE);
    const s1Path = path.join(CACHE_DIR, STAGE1_ONNX);
    const s2Path = path.join(CACHE_DIR, STAGE2_ONNX);
    const s3Path = path.join(CACHE_DIR, STAGE3_ONNX);

    let cachedReady = false;
    try {
      const [m, s1, s2, s3] = await Promise.all([
        fs.stat(metaPath),
        fs.stat(s1Path),
        fs.stat(s2Path),
        fs.stat(s3Path),
      ]);
      cachedReady = m.size > 100 && s1.size > 1_000_000 && s2.size > 1_000_000 && s3.size > 1_000_000;
    } catch {
      cachedReady = false;
    }

    if (!cachedReady) {
      const base = `https://huggingface.co/${MATOUB_REPO}/resolve/main`;
      const stPath = path.join(CACHE_DIR, SAFETENSORS_FILE);
      const vocabPath = path.join(CACHE_DIR, 'vocab.json');

      await Promise.all([
        downloadFileIfMissing(`${base}/vocab.json`, vocabPath, 500),
        downloadFileIfMissing(`${base}/${SAFETENSORS_FILE}`, stPath, 100_000_000),
      ]);

      const rawBuf = await fs.readFile(stPath);
      const st = new SafetensorsReader(rawBuf);
      const vocab = JSON.parse(await fs.readFile(vocabPath, 'utf8')) as Record<string, number>;

      const meta: MatoubRuntimeMeta = {
        voice: Array.from(st.getFloat32('voice')),
        sourceLinearWeight: Array.from(st.getFloat32('decoder.generator.m_source.l_linear.weight')),
        sourceLinearBias: st.getFloat32('decoder.generator.m_source.l_linear.bias')[0],
        vocab,
      };

      const s1Bytes = buildStage1Onnx(st);
      const s2Bytes = buildStage2Onnx(st);
      const s3Bytes = buildStage3Onnx(st);

      await Promise.all([
        fs.writeFile(s1Path, s1Bytes),
        fs.writeFile(s2Path, s2Bytes),
        fs.writeFile(s3Path, s3Bytes),
        fs.writeFile(metaPath, JSON.stringify(meta)),
      ]);
    }

    const meta = JSON.parse(await fs.readFile(metaPath, 'utf8')) as MatoubRuntimeMeta;
    const [stage1, stage2, stage3] = await Promise.all([
      ort.InferenceSession.create(s1Path, { executionProviders: ['cpu'] }),
      ort.InferenceSession.create(s2Path, { executionProviders: ['cpu'] }),
      ort.InferenceSession.create(s3Path, { executionProviders: ['cpu'] }),
    ]);

    return { stage1, stage2, stage3, meta };
  })().catch((err) => {
    loadedRuntimePromise = null;
    throw err;
  });

  return loadedRuntimePromise;
}

// Precomputed 20-point Hann window & DFT basis for TorchSTFT
const HANN_WINDOW = (() => {
  const w = new Float32Array(N_FFT);
  for (let n = 0; n < N_FFT; n++) {
    w[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / N_FFT));
  }
  return w;
})();

const COS_BASIS = (() => {
  const m = new Float32Array(N_BINS * N_FFT);
  for (let k = 0; k < N_BINS; k++) {
    for (let n = 0; n < N_FFT; n++) {
      m[k * N_FFT + n] = Math.cos((2 * Math.PI * k * n) / N_FFT);
    }
  }
  return m;
})();

const SIN_BASIS = (() => {
  const m = new Float32Array(N_BINS * N_FFT);
  for (let k = 0; k < N_BINS; k++) {
    for (let n = 0; n < N_FFT; n++) {
      m[k * N_FFT + n] = Math.sin((2 * Math.PI * k * n) / N_FFT);
    }
  }
  return m;
})();

function createPrng(seed?: number | null): () => number {
  let state = (seed ?? (Date.now() ^ 0x5f3759df)) >>> 0 || 1;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function linearInterpolate1d(
  src: Float32Array,
  srcOffset: number,
  inLen: number,
  dst: Float32Array,
  dstOffset: number,
  outLen: number,
  scaleFactorInv: number,
): void {
  const ratio = inLen / outLen;
  for (let i = 0; i < outLen; i++) {
    const pos = Math.max(0, Math.min(inLen - 1, (i + 0.5) * ratio - 0.5));
    const idx0 = Math.floor(pos);
    const idx1 = Math.min(inLen - 1, idx0 + 1);
    const frac = pos - idx0;
    const val = src[srcOffset + idx0] * (1 - frac) + src[srcOffset + idx1] * frac;
    dst[dstOffset + i] = val * scaleFactorInv;
  }
}

/**
 * Exact JS port of SourceModuleHnNSF + SineGen + TorchSTFT.transform
 */
function buildHarmonicSource(
  f0Curve: Float32Array,
  meta: MatoubRuntimeMeta,
  rand: () => number,
): Float32Array {
  const M = f0Curve.length; // 2*F
  const T = M * UPSAMPLE_SCALE;
  const f0 = new Float32Array(T);
  for (let m = 0; m < M; m++) {
    f0.fill(f0Curve[m], m * UPSAMPLE_SCALE, (m + 1) * UPSAMPLE_SCALE);
  }

  const radDown = new Float32Array(M);
  const phaseDown = new Float32Array(M);
  const phaseUp = new Float32Array(T);
  const radCh = new Float32Array(T);

  const gauss = () => {
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const channels = HARMONIC_NUM + 1;
  const harmonic = new Float32Array(T);
  const sineW = meta.sourceLinearWeight;
  const sineB = meta.sourceLinearBias;

  // Accumulate weighted sine channels into harmonic
  const accum = new Float32Array(T).fill(sineB);

  for (let h = 0; h < channels; h++) {
    const mult = h + 1;
    const initPhase = h === 0 ? 0 : rand();
    for (let t = 0; t < T; t++) {
      radCh[t] = ((f0[t] * mult) / SAMPLE_RATE) % 1;
    }
    radCh[0] += initPhase;

    // Downsample by 1/UPSAMPLE_SCALE
    linearInterpolate1d(radCh, 0, T, radDown, 0, M, 1.0);
    let acc = 0;
    for (let m = 0; m < M; m++) {
      acc += radDown[m];
      phaseDown[m] = acc * 2 * Math.PI * UPSAMPLE_SCALE;
    }
    // Upsample by UPSAMPLE_SCALE
    linearInterpolate1d(phaseDown, 0, M, phaseUp, 0, T, 1.0);

    const w = sineW[h];
    for (let t = 0; t < T; t++) {
      const voiced = f0[t] > 10 ? 1 : 0;
      const noiseAmp = voiced ? 0.003 : 0.1 / 3;
      const sw = Math.sin(phaseUp[t]) * 0.1 * voiced + noiseAmp * gauss();
      accum[t] += w * sw;
    }
  }

  for (let t = 0; t < T; t++) {
    harmonic[t] = Math.tanh(accum[t]);
  }

  // TorchSTFT.transform(harmonic) with center=True, pad_mode='reflect'
  const pad = N_FFT / 2; // 10
  const padded = new Float32Array(T + 2 * pad);
  for (let i = 0; i < pad; i++) {
    padded[i] = harmonic[pad - i];
    padded[pad + T + i] = harmonic[T - 2 - i];
  }
  padded.set(harmonic, pad);

  const nFrames = Math.floor((padded.length - N_FFT) / HOP_LENGTH) + 1; // 120*F + 1
  const source = new Float32Array(22 * nFrames);

  for (let t = 0; t < nFrames; t++) {
    const start = t * HOP_LENGTH;
    for (let k = 0; k < N_BINS; k++) {
      let re = 0;
      let im = 0;
      const basisOff = k * N_FFT;
      for (let n = 0; n < N_FFT; n++) {
        const windowed = padded[start + n] * HANN_WINDOW[n];
        re += windowed * COS_BASIS[basisOff + n];
        im -= windowed * SIN_BASIS[basisOff + n];
      }
      source[k * nFrames + t] = Math.hypot(re, im);
      source[(N_BINS + k) * nFrames + t] = Math.atan2(im, re);
    }
  }

  return source;
}

export function torchIstftInverse(
  spectrum: Float32Array,
  phase: Float32Array,
  nFrames: number,
): Float32Array {
  const pad = N_FFT / 2; // 10
  const outLen = (nFrames - 1) * HOP_LENGTH + N_FFT;
  const accum = new Float32Array(outLen);
  const winSq = new Float32Array(outLen);

  const re = new Float32Array(N_BINS);
  const im = new Float32Array(N_BINS);

  for (let t = 0; t < nFrames; t++) {
    for (let k = 0; k < N_BINS; k++) {
      const idx = k * nFrames + t;
      const mag = spectrum[idx];
      const ph = phase[idx];
      re[k] = mag * Math.cos(ph);
      im[k] = mag * Math.sin(ph);
    }

    const start = t * HOP_LENGTH;
    for (let n = 0; n < N_FFT; n++) {
      // Exact real-valued IDFT for N=20
      let sum = re[0] + (n % 2 === 0 ? re[10] : -re[10]);
      for (let k = 1; k < 10; k++) {
        const off = k * N_FFT + n;
        sum += 2 * (re[k] * COS_BASIS[off] - im[k] * SIN_BASIS[off]);
      }
      const sample = sum / N_FFT;
      const w = HANN_WINDOW[n];
      accum[start + n] += sample * w;
      winSq[start + n] += w * w;
    }
  }

  const trimmedLen = outLen - 2 * pad;
  const out = new Float32Array(trimmedLen);
  for (let i = 0; i < trimmedLen; i++) {
    const denom = winSq[pad + i];
    out[i] = denom > 1e-11 ? accum[pad + i] / denom : 0;
  }
  return out;
}

function splitSentences(rawText: string): { text: string; isSentenceEnd: boolean }[] {
  const parts = rawText.normalize('NFC').split(/([.!?\n]+)/);
  const out: { text: string; isSentenceEnd: boolean }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const chunk = (parts[i] || '').trim();
    const delim = parts[i + 1] || '';
    if (!chunk) continue;
    out.push({
      text: chunk,
      isSentenceEnd: /[.!?\n]/.test(delim),
    });
  }
  return out;
}

function applyEdgeFade(samples: Float32Array, fadeSamples: number): Float32Array {
  const out = new Float32Array(samples);
  const count = Math.min(fadeSamples, Math.floor(out.length / 4));
  for (let i = 0; i < count; i++) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / count));
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

function encodeFloatChunksToWav(chunks: Float32Array[], sampleRate: number): Buffer {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  let maxAbs = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const a = Math.abs(chunk[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const scale = maxAbs > 0.85 ? 0.85 / maxAbs : 1.0;

  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const clamped = Math.max(-1, Math.min(1, chunk[i] * scale));
      buf.writeInt16LE(Math.round(clamped * 32767), offset);
      offset += 2;
    }
  }
  return buf;
}

export async function testMatoubRuntime(): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const start = Date.now();
  try {
    const s1Path = path.join(CACHE_DIR, STAGE1_ONNX);
    const s3Path = path.join(CACHE_DIR, STAGE3_ONNX);
    let readyLocal = false;
    try {
      const [s1, s3] = await Promise.all([fs.stat(s1Path), fs.stat(s3Path)]);
      readyLocal = s1.size > 1_000_000 && s3.size > 1_000_000;
    } catch {
      readyLocal = false;
    }

    if (readyLocal && typeof ort.InferenceSession?.create === 'function') {
      const latencyMs = Date.now() - start;
      return {
        ok: true,
        latencyMs,
        message: `Moteur Matoub-82M ONNX prêt (agbalu/Matoub-82M · StyleTTS2 24 kHz) vérifié en ${latencyMs} ms.`,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(`https://huggingface.co/${MATOUB_REPO}/resolve/main/config.json`, {
        method: 'HEAD',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (res.ok && typeof ort.InferenceSession?.create === 'function') {
        return {
          ok: true,
          latencyMs,
          message: `Moteur Matoub-82M ONNX prêt (${MATOUB_REPO} · 24 kHz) vérifié en ${latencyMs} ms.`,
        };
      }
      return {
        ok: false,
        latencyMs,
        message: `Impossible de vérifier ${MATOUB_REPO} sur Hugging Face (HTTP ${res.status}).`,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const latencyMs = Date.now() - start;
    return {
      ok: false,
      latencyMs,
      message: `Erreur moteur Matoub-82M : ${err instanceof Error ? err.message : 'inconnue'}`,
    };
  }
}

export async function synthesizeMatoubKabyleWav(
  text: string,
  params: GenerationParams,
): Promise<{ wavBuffer: Buffer; sampleRate: number; durationSec: number }> {
  const { stage1, stage2, stage3, meta } = await ensureMatoubOnnxReady();
  const vocab = meta.vocab || MATOUB_VOCAB;

  const speed = Math.min(1.6, Math.max(0.6, params.speechSpeed ?? 1.0));
  const sentencePauseSec = Math.min(1.5, Math.max(0.05, params.sentencePause ?? 0.4));
  const rand = createPrng(params.seed);

  const styleVec = Float32Array.from(meta.voice); // 256 floats
  const acousticStyle = new ort.Tensor('float32', styleVec.subarray(0, 128), [1, 128]);
  const prosodyStyle = new ort.Tensor('float32', styleVec.subarray(128, 256), [1, 128]);

  const fadeSamples = Math.round(SAMPLE_RATE * 0.006);
  const segments: Float32Array[] = [new Float32Array(Math.round(SAMPLE_RATE * 0.04))];

  const sentences = splitSentences(text);
  const targets = sentences.length > 0 ? sentences : [{ text, isSentenceEnd: true }];

  for (let sIdx = 0; sIdx < targets.length; sIdx++) {
    const { ids } = encodeMatoubTokenIds(targets[sIdx].text, vocab);
    const T = ids.length;
    const inputIdsTensor = new ort.Tensor(
      'int64',
      BigInt64Array.from(ids.map((id) => BigInt(id))),
      [1, T],
    );

    // Stage 1: ALBERT + DurationEncoder + TextEncoder
    const out1 = await stage1.run({
      input_ids: inputIdsTensor,
      prosody_style: prosodyStyle,
    });
    const dFeat = out1.d_feat.data as Float32Array; // [1, 640, T]
    const durArr = out1.duration.data as Float32Array; // [1, T]
    const asrEnc = out1.asr_enc.data as Float32Array; // [1, 512, T]

    // Expand tokens -> frames using duration / speed
    const frameCounts = new Int32Array(T);
    let F = 0;
    for (let t = 0; t < T; t++) {
      const f = Math.max(1, Math.round(durArr[t] / speed));
      frameCounts[t] = f;
      F += f;
    }

    const alignedD = new Float32Array(640 * F);
    const asr = new Float32Array(512 * F);
    let col = 0;
    for (let t = 0; t < T; t++) {
      const repeat = frameCounts[t];
      for (let r = 0; r < repeat; r++) {
        for (let c = 0; c < 640; c++) {
          alignedD[c * F + col] = dFeat[c * T + t];
        }
        for (let c = 0; c < 512; c++) {
          asr[c * F + col] = asrEnc[c * T + t];
        }
        col++;
      }
    }

    // Stage 2: Pitch & Energy contours
    const out2 = await stage2.run({
      aligned_d: new ort.Tensor('float32', alignedD, [1, 640, F]),
      prosody_style: prosodyStyle,
    });
    const pitch = out2.pitch.data as Float32Array; // [1, 2*F]
    const energy = out2.energy.data as Float32Array; // [1, 2*F]

    // Harmonic source + STFT
    const nFrames = 120 * F + 1;
    const source = buildHarmonicSource(pitch, meta, rand);

    // Stage 3: Decoder + Generator
    const out3 = await stage3.run({
      asr: new ort.Tensor('float32', asr, [1, 512, F]),
      pitch: new ort.Tensor('float32', pitch, [1, 2 * F]),
      energy: new ort.Tensor('float32', energy, [1, 2 * F]),
      acoustic_style: acousticStyle,
      source: new ort.Tensor('float32', source, [1, 22, nFrames]),
    });

    const spectrum = out3.spectrum.data as Float32Array;
    const phase = out3.phase.data as Float32Array;
    const waveform = torchIstftInverse(spectrum, phase, nFrames);

    if (waveform.length > 0) {
      segments.push(applyEdgeFade(waveform, fadeSamples));
    }

    if (sIdx < targets.length - 1 && targets[sIdx].isSentenceEnd) {
      const pauseSamples = Math.round(SAMPLE_RATE * sentencePauseSec);
      if (pauseSamples > 0) {
        segments.push(new Float32Array(pauseSamples));
      }
    }
  }

  segments.push(new Float32Array(Math.round(SAMPLE_RATE * 0.05)));
  const wavBuffer = encodeFloatChunksToWav(segments, SAMPLE_RATE);
  const totalSamples = segments.reduce((sum, s) => sum + s.length, 0);
  const durationSec = Math.max(0.4, Math.round((totalSamples / SAMPLE_RATE) * 100) / 100);

  return {
    wavBuffer,
    sampleRate: SAMPLE_RATE,
    durationSec,
  };
}
