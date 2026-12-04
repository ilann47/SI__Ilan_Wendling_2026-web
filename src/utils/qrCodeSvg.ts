/**
 * Gerador puro em TypeScript de QR Code padrão ISO/IEC 18004 (Model 2, Byte Mode, EC Level L).
 * Suporta versões 1 a 15 (até 520 bytes UTF-8), com Reed-Solomon GF(256), entrelaçamento de blocos,
 * padrões de localização/alinhamento/temporização e seleção automática da melhor máscara (0..7).
 */

interface VersionSpec {
  version: number;
  ecCodewordsPerBlock: number;
  groups: ReadonlyArray<{ blocks: number; dataCodewords: number }>;
  alignment: readonly number[];
}

const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, ecCodewordsPerBlock: 7, groups: [{ blocks: 1, dataCodewords: 19 }], alignment: [] },
  { version: 2, ecCodewordsPerBlock: 10, groups: [{ blocks: 1, dataCodewords: 34 }], alignment: [6, 18] },
  { version: 3, ecCodewordsPerBlock: 15, groups: [{ blocks: 1, dataCodewords: 55 }], alignment: [6, 22] },
  { version: 4, ecCodewordsPerBlock: 20, groups: [{ blocks: 1, dataCodewords: 80 }], alignment: [6, 26] },
  { version: 5, ecCodewordsPerBlock: 26, groups: [{ blocks: 1, dataCodewords: 108 }], alignment: [6, 30] },
  { version: 6, ecCodewordsPerBlock: 18, groups: [{ blocks: 2, dataCodewords: 68 }], alignment: [6, 34] },
  { version: 7, ecCodewordsPerBlock: 20, groups: [{ blocks: 2, dataCodewords: 78 }], alignment: [6, 22, 38] },
  { version: 8, ecCodewordsPerBlock: 24, groups: [{ blocks: 2, dataCodewords: 97 }], alignment: [6, 24, 42] },
  { version: 9, ecCodewordsPerBlock: 30, groups: [{ blocks: 2, dataCodewords: 116 }], alignment: [6, 26, 46] },
  { version: 10, ecCodewordsPerBlock: 18, groups: [{ blocks: 2, dataCodewords: 68 }, { blocks: 2, dataCodewords: 69 }], alignment: [6, 28, 50] },
  { version: 11, ecCodewordsPerBlock: 20, groups: [{ blocks: 4, dataCodewords: 81 }], alignment: [6, 30, 54] },
  { version: 12, ecCodewordsPerBlock: 24, groups: [{ blocks: 2, dataCodewords: 92 }, { blocks: 2, dataCodewords: 93 }], alignment: [6, 32, 58] },
  { version: 13, ecCodewordsPerBlock: 26, groups: [{ blocks: 4, dataCodewords: 107 }], alignment: [6, 34, 62] },
  { version: 14, ecCodewordsPerBlock: 30, groups: [{ blocks: 3, dataCodewords: 115 }, { blocks: 1, dataCodewords: 116 }], alignment: [6, 26, 46, 66] },
  { version: 15, ecCodewordsPerBlock: 22, groups: [{ blocks: 5, dataCodewords: 87 }, { blocks: 1, dataCodewords: 88 }], alignment: [6, 26, 48, 70] },
];

const EC_LEVEL_L_BITS = 0b01;

function totalDataCapacity(spec: VersionSpec): number {
  return spec.groups.reduce((sum, g) => sum + g.blocks * g.dataCodewords, 0);
}

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    z ^= ((y >> i) & 1) * x;
  }
  return z;
}

function reedSolomonDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function reedSolomonRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[divisor.length - 1] = 0;
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] ^= gfMul(divisor[i], factor);
    }
  }
  return result;
}

function appendBits(bits: number[], value: number, length: number): void {
  for (let i = length - 1; i >= 0; i -= 1) {
    bits.push((value >>> i) & 1);
  }
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of VERSION_SPECS) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const availableBits = totalDataCapacity(spec) * 8;
    if (4 + countBits + byteLength * 8 <= availableBits) return spec;
  }
  throw new Error('Conteúdo excede a capacidade máxima do QR Code.');
}

function encodeCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const capacityCodewords = totalDataCapacity(spec);
  const capacityBits = capacityCodewords * 8;
  const countBits = spec.version <= 9 ? 8 : 16;
  const bits: number[] = [];

  // Mode indicator 0100 (Byte mode)
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, countBits);
  for (const b of bytes) appendBits(bits, b, 8);

  // Terminator (até 4 zeros)
  appendBits(bits, 0, Math.min(4, capacityBits - bits.length));
  // Alinhamento ao próximo byte
  appendBits(bits, 0, (8 - (bits.length % 8)) % 8);

  const dataCodewords = new Uint8Array(capacityCodewords);
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
    dataCodewords[i >> 3] = byte;
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  for (let idx = bits.length >> 3; idx < capacityCodewords; idx += 1) {
    dataCodewords[idx] = pads[padIdx & 1];
    padIdx += 1;
  }

  const divisor = reedSolomonDivisor(spec.ecCodewordsPerBlock);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const group of spec.groups) {
    for (let b = 0; b < group.blocks; b += 1) {
      const slice = dataCodewords.subarray(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(slice);
      ecBlocks.push(reedSolomonRemainder(slice, divisor));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const interleaved: number[] = [];
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const block of ecBlocks) {
      interleaved.push(block[i]);
    }
  }
  return Uint8Array.from(interleaved);
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number,
  dark: boolean,
): void {
  modules[row][col] = dark;
  isFunction[row][col] = true;
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  centerRow: number,
  centerCol: number,
): void {
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      const r = centerRow + dy;
      const c = centerCol + dx;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      setFunctionModule(modules, isFunction, r, c, dist !== 2 && dist !== 4);
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
): void {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      setFunctionModule(modules, isFunction, centerRow + dy, centerCol + dx, dist !== 1);
    }
  }
}

