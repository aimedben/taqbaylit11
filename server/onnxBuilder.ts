/**
 * Minimal zero-dependency ONNX Protobuf (IR v8, Opset 17) serializer.
 * Produces binary .onnx files directly consumable by onnxruntime-node.
 */

export const ONNX_DTYPE = {
  FLOAT: 1,
  INT32: 6,
  INT64: 7,
} as const;

export type OnnxDtype = (typeof ONNX_DTYPE)[keyof typeof ONNX_DTYPE];

export type OnnxAttrValue =
  | { type: 'float'; value: number }
  | { type: 'int'; value: number }
  | { type: 'string'; value: string }
  | { type: 'floats'; value: number[] }
  | { type: 'ints'; value: number[] }
  | { type: 'strings'; value: string[] }
  | { type: 'tensor'; value: OnnxTensorInit };

export interface OnnxTensorInit {
  name: string;
  dtype: OnnxDtype;
  dims: number[];
  rawData: Buffer;
}

export interface OnnxNodeSpec {
  opType: string;
  inputs: string[];
  outputs: string[];
  name?: string;
  attrs?: Record<string, OnnxAttrValue>;
}

export interface OnnxValueInfoSpec {
  name: string;
  dtype: OnnxDtype;
  shape: Array<number | string>;
}

class ProtoWriter {
  private chunks: Buffer[] = [];
  private current = Buffer.allocUnsafe(65536);
  private offset = 0;

  private ensure(needed: number): void {
    if (this.offset + needed <= this.current.length) return;
    if (this.offset > 0) {
      this.chunks.push(this.current.subarray(0, this.offset));
      this.offset = 0;
    }
    const nextCap = Math.max(65536, needed);
    this.current = Buffer.allocUnsafe(nextCap);
  }

  writeByte(b: number): void {
    this.ensure(1);
    this.current[this.offset++] = b & 0xff;
  }

  writeBytes(buf: Buffer): void {
    if (buf.length === 0) return;
    if (buf.length >= 32768) {
      if (this.offset > 0) {
        this.chunks.push(Buffer.from(this.current.subarray(0, this.offset)));
        this.offset = 0;
      }
      this.chunks.push(buf);
      return;
    }
    this.ensure(buf.length);
    buf.copy(this.current, this.offset);
    this.offset += buf.length;
  }

  writeVarint(val: number | bigint): void {
    let v = typeof val === 'bigint' ? BigInt.asUintN(64, val) : BigInt.asUintN(64, BigInt(Math.trunc(val)));
    while (v >= 0x80n) {
      this.writeByte(Number(v & 0x7fn) | 0x80);
      v >>= 7n;
    }
    this.writeByte(Number(v));
  }

  writeTag(fieldNumber: number, wireType: number): void {
    this.writeVarint((fieldNumber << 3) | wireType);
  }

  writeFloat32(val: number): void {
    this.ensure(4);
    this.current.writeFloatLE(val, this.offset);
    this.offset += 4;
  }

  writeLengthDelimited(fieldNumber: number, data: Buffer): void {
    this.writeTag(fieldNumber, 2);
    this.writeVarint(data.length);
    this.writeBytes(data);
  }

  writeString(fieldNumber: number, str: string): void {
    const buf = Buffer.from(str, 'utf8');
    this.writeLengthDelimited(fieldNumber, buf);
  }

  toBuffer(): Buffer {
    if (this.offset > 0) {
      this.chunks.push(this.current.subarray(0, this.offset));
      this.offset = 0;
    }
    return this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks);
  }
}

function encodeTensorProto(t: OnnxTensorInit): Buffer {
  const w = new ProtoWriter();
  if (t.dims.length > 0) {
    const dw = new ProtoWriter();
    for (const d of t.dims) dw.writeVarint(d);
    w.writeLengthDelimited(1, dw.toBuffer());
  }
  w.writeTag(2, 0);
  w.writeVarint(t.dtype);
  if (t.name) w.writeString(8, t.name);
  w.writeLengthDelimited(9, t.rawData);
  return w.toBuffer();
}

function encodeAttributeProto(name: string, attr: OnnxAttrValue): Buffer {
  const w = new ProtoWriter();
  w.writeString(1, name);
  switch (attr.type) {
    case 'float':
      w.writeTag(20, 0);
      w.writeVarint(1); // FLOAT
      w.writeTag(2, 5);
      w.writeFloat32(attr.value);
      break;
    case 'int':
      w.writeTag(20, 0);
      w.writeVarint(2); // INT
      w.writeTag(3, 0);
      w.writeVarint(attr.value);
      break;
    case 'string':
      w.writeTag(20, 0);
      w.writeVarint(3); // STRING
      w.writeString(4, attr.value);
      break;
    case 'tensor':
      w.writeTag(20, 0);
      w.writeVarint(4); // TENSOR
      w.writeLengthDelimited(5, encodeTensorProto(attr.value));
      break;
    case 'floats': {
      w.writeTag(20, 0);
      w.writeVarint(6); // FLOATS
      const fw = new ProtoWriter();
      for (const f of attr.value) fw.writeFloat32(f);
      w.writeLengthDelimited(7, fw.toBuffer());
      break;
    }
    case 'ints': {
      w.writeTag(20, 0);
      w.writeVarint(7); // INTS
      const iw = new ProtoWriter();
      for (const i of attr.value) iw.writeVarint(i);
      w.writeLengthDelimited(8, iw.toBuffer());
      break;
    }
    case 'strings':
      w.writeTag(20, 0);
      w.writeVarint(8); // STRINGS
      for (const s of attr.value) w.writeString(9, s);
      break;
  }
  return w.toBuffer();
}

