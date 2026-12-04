import { describe, expect, it } from 'vitest';
import { buildQrCodeSvgModel, encodeQrCodeMatrix } from './qrCodeSvg';

describe('qrCodeSvg (ISO/IEC 18004)', () => {
  it('gera matriz versão 1 (21x21) com os três padrões de localização íntegros para tokens curtos', () => {
    const matrix = encodeQrCodeMatrix('CRE-90');
    expect(matrix).toHaveLength(21);
    expect(matrix[0]).toHaveLength(21);

    // Canto superior esquerdo 7x7: borda externa escura e centro 3x3 escuro
    for (let i = 0; i < 7; i += 1) {
      expect(matrix[0][i]).toBe(true);
      expect(matrix[6][i]).toBe(true);
      expect(matrix[i][0]).toBe(true);
      expect(matrix[i][6]).toBe(true);
    }
    expect(matrix[3][3]).toBe(true);
    expect(matrix[3][21 - 4]).toBe(true);
    expect(matrix[21 - 4][3]).toBe(true);
    // Dark module fixo em (4*v + 9, 8) = (13, 8)
    expect(matrix[13][8]).toBe(true);
  });

  it('escala automaticamente a versão para payloads JWT/tokens longos (~200 caracteres) e gera SVG válido', () => {
    const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + 'a'.repeat(160);
    const svg = buildQrCodeSvgModel(token);
    expect(svg.size).toBeGreaterThanOrEqual(49); // versão >= 8
    expect(svg.viewBoxSize).toBe(svg.size + 8);
    expect(svg.pathData).toContain('M');
    expect(svg.pathData.length).toBeGreaterThan(500);
  });
});