function drawFormatBits(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number,
): void {
  const data = (EC_LEVEL_L_BITS << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i += 1) setFunctionModule(modules, isFunction, i, 8, ((bits >>> i) & 1) === 1);
  setFunctionModule(modules, isFunction, 7, 8, ((bits >>> 6) & 1) === 1);
  setFunctionModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) === 1);
  setFunctionModule(modules, isFunction, 8, 7, ((bits >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i += 1) {
    setFunctionModule(modules, isFunction, 8, 14 - i, ((bits >>> i) & 1) === 1);
  }

  for (let i = 0; i < 8; i += 1) {
    setFunctionModule(modules, isFunction, 8, size - 1 - i, ((bits >>> i) & 1) === 1);
  }
  for (let i = 8; i < 15; i += 1) {
    setFunctionModule(modules, isFunction, size - 15 + i, 8, ((bits >>> i) & 1) === 1);
  }
  setFunctionModule(modules, isFunction, size - 8, 8, true);
}

function drawVersionBits(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  version: number,
): void {
  if (version < 7) return;
  let rem = version;
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  }
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i += 1) {
    const dark = ((bits >>> i) & 1) === 1;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunctionModule(modules, isFunction, b, a, dark);
    setFunctionModule(modules, isFunction, a, b, dark);
  }
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(modules: readonly (readonly boolean[])[]): number {
  const size = modules.length;
  let score = 0;

  // Regra 1: sequências >= 5 da mesma cor em linhas e colunas
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = modules[r][c];
        runLen = 1;
      }
    }
  }

  // Regra 2: blocos 2x2 homogêneos
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Regra 4: proporção de módulos escuros
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) dark += 1;
    }
  }
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  if (k > 0) score += k * 10;

  return score;
}

export function encodeQrCodeMatrix(text: string): boolean[][] {
  if (!text) throw new Error('Informe um conteúdo para gerar o QR Code.');
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const size = spec.version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  // Padrões de temporização
  for (let i = 0; i < size; i += 1) {
    setFunctionModule(modules, isFunction, 6, i, i % 2 === 0);
    setFunctionModule(modules, isFunction, i, 6, i % 2 === 0);
  }

  // 3 padrões de localização
  drawFinderPattern(modules, isFunction, size, 3, 3);
  drawFinderPattern(modules, isFunction, size, 3, size - 4);
  drawFinderPattern(modules, isFunction, size, size - 4, 3);

  // Padrões de alinhamento
  const alignCount = spec.alignment.length;
  for (let i = 0; i < alignCount; i += 1) {
    for (let j = 0; j < alignCount; j += 1) {
      if ((i === 0 && j === 0) || (i === 0 && j === alignCount - 1) || (i === alignCount - 1 && j === 0)) {
        continue;
      }
      drawAlignmentPattern(modules, isFunction, spec.alignment[i], spec.alignment[j]);
    }
  }

  // Reserva áreas de formato e versão antes de alocar dados
  drawFormatBits(modules, isFunction, size, 0);
  drawVersionBits(modules, isFunction, size, spec.version);

  // Alocação zig-zag dos codewords
  const codewords = encodeCodewords(bytes, spec);
  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const row = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        if (!isFunction[row][col]) {
          const dark = bitIndex < codewords.length * 8
            && ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          modules[row][col] = dark;
          bitIndex += 1;
        }
      }
    }
    upward = !upward;
  }

  // Escolhe a melhor máscara (0..7)
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestMatrix: boolean[][] = modules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (!isFunction[r][c] && maskBit(mask, r, c) ? !val : val)),
    );
    const candidateFn = isFunction.map((row) => [...row]);
    drawFormatBits(candidate, candidateFn, size, mask);
    const penalty = penaltyScore(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  void bestMask;
  return bestMatrix;
}

export interface QrCodeSvgModel {
  size: number;
  viewBoxSize: number;
  pathData: string;
}

export function buildQrCodeSvgModel(text: string, quietZone = 4): QrCodeSvgModel {
  const matrix = encodeQrCodeMatrix(text);
  const size = matrix.length;
  const viewBoxSize = size + quietZone * 2;
  const parts: string[] = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (matrix[r][c]) {
        parts.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return { size, viewBoxSize, pathData: parts.join('') };
}