function encodeNodeProto(n: OnnxNodeSpec): Buffer {
  const w = new ProtoWriter();
  for (const inp of n.inputs) w.writeString(1, inp);
  for (const out of n.outputs) w.writeString(2, out);
  if (n.name) w.writeString(3, n.name);
  w.writeString(4, n.opType);
  if (n.attrs) {
    for (const [k, v] of Object.entries(n.attrs)) {
      w.writeLengthDelimited(5, encodeAttributeProto(k, v));
    }
  }
  return w.toBuffer();
}

function encodeValueInfoProto(v: OnnxValueInfoSpec): Buffer {
  const shapeW = new ProtoWriter();
  for (const dim of v.shape) {
    const dimW = new ProtoWriter();
    if (typeof dim === 'number') {
      dimW.writeTag(1, 0);
      dimW.writeVarint(dim);
    } else {
      dimW.writeString(2, dim);
    }
    shapeW.writeLengthDelimited(1, dimW.toBuffer());
  }

  const tensorTypeW = new ProtoWriter();
  tensorTypeW.writeTag(1, 0);
  tensorTypeW.writeVarint(v.dtype);
  tensorTypeW.writeLengthDelimited(2, shapeW.toBuffer());

  const typeW = new ProtoWriter();
  typeW.writeLengthDelimited(1, tensorTypeW.toBuffer());

  const w = new ProtoWriter();
  w.writeString(1, v.name);
  w.writeLengthDelimited(2, typeW.toBuffer());
  return w.toBuffer();
}

export class OnnxGraphBuilder {
  private nodes: OnnxNodeSpec[] = [];
  private initializers: OnnxTensorInit[] = [];
  private initializerNames = new Set<string>();
  private inputs: OnnxValueInfoSpec[] = [];
  private outputs: OnnxValueInfoSpec[] = [];
  private counter = 0;

  constructor(private readonly graphName: string) {}

  fresh(prefix = 't'): string {
    this.counter += 1;
    return `${prefix}_${this.counter}`;
  }

  addInput(name: string, dtype: OnnxDtype, shape: Array<number | string>): void {
    this.inputs.push({ name, dtype, shape });
  }

  addOutput(name: string, dtype: OnnxDtype, shape: Array<number | string>): void {
    this.outputs.push({ name, dtype, shape });
  }

  addInitializer(t: OnnxTensorInit): string {
    if (!this.initializerNames.has(t.name)) {
      this.initializerNames.add(t.name);
      this.initializers.push(t);
    }
    return t.name;
  }

  addFloatConst(name: string, dims: number[], values: Float32Array | number[]): string {
    const arr = values instanceof Float32Array ? values : Float32Array.from(values);
    const rawData = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    return this.addInitializer({ name, dtype: ONNX_DTYPE.FLOAT, dims, rawData });
  }

  addInt64Const(name: string, dims: number[], values: number[] | bigint[]): string {
    const arr = new BigInt64Array(values.length);
    for (let i = 0; i < values.length; i++) arr[i] = BigInt(values[i]);
    const rawData = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    return this.addInitializer({ name, dtype: ONNX_DTYPE.INT64, dims, rawData });
  }

  op(
    opType: string,
    inputs: string[],
    attrs?: Record<string, OnnxAttrValue>,
    outNames?: string[],
  ): string[] {
    const outputs = outNames ?? [this.fresh(opType.toLowerCase())];
    this.nodes.push({
      opType,
      inputs,
      outputs,
      name: `${opType}_${this.nodes.length + 1}`,
      attrs,
    });
    return outputs;
  }

  op1(
    opType: string,
    inputs: string[],
    attrs?: Record<string, OnnxAttrValue>,
    outName?: string,
  ): string {
    return this.op(opType, inputs, attrs, outName ? [outName] : undefined)[0];
  }

  buildModelBytes(opsetVersion = 17): Buffer {
    const graphW = new ProtoWriter();
    for (const node of this.nodes) {
      graphW.writeLengthDelimited(1, encodeNodeProto(node));
    }
    graphW.writeString(2, this.graphName);
    for (const init of this.initializers) {
      graphW.writeLengthDelimited(5, encodeTensorProto(init));
    }
    for (const inp of this.inputs) {
      graphW.writeLengthDelimited(11, encodeValueInfoProto(inp));
    }
    for (const out of this.outputs) {
      graphW.writeLengthDelimited(12, encodeValueInfoProto(out));
    }

    const opsetW = new ProtoWriter();
    opsetW.writeString(1, '');
    opsetW.writeTag(2, 0);
    opsetW.writeVarint(opsetVersion);

    const modelW = new ProtoWriter();
    modelW.writeTag(1, 0);
    modelW.writeVarint(8); // ir_version = 8
    modelW.writeString(2, 'taqbaylit-onnx-builder');
    modelW.writeLengthDelimited(7, graphW.toBuffer());
    modelW.writeLengthDelimited(8, opsetW.toBuffer());
    return modelW.toBuffer();
  }
}
